const fs = require('fs');
const path = require('path');

// Copy .html and .js files from src/components/** to dist/components/**
function copyFiles(srcDir, destDir) {
    if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
    }

    const items = fs.readdirSync(srcDir);

    items.forEach(item => {
        const srcPath = path.join(srcDir, item);
        const destPath = path.join(destDir, item);

        const stat = fs.statSync(srcPath);

        if (stat.isDirectory()) {
            copyFiles(srcPath, destPath);
        } else if (stat.isFile() && !srcPath.endsWith('.ts')) {
            fs.copyFileSync(srcPath, destPath);
            console.log(`Copied: ${srcPath} to ${destPath}`);
        }
    });
}

// Copy the 'version' file from the root directory
const versionFileSrc = path.join(__dirname, 'version');
const versionFileDest = path.join(__dirname, 'dist', 'version');

if (fs.existsSync(versionFileSrc)) {
    fs.copyFileSync(versionFileSrc, versionFileDest);
    console.log(`Copied: ${versionFileSrc} to ${versionFileDest}`);
} else {
    console.log('No version file found in the root directory.');
}

const srcDir = 'src/components';
const destDir = 'dist/components';

copyFiles(srcDir, destDir);

const buildMetaDest = path.join(__dirname, 'dist', 'build-meta.json');
if (!fs.existsSync(buildMetaDest)) {
    const ver = fs.existsSync(versionFileSrc) ? fs.readFileSync(versionFileSrc, 'utf8').trim() : '0.0.0';
    const isBeta = ver.toLowerCase().includes('-beta');
    const fallbackMeta = {
        channel: isBeta ? 'beta' : 'stable',
        version: ver,
        tag: `v${ver}`,
        buildNumber: 0,
        commitSha: '',
        runtimeHash: '',
        builtAt: new Date().toISOString(),
    };
    fs.writeFileSync(buildMetaDest, JSON.stringify(fallbackMeta, null, 2) + '\n', 'utf8');
}
