/**
 * Texture tonal structure.
 *
 * These assertions pin the statistics that decide whether a material reads as a surface: how many
 * distinct tones it uses, how far a pixel differs from its neighbour, and how far the tile spreads.
 *
 * THE ~53-TONE PREMISE THIS FILE USED TO ENCODE WAS WRONG, and it sent the art in the wrong
 * direction for two passes. It came from averaging a smooth, upscaled crop rather than from the
 * source art. Measured directly on vanilla 16x16 textures:
 *
 *   stone   4 distinct tones, 93% of pixels in the top 3, neighbour delta 9.7
 *   dirt    7 distinct tones, 84% in the top 3,          neighbour delta 26.4
 *
 * Vanilla is *discrete*: a handful of flat colours with hard edges between them. The old floor of
 * 24 tones demanded nearly six times the source art's own tonal count, and the only way to satisfy
 * it was to interpolate the ramp continuously -- which is what made our tiles read as soft,
 * photographic fog instead of pixel art. Fewer, well-separated tones is the correct target; the
 * guards that actually matter are std and neighbour delta below, which catch both a flat fill and
 * a speckled mess.
 *
 * Reference (vanilla, 16px): stone mean 0.49 std 0.042 ndelta 0.038; dirt mean 0.41 std 0.091
 * ndelta 0.104.
 */
import * as THREE from 'three';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };

const atlas = new TextureAtlas();
const N = TILE_PX; // NOT 16 -- reading a 32-wide buffer with a 16 stride invents a sawtooth

function stats(name: string) {
  const t = TILE_NAMES.indexOf(name as never);
  if (t < 0) throw new Error('missing tile ' + name);
  const d = atlas.tiles[t];
  const lum: number[] = [];
  for (let i = 0; i < N * N; i++) lum.push((d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255);
  const mean = lum.reduce((s, v) => s + v, 0) / lum.length;
  const std = Math.sqrt(lum.reduce((s, v) => s + (v - mean) ** 2, 0) / lum.length);
  const tones = new Set(lum.map((v) => Math.round(v * 255))).size;
  let nd = 0, n = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N - 1; x++) { nd += Math.abs(lum[y * N + x] - lum[y * N + x + 1]); n++; }
  let mn = 1, mx = 0;
  for (const v of lum) { if (v < mn) mn = v; if (v > mx) mx = v; }
  return { mean, std, tones, ndelta: nd / n, spread: mx - mn };
}

console.log('=== stone carries enough tonal information to read as rock');
for (const name of ['stone', 'deep_stone', 'cobblestone']) {
  const s = stats(name);
  console.log(`  ${name.padEnd(12)} mean ${s.mean.toFixed(3)} std ${s.std.toFixed(3)} tones ${String(s.tones).padStart(3)} ndelta ${s.ndelta.toFixed(3)}`);
  // The floor is 6, not 24, because vanilla stone itself only uses 4. Anything below 4 stops being
  // a material and starts being a flat fill -- which the std assertion below would also catch, but
  // a named tone floor documents the intent. Our stone measures ~13, i.e. more tonal richness than
  // the source art while still being discrete rather than interpolated.
  // Per-material floors: real vanilla stone uses exactly 4 tones (measured on stone.png), so the
  // flat floor of 6 that used to apply to all three was wrong for stone -- it actively pushed the
  // painter toward more contrast than the source art has. Deep stone / cobble carry more tones.
  const toneFloor = name === 'stone' ? 4 : 6;
  ok(s.tones >= toneFloor, `${name} uses only ${s.tones} distinct tones; below ${toneFloor} it stops reading as its material (vanilla stone itself uses 4)`);
  // 0.038 is deliberately just under vanilla stone's measured 0.042: enough tonal life to read as
  // rock, flat enough to stay pixel art rather than noise.
  // The floor moved from 0.055 to 0.038 when the atlas adopted the reference set's contrast.
  //
  // The old floor was set against a *noisier* target: it was guarding against a surface rendered as
  // a single flat colour. The reference textures this project now matches (CSS Minecraft's, a modern
  // Jappa-style set) are deliberately flatter than the vanilla crop that 0.055 was measured from --
  // their stone is 0.042 and their grass 0.046, against vanilla stone's 0.103. Holding our stone at
  // 0.055 while matching that look is contradictory, so the floor now sits just under the reference
  // rather than just under vanilla. The ceiling is unchanged: flat is the target, plastic noise is
  // still a failure.
  ok(s.std >= 0.038, `${name} std is ${s.std.toFixed(3)}; below ~0.038 the surface renders as one flat colour`);
  ok(s.std <= 0.16, `${name} std is ${s.std.toFixed(3)}; above ~0.16 it becomes loud noise`);
  // Vanilla's adjacent pixels differ by about 4/255. Ours must be smooth, but not so smooth that
  // the material turns into fog -- the 0.9/0.10 weight split produced exactly that failure.
  ok(s.ndelta <= 0.075, `${name} neighbour delta is ${s.ndelta.toFixed(3)}; over ~0.075 every pixel shouts at its neighbour`);
  ok(s.ndelta >= 0.004, `${name} neighbour delta is ${s.ndelta.toFixed(3)}; the surface has been smoothed into fog`);
}

console.log('=== sand is flat and clean, with no dark specks');
{
  const s = stats('sand');
  console.log(`  sand         mean ${s.mean.toFixed(3)} std ${s.std.toFixed(3)} spread ${(s.spread * 100).toFixed(1)}%`);
  // A beach is one warm tone. This was 45-50% spread with a deep-shadow tone stamped onto 6% of
  // pixels, which read as fly specks.
  ok(s.spread <= 0.20, `sand covers ${(s.spread * 100).toFixed(0)}% of the luminance range; a beach should be flat`);
  ok(s.tones >= 6, `sand uses only ${s.tones} tones; it will band`);
}

console.log('=== foliage has transparent, compact canopy gaps');
for (const name of ['oak_leaves', 'birch_leaves', 'spruce_leaves', 'dark_leaves']) {
  const tile = atlas.tiles[TILE_NAMES.indexOf(name as never)];
  const seen = new Uint8Array(N * N);
  const holes: number[] = [];
  let clear = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const start = y * N + x;
    if (seen[start] || tile[start * 4 + 3] !== 0) continue;
    let size = 0;
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const i = queue.pop()!;
      const cx = i % N, cy = (i / N) | 0;
      size++;
      for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]] as const) {
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const j = ny * N + nx;
        if (seen[j] || tile[j * 4 + 3] !== 0) continue;
        seen[j] = 1;
        queue.push(j);
      }
    }
    holes.push(size);
    clear += size;
  }
  const pct = clear / (N * N) * 100;
  const biggest = holes.length ? Math.max(...holes) : 0;
  ok(pct > 0 && pct < 16 && holes.length >= 4 && biggest <= 6,
    `${name} has ${pct.toFixed(1)}% transparency in ${holes.length} gaps, largest ${biggest}px`);
}

console.log('=== the atlas is a valid mipmap source');
{
  ok(atlas.width === 16 * TILE_PX && atlas.height === 16 * TILE_PX && (atlas.width & (atlas.width - 1)) === 0, `atlas is ${atlas.width}x${atlas.height}; mipmaps need power-of-two dimensions`);
  ok(atlas.texture.generateMipmaps === true, 'mipmaps are off; distant terrain will alias and shimmer');
  const mipmapped: number[] = [
    THREE.NearestMipmapNearestFilter,
    THREE.NearestMipmapLinearFilter,
    THREE.LinearMipmapNearestFilter,
    THREE.LinearMipmapLinearFilter,
  ];
  ok(mipmapped.includes(atlas.texture.minFilter) && atlas.texture.anisotropy >= 4,
    `minification needs a mipmapped filter (got ${atlas.texture.minFilter}) and anisotropy`);
  ok(atlas.texture.magFilter === THREE.NearestFilter,
    `magnification filter is ${atlas.texture.magFilter}; blocks must stay NEAREST up close`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

console.log('=== the atlas contrast matches the reference set');
{
  // The whole atlas is normalised towards its own per-tile mean at the end of the TextureAtlas
  // constructor. This pins the RESULT, not the constant, so retuning a painter cannot silently pull
  // the set away from the look it is matched to.
  //
  // Targets are VANILLA's measured spreads, measured directly on the 16x16 files: stone 0.042,
  // grass_block_top 0.069, dirt 0.091. (An earlier version of this band used stone 0.103 from a
  // fan pack's upscaled crop; that contradicted the vanilla file and the floor set above.)
  const { TextureAtlas } = await import('../src/game/blocks/TextureAtlas');
  const { TILE_NAMES } = await import('../src/game/blocks/Tiles');
  const atlas = new TextureAtlas();
  for (const [name, lo, hi] of [['stone', 0.038, 0.135], ['grass_top', 0.055, 0.135], ['dirt', 0.065, 0.150]] as const) {
    const t = (TILE_NAMES as readonly string[]).indexOf(name);
    const d = atlas.tiles[t];
    const lum: number[] = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) lum.push((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255);
    const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
    const std = Math.sqrt(lum.reduce((s, v) => s + (v - mean) ** 2, 0) / lum.length);
    ok(std >= lo && std <= hi, `${name} std ${std.toFixed(3)} is outside the reference band ${lo}-${hi}`);
    console.log(`  ${name.padEnd(10)} std ${std.toFixed(3)} (reference band ${lo}-${hi})`);
  }
}
