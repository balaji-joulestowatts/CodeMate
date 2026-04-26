#!/usr/bin/env node
const fs   = require('fs');
const path = require('path');

const pkg      = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../public/manifest.json'), 'utf8'));

manifest.version = pkg.version;
fs.writeFileSync(
  path.resolve(__dirname, '../public/manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
);

console.log(`manifest.json version synced to ${pkg.version}`);
