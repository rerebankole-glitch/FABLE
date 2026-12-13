/**
 * Bakes the block atlas from the CC0 pixel-art packs in `assets/textures/cc0/`.
 *
 * Why a bake step instead of shipping the 16x16 PNGs directly:
 *   - the renderer uses ONE 512x512 atlas so a whole chunk is a single draw call;
 *   - the atlas alpha byte is a tint flag (`128` = multiply by the biome colour), not opacity,
 *     so tintable art has to be neutralised and flagged;
 *   - the CC0 tiles are 16x16 and the atlas cells are 32x32, so every tile is scaled x2 with
 *     nearest-neighbour (pixel art must not be interpolated).
 *
 * Unmapped tiles (furniture, wool, mobs, UI, animated water/lava) keep FABLE's procedural painters,
 * so the baked atlas is always complete. Re-run with `npm run art:atlas` after changing the map.
 *
 * Sources (all CC0 1.0, no attribution required):
 *   ARoachIFoundOnMyPillow — https://opengameart.org/content/16x16-block-texture-set
 *                            https://opengameart.org/content/1616-block-textures
 */
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { ATLAS_COLS, TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const artDir = join(root, 'assets', 'textures', 'cc0');
const outFile = join(root, 'public', 'assets', 'atlas.png');
const previewFile = join(root, '..', 'docs', 'art', 'atlas-image.png');

type Mode = 'plain' | 'tint' | 'grass' | 'redsand';
type Source = { file: string; mode?: Mode };

/** tile name -> source PNG. Paths are relative to assets/textures/cc0/. */
const MAP: Record<string, Source> = {
  // ---- terrain -------------------------------------------------------------------------------
  stone: { file: 'blocks-b/stone.png' },
  deep_stone: { file: 'blocks-a/slate.png' },
  dirt: { file: 'blocks-a/dirt.png' },
  grass_top: { file: 'blocks-a/grass_top.png', mode: 'tint' },
  grass_side: { file: 'blocks-a/grass_side.png', mode: 'grass' },
  snow_grass_side: { file: 'blocks-a/grass_snowy_side.png' },
  snow: { file: 'blocks-a/snow.png' },
  sand: { file: 'blocks-b/sand.png' },
  red_sand: { file: 'blocks-b/sand.png', mode: 'redsand' },
  gravel: { file: 'blocks-a/gravel.png' },
  clay: { file: 'blocks-b/old_clay.png' },
  mud: { file: 'blocks-a/mud.png' },
  ice: { file: 'blocks-a/ice_glacier.png' },
  packed_ice: { file: 'blocks-a/ice_icicles.png' },
  bedrock: { file: 'blocks-a/basalt.png' },
  sandstone_top: { file: 'blocks-a/limestone.png' },
  sandstone_side: { file: 'blocks-a/limestone.png' },

  // ---- wood ----------------------------------------------------------------------------------
  oak_log: { file: 'blocks-a/oak_log_side.png' },
  oak_log_top: { file: 'blocks-a/oak_log_top.png' },
  oak_planks: { file: 'blocks-a/oak_planks.png' },
  oak_leaves: { file: 'blocks-a/oak_leaves.png', mode: 'tint' },
  birch_log: { file: 'blocks-a/beech_log_side.png' },
  birch_log_top: { file: 'blocks-a/beech_log_top.png' },
  birch_planks: { file: 'blocks-a/beech_planks.png' },
  birch_leaves: { file: 'blocks-a/beech_leaves.png', mode: 'tint' },
  spruce_log: { file: 'blocks-a/pine_log_side.png' },
  spruce_log_top: { file: 'blocks-a/pine_log_top.png' },
  spruce_planks: { file: 'blocks-a/pine_planks.png' },
  spruce_leaves: { file: 'blocks-a/pine_leaves.png', mode: 'tint' },
  dark_log: { file: 'blocks-a/maple_log_side.png' },
  dark_log_top: { file: 'blocks-a/maple_log_top.png' },
  dark_planks: { file: 'blocks-a/maple_planks.png' },
  dark_leaves: { file: 'blocks-a/maple_leaves.png', mode: 'tint' },

  // ---- masonry -------------------------------------------------------------------------------
  cobblestone: { file: 'blocks-a/cobblestone.png' },
  mossy_cobblestone: { file: 'blocks-a/cobblestone_mossy.png' },
  stone_bricks: { file: 'blocks-a/cobblestone_bricks.png' },
  bricks: { file: 'blocks-a/mud_bricks.png' },
  glass: { file: 'blocks-a/glass.png' },

  // ---- plants --------------------------------------------------------------------------------
  tall_grass: { file: 'blocks-a/plants/grass_tall.png', mode: 'tint' },
  fern: { file: 'blocks-a/plants/fern.png', mode: 'tint' },
  flower_red: { file: 'blocks-a/plants/bottlebrush.png' },
  flower_yellow: { file: 'blocks-a/plants/dandelion.png' },
  flower_blue: { file: 'blocks-a/plants/agapanthus.png' },
  mushroom_brown: { file: 'blocks-a/plants/mushroom_brown.png' },
  mushroom_red: { file: 'blocks-a/plants/mushroom_red.png' },
  dead_bush: { file: 'blocks-a/plants/creosote.png' },
  reeds: { file: 'blocks-a/plants/cattail.png' },
  farmland: { file: 'blocks-a/farmland.png' },
  oak_sapling: { file: 'blocks-a/plants/sapling_oak.png' },
  birch_sapling: { file: 'blocks-a/plants/sapling_beech.png' },
  spruce_sapling: { file: 'blocks-a/plants/sapling_pine.png' },
  wheat_0: { file: 'blocks-a/plants/crops/wheat_stage1.png' },
  wheat_1: { file: 'blocks-a/plants/crops/wheat_stage2.png' },
  wheat_2: { file: 'blocks-a/plants/crops/wheat_stage3.png' },
  wheat_3: { file: 'blocks-a/plants/crops/wheat_stage5.png' },
  carrot_0: { file: 'blocks-a/plants/crops/carrots_stage1.png' },
  carrot_1: { file: 'blocks-a/plants/crops/carrots_stage2.png' },
  carrot_2: { file: 'blocks-a/plants/crops/carrots_stage4.png' },
};

/** Ores are composed over the stone tile so their background matches the stone they sit in. */
const ORES: Record<string, { mask: string; rgb: [number, number, number] }> = {
  coal_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [42, 42, 48] },
  copper_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [198, 112, 60] },
  iron_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [198, 170, 145] },
  gold_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [244, 205, 70] },
  ember_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [235, 90, 40] },
  crystal_ore: { mask: 'blocks-a/stone_generic_ore_crystalline.png', rgb: [90, 220, 220] },
};

const N = TILE_PX;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

const cache = new Map<string, Image>();
async function source(name: string): Promise<Image> {
  let img = cache.get(name);
  if (!img) {
    img = await loadImage(join(artDir, name));
    cache.set(name, img);
  }
  return img;
}

/** Draw a source tile into an N×N RGBA buffer with nearest-neighbour scaling. */
async function pixels(file: string): Promise<Uint8ClampedArray> {
  const img = await source(file);
  const cv = createCanvas(N, N);
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, N, N);
  g.drawImage(img, 0, 0, N, N);
  return g.getImageData(0, 0, N, N).data;
}

/**
 * Turn opaque pixels into neutral luminance flagged with alpha=128.
 *
 * The shader multiplies flagged pixels by the biome colour, so the art has to be grey or the
 * biome tint would be multiplied by the pack's own green (double-tint). A fixed target mean keeps
 * leaves/grass/plants from four different source tiles at a matching brightness.
 */
function neutralise(px: Uint8ClampedArray, pick?: (r: number, g: number, b: number) => boolean): void {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    if (pick && !pick(px[i], px[i + 1], px[i + 2])) continue;
    sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    n++;
  }
  const mean = n ? sum / n : 128;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    if (pick && !pick(px[i], px[i + 1], px[i + 2])) continue;
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const v = clamp(164 + (lum - mean) * 0.9, 22, 248);
    px[i] = v;
    px[i + 1] = v;
    px[i + 2] = v;
    px[i + 3] = 128;
  }
}

async function bakeTile(name: string): Promise<Uint8ClampedArray | null> {
  const def = MAP[name];
  if (def) {
    const px = await pixels(def.file);
    if (def.mode === 'tint') neutralise(px);
    else if (def.mode === 'grass') neutralise(px, (r, g, b) => g > r * 1.055 && g > b * 0.94 && g > 34);
    else if (def.mode === 'redsand') {
      for (let i = 0; i < px.length; i += 4) {
        px[i] = clamp(px[i] * 1.22 + 22, 0, 255);
        px[i + 1] = clamp(px[i + 1] * 0.72 + 4, 0, 255);
        px[i + 2] = clamp(px[i + 2] * 0.52, 0, 255);
      }
    }
    return px;
  }

  const ore = ORES[name];
  if (ore) {
    const base = await pixels('blocks-b/stone.png');
    const mask = await pixels(ore.mask);
    for (let i = 0; i < base.length; i += 4) {
      const r = mask[i], g = mask[i + 1], b = mask[i + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = mx ? (mx - mn) / mx : 0;
      if (mask[i + 3] && sat > 0.22 && mx > 34) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const f = 0.58 + lum * 0.72;
        base[i] = clamp(ore.rgb[0] * f, 0, 255);
        base[i + 1] = clamp(ore.rgb[1] * f, 0, 255);
        base[i + 2] = clamp(ore.rgb[2] * f, 0, 255);
        base[i + 3] = 255;
      }
    }
    return base;
  }
  return null;
}

/** Write a tile buffer into the atlas data in the same flipped layout the renderer samples. */
function writeTile(data: Uint8Array, t: number, px: Uint8ClampedArray): void {
  const col = t % ATLAS_COLS;
  const row = Math.floor(t / ATLAS_COLS);
  for (let py = 0; py < N; py++) {
    for (let pxi = 0; pxi < N; pxi++) {
      const si = (py * N + pxi) * 4;
      const di = ((row * N + (N - 1 - py)) * ATLAS_COLS * N + col * N + pxi) * 4;
      data[di] = px[si];
      data[di + 1] = px[si + 1];
      data[di + 2] = px[si + 2];
      data[di + 3] = px[si + 3];
    }
  }
}

async function main(): Promise<void> {
  const atlas = new TextureAtlas();
  let applied = 0;
  const missing: string[] = [];
  for (const [name, def] of Object.entries(MAP)) {
    if (!TILE_NAMES.includes(name as never)) {
      missing.push(`${name} (not a tile)`);
      continue;
    }
    const px = await bakeTile(name);
    if (!px) continue;
    writeTile(atlas.data, TILE_NAMES.indexOf(name as never), px);
    applied++;
  }
  for (const name of Object.keys(ORES)) {
    if (!TILE_NAMES.includes(name as never)) {
      missing.push(`${name} (not a tile)`);
      continue;
    }
    const px = await bakeTile(name);
    if (!px) continue;
    writeTile(atlas.data, TILE_NAMES.indexOf(name as never), px);
    applied++;
  }
  if (missing.length) throw new Error(`unknown tile names in map: ${missing.join(', ')}`);

  const sheet = createCanvas(atlas.width, atlas.height);
  const sg = sheet.getContext('2d');
  const img = sg.createImageData(atlas.width, atlas.height);
  img.data.set(atlas.data);
  sg.putImageData(img, 0, 0);
  mkdirSync(dirname(outFile), { recursive: true });
  const png = sheet.toBuffer('image/png');
  writeFileSync(outFile, png);

  // The shipped atlas is bottom-up (WebGL row order). The docs preview is flipped back into the
  // tile buffers' own orientation so humans can read it without turning their head.
  const preview = createCanvas(atlas.width, atlas.height);
  const pg = preview.getContext('2d');
  pg.imageSmoothingEnabled = false;
  pg.fillStyle = '#202024';
  pg.fillRect(0, 0, preview.width, preview.height);
  const cells = createCanvas(N, N);
  const cg = cells.getContext('2d');
  TILE_NAMES.forEach((_name, t) => {
    const col = t % ATLAS_COLS;
    const row = Math.floor(t / ATLAS_COLS);
    const id = cg.createImageData(N, N);
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const si = ((row * N + (N - 1 - py)) * ATLAS_COLS * N + col * N + px) * 4;
      const di = (py * N + px) * 4;
      id.data[di] = atlas.data[si]; id.data[di + 1] = atlas.data[si + 1];
      id.data[di + 2] = atlas.data[si + 2]; id.data[di + 3] = atlas.data[si + 3];
    }
    cg.putImageData(id, 0, 0);
    pg.drawImage(cells, 0, 0, N, N, col * N, row * N, N, N);
  });
  mkdirSync(dirname(previewFile), { recursive: true });
  writeFileSync(previewFile, preview.toBuffer('image/png'));

  console.log(`baked ${applied} image tiles into ${outFile}`);
  console.log(`  ${atlas.width}x${atlas.height}, ${(png.length / 1024).toFixed(0)} KB; preview ${previewFile}`);
}

await main();
