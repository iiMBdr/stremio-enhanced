#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function cleanStaleDist() {
	if (!fs.existsSync(DIST)) {
		fs.mkdirSync(DIST, { recursive: true });
		return;
	}
	for (const entry of fs.readdirSync(DIST)) {
		if (entry === 'build-meta.json' || entry === 'version' || entry === 'components') continue;
		fs.rmSync(path.join(DIST, entry), { recursive: true, force: true });
	}
}

async function run() {
	const started = Date.now();
	cleanStaleDist();

	const shared = {
		bundle: true,
		platform: 'node',
		format: 'cjs',
		target: 'node22',
		minify: true,
		sourcemap: false,
		legalComments: 'none',
		logLevel: 'warning',
		external: [
			'electron',
			'electron-libmpv',
			'@kmamal/sdl',
			'original-fs',
			'@aws-sdk/*',
			'bufferutil',
			'utf-8-validate',
		],
	};

	await Promise.all([
		esbuild.build({
			...shared,
			entryPoints: [path.join(ROOT, 'src', 'main.ts')],
			outfile: path.join(DIST, 'main.js'),
		}),
		esbuild.build({
			...shared,
			entryPoints: [path.join(ROOT, 'src', 'preload', 'index.ts')],
			outfile: path.join(DIST, 'preload', 'index.js'),
		}),
	]);

	const mainKb = (fs.statSync(path.join(DIST, 'main.js')).size / 1024).toFixed(1);
	const preloadKb = (fs.statSync(path.join(DIST, 'preload', 'index.js')).size / 1024).toFixed(1);
	console.log(`[bundle-app] Built dist/main.js (${mainKb} KB) & dist/preload/index.js (${preloadKb} KB) in ${Date.now() - started}ms`);
}

run().catch((err) => {
	console.error('[bundle-app] Build failed:', err);
	process.exit(1);
});
