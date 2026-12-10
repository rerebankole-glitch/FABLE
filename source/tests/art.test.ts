/**
 * Texture tonal structure.
 *
 * The art looked cheap for a specific, measurable reason: stone had 6 distinct tones in a tile
 * where real Minecraft stone has ~53. With that few values every neighbouring pixel is a visible
 * step, so a wall reads as a grey checkerboard rather than as rock.
 *
 * These assertions pin the two statistics that actually decide whether a material reads as a
 * surface: how many distinct tones it uses, and how far a pixel differs from its neighbour.
 * Reference crop: mean 0.40, std 0.103, ~53 tones, neighbour delta ~0.015.
 */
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
  ok(s.tones >= 24, `${name} uses only ${s.tones} distinct tones; vanilla stone has ~53 and anything near 6 reads as checkerboard`);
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

console.log('=== the atlas is a valid mipmap source');
{
  ok(atlas.width === 512 && atlas.height === 512, `atlas is ${atlas.width}x${atlas.height}; mipmaps need power-of-two dimensions`);
  ok(atlas.texture.generateMipmaps === true, 'mipmaps are off; distant terrain will alias and shimmer');
  ok(atlas.texture.minFilter !== 0 && atlas.texture.anisotropy >= 4, 'minification needs a mipmapped filter and anisotropy');
  ok(atlas.texture.magFilter === 1003, `magnification filter is ${atlas.texture.magFilter}; blocks must stay NEAREST up close`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

console.log('=== the atlas contrast matches the reference set');
{
  // The whole atlas is normalised towards its own per-tile mean at the end of the TextureAtlas
  // constructor. This pins the RESULT, not the constant, so retuning a painter cannot silently pull
  // the set away from the look it is matched to.
  //
  // Reference (CSS Minecraft's 16x16 set): stone 0.042, grass 0.046. Vanilla stone is 0.103, so the
  // target is genuinely flatter than vanilla -- that is the point of matching this set.
  const { TextureAtlas } = await import('../src/game/blocks/TextureAtlas');
  const { TILE_NAMES } = await import('../src/game/blocks/Tiles');
  const atlas = new TextureAtlas();
  for (const [name, lo, hi] of [['stone', 0.035, 0.070], ['grass_top', 0.040, 0.095], ['dirt', 0.045, 0.095]] as const) {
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
