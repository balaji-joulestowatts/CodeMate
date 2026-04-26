#!/usr/bin/env node
/**
 * Generates PNG icons for the extension in 16, 32, 48, 128 px sizes.
 * Uses `sharp` (pure JS) — run `npm install` first.
 */
const sharp = require('sharp');
const path  = require('path');
const fs    = require('fs');

const OUT_DIR = path.resolve(__dirname, '../assets/icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SIZES = [16, 32, 48, 128];

// SVG icon: rounded rectangle with "AI" text
function makeSVG(size) {
  const r  = Math.floor(size * 0.18);
  const fs_ = Math.floor(size * 0.38);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#7c3aed"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#g)"/>
  <text
    x="${size / 2}"
    y="${size * 0.68}"
    font-family="Arial,Helvetica,sans-serif"
    font-size="${fs_}"
    font-weight="700"
    fill="white"
    text-anchor="middle"
    dominant-baseline="auto"
  >AI</text>
</svg>`;
}

async function main() {
  for (const size of SIZES) {
    const svg  = Buffer.from(makeSVG(size));
    const dest = path.join(OUT_DIR, `${size}.png`);
    await sharp(svg).resize(size, size).png().toFile(dest);
    console.log(`Generated ${dest}`);
  }
  console.log('Icons generated successfully.');
}

main().catch((err) => {
  console.error('Icon generation failed:', err.message);
  process.exit(1);
});
