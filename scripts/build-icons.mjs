// アプリアイコン: 地の上に 4×4 の盤とピース。  node --experimental-strip-types scripts/build-icons.mjs
import { createRequire } from 'node:module';
import { colorOf, pieceSvg } from '../src/ui/art.ts';
const sharp = createRequire(import.meta.url)('sharp');

const HERO = [
  { cells: [[0, 0], [0, 1], [1, 0]], at: [0, 0], type: 0 },
  { cells: [[0, 0], [0, 1], [1, 0], [1, 1]], at: [0, 2], type: 3 },
  { cells: [[0, 0], [1, 0], [2, 0]], at: [1, 1], type: 1 },
  { cells: [[0, 0], [1, 0]], at: [2, 0], type: 2 },
  { cells: [[0, 0], [1, 0]], at: [2, 2], type: 2 },
];
const HOLES = [[2, 3], [3, 3]];
const svg = (size) => {
  let bg = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const hole = HOLES.some(([a, b]) => a === r && b === c);
    bg += `<rect x="${c + 0.04}" y="${r + 0.04}" width="0.92" height="0.92" rx="0.16" fill="${hole ? '#8d7b72' : (r + c) & 1 ? '#f6efe7' : '#fffdf9'}"/>`;
  }
  const ps = HERO.map((h) => `<g transform="translate(${h.at[1]} ${h.at[0]})">${pieceSvg(h.cells, colorOf(h.type)).replace(/^<svg[^>]*>/, '<g>').replace(/<\/svg>$/, '</g>')}</g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f6f5ef"/>` +
    `<g transform="translate(12 12) scale(19)"><rect x="-0.2" y="-0.2" width="4.4" height="4.4" rx="0.34" fill="#b9a79b"/>${bg}${ps}</g></svg>`;
};
for (const [size, name] of [[192, 'icon-192.png'], [512, 'icon-512.png'], [180, 'apple-touch-icon.png'], [64, 'favicon.png']]) {
  await sharp(Buffer.from(svg(size))).png({ compressionLevel: 9 }).toFile(`public/${name}`);
}
console.log('icons done');
