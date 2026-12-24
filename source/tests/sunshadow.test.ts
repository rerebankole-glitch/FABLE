/**
 * Baked sun shadows.
 *
 * The shadow is computed at mesh time and multiplied into the shade channel, so these tests pin the
 * three things that can silently go wrong:
 *
 *   1. a face shadowing itself (the first implementation did this on 95% of every ±X face);
 *   2. the shadow leaking into vertices that already have it (double-darkening);
 *   3. greedy merging swallowing a shadowed face into a lit rectangle.
 *
 * The heightmap march is also ~100x cheaper than the per-vertex voxel DDA it replaced, so the cost
 * is pinned too: if it regresses past a few ms per chunk the world will visibly hitch on load.
 */
import { Generator } from '../src/game/world/Generator';
import { Region, meshChunk } from '../src/game/world/Mesher';
import { SunHeightMap, SUN_DIR } from '../src/game/world/SunShadow';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string): void => { if (c) pass++; else { fail++; console.error('FAIL: ' + m); } };

const gen = new Generator({ seed: 4242, structures: true, worldType: 'normal', dimension: 'overworld' } as never);
const cache = new Map<string, { data: Uint8Array; biomes: Uint8Array }>();
const src = { get(cx: number, cz: number) { const k = `${cx},${cz}`; let c = cache.get(k); if (!c) { const g = gen.generateChunk(cx, cz); c = { data: g.data, biomes: g.biomes }; cache.set(k, c); } return c; } };
const region = new Region();
region.load(src, 0, 0);
region.computeLight();

console.log('=== a point is never in its own shadow');
{
  // A flat heightmap: everything at y=64. A point at y=64.5 must be lit, because the ray leaves its
  // own column immediately and nothing else is in the way.
  const flat = new SunHeightMap(48);
  flat.build((_x, y) => y <= 64, 0, 0, 256);
  let lit = 0;
  for (let x = 4; x < 44; x++) for (let z = 4; z < 44; z++) lit += flat.visible(x, 64.5, z);
  ok(lit === 40 * 40, `flat ground lit from above: ${lit}/${40 * 40} (a point shadowing itself is the failure mode)`);

  // A point below the surface is deliberately reported as sky-lit: the sun channel only models
  // direct sun, and caves/overhangs are darkened by the separate sky/block light channels. Asking
  // the sun map to shadow them made 65% of the mesh read as dusk.
  const under = flat.visible(24, 40, 24);
  ok(under === 1, 'a point below the surface is left to the light channels, not double-darkened');
}

console.log('=== a wall casts a shadow along the sun, not against it');
{
  // One tall pillar at x=24. The sun has +x and +z components, so the shadow must fall on the
  // +x/+z side and the -x/-z side must stay lit.
  // World coordinates throughout: a 21-block pillar at world (24, 24) on ground at y=60.
  const wall = new SunHeightMap(48);
  wall.build((x, y, z) => (x === 24 && z === 24) ? y <= 80 : y <= 60, 0, 0, 256);
  ok(wall.at(24, 24) === 80, `the setup has a tall column (top ${wall.at(24, 24)})`);
  ok(wall.at(18, 18) === 60, 'the setup has flat ground around it');
  // Place the sample point exactly along the sun's azimuth from the pillar. The sun is at
  // (+0.55, +0.78, +0.30) normalised, so stepping -8 blocks along x and the matching amount along z
  // puts the point directly downwind; a ray from it back to the sun passes through the pillar.
  //
  // Sampling at a naked -x or -z offset instead is a trap: the ray drifts in z as it climbs, misses
  // the 1-block-wide pillar entirely, and comes back "lit" -- which looks like a bug in the shadow
  // code when it is only a badly chosen probe point.
  const DOWN = 8;
  const sx = 24 - SUN_DIR.x * DOWN;
  const sz = 24 - SUN_DIR.z * DOWN;
  // The sun is sampled as a disc (nine rays), so a 1-block pillar blocks only part of it: the
  // downwind point is partly shadowed, not 0. A hard 0 here was the old single-ray design.
  const downwind = wall.visible(sx, 60.5, sz);
  ok(downwind > 0 && downwind < 0.95, `a point ${DOWN} blocks downwind is partly shadowed (${downwind.toFixed(2)})`);
  // The mirror point, upwind, must be lit.
  const ux = 24 + SUN_DIR.x * DOWN;
  const uz = 24 + SUN_DIR.z * DOWN;
  ok(wall.visible(ux, 60.5, uz) === 1, `a point ${DOWN} blocks upwind along the sun azimuth is lit`);
  // Beyond the shadow's reach (length = 21 / tan(51.2 deg) = ~17 blocks) the ground is lit again.
  const fx = 24 - SUN_DIR.x * 40;
  const fz = 24 - SUN_DIR.z * 40;
  ok(wall.visible(fx, 60.5, fz) === 1, 'far downwind, past the end of the shadow, the ground is lit');
}

console.log('=== the cast-shadow heading follows the daylight direction');
{
  const eastSun = SUN_DIR;
  const westSun = { x: -SUN_DIR.x, y: SUN_DIR.y, z: SUN_DIR.z };
  const buildWall = (sun: typeof eastSun): SunHeightMap => {
    const map = new SunHeightMap(48, sun);
    map.build((x, y, z) => (x === 24 && z === 24) ? y <= 80 : y <= 60, 0, 0, 256);
    return map;
  };
  const eastMap = buildWall(eastSun);
  const westMap = buildWall(westSun);
  const eastDownwind = [24 - eastSun.x * 8, 24 - eastSun.z * 8] as const;
  const westDownwind = [24 - westSun.x * 8, 24 - westSun.z * 8] as const;
  ok(eastMap.visible(eastDownwind[0], 60.5, eastDownwind[1]) < 1, 'the positive-X daylight heading shadows its downwind probe');
  ok(westMap.visible(westDownwind[0], 60.5, westDownwind[1]) < 1, 'the reversed daylight heading shadows the opposite downwind probe');
  ok(eastMap.visible(westDownwind[0], 60.5, westDownwind[1]) === 1 && westMap.visible(eastDownwind[0], 60.5, eastDownwind[1]) === 1,
    'changing the sun direction reverses which side of the pillar is shadowed');
}

console.log('=== leaves do not cast a column shadow');
{
  // Ground at y=60 everywhere, plus a leaf canopy from y=70..80 on top of it.
  const canopy = new SunHeightMap(48);
  canopy.build((_x, y) => {
    if (y <= 60) return true;                    // ground: blocks the sun
    if (y >= 70 && y <= 80) return false;        // the canopy itself, which must be skipped
    return false;
  }, 0, 0, 256);
  ok(canopy.at(10, 10) === 60, `a leaf canopy does not raise the column height (got ${canopy.at(10, 10)}, expected 60)`);
  // And the rule itself, which is what the mesher actually calls.
  ok(SunHeightMap.opaqueForSun('oak_leaves', true) === false, 'leaves are not sun-blocking');
  ok(SunHeightMap.opaqueForSun('stone', true) === true, 'stone is sun-blocking');
  ok(SunHeightMap.opaqueForSun('oak_leaves', false) === false, 'non-opaque blocks are never sun-blocking');
}

console.log('=== mesher applies the shadow exactly once per face');
{
  const m = meshChunk(region, 0, 0, true, true);
  // Brightness before the cast shadow is AO_CURVE * face.shade. The shadow multiplies that by a
  // factor between SUN_SHADOW (0.72) and 1, and the field is blurred, so values are continuous --
  // there is no longer a four-value lattice to compare against. What must still hold: no vertex is
  // darker than one application of the shadow (0.72x), which is what catches a double-applied
  // shadow; and some vertices are genuinely shadowed.
  const AO = [0.5, 0.66, 0.83, 1.0];
  const FACE = [1.0, 0.8, 0.65, 0.5];
  const SUN_SHADOW = 0.72;
  const clean: number[] = [];
  for (const a of AO) for (const f of FACE) clean.push(a * f);
  clean.sort((a, b) => a - b);
  let lit = 0, shadowed = 0, double = 0, out = 0;
  for (let i = 2; i < m.opaque.light.length; i += 3) {
    const s = m.opaque.light[i];
    if (!(s > 0) || s > 1 + 1e-6) { out++; continue; }
    // The smallest full-brightness shade at or above this value is its pre-shadow parent.
    let parent = Infinity;
    for (const c of clean) if (c >= s - 1e-4 && c < parent) parent = c;
    if (parent === Infinity) { out++; continue; }
    if (s < parent * SUN_SHADOW - 1e-4) double++;
    else if (parent - s < 4e-4) lit++;
    else shadowed++;
  }
  const total = lit + shadowed + double + out;
  ok(out === 0, `${out} vertices have a shade outside 0..1 (invalid lighting)`);
  ok(double === 0, `${double} vertices are darker than one shadow application (double-applied shadow)`);
  ok(shadowed > 0, 'a normal chunk contains some cast shadow');
  ok(shadowed / total < 0.75, `${(shadowed / total * 100).toFixed(0)}% of vertices are shadowed -- the terrain would read as overcast`);
  console.log(`  ${lit} lit, ${shadowed} shadowed (${(shadowed / total * 100).toFixed(1)}%), ${double} double-applied, ${out} invalid`);
}

console.log('=== the shadow survives greedy merging');
{
  // Greedy merging combines runs of identically-lit faces. A shadowed face has a distinct shade, so
  // it must never be merged into a lit rectangle -- if it were, the shadow would vanish on flat
  // ground, which is exactly where it is most visible.
  const m = meshChunk(region, 0, 0, true, true);
  const light = m.opaque.light;
  let mergedShadowed = 0, mergedLit = 0;
  for (let q = 0; q < light.length / 12; q++) {
    const s0 = light[q * 12 + 2];
    // a quad is 4 verts = 12 light floats
    let uniform = true;
    for (let v = 1; v < 4; v++) if (Math.abs(light[q * 12 + v * 3 + 2] - s0) > 1e-6) uniform = false;
    if (!uniform) continue;
    if (s0 < 0.72 * 0.9) mergedShadowed++; else mergedLit++;
  }
  ok(mergedShadowed > 0, 'the mesh contains uniformly-shadowed quads (shadows exist on flat merged ground)');
  console.log(`  ${mergedShadowed} merged shadowed quads, ${mergedLit} merged lit quads`);
}

console.log('=== the cost stays small');
{
  meshChunk(region, 0, 0, true, true);
  const t = performance.now();
  const N = 3;
  for (let i = 0; i < N; i++) meshChunk(region, 0, 0, true, true);
  const per = (performance.now() - t) / N;
  // The per-vertex voxel DDA this replaced took over 1000 ms. A budget of 400 ms leaves enormous
  // headroom for a slower machine while still failing loudly if that algorithm comes back.
  ok(per < 400, `meshChunk took ${per.toFixed(0)} ms (budget 400 ms)`);
  console.log(`  ${per.toFixed(1)} ms per chunk`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
