#!/usr/bin/env node
/**
 * Automatically generates hub/registry.json from all .plugin.js files in hub/plugins/
 * and all .theme.css files in hub/themes/.
 *
 * Supported JSDoc header tags inside each file:
 *   @name        Plugin or Theme display name
 *   @description Short description
 *   @author      Author name (defaults to iiMBdr)
 *   @version     Semver string (defaults to 1.0.0)
 *   @preview     Optional preview image URL
 *   @repo        Optional custom repo URL
 *   @default     Optional "true" to auto-install & enable on startup for all users
 */

const fs = require("fs");
const path = require("path");

const REPO_SLUG = process.env.GITHUB_REPOSITORY || "iiMBdr/stremio-enhanced";
const BRANCH = process.env.HUB_BRANCH || "main";
const ROOT = path.resolve(__dirname, "..");
const HUB_DIR = path.join(ROOT, "hub");

function parseHeader(content, fallbackName) {
    const blockMatch = content.match(/\/\*\*([\s\S]*?)\*\//);
    const meta = {};
    if (blockMatch) {
        const tagRegex = /@(\w+)\s+([^\n\r]+)/g;
        for (const [, key, val] of blockMatch[1].matchAll(tagRegex)) {
            if (!meta[key]) meta[key] = val.trim();
        }
    }
    return {
        name: meta.name || fallbackName,
        author: meta.author || "iiMBdr",
        description: meta.description || "Custom Stremio Enhanced mod.",
        version: meta.version || "1.0.0",
        preview: meta.preview || undefined,
        repo: meta.repo || undefined,
        default: String(meta.default || "").toLowerCase() === "true",
    };
}

function scanDir(subDir, ext) {
    const dir = path.join(HUB_DIR, subDir);
    if (!fs.existsSync(dir)) return [];

    const files = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(ext) && fs.statSync(path.join(dir, f)).isFile())
        .sort((a, b) => a.localeCompare(b));

    return files.map((file) => {
        const content = fs.readFileSync(path.join(dir, file), "utf8");
        const fallbackName = file.slice(0, -ext.length);
        const meta = parseHeader(content, fallbackName);
        const encodedFile = encodeURIComponent(file);
        const entry = {
            name: meta.name,
            author: meta.author,
            description: meta.description,
            version: meta.version,
            repo: meta.repo || `https://github.com/${REPO_SLUG}/blob/${BRANCH}/hub/${subDir}/${encodedFile}`,
            download: `https://raw.githubusercontent.com/${REPO_SLUG}/${BRANCH}/hub/${subDir}/${encodedFile}`,
            default: meta.default,
        };
        if (meta.preview) entry.preview = meta.preview;
        return entry;
    });
}

const registry = {
    plugins: scanDir("plugins", ".plugin.js"),
    themes: scanDir("themes", ".theme.css"),
};

const outPath = path.join(HUB_DIR, "registry.json");
fs.writeFileSync(outPath, JSON.stringify(registry, null, 2) + "\n", "utf8");
console.log(`Generated ${outPath}: ${registry.plugins.length} plugin(s), ${registry.themes.length} theme(s).`);
