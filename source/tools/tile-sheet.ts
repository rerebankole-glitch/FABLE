/**
 * Dumps generated tiles to a PNG contact sheet, magnified, so tiles can be judged by eye instead of
 * only by statistics. Statistics said stone was "fine"; the render said otherwise.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';
const crcT = (() => { const t: number[] = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const ck = (type: string, d: Uint8Array) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(d)]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
const N = TILE_PX, SCALE = 4, COLS = 8;
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['stone', 'cobblestone', 'dirt', 'grass_top', 'grass_side', 'oak_planks', 'sand', 'gravel', 'deep_stone', 'stone_bricks', 'bricks', 'glass', 'oak_leaves', 'snow', 'packed_ice', 'clay'];
const atlas = new TextureAtlas();
const cell = N * SCALE + 4;
const rows = Math.ceil(names.length / COLS);
const W = COLS * cell, H = rows * cell;
const img = new Uint8Array(W * H * 4).fill(20);
names.forEach((nm, i) => {
  const t = TILE_NAMES.indexOf(nm as never);
  if (t < 0) { console.log('no tile', nm); return; }
  const src = atlas.tiles[t];
  const ox = (i % COLS) * cell + 2, oy = Math.floor(i / COLS) * cell + 2;
  for (let y = 0; y < N * SCALE; y++) for (let x = 0; x < N * SCALE; x++) {
    const sx = Math.floor(x / SCALE), sy = Math.floor(y / SCALE);
    const s = (sy * N + sx) * 4, d = ((oy + y) * W + ox + x) * 4;
    const a = src[s + 3] / 255;
    img[d] = src[s] * a + 20 * (1 - a); img[d + 1] = src[s + 1] * a + 20 * (1 - a); img[d + 2] = src[s + 2] * a + 20 * (1 - a); img[d + 3] = 255;
  }
});
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) { Buffer.from(img.buffer, y * W * 4, W * 4).copy(raw, y * (W * 4 + 1) + 1); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
mkdirSync('dist/preview', { recursive: true });
writeFileSync(process.env.OUT ?? 'dist/preview/tiles.png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ck('IHDR', ihdr), ck('IDAT', deflateSync(raw)), ck('IEND', new Uint8Array(0))]));
console.log('wrote', process.env.OUT ?? 'dist/preview/tiles.png', `${W}x${H}`);
