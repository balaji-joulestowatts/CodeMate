#!/usr/bin/env node
/**
 * Packages the built extension into a zip file for store submission.
 * Usage: node scripts/package-extension.js [chrome|firefox]
 */
const path = require('path');
const fs   = require('fs');
const { execSync } = require('child_process');

const target  = process.argv[2] || 'chrome';
const distDir = path.resolve(__dirname, `../dist/${target}`);
const outDir  = path.resolve(__dirname, '../dist');
const zipName = `${target}-extension-v${getVersion()}.zip`;
const zipPath = path.join(outDir, zipName);

function getVersion() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(distDir, 'manifest.json'), 'utf8'),
  );
  return manifest.version;
}

if (!fs.existsSync(distDir)) {
  console.error(`Build output not found: ${distDir}`);
  console.error(`Run 'npm run build:${target}' first.`);
  process.exit(1);
}

// Remove existing zip
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

execSync(
  `cd "${distDir}" && zip -r "${zipPath}" . --exclude "*.map"`,
  { stdio: 'inherit' },
);

const sizeKB = Math.round(fs.statSync(zipPath).size / 1024);
console.log(`\nPackaged ${target} extension: ${zipPath} (${sizeKB} KB)`);
