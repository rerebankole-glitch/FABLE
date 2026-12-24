// Greedy meshing must not change what the world LOOKS like: the merged mesh has to cover exactly
// the same surface area, with the same atlas cell and lighting per covered block, as the plain
// mesher. These checks compare the two meshers face-by-face over real generated terrain.
import { Generator } from '../src/game/world/Generator';
import { Region, meshChunk } from '../src/game/world/Mesher';
import { B, BLOCKS } from '../src/game/blocks/Blocks';
import { blockIndex, CHUNK_HEIGHT, CHUNK_SIZE } from '../src/game/core/types';
import { ATLAS_COLS, ATLAS_ROWS } from '../src/game/blocks/Tiles';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string): void => { if (c) pass++; else { fail++; console.error('FAIL: ' + m); } };

// A reused lighting region can see multiple sources improve the same voxel. The bounded queue
// must propagate the stronger result rather than dropping work after the initial source traversal.
const regionIndex = (x: number, y: number, z: number) => ((x + 16) * 48 + (z + 16)) * 128 + y;
const litRegion = new Region();
litRegion.blocks.fill(B.AIR);
litRegion.blocks[regionIndex(0, 64, 0)] = B.TORCH;
litRegion.blocks[regionIndex(10, 64, 0)] = B.LANTERN;
litRegion.computeLight();
ok(litRegion.blk[regionIndex(0, 64, 0)] === 14, 'block light preserves the torch source level');
ok(litRegion.blk[regionIndex(1, 64, 0)] === 13 && litRegion.blk[regionIndex(2, 64, 0)] === 12, 'block light attenuates one level per air voxel');
ok(litRegion.blk[regionIndex(7, 64, 0)] === 12, 'overlapping light uses the stronger lantern after a weaker source spreads');
const blockedRegion = new Region();
blockedRegion.blocks.fill(B.AIR);
for (let y = 0; y < 128; y++) for (let z = -16; z < 32; z++) blockedRegion.blocks[regionIndex(1, y, z)] = B.STONE;
blockedRegion.blocks[regionIndex(0, 64, 0)] = B.TORCH;
blockedRegion.computeLight();
ok(blockedRegion.blk[regionIndex(2, 64, 0)] === 0, 'opaque walls stop block light propagation');

// Transparent materials must not be baked into the opaque/depth-writing geometry buffer.
const passRegion = new Region();
passRegion.blocks.fill(B.AIR);
passRegion.blocks[regionIndex(0, 64, 0)] = B.GLASS;
passRegion.blocks[regionIndex(1, 64, 0)] = B.ICE;
passRegion.blocks[regionIndex(3, 64, 0)] = B.PACKED_ICE;
passRegion.blocks[regionIndex(5, 64, 0)] = B.BRITTLE_ICE;
passRegion.blocks[regionIndex(7, 64, 0)] = B.BLUE_ICE;
passRegion.blocks[regionIndex(2, 64, 0)] = B.OAK_LEAVES;
passRegion.blocks[regionIndex(4, 64, 0)] = B.FLOWER_RED;
passRegion.blocks[regionIndex(6, 64, 0)] = B.STONE;
passRegion.blocks[regionIndex(8, 64, 0)] = B.WATER;
passRegion.blocks[regionIndex(10, 64, 0)] = B.FROSTED_ICE;
passRegion.computeLight();
const passes = meshChunk(passRegion, 0, 0, true, true);
ok(passes.opaque.index.length > 0, 'opaque full cubes use their depth-writing pass');
ok(passes.cutout.index.length > 0, 'leaves and cross-plants use the alpha-tested cutout pass');
ok(passes.translucent.index.length > 0, 'glass and ice use the alpha-blended translucent pass');
ok(passes.water.index.length > 0, 'water retains its dedicated ripple/reflection pass');
const translucentAlphas = passes.translucent.alpha;
const alphaIsPresent = (id: number) => translucentAlphas.some((a) => Math.abs(a - BLOCKS[id].renderAlpha) < 1e-6);
ok(translucentAlphas.length === passes.translucent.pos.length / 3 &&
  [B.GLASS, B.ICE, B.PACKED_ICE, B.BRITTLE_ICE, B.BLUE_ICE, B.FROSTED_ICE].every(alphaIsPresent),
  'glass and every ice state carry per-block opacity in the translucent pass');
ok(passes.cutout.alpha.length === passes.cutout.pos.length / 3 && passes.cutout.alpha.every((a) => a === 1), 'cutout geometry remains fully opaque after alpha testing');

const gen = new Generator({ seed: 4242, structures: true, worldType: 'normal', dimension: 'overworld' } as never);
const cache = new Map<string, { data: Uint8Array; biomes: Uint8Array }>();
const src = { get(cx: number, cz: number) { const k = `${cx},${cz}`; let c = cache.get(k); if (!c) { const g = gen.generateChunk(cx, cz); c = { data: g.data, biomes: g.biomes }; cache.set(k, c); } return c; } };
const region = new Region();

/** Total area of every quad in a mesh (2 triangles = one quad of w*h blocks). */
function quadArea(buf: { pos: Float32Array; index: Uint32Array }): number {
  let area = 0;
  for (let i = 0; i < buf.index.length; i += 6) {
    const a = buf.index[i], b = buf.index[i + 1], c = buf.index[i + 2];
    const ax = buf.pos[a * 3], ay = buf.pos[a * 3 + 1], az = buf.pos[a * 3 + 2];
    const bx = buf.pos[b * 3], by = buf.pos[b * 3 + 1], bz = buf.pos[b * 3 + 2];
    const cx2 = buf.pos[c * 3], cy = buf.pos[c * 3 + 1], cz2 = buf.pos[c * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx2 - ax, vy = cy - ay, vz = cz2 - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    area += Math.hypot(nx, ny, nz); // = 2x triangle area = area of the quad half
  }
  return area;
}

function seamSource(centerId: number, eastId: number = B.AIR) {
  return {
    get(cx: number, cz: number) {
      const data = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
      if (cz === 0 && cx === 0) data[blockIndex(CHUNK_SIZE - 1, 64, 0)] = centerId;
      if (cz === 0 && cx === 1) data[blockIndex(0, 64, 0)] = eastId;
      return { data, biomes: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE) };
    },
  };
}
const isolatedEdge = new Region();
isolatedEdge.load(seamSource(B.STONE), 0, 0); isolatedEdge.computeLight();
const isolatedFaces = meshChunk(isolatedEdge, 0, 0, false, false).opaque.index.length / 6;
const joinedEdge = new Region();
joinedEdge.load(seamSource(B.STONE, B.STONE), 0, 0); joinedEdge.computeLight();
const joinedFaces = meshChunk(joinedEdge, 0, 0, false, false).opaque.index.length / 6;
ok(isolatedFaces === 6 && joinedFaces === 5, 'neighbor chunk culls only the shared opaque boundary face');
const boundaryLight = new Region();
boundaryLight.load(seamSource(B.TORCH), 0, 0); boundaryLight.computeLight();
ok(boundaryLight.blk[regionIndex(CHUNK_SIZE, 64, 0)] === 13, 'block light propagates across a loaded chunk boundary');
const roofedNeighbor = new Region();
roofedNeighbor.load({
  get(cx: number, cz: number) {
    const data = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
    if (cx === 1 && cz === 0) for (let y = 65; y < CHUNK_HEIGHT; y++) data[blockIndex(0, y, 0)] = B.STONE;
    return { data, biomes: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE) };
  },
}, 0, 0);
roofedNeighbor.computeLight();
ok(roofedNeighbor.sky[regionIndex(CHUNK_SIZE, 64, 0)] === 14, 'sky light enters a roofed neighboring chunk across the boundary');

for (const smooth of [true, false]) {
  let greedyArea = 0, plainArea = 0, greedyTris = 0, plainTris = 0;
  for (let cx = -2; cx <= 2; cx++) for (let cz = -2; cz <= 2; cz++) {
    region.load(src, cx, cz); region.computeLight();
    const g = meshChunk(region, cx, cz, smooth, true);
    region.load(src, cx, cz); region.computeLight();
    const p = meshChunk(region, cx, cz, smooth, false);
    greedyArea += quadArea(g.opaque); plainArea += quadArea(p.opaque);
    greedyTris += g.opaque.index.length / 3; plainTris += p.opaque.index.length / 3;
    // Non-opaque passes are not fed through the greedy opaque-face merger.
    ok(g.cutout.index.length === p.cutout.index.length, `cutout pass must be unchanged (smooth=${smooth})`);
    ok(g.translucent.index.length === p.translucent.index.length, `translucent pass must be unchanged (smooth=${smooth})`);
    ok(g.water.index.length === p.water.index.length, `water pass must be unchanged (smooth=${smooth})`);
  }
  const drop = 100 * (1 - greedyTris / plainTris);
  console.log(`  smooth=${String(smooth).padEnd(5)} ${plainTris} -> ${greedyTris} tris (${drop.toFixed(1)}% fewer), covered area ${greedyArea.toFixed(0)} vs ${plainArea.toFixed(0)}`);
  // the merged mesh must cover exactly the same surface: no holes, no double-covered faces
  ok(Math.abs(greedyArea - plainArea) < 0.5, `greedy must cover the same surface area (${greedyArea.toFixed(1)} vs ${plainArea.toFixed(1)})`);
  ok(greedyTris <= plainTris, 'greedy must never add triangles');
  if (!smooth) ok(drop > 25, `flat lighting should merge a lot, only got ${drop.toFixed(1)}%`);
}

// Every quad, including non-greedy foliage/partial blocks and water, must carry a single atlas cell.
// Absolute atlas UVs on non-greedy faces used to sample the neighbouring cell at the last texel.
region.load(src, 0, 0); region.computeLight();
const m = meshChunk(region, 0, 0, true, true);
function checkTileCells(label: string, buf: { pos: Float32Array; uv: Float32Array; tile: Float32Array }): void {
  let badTile = 0, badUv = 0;
  for (let i = 0; i < buf.tile.length; i += 4) {
    const u0 = buf.tile[i], v0 = buf.tile[i + 1], uw = buf.tile[i + 2], vh = buf.tile[i + 3];
    if (Math.abs(uw - 1 / ATLAS_COLS) > 1e-6 || Math.abs(vh - 1 / ATLAS_ROWS) > 1e-6 ||
      Math.abs(u0 * ATLAS_COLS - Math.round(u0 * ATLAS_COLS)) > 1e-5 ||
      Math.abs(v0 * ATLAS_ROWS - Math.round(v0 * ATLAS_ROWS)) > 1e-5) badTile++;
    if (!Number.isFinite(buf.uv[(i / 4) * 2]) || !Number.isFinite(buf.uv[(i / 4) * 2 + 1])) badUv++;
  }
  ok(badTile === 0, `${label}: ${badTile} vertices do not carry exactly one atlas tile`);
  ok(badUv === 0, `${label}: ${badUv} vertices have non-finite tile-local UVs`);
  ok(buf.tile.length / 4 === buf.pos.length / 3, `${label}: one atlas cell per vertex`);
}
checkTileCells('opaque mesh', m.opaque);
checkTileCells('cutout mesh', m.cutout);
checkTileCells('translucent mesh', m.translucent);
checkTileCells('water mesh', m.water);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
