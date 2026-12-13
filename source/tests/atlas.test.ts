/**
 * The baked image atlas is the art the game actually ships.
 *
 * `tests/art.test.ts` measures the procedural painters, which are now the fallback and the furniture
 * art. These checks pin the shipped PNG instead: right size, real source pixels (not a repaint),
 * neutral alpha-128 tint flags for grass/leaves/plants, a dirt half on grass sides, transparent
 * glass, and ore tiles that differ from stone.
 */
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { ATLAS_COLS, TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { CHUNK_FRAG } from '../src/game/renderer/Shaders';
import { BLOCKS } from '../src/game/blocks/Blocks';

let pass = 0, fail = 0;
const ok = (cond: boolean, message: string): void => {
  if (cond) pass++;
  else { fail++; console.error('FAIL: ' + message); }
};

const N = TILE_PX;
const atlasPath = resolve(process.cwd(), 'public/assets/atlas.png');
ok(existsSync(atlasPath), `baked atlas exists at ${atlasPath}`);
const img = await loadImage(atlasPath);
ok(img.width === ATLAS_COLS * N && img.height === 16 * N, `atlas is ${ATLAS_COLS * N}×${16 * N} (got ${img.width}×${img.height})`);
ok(statSync(atlasPath).size < 600 * 1024, `atlas is small enough for the service-worker precache (${(statSync(atlasPath).size / 1024).toFixed(0)} KB)`);

const cv = createCanvas(img.width, img.height);
const g = cv.getContext('2d');
g.drawImage(img, 0, 0);
const data = g.getImageData(0, 0, img.width, img.height).data;

/** Read one tile out of the bottom-up atlas into its own top-down RGBA buffer. */
function tile(name: string): Uint8ClampedArray {
  const t = TILE_NAMES.indexOf(name as never);
  if (t < 0) throw new Error('missing tile ' + name);
  const col = t % ATLAS_COLS;
  const row = Math.floor(t / ATLAS_COLS);
  const out = new Uint8ClampedArray(N * N * 4);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const si = ((row * N + (N - 1 - py)) * img.width + col * N + px) * 4;
    const di = (py * N + px) * 4;
    out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = data[si + 3];
  }
  return out;
}

async function sourceTile(path: string): Promise<Uint8ClampedArray> {
  const src = await loadImage(resolve(process.cwd(), 'assets/textures/cc0', path));
  const c = createCanvas(N, N);
  const cg = c.getContext('2d');
  cg.imageSmoothingEnabled = false;
  cg.drawImage(src, 0, 0, N, N);
  return cg.getImageData(0, 0, N, N).data;
}

function same(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

console.log('=== shipped tiles are the CC0 art, nearest-upscaled x2');
for (const [name, path] of [
  ['stone', 'blocks-b/stone.png'],
  ['oak_planks', 'blocks-a/oak_planks.png'],
  ['cobblestone', 'blocks-a/cobblestone.png'],
] as const) {
  ok(same(tile(name), await sourceTile(path)), `${name} matches ${path}`);
}

console.log('=== tintable tiles are neutral and flagged, not already green');
for (const name of ['grass_top', 'oak_leaves', 'birch_leaves', 'spruce_leaves', 'dark_leaves', 'tall_grass', 'fern']) {
  const px = tile(name);
  let opaque = 0, tinted = 0, coloured = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    opaque++;
    if (px[i + 3] === 128) tinted++;
    if (px[i] !== px[i + 1] || px[i + 1] !== px[i + 2]) coloured++;
  }
  ok(opaque > 100, `${name} has art (${opaque} opaque pixels)`);
  ok(tinted === opaque, `${name} marks every opaque pixel with alpha 128 (${tinted}/${opaque})`);
  ok(coloured === 0, `${name} is neutral grey; the biome tint supplies the colour (${coloured} coloured pixels)`);
}

console.log('=== grass sides keep a real dirt half');
{
  const px = tile('grass_side');
  let tinted = 0, opaque = 0, colouredTint = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 128) {
      tinted++;
      if (px[i] !== px[i + 1] || px[i + 1] !== px[i + 2]) colouredTint++;
    } else if (px[i + 3] === 255) opaque++;
  }
  ok(tinted > 200, `grass_side has a tinted top (${tinted} pixels)`);
  ok(opaque > 200, `grass_side has an untinted dirt body (${opaque} pixels)`);
  ok(colouredTint === 0, `grass_side's tinted half is neutral (${colouredTint} coloured pixels)`);
}

console.log('=== blocks that read differently per face are wired to different tiles');
for (const [name, minFaces] of [
  ['grass_block', 3], ['snowy_grass', 3], ['oak_log', 2], ['sandstone', 2],
  ['farmland', 3], ['door_lower_z', 2], ['cactus', 2], ['pumpkin', 2], ['chest', 3],
] as const) {
  const b = BLOCKS.find((d) => d.name === name);
  ok(!!b, `${name} exists`);
  if (b) {
    const unique = new Set(b.tiles.slice(0, 6)).size;
    ok(unique >= minFaces, `${name} uses ${unique} distinct face tiles (wanted at least ${minFaces})`);
  }
}

console.log('=== glass is cut out and ores read differently from stone');
{
  const glass = tile('glass');
  let clear = 0;
  for (let i = 0; i < glass.length; i += 4) if (glass[i + 3] === 0) clear++;
  ok(clear > 100, `glass has transparent pixels (${clear})`);

  const stone = tile('stone');
  for (const ore of ['coal_ore', 'copper_ore', 'iron_ore', 'gold_ore', 'ember_ore', 'crystal_ore']) {
    const px = tile(ore);
    let diff = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] !== stone[i + 3] || px[i] !== stone[i] || px[i + 1] !== stone[i + 1] || px[i + 2] !== stone[i + 2]) diff++;
    }
    ok(diff > 40, `${ore} differs from plain stone in ${diff} pixels`);
  }
}

console.log('=== the human-readable preview exists');
{
  const preview = resolve(process.cwd(), '..', 'docs/art/atlas-image.png');
  ok(existsSync(preview), 'docs/art/atlas-image.png exists');
  if (existsSync(preview)) {
    const p = await loadImage(preview);
    ok(p.width === img.width && p.height === img.height, `preview is ${img.width}×${img.height} (got ${p.width}×${p.height})`);
  }
}

console.log('=== the runtime splitter reconstructs tiles and sets the built-in baseline');
{
  const live = new TextureAtlas();
  const t = TILE_NAMES.indexOf('stone' as never);
  const painted = new Uint8ClampedArray(live.tiles[t]);
  live.applyAtlasImageData(data);
  ok(same(live.tiles[t], tile('stone')), 'applyAtlasImageData reconstructs stone in the right orientation');
  ok(!same(live.tiles[t], painted), 'applyAtlasImageData actually replaces the painted pixels');
  live.resetTiles();
  ok(same(live.tiles[t], tile('stone')), 'resetTiles keeps the baked atlas as the built-in art');
}

console.log('=== the chunk shader cannot re-introduce the seam-derivative glitch');
{
  ok(CHUNK_FRAG.includes('textureGrad(uAtlas'), 'atlas is sampled with explicit derivatives');
  ok(CHUNK_FRAG.includes('dFdx(contUv)') && CHUNK_FRAG.includes('dFdy(contUv)'), 'derivatives come from the continuous uv, not fract(vUv)');
  ok(!/texture2D\(uAtlas|texture\(uAtlas/.test(CHUNK_FRAG), 'no implicit-derivative atlas sample remains');
  ok(CHUNK_FRAG.includes('tintFlag'), 'biome tint is masked by the alpha tint flag');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
