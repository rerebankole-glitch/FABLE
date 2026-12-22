import type { ItemStack } from '../core/types';
import { matchesTag, makeStack } from '../items/Items';
import { B, BLOCKS } from '../blocks/Blocks';

export interface Recipe {
  id: string;
  result: { id: string; count: number };
  pattern?: string[];
  key?: Record<string, string>;
  ingredients?: string[];
}

export const RECIPES: Recipe[] = [];

function shaped(result: string, count: number, pattern: string[], key: Record<string, string>): void {
  RECIPES.push({ id: result + '_' + RECIPES.length, result: { id: result, count }, pattern, key });
}
function shapeless(result: string, count: number, ingredients: string[]): void {
  RECIPES.push({ id: result + '_' + RECIPES.length, result: { id: result, count }, ingredients });
}

// Wood
for (const w of ['oak', 'birch', 'spruce', 'dark', 'poplar']) shapeless(`${w}_planks`, 4, [`${w}_log`]);
shapeless('oak_planks', 4, ['stripped_log']);
shaped('stick', 4, ['P', 'P'], { P: 'tag:planks' });
shaped('crafting_table', 1, ['PP', 'PP'], { P: 'tag:planks' });
shaped('torch', 4, ['C', 'S'], { C: 'tag:coal', S: 'stick' });
shaped('chest', 1, ['PPP', 'P P', 'PPP'], { P: 'tag:planks' });
shaped('barrel', 1, ['PSP', 'P P', 'PSP'], { P: 'tag:planks', S: 'oak_slab' });
shaped('furnace', 1, ['CCC', 'C C', 'CCC'], { C: 'cobblestone' });
shaped('ladder', 3, ['S S', 'SSS', 'S S'], { S: 'stick' });
shaped('oak_door', 3, ['PP', 'PP', 'PP'], { P: 'tag:planks' });
shaped('oak_fence', 3, ['PSP', 'PSP'], { P: 'tag:planks', S: 'stick' });
shaped('oak_slab', 6, ['PPP'], { P: 'tag:planks' });
shaped('stone_slab', 6, ['SSS'], { S: 'stone' });
shaped('cobblestone_slab', 6, ['CCC'], { C: 'cobblestone' });

// ---- Building families -------------------------------------------------------------------------
// Standard voxel-game shapes: stairs from a staircase pattern (mirrored automatically by the
// matcher), walls and gates from their material, trapdoors from planks.
shaped('oak_stairs', 4, ['P  ', 'PP ', 'PPP'], { P: 'tag:planks' });
shaped('stone_stairs', 4, ['S  ', 'SS ', 'SSS'], { S: 'stone' });
shaped('cobblestone_stairs', 4, ['C  ', 'CC ', 'CCC'], { C: 'cobblestone' });
shaped('stone_brick_stairs', 4, ['B  ', 'BB ', 'BBB'], { B: 'stone_bricks' });
shaped('cobblestone_wall', 6, ['CCC', 'CCC'], { C: 'cobblestone' });
shaped('stone_brick_wall', 6, ['BBB', 'BBB'], { B: 'stone_bricks' });
shaped('oak_gate', 1, ['SPS', 'SPS'], { S: 'stick', P: 'tag:planks' });
shaped('oak_trapdoor', 2, ['PPP', 'PPP'], { P: 'tag:planks' });
shaped('birch_slab', 6, ['PPP'], { P: 'birch_planks' });
shaped('spruce_slab', 6, ['PPP'], { P: 'spruce_planks' });
shaped('deep_stone_slab', 6, ['DDD'], { D: 'deep_stone' });
shaped('stone_brick_slab', 6, ['SSS'], { S: 'stone_bricks' });
shaped('stone_bricks', 4, ['SS', 'SS'], { S: 'stone' });
shaped('bricks', 4, ['BB', 'BB'], { B: 'brick' });
shaped('sandstone', 1, ['SS', 'SS'], { S: 'sand' });
shaped('bed', 1, ['WWW', 'PPP'], { W: 'wool', P: 'tag:planks' });
shaped('straw_bed', 1, ['WWW', 'PPP'], { W: 'wheat', P: 'tag:planks' });
shaped('cushion', 1, ['WW', 'WW'], { W: 'wool' });
shaped('wool', 1, ['SS', 'SS'], { S: 'string' });

// ---- dyeing -------------------------------------------------------------------------------
// One recipe per colour: any wool plus that dye, shapeless, yielding one coloured wool. Doing it
// this way (rather than 16 bespoke patterns) keeps the table honest and means a new colour only
// needs one line. `wool` itself stays the undyed starting point.
const WOOL_COLOURS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
for (const c of WOOL_COLOURS) shapeless('wool_' + c, 1, ['wool', 'dye_' + c]);
// Stained glass and carpets, same one-recipe-per-colour shape as the wool above.
// Carpets yield 3, matching vanilla, so a single dye covers a room's worth of floor.
for (const c of WOOL_COLOURS) {
  shapeless('stained_glass_' + c, 1, ['glass', 'dye_' + c]);
  shaped('carpet_' + c, 3, ['WW'], { W: 'wool_' + c });
}
// Reverse direction: strip the colour back to plain wool? No -- vanilla cannot do that, and
// inventing it would quietly change the economy. Dye is a one-way cost.

// ---- dye sources --------------------------------------------------------------------------
// Dye needs a source or the whole system is decorative. These are deliberately cheap and use
// things the world already generates: flowers for the three primaries, and ore/plant matter for
// the rest. Vanilla's exact sources (lapis, ink sacs, cacti) do not all exist here yet, so this
// is honest about substituting rather than pretending to match.
for (const [flower, dye] of [[B.FLOWER_RED, 'red'], [B.FLOWER_YELLOW, 'yellow'], [B.FLOWER_BLUE, 'blue']] as const) {
  void flower;
  shapeless('dye_' + dye, 2, [BLOCKS[flower].name]);
}
shapeless('dye_black', 2, ['coal']);
// dead_bush, not oak_log: oak_log is already a 1-ingredient planks recipe, and a second
// 1-ingredient recipe on the same grid cell would silently shadow whichever lost.
shapeless('dye_brown', 2, ['dead_bush']);
shapeless('dye_white', 2, ['flint']);
shapeless('dye_green', 2, ['fern']);
shapeless('dye_light_gray', 2, ['clay_ball']);
shapeless('dye_gray', 2, ['gravel']);
shaped('lantern', 1, ['I', 'T'], { I: 'iron_ingot', T: 'torch' });
shaped('lumen_block', 1, ['LL', 'LL'], { L: 'lumen_shard' });
shaped('glass', 1, ['SS', 'SS'], { S: 'glass' });
shaped('snow_block', 1, ['SS', 'SS'], { S: 'snowball' });
shaped('ice_ball', 2, ['SI'], { S: 'snowball', I: 'ice' });
shaped('packed_ice', 1, ['II', 'II'], { I: 'ice' });
shaped('blue_ice', 1, ['PPP', 'PPP', 'PPP'], { P: 'packed_ice' });
shaped('mossy_cobblestone', 1, ['C', 'F'], { C: 'cobblestone', F: 'fern' });
shapeless('fire_striker', 1, ['iron_ingot', 'flint']);
shaped('name_tag', 1, ['SI'], { S: 'string', I: 'iron_ingot' });
shapeless('golden_dandelion', 1, ['flower_yellow', 'gold_ingot']);
shaped('sulfur_block', 1, ['SSS', 'SSS', 'SSS'], { S: 'sulfur' });
shaped('cinnabar_block', 1, ['CCC', 'CCC', 'CCC'], { C: 'cinnabar' });
shapeless('mushroom_stew', 1, ['mushroom_brown', 'mushroom_red']);
shaped('bread', 1, ['WWW'], { W: 'wheat' });
shaped('honey_apple', 1, ['GGG', 'GAG', 'GGG'], { G: 'gold_ingot', A: 'apple' });
shaped('bow', 1, [' SW', 'S W', ' SW'], { S: 'stick', W: 'string' });
shaped('shield', 1, ['PIP', 'PPP', ' P '], { P: 'tag:planks', I: 'iron_ingot' });
shaped('arrow', 4, ['F', 'S', 'E'], { F: 'flint', S: 'stick', E: 'feather' });
shaped('voidstone', 4, ['EOE', 'OEO', 'EOE'], { E: 'ember_dust', O: 'cobblestone' });
// Voidsteel: Wyrm essence folded into iron — the Emberdeep's answer to netherite.
shapeless('voidsteel_ingot', 1, ['void_essence', 'void_essence', 'iron_ingot']);
shaped('rune_altar', 1, ['CLC', 'SVS', 'SSS'], { C: 'sky_crystal', L: 'lumen_shard', S: 'stone_bricks', V: 'voidstone' });
// Spark circuitry. Dust is the cheap bulk item; everything else is a small step up from it, so a
// player who has found ember and copper can wire a door the same session.
shapeless('spark_dust', 4, ['ember_dust', 'copper_ingot']);
shaped('spark_torch', 2, ['D', 'S'], { D: 'spark_dust', S: 'stick' });
shaped('spark_lever', 1, ['S', 'C'], { S: 'stick', C: 'cobblestone' });
shaped('spark_plate', 1, ['CC'], { C: 'cobblestone' });
shaped('shunt', 1, ['PPP', 'CIC', 'CDC'], { P: 'tag:planks', C: 'cobblestone', I: 'iron_ingot', D: 'spark_dust' });

// Alchemy. The flask comes from glass; the hearth is the station that steeps draughts.
shaped('glass_flask', 3, ['G G', ' G '], { G: 'glass' });
shaped('brewing_hearth', 1, [' E ', 'SCS', 'SSS'], { E: 'ember_dust', S: 'stone_bricks', C: 'sky_crystal' });

// The pail: three ingots beaten into a bowl.
shaped('pail', 1, ['I I', ' I '], { I: 'iron_ingot' });

// Trackway, the Ore Cart and the Skiff. Track is made in long runs, the way it is consumed.
shaped('trackway', 16, ['I I', 'ISI', 'I I'], { I: 'iron_ingot', S: 'stick' });
shaped('ore_cart', 1, ['I I', 'III'], { I: 'iron_ingot' });
shaped('skiff', 1, ['P P', 'PPP'], { P: 'tag:planks' });
// The Mending Stone: fuse two worn tools into one, or grind a rune back off.
shaped('mending_stone', 1, ['III', 'SSS', 'SSS'], { I: 'iron_ingot', S: 'stone_bricks' });
shaped('jukebox', 1, ['PPP', 'PCP', 'PPP'], { P: 'tag:planks', C: 'copper_ingot' });

// The Ancient Blade: a trophy weapon, priced to match. Crystal for the blade, voidstone for the
// core, a lumen shard in the pommel.
shaped('ancient_blade', 1, [' C ', 'CLC', ' V '], { C: 'sky_crystal', L: 'lumen_shard', V: 'voidstone' });

shapeless('wheat_seeds', 1, ['wheat']);
shapeless('melon_slice', 4, ['melon']);
shaped('melon', 1, ['MMM', 'MMM', 'MMM'], { M: 'melon_slice' });

// Tools
const TOOL_MATS: Record<string, string> = {
  wood: 'tag:planks', stone: 'tag:stone_tool_material', copper: 'copper_ingot', iron: 'iron_ingot', gold: 'gold_ingot', crystal: 'sky_crystal', diamond: 'diamond', netherite: 'netherite_ingot', voidsteel: 'voidsteel_ingot',
};
for (const [tier, m] of Object.entries(TOOL_MATS)) {
  shaped(`${tier}_pickaxe`, 1, ['MMM', ' S ', ' S '], { M: m, S: 'stick' });
  shaped(`${tier}_axe`, 1, ['MM', 'MS', ' S'], { M: m, S: 'stick' });
  shaped(`${tier}_shovel`, 1, ['M', 'S', 'S'], { M: m, S: 'stick' });
  shaped(`${tier}_hoe`, 1, ['MM', ' S', ' S'], { M: m, S: 'stick' });
  shaped(`${tier}_sword`, 1, ['M', 'M', 'S'], { M: m, S: 'stick' });
  shaped(`${tier}_spear`, 1, ['  M', ' S ', 'S  '], { M: m, S: 'stick' });
}
shaped('mace', 1, ['III', ' S ', ' S '], { I: 'iron_ingot', S: 'stick' });
shaped('throwing_disk', 1, [' I ', 'I I', ' I '], { I: 'iron_ingot' });
shapeless('mace', 1, ['heavy_core', 'breeze_rod', 'breeze_rod', 'breeze_rod']);
shaped('bucket', 1, ['I I', ' I '], { I: 'iron_ingot' });
shaped('compass', 1, [' I ', 'IRI', ' I '], { I: 'iron_ingot', R: 'redstone' });
shaped('clock', 1, [' G ', 'GRG', ' G '], { G: 'gold_ingot', R: 'redstone' });
shapeless('paper', 3, ['sugar_cane', 'sugar_cane', 'sugar_cane']);
shapeless('book', 1, ['paper', 'paper', 'paper', 'leather']);
shaped('shears', 1, [' I', 'I '], { I: 'iron_ingot' });
shaped('flint_and_steel', 1, ['IF'], { I: 'iron_ingot', F: 'flint' });
shaped('fishing_rod', 1, ['  S', ' ST', 'ST '], { S: 'stick', T: 'string' });
shaped('brush', 1, [' F ', ' C ', ' S '], { F: 'feather', C: 'copper_ingot', S: 'stick' });
shaped('spyglass', 1, [' A ', ' C ', ' C '], { A: 'amethyst_shard', C: 'copper_ingot' });
shaped('crossbow', 1, ['S S', 'STS', ' I '], { S: 'stick', T: 'string', I: 'iron_ingot' });
shapeless('lead', 2, ['string', 'string', 'string', 'string', 'slime_ball']);
shaped('turtle_shell', 1, ['SS', 'SS'], { S: 'turtle_scute' });
shaped('wolf_armor', 1, ['SSS', 'SSS'], { S: 'armadillo_scute' });
shapeless('eye_of_ender', 1, ['ender_pearl', 'blaze_powder']);
shaped('end_crystal', 1, ['GGG', 'GEG', 'GTG'], { G: 'glass', E: 'eye_of_ender', T: 'ghast_tear' });
shaped('golden_carrot', 1, ['NNN', 'NCN', 'NNN'], { N: 'gold_nugget', C: 'carrot' });
shaped('golden_apple', 1, ['GGG', 'GAG', 'GGG'], { G: 'gold_ingot', A: 'apple' });
shaped('glistering_melon_slice', 1, ['GGG', 'GMG', 'GGG'], { G: 'gold_nugget', M: 'melon_slice' });
shapeless('cookie', 8, ['wheat', 'wheat', 'dye_brown']);
shapeless('pumpkin_pie', 1, ['pumpkin', 'sugar', 'egg']);
shaped('beetroot_soup', 1, ['TTT', 'TTT', ' B '], { T: 'beetroot', B: 'bowl' });
shapeless('rabbit_stew', 1, ['bowl', 'cooked_rabbit', 'carrot', 'baked_potato']);
shaped('bowl', 4, ['P P', ' P '], { P: 'tag:planks' });
shaped('heart_of_the_sea', 1, ['CSC', 'SNS', 'CSC'], { C: 'prismarine_crystals', S: 'prismarine_shard', N: 'nautilus_shell' });
shapeless('fermented_spider_eye', 1, ['spider_eye', 'sugar', 'brown_mushroom']);
shapeless('suspicious_stew', 1, ['bowl', 'sweet_berries', 'brown_mushroom']);
shaped('trident', 1, ['P P', ' P ', ' S '], { P: 'prismarine_shard', S: 'stick' });
// Armor
const ARMOR_MATS: Record<string, string> = { leather: 'leather', iron: 'iron_ingot', gold: 'gold_ingot', crystal: 'sky_crystal', diamond: 'diamond', netherite: 'netherite_ingot', voidsteel: 'voidsteel_ingot' };
for (const [tier, m] of Object.entries(ARMOR_MATS)) {
  shaped(`${tier}_helmet`, 1, ['AAA', 'A A'], { A: m });
  shaped(`${tier}_chestplate`, 1, ['A A', 'AAA', 'AAA'], { A: m });
  shaped(`${tier}_leggings`, 1, ['AAA', 'A A', 'A A'], { A: m });
  shaped(`${tier}_boots`, 1, ['A A', 'A A'], { A: m });
}

export interface SmeltRecipe { result: string; count: number; xp: number; time: number }
export const SMELTING: Record<string, SmeltRecipe> = {
  raw_iron: { result: 'iron_ingot', count: 1, xp: 1, time: 10 },
  raw_copper: { result: 'copper_ingot', count: 1, xp: 1, time: 10 },
  raw_gold: { result: 'gold_ingot', count: 1, xp: 1, time: 10 },
  iron_ore: { result: 'iron_ingot', count: 1, xp: 1, time: 10 },
  copper_ore: { result: 'copper_ingot', count: 1, xp: 1, time: 10 },
  gold_ore: { result: 'gold_ingot', count: 1, xp: 1, time: 10 },
  sand: { result: 'glass', count: 1, xp: 0.2, time: 10 },
  red_sand: { result: 'glass', count: 1, xp: 0.2, time: 10 },
  cobblestone: { result: 'stone', count: 1, xp: 0.1, time: 10 },
  clay_ball: { result: 'brick', count: 1, xp: 0.3, time: 10 },
  clay: { result: 'terracotta', count: 1, xp: 0.3, time: 10 },
  oak_log: { result: 'charcoal', count: 1, xp: 0.2, time: 10 },
  birch_log: { result: 'charcoal', count: 1, xp: 0.2, time: 10 },
  spruce_log: { result: 'charcoal', count: 1, xp: 0.2, time: 10 },
  dark_log: { result: 'charcoal', count: 1, xp: 0.2, time: 10 },
  potato: { result: 'baked_potato', count: 1, xp: 0.3, time: 10 },
  raw_beef: { result: 'cooked_beef', count: 1, xp: 0.3, time: 10 },
  raw_mutton: { result: 'cooked_mutton', count: 1, xp: 0.3, time: 10 },
  raw_porkchop: { result: 'cooked_porkchop', count: 1, xp: 0.3, time: 10 },
  raw_chicken: { result: 'cooked_chicken', count: 1, xp: 0.3, time: 10 },
  cactus: { result: 'lumen_shard', count: 1, xp: 0.5, time: 10 },
  hellstone: { result: 'ember_dust', count: 1, xp: 0.2, time: 10 },
};

function ingredientMatches(ing: string, id: string): boolean {
  if (ing.startsWith('tag:')) return matchesTag(ing.slice(4), id);
  return ing === id;
}

/** Find the matching recipe for a square crafting grid (size 2 or 3). */
export function matchRecipe(grid: (ItemStack | null)[], size: number): Recipe | null {
  let minX = size, minY = size, maxX = -1, maxY = -1, count = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (grid[y * size + x]) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); count++; }
  }
  if (count === 0) return null;
  const w = maxX - minX + 1, h = maxY - minY + 1;
  for (const r of RECIPES) {
    if (r.pattern) {
      const ph = r.pattern.length, pw = Math.max(...r.pattern.map((p) => p.length));
      if (pw !== w || ph !== h || pw > size || ph > size) continue;
      for (const mirror of [false, true]) {
        let ok = true;
        for (let y = 0; y < h && ok; y++) for (let x = 0; x < w; x++) {
          const px = mirror ? w - 1 - x : x;
          const ch = r.pattern[y][px] ?? ' ';
          const cell = grid[(y + minY) * size + (x + minX)];
          if (ch === ' ') { if (cell) { ok = false; break; } continue; }
          const ing = r.key![ch];
          if (!cell || !ing || !ingredientMatches(ing, cell.id)) { ok = false; break; }
        }
        if (ok) return r;
      }
    } else if (r.ingredients) {
      if (r.ingredients.length !== count) continue;
      const remaining = [...r.ingredients];
      let ok = true;
      for (const cell of grid) {
        if (!cell) continue;
        const idx = remaining.findIndex((ing) => ingredientMatches(ing, cell.id));
        if (idx < 0) { ok = false; break; }
        remaining.splice(idx, 1);
      }
      if (ok && remaining.length === 0) return r;
    }
  }
  return null;
}

export function recipeResult(r: Recipe): ItemStack {
  const s = makeStack(r.result.id, r.result.count);
  return s;
}

/** Consume one of each ingredient from the grid. */
export function consumeGrid(grid: (ItemStack | null)[]): void {
  for (let i = 0; i < grid.length; i++) {
    const s = grid[i];
    if (!s) continue;
    s.count--;
    if (s.count <= 0) grid[i] = null;
  }
}
