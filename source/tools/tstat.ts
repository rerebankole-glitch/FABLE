/**
 * Measures generated tiles against a REAL Minecraft stone crop.
 *
 * Two bugs in the first version of this measurement, both worth recording:
 *  - it read `atlas.tiles[i]` as RGBA bytes laid out per pixel; the tile buffer is fine, but the
 *    "luminance" it computed used `tile[i*4]` on the SAME 256-pixel buffer as if every pixel were a
 *    step of 4 bytes. That part was right. The real problem was the claim attached to it.
 *  - the "neighbour delta" it reported (0.077) was read as "pixels differ a lot". But a tile with
 *    only 15 distinct RGB tuples cannot have high per-pixel deltas: it is heavily quantised. The
 *    two numbers contradicted each other and only the tone COUNT was trustworthy.
 *
 * Reference (real Minecraft stone crop, 16x16): mean 0.40, std 0.103, 53 distinct tones.
 */
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';
const a = new TextureAtlas();
const N = TILE_PX; // was hardcoded 16; tiles are 32px, so a 16px stride aliased into a fake sawtooth
for (const name of ['stone', 'cobblestone', 'dirt', 'grass_top', 'oak_planks', 'deep_stone']) {
  const tile = a.tiles[TILE_NAMES.indexOf(name as never)];
  const lum: number[] = [];
  const rgb = new Set<string>();
  for (let i = 0; i < N * N; i++) {
    lum.push((tile[i * 4] * 0.299 + tile[i * 4 + 1] * 0.587 + tile[i * 4 + 2] * 0.114) / 255);
    rgb.add(`${tile[i * 4]},${tile[i * 4 + 1]},${tile[i * 4 + 2]}`);
  }
  const mean = lum.reduce((s, v) => s + v, 0) / lum.length;
  const std = Math.sqrt(lum.reduce((s, v) => s + (v - mean) ** 2, 0) / lum.length);
  const tones = new Set(lum.map((v) => Math.round(v * 255))).size;
  let nd = 0, n = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N - 1; x++) { nd += Math.abs(lum[y * N + x] - lum[y * N + x + 1]); n++; }
  console.log(`${name.padEnd(12)} mean ${mean.toFixed(3)}  std ${std.toFixed(3)}  tones ${String(tones).padStart(3)}  colours ${String(rgb.size).padStart(3)}  ndelta ${(nd / n).toFixed(3)}`);
}
console.log('--- vanilla stone: mean 0.40  std 0.103  tones 53');
