/**
 * Ravine geometry.
 *
 * Ravines used to be measured as fine because the measurement compared a column's carved surface
 * against `heights[]`, which is written AFTER carving -- so the two numbers were the same number
 * and every depth read as zero. Measured properly, against the surrounding terrain, the old carver
 * produced cross-sections about 2 blocks wide with a 9-block median drop: a crack in the ground,
 * not a canyon, and certainly not something a player could walk down.
 *
 * These assertions are the shape a ravine should have: wide enough to walk, deep enough to be a
 * landmark, and rare enough that the surface is not shredded.
 */
import { Generator } from '../src/game/world/Generator';
import { B } from '../src/game/blocks/Blocks';
import { SEA_LEVEL } from '../src/game/core/types';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };

const S = 16, H = 128, R = 32, W = R * S; // 512x512 blocks
const gen = new Generator({ seed: 1337 } as never);
const top = new Int16Array(W * W).fill(-1);
for (let cx = 0; cx < R; cx++) for (let cz = 0; cz < R; cz++) {
  const r = gen.generateChunk(cx, cz);
  for (let lx = 0; lx < S; lx++) for (let lz = 0; lz < S; lz++) {
    const base = (lx * S + lz) * H;
    let t = -1;
    for (let y = H - 1; y >= 0; y--) if (r.data[base + y] !== B.AIR) { t = y; break; }
    top[(cz * S + lz) * W + (cx * S + lx)] = t;
  }
}
const g = gen as unknown as { ravine: { fbm2(x: number, z: number, o: number): number }; mush: { fbm2(x: number, z: number, o: number): number } };

const widths: number[] = [], depths: number[] = [];
let candidates = 0;
for (let z = 20; z < W - 20; z++) for (let x = 20; x < W - 20; x++) {
  const rf = Math.abs(g.ravine.fbm2(x / 210, z / 210, 2));
  const gate = g.mush.fbm2(x / 340 + 900, z / 340 + 900, 1);
  if (rf >= 0.12 || gate <= 0.55) continue;
  candidates++;
  const t = top[z * W + x];
  const sideMax = (dir: number) => { let m = -1; for (let d = 6; d <= 20; d++) { const v = top[z * W + x + dir * d]; if (v > m) m = v; } return m; };
  const ridge = Math.min(sideMax(-1), sideMax(1));
  if (ridge - t < 5) continue;
  let a = x; while (a > 1 && top[z * W + a - 1] <= t + 4) a--;
  let b = x; while (b < W - 2 && top[z * W + b + 1] <= t + 4) b++;
  if (a <= 2 || b >= W - 3) continue;
  widths.push(b - a + 1); depths.push(ridge - t);
}
widths.sort((a, b) => a - b); depths.sort((a, b) => a - b);
const q = (arr: number[], p: number) => arr.length ? arr[Math.floor(p * (arr.length - 1))] : 0;
const medW = q(widths, 0.5), medD = q(depths, 0.5);
const cover = candidates / ((W - 40) * (W - 40)) * 100;
console.log(`ravine cross-sections: ${widths.length}   width median ${medW}   depth median ${medD}   coverage ${cover.toFixed(2)}%`);

ok(widths.length > 100, `only ${widths.length} ravines in a 512x512 area — the carver is not running`);
ok(medW >= 6, `median ravine width is ${medW} blocks — that is a slot, not a canyon`);
ok(medD >= 20, `median ravine depth is ${medD} blocks — too shallow to be a landmark`);
ok(cover < 8, `ravines cover ${cover.toFixed(2)}% of the surface — too common, the world is shredded`);
ok(widths[widths.length - 1] <= 64, `a ravine ${widths[widths.length - 1]} blocks wide is a chasm, not a canyon`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
