// Renders the procedural painters to a magnified strip so they can be judged by eye,
// next to the measured statistics, before any of it reaches the game.
//
//   npx esbuild tools/painter-bench.ts --bundle --platform=node --format=esm \
//     --outfile=dist/pb.mjs --log-level=error --external:@napi-rs/canvas
//   node dist/pb.mjs out.png

import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { TILE_PX } from '../src/game/blocks/Tiles';
import { writeFileSync } from 'node:fs';
import { PAINTERS, type Tile } from '../src/game/blocks/painters';

const N = TILE_PX;

function render(name: string): Tile {
  const buf = new Uint8Array(N * N * 4);
  const p = PAINTERS[name];
  if (!p) return buf;
  // the painters take a ctx; build the same shape the engine uses
  const c = (globalThis as unknown as { __mk?: unknown }).__mk;
  void c;
  return paint(name, buf);
}

// import the ctx factory through the module's own surface
import { paintTile } from '../src/game/blocks/painters';
function paint(name: string, buf: Uint8Array): Tile {
  paintTile(name, buf);
  return buf;
}

const ORDER = [
  'stone', 'deep_stone', 'cobblestone', 'mossy_cobblestone', 'stone_bricks', 'bricks', 'terracotta', 'bedrock',
  'dirt', 'grass_top', 'grass_side', 'sand', 'red_sand', 'gravel', 'clay', 'mud',
  'oak_log', 'oak_planks', 'oak_leaves', 'birch_log', 'birch_planks', 'spruce_log', 'spruce_planks', 'dark_planks',
  'coal_ore', 'iron_ore', 'gold_ore', 'copper_ore', 'crystal_ore', 'ember_ore', 'water', 'lava',
];

// tinted previews: grass and leaves are greyscale by design and get multiplied by the biome colour
const TINTS: Record<string, [number, number, number]> = {
  grass_top: [0x91, 0xbd, 0x59],
  grass_side: [0x91, 0xbd, 0x59],
  oak_leaves: [0x77, 0xab, 0x2f],
  birch_leaves: [0x80, 0xa7, 0x55],
  spruce_leaves: [0x61, 0x99, 0x33],
  dark_leaves: [0x50, 0x7a, 0x28],
};

const names = ORDER.filter((n) => PAINTERS[n]);
const COLS = 8, ROWS = Math.ceil(names.length / COLS), S = 3, GAP = 2;

function lum(r: number, g: number, b: number) { return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }

function stats(t: Tile) {
  const L: number[] = [];
  const tones = new Set<string>();
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < t.length; i += 4) {
    if (!t[i + 3]) continue;
    const ti = TINTS[currentName];
    let R = t[i], G = t[i + 1], B = t[i + 2];
    if (ti) { R = (R * ti[0]) >> 8; G = (G * ti[1]) >> 8; B = (B * ti[2]) >> 8; }
    L.push(lum(R, G, B));
    tones.add(`${R >> 3},${G >> 3},${B >> 3}`);
    r += R; g += G; b += B; n++;
  }
  const mean = L.reduce((a, v) => a + v, 0) / (L.length || 1);
  const sd = Math.sqrt(L.reduce((a, v) => a + (v - mean) ** 2, 0) / (L.length || 1));
  return { mean, contrast: Math.max(...L) - Math.min(...L), sd, tones: tones.size, rgb: [r, g, b].map((v) => (n ? Math.round(v / n) : 0)) };
}

let currentName = '';
const canvas: Canvas = createCanvas(COLS * (N * S + GAP) + GAP, ROWS * (N * S + GAP) + GAP);
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#2b3a3f';
ctx.fillRect(0, 0, canvas.width, canvas.height);

const table: string[] = [];
console.log(`${'tile'.padEnd(18)} mean  contrast  std    tones  avg rgb`);
for (let i = 0; i < names.length; i++) {
  const n = names[i];
  currentName = n;
  const t = render(n);
  const st = stats(t);
  table.push(`${n.padEnd(18)} ${st.mean.toFixed(2)}  ${st.contrast.toFixed(2)}      ${st.sd.toFixed(3)}  ${String(st.tones).padStart(3)}   rgb(${st.rgb})`);
  const cx = (i % COLS) * (N * S + GAP) + GAP, cy = Math.floor(i / COLS) * (N * S + GAP) + GAP;
  const ti = TINTS[n];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4;
      if (!t[k + 3]) continue;
      let R = t[k], G = t[k + 1], B = t[k + 2];
      if (ti) { R = (R * ti[0]) >> 8; G = (G * ti[1]) >> 8; B = (B * ti[2]) >> 8; }
      ctx.fillStyle = `rgb(${R},${G},${B})`;
      ctx.fillRect(cx + x * S, cy + y * S, S, S);
    }
  }
}
table.forEach((l) => console.log(l));
const out = process.argv[2] ?? 'painter-bench.png';
writeFileSync(out, canvas.toBuffer('image/png'));
console.log('\nwrote', out);
