// Software voxel renderer: renders the REAL FABLE world (real Generator, real texture atlas,
// real lighting rules) to a PNG with no GPU and no browser. This exists so the art can be judged
// and iterated on in this environment, and so the screenshots on the website can be replaced with
// images of the actual game instead of borrowed ones.
//
//   npx esbuild tools/render-world.ts --bundle --platform=node --format=esm --outfile=dist/rw.mjs
//   node dist/rw.mjs [out.png] [seed] [camera preset]
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { Generator } from '../src/game/world/Generator';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { ATLAS_COLS, TILE_PX } from '../src/game/blocks/Tiles';
const N = TILE_PX;
import { BLOCKS } from '../src/game/blocks/Blocks';
import { blockIndex, CHUNK_SIZE } from '../src/game/core/types';

const S = CHUNK_SIZE;
const OUT = process.argv[2] ?? 'dist/preview/world.png';
const SEED = Number(process.argv[3] ?? 1337);
const PRESET = process.argv[4] ?? 'day';
/** SHADOWS=0 reproduces the pre-shadow renderer, so before/after can be compared like for like. */
const SHADOWS = process.argv[5] !== 'noshadow';
const W = Number(process.env.RW_W ?? 1280);
const H = Number(process.env.RW_H ?? 720);

// ---------------------------------------------------------------- PNG out
const crcT = (() => { const t: number[] = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Uint8Array) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function writePNG(path: string, rgba: Uint8Array, w: number, h: number) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  mkdirSync(path.slice(0, path.lastIndexOf('/')) || '.', { recursive: true });
  writeFileSync(path, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]));
}

// ---------------------------------------------------------------- world
console.log('generating world, seed', SEED);
const gen = new Generator({ seed: SEED, structures: true, worldType: 'normal', dimension: 'overworld' });
const R = 6; // chunks each way
const chunks = new Map<string, ReturnType<Generator['generateChunk']>>();
const kk = (cx: number, cz: number) => cx + ',' + cz;
for (let cx = -R; cx <= R; cx++) for (let cz = -R; cz <= R; cz++) chunks.set(kk(cx, cz), gen.generateChunk(cx, cz));

function getBlock(x: number, y: number, z: number): number {
  if (y < 0 || y >= 128) return 0;
  const cx = Math.floor(x / S), cz = Math.floor(z / S);
  const c = chunks.get(kk(cx, cz));
  if (!c) return 0;
  return c.data[blockIndex(x, y, z)];
}

// ---------------------------------------------------------------- atlas sampling
const atlas = new TextureAtlas();
const tilePx = (tile: number): Uint8ClampedArray => atlas.tiles[tile];
/**
 * Sample a tile with the same NEAREST filtering the GPU uses, wrapping per block.
 *
 * This used to hardcode 16 for both the coordinate scale and the row stride while tiles are
 * TILE_PX (32) wide. The result was that every rendered surface showed only the top-left 16x16
 * QUARTER of its tile, then repeated it -- which made every material look coarser and blockier
 * than the real texture, and made the preview useless for judging art. `N` is the tile size.
 */
function sample(tile: number, u: number, v: number): [number, number, number, number] {
  const d = tilePx(tile);
  const tx = Math.min(N - 1, Math.max(0, Math.floor(u * N)));
  const ty = Math.min(N - 1, Math.max(0, Math.floor(v * N)));
  const i = (ty * N + tx) * 4;
  return [d[i], d[i + 1], d[i + 2], d[i + 3]];
}
// Real per-biome tints, straight from the biome table the mesher uses.
import { BIOMES } from '../src/game/world/Biomes';
import { SUN_DIR } from '../src/game/world/SunShadow';
function tintAt(x: number, z: number): { grass: [number, number, number]; foliage: [number, number, number] } {
  const cx = Math.floor(x / S), cz = Math.floor(z / S);
  const c = chunks.get(kk(cx, cz));
  const bi = c ? c.biomes[((x & 15) * S + (z & 15))] : 3;
  const bm = BIOMES[bi] ?? BIOMES[3];
  return { grass: bm.grass as [number, number, number], foliage: bm.foliage as [number, number, number] };
}

// ---------------------------------------------------------------- camera
interface Cam { pos: [number, number, number]; yaw: number; pitch: number; fov: number }
const PRESETS: Record<string, Cam> = {
  // eye-level in a clearing, looking at the horizon
  day: { pos: [8, 0, 8], yaw: 0.6, pitch: -0.12, fov: 75 },
  // high vantage point looking down over terrain (the "overworld vista" shot)
  vista: { pos: [8, 0, 8], yaw: 2.2, pitch: -0.32, fov: 82 },
  // low, close to the ground among the grass
  ground: { pos: [8, 0, 8], yaw: 4.0, pitch: 0.02, fov: 78 },
};
const cam = { ...PRESETS[PRESET] ?? PRESETS.day };
const COL = (PRESET === 'vista' ? 34 : 24);

// find a standable surface: highest solid block near the camera origin, then lift for the preset
// Choose a camera spot on dry, open land with clear sky above and terrain in front of it.
let surf = 0;
// RW_X/RW_Z pin the camera to a fixed column (for matched before/after shots); RW_YAW,
// RW_PITCH, RW_FOV and RW_LIFT override the preset's framing.
const RW_X = process.env.RW_X ? Number(process.env.RW_X) : NaN;
if (Number.isFinite(RW_X)) {
  const gx = RW_X, gz = Number(process.env.RW_Z ?? 0);
  let top = 62;
  for (let y = 127; y > 0; y--) { const b = getBlock(gx, y, gz); if (b && BLOCKS[b]?.solid && !BLOCKS[b]?.liquid && !BLOCKS[b]?.leaves && !/log/.test(BLOCKS[b]?.name ?? '')) { top = y; break; } }
  cam.pos[0] = gx; cam.pos[2] = gz; surf = top;
  if (process.env.RW_YAW) cam.yaw = Number(process.env.RW_YAW);
  if (process.env.RW_PITCH) cam.pitch = Number(process.env.RW_PITCH);
  if (process.env.RW_FOV) cam.fov = Number(process.env.RW_FOV);
} else {
  let best = { x: 8, z: 8, y: 62, score: -1 };
  for (let gx = -40; gx <= 40; gx += 2) for (let gz = -40; gz <= 40; gz += 2) {
    // topmost solid block first, then reject the spot if there is water anywhere above it
    let top = -1;
    for (let y = 127; y > 0; y--) { const b = getBlock(gx, y, gz); if (b && BLOCKS[b]?.solid && !BLOCKS[b]?.liquid && !BLOCKS[b]?.leaves) { top = y; break; } }
    if (top < 0) continue;
    let watery = false;
    for (let y = top + 1; y <= top + 4; y++) { const b = getBlock(gx, y, gz); if (b && BLOCKS[b]?.liquid) { watery = true; break; } }
    if (watery) continue;
    // sky must be clear 8 blocks up
    let clear = true;
    for (let y = top + 1; y <= top + 8; y++) if (getBlock(gx, y, gz)) { clear = false; break; }
    if (!clear) continue;
    // reject an isolated pit (surface blasted down to stone): all four neighbours must be close
    let sunken = false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let nh = 0;
      for (let y = 127; y > 0; y--) { const b = getBlock(gx + dx, y, gz + dz); if (b && BLOCKS[b]?.solid) { nh = y; break; } }
      if (Math.abs(nh - top) > 6) { sunken = true; break; }
    }
    if (sunken) continue;
    // prefer land near sea level with height variety nearby (looks like terrain, not a flat plain)
    let variety = 0;
    for (let d = 4; d <= 20; d += 4) { const h = (() => { for (let y = 127; y > 0; y--) { const b = getBlock(gx + d, y, gz); if (b && BLOCKS[b]?.solid) return y; } return 0; })(); variety += Math.abs(h - top); }
    // Prefer the classic Minecraft vista: open ground near sea level with rolling terrain in
    // front of it, not the highest mountain top (scoring by raw height put the camera on a
    // y=97 peak staring at sky for half the frame).
    const score = Math.min(variety, 18) * 0.5 - Math.abs(top - 66) * 1.5;
    if (score > best.score) best = { x: gx, z: gz, y: top, score };
  }
  cam.pos[0] = best.x; cam.pos[2] = best.z; surf = best.y;
  console.log('camera column', best.x, best.z, 'ground', best.y, 'score', best.score.toFixed(1));
}
cam.pos[1] = surf + (process.env.RW_LIFT ? Number(process.env.RW_LIFT) : (PRESET === 'vista' ? 24 : PRESET === 'ground' ? 1.7 : 2.6));
console.log('camera at', cam.pos, 'ground y', surf);

// ---------------------------------------------------------------- sun / sky (matches Environment.ts colours)
const SUN = (() => { const a = 0.9; const v = [Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2), 0.25]; const l = Math.hypot(...v); return v.map((c) => c / l); })();
// Sun visibility by raycast straight through the world grid. The software renderer traces one ray
// per pixel and has the whole generator on hand, so it can afford the exact test that the real
// mesher approximates with a heightmap -- which makes it a useful independent check on that
// approximation rather than a copy of it.
function sunlit(x: number, y: number, z: number): boolean {
  const STEP = 0.75;
  for (let d = STEP; d < 30; d += STEP) {
    const yy = y + SUN_DIR.y * d;
    if (yy > 150) return true;
    const b = getBlock(Math.floor(x + SUN_DIR.x * d), Math.floor(yy), Math.floor(z + SUN_DIR.z * d));
    if (b && BLOCKS[b]?.solid && !BLOCKS[b]?.leaves) return false;
  }
  return true;
}

const SKY_TOP: [number, number, number] = [0x4a / 255, 0x7d / 255, 0xd8 / 255];
const SKY_HORIZON: [number, number, number] = [0x9d / 255, 0xc4 / 255, 0xf0 / 255];
const FOG: [number, number, number] = [0xb8 / 255, 0xd2 / 255, 0xf0 / 255];
/** cloud layer height, matching Environment.cloudHeight */
const CLOUD_Y = 150;
const CLOUD: [number, number, number] = [0xf2 / 255, 0xf5 / 255, 0xfa / 255];
/** small deterministic 0..1 hash for the cloud mask */
const chash = (x: number, z: number, seed: number): number => {
  let h = (x * 374761393 + z * 668265263 + seed * 1442695040) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------- raycast a column
const t0 = Date.now();
const img = new Uint8Array(W * H * 4);
const aspect = W / H;
const fovScale = Math.tan((cam.fov * Math.PI) / 180 / 2);
const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);

// DDA over the voxel grid, matching the mesher's face selection so texture orientation is right
function trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): { hit: number; t: number; nx: number; ny: number; nz: number; u: number; v: number } | null {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
  const invX = Math.abs(1 / dx), invY = Math.abs(1 / dy), invZ = Math.abs(1 / dz);
  let tMaxX = ((dx > 0 ? x + 1 - ox : ox - x)) * invX;
  let tMaxY = ((dy > 0 ? y + 1 - oy : oy - y)) * invY;
  let tMaxZ = ((dz > 0 ? z + 1 - oz : oz - z)) * invZ;
  let nx = 0, ny = 0, nz = 0;
  let t = 0;
  for (let i = 0; i < 400; i++) {
    const b = getBlock(x, y, z);
    if (b && BLOCKS[b] && BLOCKS[b].solid && !BLOCKS[b].transparent && !BLOCKS[b].liquid) {
      // texture coords on the hit face
      const hx = ox + dx * t, hy = oy + dy * t, hz = oz + dz * t;
      let u: number, v: number;
      if (nx === 1) { u = 1 - (hz - z); v = 1 - (hy - y); }
      else if (nx === -1) { u = hz - z; v = 1 - (hy - y); }
      else if (ny === 1) { u = hx - x; v = hz - z; }
      else if (ny === -1) { u = hx - x; v = 1 - (hz - z); }
      else if (nz === 1) { u = hx - x; v = 1 - (hy - y); }
      else { u = 1 - (hx - x); v = 1 - (hy - y); }
      return { hit: b, t, nx, ny, nz, u, v };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) { t = tMaxX; x += stepX; tMaxX += invX; nx = -stepX; ny = 0; nz = 0; }
    else if (tMaxY < tMaxZ) { t = tMaxY; y += stepY; tMaxY += invY; nx = 0; ny = -stepY; nz = 0; }
    else { t = tMaxZ; z += stepZ; tMaxZ += invZ; nx = 0; ny = 0; nz = -stepZ; }
    if (t > 260) break;
  }
  return null;
}

/** pick the tile for a face, the same way the mesher does */
function tileFor(b: number, nx: number, ny: number, nz: number): number {
  const def = BLOCKS[b] as unknown as Record<string, unknown>;
  const pick = (k: string) => (def[k] as number[] | undefined);
  if (ny === 1) return (pick('top') ?? pick('all') ?? [0])[0] as number;
  if (ny === -1) return (pick('bottom') ?? pick('all') ?? [0])[0] as number;
  if (Math.abs(nx) === 1) return (pick('side') ?? pick('all') ?? [0])[0] as number;
  return (pick('side') ?? pick('all') ?? [0])[0] as number;
}

for (let py = 0; py < H; py++) {
  for (let px = 0; px < W; px++) {
    const ndcX = ((px + 0.5) / W) * 2 - 1;
    const ndcY = 1 - ((py + 0.5) / H) * 2;
    // camera space direction
    const cxx = ndcX * fovScale * aspect, cyy = ndcY * fovScale, czz = -1;
    // yaw around Y, then pitch around X
    const cxr = cxx * cy - czz * sy;
    const czr = cxx * sy + czz * cy;
    const dyr = cyy * cp - czz * sp;
    const dzr = cyy * sp + czz * cp;
    const len = Math.hypot(cxr, dyr, dzr);
    const dx = cxr / len, dy = dyr / len, dz = czr / len;

    const o = (py * W + px) * 4;
    const hit = trace(cam.pos[0], cam.pos[1], cam.pos[2], dx, dy, dz);

    let r: number, g: number, b: number;
    if (hit) {
      const tile = tileFor(hit.hit, hit.nx, hit.ny, hit.nz);
      const [tr, tg, tb] = sample(tile, hit.u, hit.v);
      // face shading: top brightest, sides mid, bottom darkest (matches the mesher's AO/shade term)
      const shade = hit.ny === 1 ? 1.0 : hit.ny === -1 ? 0.55 : Math.abs(hit.nx) === 1 ? 0.78 : 0.88;
      // crude sky occlusion: sample upward from the hit point
      let sky = 1;
      if (hit.ny === 1) {
        sky = 1;
      } else {
        let occ = 0;
        for (let k = 1; k <= 6; k++) if (getBlock(Math.floor(cam.pos[0] + dx * hit.t) + (hit.nx ? hit.nx * 0 : 0), Math.floor(cam.pos[1] + dy * hit.t) + k, Math.floor(cam.pos[2] + dz * hit.t))) occ++;
        sky = 1 - occ / 12;
      }
      // directional sun term on the face, plus a cast shadow from the terrain itself
      const ndl = Math.max(0, hit.nx * SUN[0] + hit.ny * SUN[1] + hit.nz * SUN[2]);
      let sunVis = 1;
      if (SHADOWS) {
        const hx0 = cam.pos[0] + dx * hit.t, hy0 = cam.pos[1] + dy * hit.t, hz0 = cam.pos[2] + dz * hit.t;
        // push the sample off the surface so the face does not shadow itself
        sunVis = sunlit(hx0 + hit.nx * 0.05, hy0 + hit.ny * 0.05, hz0 + hit.nz * 0.05) ? 1 : 0;
      }
      // A shadow should read as "this face is turned away from the sun, and the ground agrees", not
      // just as one dimmer term. So the sun contributes most of the face brightness when it is
      // visible, and drops to a soft sky-only value when it is not.
      const light = (0.42 + 0.58 * (shade * (0.6 + 0.4 * sky)) + 0.18 * ndl) * (sunVis ? 1 : 0.62);
      // Biome tint for tinted tiles. The engine decides this from `def.tint` in the block table and
      // multiplies the material by the biome colour per vertex; an earlier version of this tool
      // tested the atlas alpha for 128 instead, which is wrong -- alpha 128 is the mask value, and
      // every `tint` block has it. The test nobody noticed: grass rendered grey, because the tint
      // path never fired.
      const tinted = !!BLOCKS[hit.hit]?.tint;
      const hx2 = cam.pos[0] + dx * hit.t, hz2 = cam.pos[2] + dz * hit.t;
      const tt = tintAt(Math.floor(hx2), Math.floor(hz2));
      const isLeaf = /leaves/.test(BLOCKS[hit.hit]?.name ?? '');
      const useTint = isLeaf ? tt.foliage : tt.grass;
      const cr = tinted ? useTint[0] : 1, cg = tinted ? useTint[1] : 1, cb = tinted ? useTint[2] : 1;
      r = (tr / 255) * light * cr;
      g = (tg / 255) * light * cg;
      b = (tb / 255) * light * cb;
      // fog
      //
      // This started at 40 blocks and saturated by 130, which in practice meant anything past the
      // first couple of trees was pure white: on a forest seed the whole frame past ~30 blocks was
      // unreadable, and the landscapes that make the game look like Minecraft were being erased by
      // the very term meant to add depth. Minecraft's own fog is subtle well beyond its render
      // distance -- terrain stays legible up to the horizon and only the far edge softens.
      //
      // Start pushed out to 96 blocks and the ramp stretched to 160, so the near field is untouched
      // and the effect reads as atmospheric depth rather than as milk.
      const f = Math.min(1, Math.max(0, (hit.t - 96) / 160));
      r = r * (1 - f) + FOG[0] * f; g = g * (1 - f) + FOG[1] * f; b = b * (1 - f) + FOG[2] * f;
    } else {
      // sky gradient
      const up = Math.max(0, dy);
      const k = Math.pow(up, 0.55);
      r = SKY_HORIZON[0] * (1 - k) + SKY_TOP[0] * k;
      g = SKY_HORIZON[1] * (1 - k) + SKY_TOP[1] * k;
      b = SKY_HORIZON[2] * (1 - k) + SKY_TOP[2] * k;
      // sun disc + glow
      const sd = Math.max(0, dx * SUN[0] + dy * SUN[1] + dz * SUN[2]);
      r += Math.pow(sd, 900) * 2.2 + Math.pow(sd, 18) * 0.35;
      g += Math.pow(sd, 900) * 2.0 + Math.pow(sd, 18) * 0.30;
      b += Math.pow(sd, 900) * 1.5 + Math.pow(sd, 18) * 0.18;
    }
    // CLOUDS, composited over BOTH branches.
    //
    // The real game draws a big blocky cloud layer (Environment.clouds, a voxel sheet at y=150);
    // this offline renderer drew none, so every screenshot had an empty gradient sky while the game
    // and Minecraft both carry cloud cover across the top of the frame. A screenshot that omits what
    // the game draws is not a screenshot of the game. It has to be applied outside the hit/sky
    // branch, because a cloud is visible against the SKY -- an earlier attempt put this inside the
    // terrain branch and therefore only ever tested rays that had already struck a block.
    if (dy > 0.001) {
      const tCloud = (CLOUD_Y - cam.pos[1]) / dy;
      if (tCloud > 0 && (!hit || tCloud < hit.t)) {
        const cx = cam.pos[0] + dx * tCloud, cz = cam.pos[2] + dz * tCloud;
        // Minecraft-style cloud cells: a smooth field sampled once per 12-block cell, whole cell
        // on/off. (The old coarse-bank x fine-hash product stretched into giant triangles at
        // grazing angles, because the 48-block bank cells projected across half the sky.)
        const cellX = Math.floor(cx / 12), cellZ = Math.floor(cz / 12);
        const lattice = (div: number, seed: number): number => {
          const gx = cellX / div, gz = cellZ / div;
          const x0 = Math.floor(gx), z0 = Math.floor(gz);
          const tx = gx - x0, tz = gz - z0;
          const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
          const a = chash(x0, z0, seed) + (chash(x0 + 1, z0, seed) - chash(x0, z0, seed)) * sx;
          const b = chash(x0, z0 + 1, seed) + (chash(x0 + 1, z0 + 1, seed) - chash(x0, z0 + 1, seed)) * sx;
          return a + (b - a) * sz;
        };
        const f = lattice(6, 91) * 0.65 + lattice(2, 137) * 0.35;
        if (f > 0.56) {
          // Fade toward the horizon. Clouds converge to sub-pixel size as the plane approaches eye
          // level, which aliased into a hard moiré band right at the horizon line; atmospheric
          // distance should soften them instead, which is also what the game's own cloud shader does.
          const fade = Math.min(1, Math.max(0, 1 - (tCloud - 220) / 260));
          const a = 0.92 * fade;
          r = r * (1 - a) + CLOUD[0] * a;
          g = g * (1 - a) + CLOUD[1] * a;
          b = b * (1 - a) + CLOUD[2] * a;
        }
      }
    }
    img[o] = Math.min(255, Math.max(0, r * 255));
    img[o + 1] = Math.min(255, Math.max(0, g * 255));
    img[o + 2] = Math.min(255, Math.max(0, b * 255));
    img[o + 3] = 255;
  }
}
console.log('rays traced in', Date.now() - t0, 'ms');
writePNG(OUT, img, W, H);
console.log('wrote', OUT);
