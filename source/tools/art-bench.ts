// Focused verification: build a small synthetic scene from REAL blocks (grass, dirt, stone, leaves,
// planks, log, sand) using the real biome tints and the real mesher shade values, then render it with
// the real atlas. This is not a full world render — it is a controlled test bench where every input is
// known, so a walk over it can be judged and measured. It replaces the flaky world-raycast preview.
//
//   node tools/art-bench.mjs [out.png]
import { TILE_PX } from '../src/game/blocks/Tiles';
import { writeFileSync, mkdirSync } from 'node:fs';
const N = TILE_PX;
import { deflateSync } from 'node:zlib';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { BLOCKS } from '../src/game/blocks/Blocks';
import { TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';

const OUT = process.argv[2] ?? 'dist/preview/art-bench.png';

const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
function writePNG(path, rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  mkdirSync(path.slice(0, path.lastIndexOf('/')) || '.', { recursive: true });
  writeFileSync(path, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]));
}

const atlas = new TextureAtlas();
const tile = (name) => {
  const i = TILE_NAMES.indexOf(name);
  if (i < 0) throw new Error('no tile ' + name);
  return atlas.tiles[i];
};

// Real biome tints (Plains), exactly as Mesher passes them to the shader.
const GRASS_TINT = [0x91 / 255, 0xbd / 255, 0x59 / 255];
const FOLIAGE_TINT = [0x77 / 255, 0xab / 255, 0x2f / 255];

// Real mesher face shades (FACES[].shade in Mesher.ts)
const SHADE = { top: 1.0, bottom: 0.5, north: 0.8, south: 0.8, east: 0.6, west: 0.6 };

/**
 * Sample a tile, applying the atlas tint flag (alpha 128) exactly like the shader's `tint` multiply,
 * and the mesher's per-face shade. `light` is the resolved sky*block light after the light curves.
 */
function px(tname, u, v, tintRGB, shade, light) {
  const t = tile(tname);
  const x = Math.min(N - 1, Math.max(0, Math.floor(u * N)));
  const y = Math.min(N - 1, Math.max(0, Math.floor(v * N)));
  const i = (y * N + x) * 4;
  const a = t[i + 3];
  if (a < 128) return null; // cut-out: sky shows through
  const tr = t[i] / 255, tg = t[i + 1] / 255, tb = t[i + 2] / 255;
  const k = a === 128 ? 1 : 1; // both tinted and opaque are fully opaque for this bench
  void k;
  const tinted = a === 128;
  const r = tr * (tinted ? tintRGB[0] : 1) * shade * light;
  const g = tg * (tinted ? tintRGB[1] : 1) * shade * light;
  const b = tb * (tinted ? tintRGB[2] : 1) * shade * light;
  return [r, g, b];
}

const W = 960, H = 540;
const img = new Uint8Array(W * H * 4);
const SKY = [0.42, 0.62, 0.92];
const SKY_LOW = [0.62, 0.78, 0.95];

// A simple sheared isometric-ish camera: screen y maps to a world ground plane, with a fake horizon.
// Blocks are 48px. This is a *contact sheet of surfaces*, not a scene: it shows the top face and one
// side face of a grid of blocks, plus a strip of cut-out plants, so tile quality is judged directly.
const BS = 48; // block size on screen
const OX = 40, OY = 150;
const grid = [
  ['grass_top', 'grass_side', 'dirt', 'stone'],
  ['cobblestone', 'oak_planks', 'oak_log', 'oak_log_top'],
  ['oak_leaves', 'sand', 'gravel', 'stone_bricks'],
  ['coal_ore', 'iron_ore', 'gold_ore', 'water'],
];
const TINT_OF = {
  grass_top: GRASS_TINT, grass_side: GRASS_TINT, oak_leaves: FOLIAGE_TINT,
};

// background: sky gradient
for (let y = 0; y < H; y++) {
  const t = Math.max(0, Math.min(1, (y - 40) / (H - 40)));
  const r = SKY[0] * (1 - t) + SKY_LOW[0] * t;
  const g = SKY[1] * (1 - t) + SKY_LOW[1] * t;
  const b = SKY[2] * (1 - t) + SKY_LOW[2] * t;
  for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; img[o] = r * 255; img[o + 1] = g * 255; img[o + 2] = b * 255; img[o + 3] = 255; }
}

const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H || !c) return; const o = (y * W + x) * 4; img[o] = Math.min(255, c[0] * 255); img[o + 1] = Math.min(255, c[1] * 255); img[o + 2] = Math.min(255, c[2] * 255); img[o + 3] = 255; };

// draw each block as: top face (skewed quad) + front face
grid.forEach((row, ry) => {
  row.forEach((name, rx) => {
    const isTop = name.endsWith('_top') || name === 'grass_top';
    const top = name === 'grass_side' ? 'grass_top' : name;
    const side = name;
    const tint = TINT_OF[name] ?? [1, 1, 1];
    const bx = OX + rx * (BS * 1.34) + ry * (BS * 0.62);
    const by = OY + ry * (BS * 0.72);
    // front face
    for (let sy = 0; sy < BS; sy++) for (let sx = 0; sx < BS; sx++) {
      const u = sx / BS, v = sy / BS;
      put(bx + sx, by + sy, px(side, u, v, tint, SHADE.south, 0.95));
    }
    // top face (parallelogram, skewed right by half a block)
    const skew = BS * 0.5, depth = BS * 0.5;
    for (let sy = 0; sy < depth; sy++) for (let sx = 0; sx < BS; sx++) {
      const u = sx / BS, v = sy / depth;
      const px2 = Math.round(bx + sx + (depth - sy) * (skew / depth));
      const py2 = Math.round(by - sy + 0);
      put(px2, py2, px(top, u, v, tint, SHADE.top, 1.0));
    }
    // outline so the grid reads
    for (let sx = 0; sx <= BS; sx++) { put(bx + sx, by, [0, 0, 0]); put(bx + sx, by + BS, [0, 0, 0]); }
    for (let sy = 0; sy <= BS; sy++) { put(bx, by + sy, [0, 0, 0]); put(bx + BS, by + sy, [0, 0, 0]); }
  });
});

writePNG(OUT, img, W, H);

// ---- measurements so the bench is a test, not just a picture
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
console.log('wrote', OUT);
console.log('\ntile'.padEnd(16), 'meanLum', 'contrast', 'sat');
for (const name of ['grass_top', 'grass_side', 'dirt', 'stone', 'cobblestone', 'oak_planks', 'oak_leaves', 'sand']) {
  const tint = TINT_OF[name] ?? [1, 1, 1];
  const vals = []; const sats = [];
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const c = px(name === 'grass_top' ? 'grass_top' : name, (u + 0.5) / N, (v + 0.5) / N, tint, 1, 1);
    if (!c) continue;
    vals.push(lum(c));
    const mx = Math.max(...c), mn = Math.min(...c);
    sats.push(mx === 0 ? 0 : (mx - mn) / mx);
  }
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
  const sat = sats.reduce((a, b) => a + b, 0) / sats.length;
  console.log(name.padEnd(16), mean.toFixed(3).padStart(7), sd.toFixed(3).padStart(8), sat.toFixed(3).padStart(5));
}


// ---- magnified strip: each core tile at 8x so pixel structure is visible
{
  const K = 4, names = ['stone', 'dirt', 'grass_top', 'grass_side', 'oak_leaves', 'sand', 'oak_planks', 'cobblestone', 'oak_log', 'gravel'];
  const w = names.length * (N * K + 8) + 8, h = N * K + 40;
  const buf = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { buf[i * 4] = 24; buf[i * 4 + 1] = 26; buf[i * 4 + 2] = 32; buf[i * 4 + 3] = 255; }
  names.forEach((name, ni) => {
    const tint = TINT_OF[name] ?? [1, 1, 1];
    const ox2 = 8 + ni * (N * K + 8);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c0 = px(name, (x + 0.5) / N, (y + 0.5) / N, tint, 1, 1);
      for (let dy = 0; dy < K; dy++) for (let dx = 0; dx < K; dx++) {
        const o = ((y * K + dy) * w + ox2 + x * K + dx) * 4;
        if (!c0) { buf[o] = 40; buf[o + 1] = 60; buf[o + 2] = 90; continue; }
        buf[o] = Math.min(255, c0[0] * 255); buf[o + 1] = Math.min(255, c0[1] * 255); buf[o + 2] = Math.min(255, c0[2] * 255);
      }
    }
  });
  writePNG(OUT.replace('.png', '-strip.png'), buf, w, h);
  console.log('wrote', OUT.replace('.png', '-strip.png'));
}
