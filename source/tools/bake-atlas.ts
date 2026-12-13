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

type Mode = 'plain' | 'tint' | 'grass' | 'redsand' | 'dirt' | 'snowside' | 'strata' | 'farmlandside' | 'snow';
type Source = { file: string; mode?: Mode; target?: number };

/** tile name -> source PNG. Paths are relative to assets/textures/cc0/. */
const MAP: Record<string, Source> = {
  // ---- terrain -------------------------------------------------------------------------------
  stone: { file: 'blocks-b/stone.png' },
  deep_stone: { file: 'blocks-a/slate.png' },
  dirt: { file: 'blocks-a/dirt.png', mode: 'dirt' },
  grass_top: { file: 'blocks-a/grass_top.png', mode: 'tint', target: 232 },
  grass_side: { file: 'blocks-a/grass_side.png', mode: 'grass', target: 232 },
  snow_grass_side: { file: 'blocks-a/grass_snowy_side.png', mode: 'snowside' },
  snow: { file: 'blocks-a/snow.png', mode: 'snow' },
  sand: { file: 'blocks-b/sand.png' },
  red_sand: { file: 'blocks-b/sand.png', mode: 'redsand' },
  gravel: { file: 'blocks-a/gravel.png' },
  clay: { file: 'blocks-b/old_clay.png' },
  mud: { file: 'blocks-a/mud.png' },
  ice: { file: 'blocks-a/ice_glacier.png' },
  packed_ice: { file: 'blocks-a/ice_icicles.png' },
  bedrock: { file: 'blocks-a/basalt.png' },
  sandstone_top: { file: 'blocks-b/sand.png' },
  sandstone_side: { file: 'blocks-b/sand.png', mode: 'strata' },

  // ---- wood ----------------------------------------------------------------------------------
  oak_log: { file: 'blocks-a/oak_log_side.png' },
  oak_log_top: { file: 'blocks-a/oak_log_top.png' },
  oak_planks: { file: 'blocks-a/oak_planks.png' },
  oak_leaves: { file: 'blocks-a/oak_leaves.png', mode: 'tint', target: 152 },
  birch_log: { file: 'blocks-a/beech_log_side.png' },
  birch_log_top: { file: 'blocks-a/beech_log_top.png' },
  birch_planks: { file: 'blocks-a/beech_planks.png' },
  birch_leaves: { file: 'blocks-a/beech_leaves.png', mode: 'tint', target: 152 },
  spruce_log: { file: 'blocks-a/pine_log_side.png' },
  spruce_log_top: { file: 'blocks-a/pine_log_top.png' },
  spruce_planks: { file: 'blocks-a/pine_planks.png' },
  spruce_leaves: { file: 'blocks-a/pine_leaves.png', mode: 'tint', target: 152 },
  dark_log: { file: 'blocks-a/maple_log_side.png' },
  dark_log_top: { file: 'blocks-a/maple_log_top.png' },
  dark_planks: { file: 'blocks-a/maple_planks.png' },
  dark_leaves: { file: 'blocks-a/maple_leaves.png', mode: 'tint', target: 152 },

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
  farmland_side: { file: 'blocks-a/dirt.png', mode: 'farmlandside' },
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

/**
 * Ores are composed over the stone tile so their background matches the stone they sit in.
 *
 * `shift`/`flip` give each ore its own arrangement of the shared CC0 nugget mask. Vanilla gives every
 * ore a distinct vein pattern; reusing one mask verbatim for six ores made a mixed cave wall read as
 * coloured copies of the same stamp. The shift wraps, so the tile stays seamless.
 */
const ORES: Record<string, { mask: string; rgb: [number, number, number]; shift?: [number, number]; flip?: boolean; glow?: boolean }> = {
  coal_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [42, 42, 48], shift: [0, 0] },
  copper_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [198, 112, 60], shift: [5, 7], flip: true },
  iron_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [198, 170, 145], shift: [11, 3] },
  gold_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [244, 205, 70], shift: [3, 12], flip: true },
  ember_ore: { mask: 'blocks-a/stone_generic_ore_nuggets.png', rgb: [235, 90, 40], shift: [8, 9], glow: true },
  crystal_ore: { mask: 'blocks-a/stone_generic_ore_crystalline.png', rgb: [90, 220, 220], glow: true },
};

const N = TILE_PX;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** A warm earth ramp: dark umber -> packed brown -> sunlit dust, matching the reference sheet. */
const EARTH: [number, [number, number, number]][] = [
  [0, [56, 36, 24]],
  [40, [96, 64, 42]],
  [80, [138, 96, 66]],
  [120, [166, 122, 90]],
  [160, [190, 148, 116]],
  [200, [210, 172, 138]],
  [255, [228, 196, 164]],
];
/** Cool slate pebbles, the blue-grey specks that break up the reference dirt. */
const PEBBLE: [number, [number, number, number]][] = [
  [0, [70, 84, 96]],
  [128, [112, 130, 146]],
  [255, [164, 182, 196]],
];
/** Fixed pebble positions, so the bake is deterministic and the tile reads like hand-placed art. */
const PEBBLES: [number, number][] = [
  [2, 3], [11, 2], [5, 6], [13, 8], [7, 11], [1, 13], [9, 14], [14, 5], [3, 10], [12, 12],
];

function rampAt(t: number, stops: [number, [number, number, number]][]): [number, number, number] {
  const v = clamp(t, 0, 255);
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [a, ca] = stops[i - 1];
      const [b, cb] = stops[i];
      const f = b === a ? 0 : (v - a) / (b - a);
      return [
        Math.round(ca[0] + (cb[0] - ca[0]) * f),
        Math.round(ca[1] + (cb[1] - ca[1]) * f),
        Math.round(ca[2] + (cb[2] - ca[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

const isGreen = (r: number, g: number, b: number) => g > r * 1.055 && g > b * 0.94 && g > 34;
const isSnow = (r: number, g: number, b: number) => r > 186 && g > 190 && b > 190;

/**
 * Recolour the pack's reddish dirt into the reference's warmer, lighter earth and sprinkle the
 * blue-grey pebbles that read as stones. The source luminance is preserved, so the CC0 tile's
 * real pixel texture survives the palette swap instead of being painted over.
 */
function earthify(px: Uint8ClampedArray, skip?: (r: number, g: number, b: number) => boolean): void {
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 200) continue;
    if (skip && skip(px[i], px[i + 1], px[i + 2])) continue;
    const [r, g, b] = rampAt(luma(px[i], px[i + 1], px[i + 2]), EARTH);
    px[i] = r; px[i + 1] = g; px[i + 2] = b;
  }
  for (const [x, y] of PEBBLES) {
    for (let d = 0; d < 2; d++) {
      const xx = (x + d) % N;
      const o = (y * N + xx) * 4;
      if (px[o + 3] < 200) continue;
      if (skip && skip(px[o], px[o + 1], px[o + 2])) continue;
      const [r, g, b] = rampAt(luma(px[o], px[o + 1], px[o + 2]), PEBBLE);
      px[o] = r; px[o + 1] = g; px[o + 2] = b;
    }
  }
}

/**
 * The CC0 snow tile has mint-green sparkles. They read as grass growing through the snow, which is
 * wrong on a white block; recolour them to the pale ice-blue the reference sheet uses.
 */
function snowify(px: Uint8ClampedArray): void {
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 200) continue;
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (g > r * 1.04 && g > b * 0.94) {
      const l = luma(r, g, b) / 255;
      px[i] = clamp(150 + l * 90, 0, 255);
      px[i + 1] = clamp(200 + l * 55, 0, 255);
      px[i + 2] = clamp(220 + l * 35, 0, 255);
    }
  }
}

/**
 * The pack's grass overhang is a thin 2-3px fringe. Image 4/5 show a taller, more ragged lip: for
 * each column, let the lowest green pixel grow one or two steps into the dirt, with a deterministic
 * jag so neighbouring columns do not form a straight line.
 */
function growGrassLip(px: Uint8ClampedArray): void {
  for (let x = 0; x < N; x++) {
    let low = -1;
    // Only the top half can seed the lip. A stray green fleck low in the dirt must not drag a
    // three-pixel spike down to the bottom of the block.
    for (let y = 0; y < 8; y++) {
      const o = (y * N + x) * 4;
      if (px[o + 3] > 200 && isGreen(px[o], px[o + 1], px[o + 2])) low = y;
    }
    if (low < 0 || low >= N - 1) continue;
    const reach = 1 + ((x * 7 + low * 11) % 3 === 0 ? 1 : 0) + (x % 5 === 0 ? 1 : 0);
    for (let d = 1; d <= reach; d++) {
      const y = low + d;
      if (y >= N) break;
      const o = (y * N + x) * 4;
      if (px[o + 3] < 200 || isGreen(px[o], px[o + 1], px[o + 2])) continue;
      // Jagged edge: skip roughly one in five steps so the lip ends in points, not a rule line.
      if ((x * 13 + d * 29) % 5 === 0) continue;
      px[o] = 96; px[o + 1] = 156; px[o + 2] = 58; px[o + 3] = 255;
    }
  }
}

/**
 * Sandstone is the one common block whose top and side read completely differently. The top stays
 * a smooth sand cap; the side gets horizontal strata so a wall of it reads as sedimentary rock
 * rather than the same tile rotated.
 */
function strata(px: Uint8ClampedArray): void {
  for (let y = 0; y < N; y++) {
    const seam = y === 3 || y === 6 || y === 10 || y === 13;
    const band = y < 3 ? 0.9 : y > 13 ? 0.86 : 1 + (((y - 3) >> 2) % 2 ? -0.035 : 0.025);
    for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4;
      if (px[o + 3] < 200) continue;
      const f = seam ? 0.8 : band;
      px[o] = clamp(px[o] * f + 6, 0, 255);
      px[o + 1] = clamp(px[o + 1] * f + 4, 0, 255);
      px[o + 2] = clamp(px[o + 2] * f, 0, 255);
    }
  }
}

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
function neutralise(px: Uint8ClampedArray, pick?: (r: number, g: number, b: number) => boolean, target = 164): void {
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
    const v = clamp(target + (lum - mean) * 0.9, 22, 248);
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
    if (def.mode === 'dirt') {
      earthify(px);
    } else if (def.mode === 'tint') {
      neutralise(px, undefined, def.target);
    } else if (def.mode === 'grass') {
      growGrassLip(px);
      earthify(px, isGreen);
      neutralise(px, isGreen, def.target);
    } else if (def.mode === 'snowside') {
      snowify(px);
      // Keep both the white cap and the newly blue sparkles out of the earth ramp.
      earthify(px, (r, g, b) => isSnow(r, g, b) || (b > r * 1.15 && b > 170));
    } else if (def.mode === 'snow') {
      snowify(px);
    } else if (def.mode === 'strata') {
      strata(px);
    } else if (def.mode === 'farmlandside') {
      earthify(px);
      // A tilled field is dark and damp at the surface; only the top two rows change.
      for (let y = 0; y < 2; y++) for (let x = 0; x < N; x++) {
        const o = (y * N + x) * 4;
        px[o] = clamp(px[o] * 0.62, 0, 255); px[o + 1] = clamp(px[o + 1] * 0.64, 0, 255); px[o + 2] = clamp(px[o + 2] * 0.66, 0, 255);
      }
    } else if (def.mode === 'redsand') {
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
    const [ox, oy] = ore.shift ?? [0, 0];
    const orePx: boolean[] = new Array(N * N).fill(false);
    const lumPx: number[] = new Array(N * N).fill(0);
    // Sample the shared mask through this ore's own wrapping shift/mirror.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const sx = ore.flip ? N - 1 - ((x + ox) % N) : (x + ox) % N;
      const sy = (y + oy) % N;
      const i = (sy * N + sx) * 4;
      const r = mask[i], g = mask[i + 1], b = mask[i + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = mx ? (mx - mn) / mx : 0;
      if (mask[i + 3] && sat > 0.22 && mx > 34) {
        orePx[y * N + x] = true;
        lumPx[y * N + x] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      }
    }
    // A one-pixel dark rim on the stone around each vein, like the baked-in outline vanilla ores
    // carry. Without it a bright nugget on mid-grey stone has no edge at 16 px.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (orePx[y * N + x]) continue;
      const near = (x > 0 && orePx[y * N + x - 1]) || (x < N - 1 && orePx[y * N + x + 1])
        || (y > 0 && orePx[(y - 1) * N + x]) || (y < N - 1 && orePx[(y + 1) * N + x]);
      if (!near) continue;
      const i = (y * N + x) * 4;
      base[i] = clamp(base[i] * 0.78, 0, 255);
      base[i + 1] = clamp(base[i + 1] * 0.78, 0, 255);
      base[i + 2] = clamp(base[i + 2] * 0.78, 0, 255);
    }
    // Bevel the vein from the same top-left light direction as every other tile.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (!orePx[y * N + x]) continue;
      const i = (y * N + x) * 4;
      const up = y > 0 && orePx[(y - 1) * N + x];
      const left = x > 0 && orePx[y * N + x - 1];
      const down = y < N - 1 && orePx[(y + 1) * N + x];
      const right = x < N - 1 && orePx[y * N + x + 1];
      let f = 0.58 + lumPx[y * N + x] * 0.72;
      if (!up && !left) f *= 1.24;
      else if (!down && !right) f *= 0.78;
      if (ore.glow) f *= 1.08;
      base[i] = clamp(ore.rgb[0] * f, 0, 255);
      base[i + 1] = clamp(ore.rgb[1] * f, 0, 255);
      base[i + 2] = clamp(ore.rgb[2] * f, 0, 255);
      base[i + 3] = 255;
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
  // Cactus is the one block whose top and side had the same green grid. Give the top a top-down
  // read: a lit centre, a dark rim and four spine notches, so a cactus column has a real lid.
  const cactusTop = TILE_NAMES.indexOf('cactus_top' as never);
  if (cactusTop >= 0) {
    const tile = atlas.tiles[cactusTop];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4;
      if (!tile[o + 3]) continue;
      const edge = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      let k = edge > 6.2 ? 0.78 : edge < 2.6 ? 1.16 : 1;
      if (edge > 4.2 && edge < 5.2) k *= 0.9;
      if ((x === 7 || x === 8) && (y === 2 || y === 13)) k *= 0.82;
      if ((y === 7 || y === 8) && (x === 2 || x === 13)) k *= 0.82;
      tile[o] = clamp(tile[o] * k, 0, 255);
      tile[o + 1] = clamp(tile[o + 1] * k, 0, 255);
      tile[o + 2] = clamp(tile[o + 2] * k, 0, 255);
    }
    writeTile(atlas.data, cactusTop, tile);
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
