#!/usr/bin/env node
// 產生 App 圖示(public/icons/*.png):深色底 + 金色菱形,和畫面上的菱形元素一致。
// 只用 Node 內建的 zlib 寫 PNG,不需要額外套件。用法:node tools/make-icons.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

const BG = [12, 18, 26];
const BG2 = [26, 36, 49];
const GOLD = [201, 168, 92];
const GOLD_HI = [241, 220, 160];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** scale = 菱形大小(相對於圖示邊長的一半);maskable 要留安全區所以比較小 */
function draw(size, scale) {
  const px = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  const r = c * scale;
  const border = Math.max(1.5, size / 64);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - c, dy = y - c;
      const d = Math.abs(dx) + Math.abs(dy); // 菱形距離
      // 底色:中心偏亮的放射漸層
      let col = mix(BG2, BG, Math.min(1, Math.hypot(dx, dy) / (c * 1.2)));
      // 外框光暈
      const halo = Math.max(0, 1 - Math.abs(d - r) / (size / 10));
      col = mix(col, GOLD, halo * 0.18);
      if (d <= r) {
        // 菱形內部:左上亮、右下暗的金色漸層
        const t = (dx + dy + r) / (2 * r);
        col = mix(mix(GOLD_HI, GOLD, t), BG, 0.55);
        // 內側小菱形
        if (d <= r * 0.42) col = mix(GOLD_HI, GOLD, t);
        // 外框線
        if (r - d < border) col = GOLD_HI;
      }
      const i = (y * size + x) * 4;
      px[i] = col[0];
      px[i + 1] = col[1];
      px[i + 2] = col[2];
      px[i + 3] = 255;
    }
  }
  return png(size, px);
}

function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return c ^ 0xffffffff;
}

await mkdir(OUT, { recursive: true });
const icons = [
  ['icon-192.png', 192, 0.62],
  ['icon-512.png', 512, 0.62],
  ['icon-maskable-512.png', 512, 0.46],
  ['apple-touch-icon.png', 180, 0.56],
  ['favicon-32.png', 32, 0.8],
];
for (const [name, size, scale] of icons) await writeFile(join(OUT, name), draw(size, scale));
console.log(`已產生 ${icons.length} 個圖示 → public/icons/`);
