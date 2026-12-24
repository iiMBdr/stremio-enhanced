#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const META_PATH = path.join(DIST_DIR, 'build-meta.json');

function parseArgs(argv) {
	const cmd = argv[2];
	const opts = {};
	for (let i = 3; i < argv.length; i++) {
		const token = argv[i];
		if (token.startsWith('--')) {
			const key = token.slice(2);
			const next = argv[i + 1];
			if (next !== undefined && !next.startsWith('--')) {
				opts[key] = next;
				i++;
			} else {
				opts[key] = 'true';
			}
		}
	}
	return { cmd, opts };
}

function sha256File(filePath) {
	const hash = crypto.createHash('sha256');
	const fd = fs.openSync(filePath, 'r');
	const buf = Buffer.allocUnsafe(1024 * 1024);
	try {
		let bytesRead;
		while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
			hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
		}
	} finally {
		fs.closeSync(fd);
	}
	return hash.digest('hex');
}

function collectFilesRecursive(dir, baseDir, out) {
	if (!fs.existsSync(dir)) return;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			collectFilesRecursive(full, baseDir, out);
		} else if (entry.isFile()) {
			out.push({ rel: path.relative(baseDir, full).replace(/\\/g, '/'), full });
		}
	}
}

function resolveElectronVersion() {
	const installedPkg = path.join(ROOT, 'node_modules', 'electron', 'package.json');
	if (fs.existsSync(installedPkg)) {
		try {
			const parsed = JSON.parse(fs.readFileSync(installedPkg, 'utf8'));
			if (parsed.version) return String(parsed.version);
		} catch {}
	}
	const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
	return String(rootPkg.devDependencies?.electron || 'unknown');
}

/**
 * Computes a fast, OS-independent hash of all inputs that require a full Windows NSIS rebuild
 * (Electron version, native addon specs, libmpv bundler, icons, and electron-builder config).
 * Changing only src/** or pure-JS code keeps this hash identical so CI runs a ~20s Linux delta build.
 */
function computeRuntimeInputsHash() {
	const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
	const payload = {
		electron: pkg.devDependencies?.electron || '',
		electronLibmpv: pkg.dependencies?.['electron-libmpv'] || '',
		sdl: pkg.dependencies?.['@kmamal/sdl'] || '',
		appId: pkg.build?.appId || '',
		productName: pkg.build?.productName || '',
		electronLanguages: pkg.build?.electronLanguages || null,
		asarUnpack: pkg.build?.asarUnpack || null,
		win: pkg.build?.win || null,
		nsis: pkg.build?.nsis || null,
	};
	const hash = crypto.createHash('sha256');
	hash.update(JSON.stringify(payload) + '\n');

	const watchedFiles = [
		{ rel: 'scripts/bundle-libmpv.js', text: true },
		{ rel: 'images/icon.ico', text: false },
		{ rel: 'images/icon.png', text: false },
	];
	for (const { rel, text } of watchedFiles) {
		const full = path.join(ROOT, rel);
		if (fs.existsSync(full)) {
			const fileHash = text
				? crypto.createHash('sha256').update(fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n')).digest('hex')
				: sha256File(full);
			hash.update(`${rel}:${fileHash}\n`);
		}
	}
	return hash.digest('hex').slice(0, 24);
}

function computeRuntimeHash(platformSlug, arch) {
	const hash = crypto.createHash('sha256');
	const nodePlatform = platformSlug === 'win' ? 'win32' : platformSlug === 'mac' ? 'darwin' : 'linux';
	hash.update(`platform:${nodePlatform}-${arch}\n`);
	hash.update(`electron:${resolveElectronVersion()}\n`);

	const nativeDirs = [
		path.join(ROOT, 'resources', 'libmpv', `${platformSlug}-${arch}`),
		path.join(ROOT, 'node_modules', 'electron-libmpv', 'build', 'Release'),
		path.join(ROOT, 'node_modules', '@kmamal', 'sdl'),
	];
	const files = [];
	for (const dir of nativeDirs) {
		collectFilesRecursive(dir, ROOT, files);
	}
	files.sort((a, b) => a.rel.localeCompare(b.rel));
	for (const f of files) {
		if (/\.(node|dll|dylib|so(\.\d+)*|exe)$/i.test(f.rel) || f.rel.endsWith('electron-libmpv-helper')) {
			hash.update(`${f.rel}:${sha256File(f.full)}\n`);
		}
	}
	return hash.digest('hex').slice(0, 24);
}

function runPrepare(opts) {
	const rawVersion = opts.version || fs.readFileSync(path.join(ROOT, 'version'), 'utf8').trim();
	const channel = opts.channel || (rawVersion.toLowerCase().includes('-beta') ? 'beta' : 'stable');
	const tag = opts.tag || `v${rawVersion}`;
	const buildNumber = parseInt(opts['build-number'] || process.env.GITHUB_RUN_NUMBER || '0', 10) || 0;
	const commitSha = (opts['commit-sha'] || process.env.GITHUB_SHA || '').trim();
	const platformSlug = opts.platform || (process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux');
	const arch = opts.arch || process.arch;
	const runtimeHash = (opts['runtime-hash'] || '').trim() || computeRuntimeHash(platformSlug, arch);
	const runtimeInputsHash = computeRuntimeInputsHash();

	const meta = {
		channel,
		version: rawVersion,
		tag,
		buildNumber,
		commitSha,
		runtimeHash,
		runtimeInputsHash,
		builtAt: new Date().toISOString(),
	};

	if (!fs.existsSync(DIST_DIR)) fs.mkdirSync(DIST_DIR, { recursive: true });
	if (opts['sync-pkg'] === 'true') {
		fs.writeFileSync(path.join(ROOT, 'version'), `${rawVersion}\n`, 'utf8');
		fs.writeFileSync(path.join(DIST_DIR, 'version'), `${rawVersion}\n`, 'utf8');
		const pkgPath = path.join(ROOT, 'package.json');
		const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
		pkg.version = rawVersion;
		fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, '\t') + '\n', 'utf8');
	}

	fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2) + '\n', 'utf8');
	console.log(`[build-update-manifest] Wrote ${META_PATH}:`, JSON.stringify(meta));
}

function gzipAsarToArtifacts(asarPath, artifactsDir, repo, tag, targetKey) {
	const rawAsar = fs.readFileSync(asarPath);
	const uncompressedSize = rawAsar.length;
	const uncompressedSha256 = crypto.createHash('sha256').update(rawAsar).digest('hex');
	const gzBuffer = zlib.gzipSync(rawAsar, { level: 6 });
	const asarFileName = `app-update-${targetKey}.asar.gz`;
	const asarOutPath = path.join(artifactsDir, asarFileName);
	fs.writeFileSync(asarOutPath, gzBuffer);
	const compressedSha256 = crypto.createHash('sha256').update(gzBuffer).digest('hex');

	console.log(
		`[build-update-manifest] Created ${asarFileName}: ${(gzBuffer.length / 1024 / 1024).toFixed(2)} MB gz (${(uncompressedSize / 1024 / 1024).toFixed(2)} MB raw)`
	);

	return {
		file: asarFileName,
		url: `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(asarFileName)}`,
		sha256: compressedSha256,
		uncompressedSha256,
		size: gzBuffer.length,
		uncompressedSize,
	};
}

function runFinalize(opts) {
	if (!fs.existsSync(META_PATH)) {
		throw new Error(`Missing ${META_PATH}. Run "prepare" before "finalize".`);
	}
	const meta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
	const unpackedDir = path.resolve(ROOT, opts['unpacked-dir'] || 'release-builds/win-unpacked');
	const artifactsDir = path.resolve(ROOT, opts['artifacts-dir'] || 'release-artifacts');
	const repo = opts.repo || process.env.GITHUB_REPOSITORY || 'iiMBdr/stremio-enhanced';
	const arch = opts.arch || 'x64';
	const targetKey = opts.target || `win32-${arch}`;
	const notesFile = opts['notes-file'] ? path.resolve(ROOT, opts['notes-file']) : null;
	const notes = notesFile && fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8').trim() : '';

	if (!fs.existsSync(artifactsDir)) fs.mkdirSync(artifactsDir, { recursive: true });

	const asarPath = path.join(unpackedDir, 'resources', 'app.asar');
	const asarMap = {};
	if (fs.existsSync(asarPath)) {
		asarMap[targetKey] = gzipAsarToArtifacts(asarPath, artifactsDir, repo, meta.tag, targetKey);
	} else {
		console.warn(`[build-update-manifest] Warning: app.asar not found at ${asarPath}`);
	}

	const unpackedFiles = [];
	const asarUnpackedRoot = path.join(unpackedDir, 'resources', 'app.asar.unpacked');
	if (fs.existsSync(asarUnpackedRoot)) {
		const collected = [];
		collectFilesRecursive(asarUnpackedRoot, asarUnpackedRoot, collected);
		collected.sort((a, b) => a.rel.localeCompare(b.rel));
		for (const f of collected) unpackedFiles.push(f.rel);
	}

	const installerMap = {};
	const artifactFiles = fs.readdirSync(artifactsDir);
	const setupFile =
		artifactFiles.find((f) => /setup/i.test(f) && f.toLowerCase().endsWith('.exe')) ||
		artifactFiles.find((f) => f.toLowerCase().endsWith('.exe'));
	if (setupFile) {
		const setupPath = path.join(artifactsDir, setupFile);
		const size = fs.statSync(setupPath).size;
		const sha256 = sha256File(setupPath);
		installerMap[targetKey] = {
			file: setupFile,
			url: `https://github.com/${repo}/releases/download/${encodeURIComponent(meta.tag)}/${encodeURIComponent(setupFile)}`,
			sha256,
			size,
		};
	}

	const manifest = {
		schemaVersion: 1,
		channel: meta.channel,
		version: meta.version,
		tag: meta.tag,
		buildNumber: meta.buildNumber,
		commitSha: meta.commitSha,
		publishedAt: new Date().toISOString(),
		runtimeHash: meta.runtimeHash,
		runtimeInputsHash: meta.runtimeInputsHash || computeRuntimeInputsHash(),
		unpackedFiles,
		releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(meta.tag)}`,
		notes,
		asar: asarMap,
		installer: installerMap,
	};

	const outPath = path.join(artifactsDir, 'update-manifest.json');
	fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
	console.log(`[build-update-manifest] Wrote ${outPath} (${unpackedFiles.length} unpacked runtime entries)`);
}

function copyIntoStage(srcRel, stageDir) {
	const src = path.join(ROOT, srcRel);
	const dst = path.join(stageDir, srcRel);
	if (!fs.existsSync(src)) return;
	const st = fs.statSync(src);
	if (st.isDirectory()) {
		fs.mkdirSync(dst, { recursive: true });
		for (const item of fs.readdirSync(src)) {
			copyIntoStage(path.join(srcRel, item), stageDir);
		}
	} else {
		fs.mkdirSync(path.dirname(dst), { recursive: true });
		fs.copyFileSync(src, dst);
	}
}

async function runPackDelta(opts) {
	if (!fs.existsSync(META_PATH)) {
		throw new Error(`Missing ${META_PATH}. Run "prepare" before "pack-delta".`);
	}
	const prevManifestPath = opts['prev-manifest'] ? path.resolve(ROOT, opts['prev-manifest']) : '';
	if (!prevManifestPath || !fs.existsSync(prevManifestPath)) {
		throw new Error(`Missing --prev-manifest file: ${prevManifestPath}`);
	}

	const asar = require('@electron/asar');
	const meta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
	const prev = JSON.parse(fs.readFileSync(prevManifestPath, 'utf8'));
	const unpackedFiles = Array.isArray(prev.unpackedFiles) ? prev.unpackedFiles : [];
	if (unpackedFiles.length === 0) {
		throw new Error('Previous manifest is missing unpackedFiles; run a full Windows build first.');
	}

	const artifactsDir = path.resolve(ROOT, opts['artifacts-dir'] || 'release-artifacts');
	const repo = opts.repo || process.env.GITHUB_REPOSITORY || 'iiMBdr/stremio-enhanced';
	const targetKey = opts.target || 'win32-x64';
	const notesFile = opts['notes-file'] ? path.resolve(ROOT, opts['notes-file']) : null;
	const notes = notesFile && fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8').trim() : '';

	if (!fs.existsSync(artifactsDir)) fs.mkdirSync(artifactsDir, { recursive: true });

	const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'imberio-delta-pack-'));
	const stageDir = path.join(workDir, 'app');
	const outAsar = path.join(workDir, 'app.asar');

	try {
		fs.mkdirSync(stageDir, { recursive: true });

		// Stage ONLY bundled runtime files + assets
		for (const rel of [
			'dist/main.js',
			'dist/preload/index.js',
			'dist/components',
			'dist/build-meta.json',
			'dist/version',
			'version',
			'package.json',
			'images/icon.ico',
			'images/icon.png',
		]) {
			copyIntoStage(rel, stageDir);
		}

		// Create exact stub paths for unpacked native runtime modules so the ASAR header
		// marks them { unpacked: true } matching the installed Windows app.asar.unpacked tree.
		for (const rel of unpackedFiles) {
			const safeRel = String(rel).replace(/\\/g, '/').replace(/^\/+/, '');
			if (!safeRel || safeRel.includes('..')) continue;
			const stubPath = path.join(stageDir, safeRel);
			fs.mkdirSync(path.dirname(stubPath), { recursive: true });
			fs.writeFileSync(stubPath, '');
		}

		await asar.createPackageWithOptions(stageDir, outAsar, {
			unpackDir: 'node_modules',
		});

		// Verify critical entries & unpacked flags inside the generated ASAR header
		const header = asar.getRawHeader(outAsar).header;
		if (!header?.files?.dist?.files?.['main.js'] || !header?.files?.dist?.files?.preload?.files?.['index.js']) {
			throw new Error('Generated delta app.asar is missing dist/main.js or dist/preload/index.js');
		}
		if (!header?.files?.node_modules?.unpacked) {
			throw new Error('Generated delta app.asar failed to mark node_modules as unpacked');
		}

		const asarEntry = gzipAsarToArtifacts(outAsar, artifactsDir, repo, meta.tag, targetKey);
		const manifest = {
			schemaVersion: 1,
			channel: meta.channel,
			version: meta.version,
			tag: meta.tag,
			buildNumber: meta.buildNumber,
			commitSha: meta.commitSha,
			publishedAt: new Date().toISOString(),
			runtimeHash: meta.runtimeHash,
			runtimeInputsHash: meta.runtimeInputsHash || computeRuntimeInputsHash(),
			unpackedFiles,
			releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(meta.tag)}`,
			notes,
			asar: { [targetKey]: asarEntry },
			installer: prev.installer || {},
		};

		const outPath = path.join(artifactsDir, 'update-manifest.json');
		fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
		console.log(`[build-update-manifest] Wrote fast delta manifest ${outPath}`);
	} finally {
		fs.rmSync(workDir, { recursive: true, force: true });
	}
}

async function main() {
	const { cmd, opts } = parseArgs(process.argv);
	if (cmd === 'prepare') {
		runPrepare(opts);
	} else if (cmd === 'finalize') {
		runFinalize(opts);
	} else if (cmd === 'pack-delta') {
		await runPackDelta(opts);
	} else if (cmd === 'runtime-inputs-hash') {
		process.stdout.write(computeRuntimeInputsHash() + '\n');
	} else {
		console.error('Usage: node scripts/build-update-manifest.js <prepare|finalize|pack-delta|runtime-inputs-hash> [options]');
		process.exit(1);
	}
}

main().catch((err) => {
	console.error('[build-update-manifest] Failed:', err);
	process.exit(1);
});
