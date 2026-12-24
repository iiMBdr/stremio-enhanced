#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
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

	const meta = {
		channel,
		version: rawVersion,
		tag,
		buildNumber,
		commitSha,
		runtimeHash,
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

function validateAsarIntegrity(asarPath) {
	const asar = require('@electron/asar');
	const header = asar.getRawHeader(asarPath).header;
	const checkEntries = [
		['dist', 'main.js'],
		['dist', 'preload', 'index.js'],
		['package.json'],
		['node_modules', 'electron-libmpv', 'package.json'],
		['node_modules', '@kmamal', 'sdl', 'package.json'],
	];
	for (const parts of checkEntries) {
		let cur = header;
		for (const p of parts) {
			cur = cur && cur.files ? cur.files[p] : null;
		}
		if (!cur || typeof cur.size !== 'number' || cur.size <= 0) {
			throw new Error(`Invalid app.asar entry "${parts.join('/')}" (size=${cur ? cur.size : 'missing'})`);
		}
	}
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
		validateAsarIntegrity(asarPath);
		asarMap[targetKey] = gzipAsarToArtifacts(asarPath, artifactsDir, repo, meta.tag, targetKey);
	} else {
		throw new Error(`Missing app.asar at ${asarPath}`);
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
		releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(meta.tag)}`,
		notes,
		asar: asarMap,
		installer: installerMap,
	};

	const outPath = path.join(artifactsDir, 'update-manifest.json');
	fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
	console.log(`[build-update-manifest] Wrote ${outPath}`);
}

function main() {
	const { cmd, opts } = parseArgs(process.argv);
	if (cmd === 'prepare') {
		runPrepare(opts);
	} else if (cmd === 'finalize') {
		runFinalize(opts);
	} else {
		console.error('Usage: node scripts/build-update-manifest.js <prepare|finalize> [options]');
		process.exit(1);
	}
}

main();
