// Generates the PWA / Apple icons without external dependencies.
// A small heart of cross stitches on linen. Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
mkdirSync(join(root, 'icons'), { recursive: true });

const LINEN = [244, 239, 230];
const THREAD = [194, 101, 74];
const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** content: fraction of the icon the heart spans; radius: corner radius fraction (0 = square). */
function render(size, { content, radius }) {
  const cols = HEART[0].length;
  const rows = HEART.length;
  const cell = (size * content) / cols;
  const ox = (size - cell * cols) / 2;
  const oy = (size - cell * rows) / 2 + cell * 0.25;
  const t = 0.11; // stroke half-width in cell units
  const SS = 4;
  const out = Buffer.alloc(size * size * 4);
  const r = radius * size;

  const inShape = (x, y) => {
    if (r <= 0) return true;
    const cx = Math.min(Math.max(x, r), size - r);
    const cy = Math.min(Math.max(y, r), size - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const inStitch = (x, y) => {
    const gx = (x - ox) / cell;
    const gy = (y - oy) / cell;
    const col = Math.floor(gx);
    const row = Math.floor(gy);
    if (row < 0 || row >= rows || col < 0 || col >= cols) return false;
    if (HEART[row][col] !== 'X') return false;
    const u = gx - col;
    const v = gy - row;
    const m = 0.12;
    if (u < m || u > 1 - m || v < m || v > 1 - m) return false;
    return Math.abs(u - v) / Math.SQRT2 < t || Math.abs(u + v - 1) / Math.SQRT2 < t;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0;
      let fg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          if (!inShape(px, py)) continue;
          bg++;
          if (inStitch(px, py)) fg++;
        }
      }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      const a = bg / n;
      const f = bg ? fg / bg : 0;
      for (let c = 0; c < 3; c++) out[i + c] = Math.round(LINEN[c] * (1 - f) + THREAD[c] * f);
      out[i + 3] = Math.round(a * 255);
    }
  }
  return png(size, out);
}

const files = [
  ['icons/icon-192.png', 192, { content: 0.66, radius: 0.2 }],
  ['icons/icon-512.png', 512, { content: 0.66, radius: 0.2 }],
  ['icons/maskable-512.png', 512, { content: 0.5, radius: 0 }],
  ['apple-touch-icon.png', 180, { content: 0.62, radius: 0 }],
];
for (const [name, size, opts] of files) {
  writeFileSync(join(root, name), render(size, opts));
  console.log('wrote', name);
}

// SVG favicon
const strokes = [];
HEART.forEach((line, row) =>
  [...line].forEach((ch, col) => {
    if (ch !== 'X') return;
    const x = 2 + col * 4;
    const y = 4 + row * 4;
    strokes.push(`M${x + 0.6} ${y + 0.6}l2.8 2.8M${x + 3.4} ${y + 0.6}l-2.8 2.8`);
  }),
);
writeFileSync(
  join(root, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="rgb(${LINEN})"/><path d="${strokes.join('')}" stroke="rgb(${THREAD})" stroke-width="1" stroke-linecap="round"/></svg>\n`,
);
console.log('wrote favicon.svg');
