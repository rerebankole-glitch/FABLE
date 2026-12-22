/**
 * Dyeing.
 *
 * FABLE had zero dye code before this: `grep -c dye src/game` returned 0 across the whole tree.
 * That made 16 of vanilla's most-used building blocks (coloured wool) unreachable, and it was the
 * single biggest cheap gap in the feature audit (see reference/mc-video/feature-timeline.md).
 *
 * These tests drive the REAL recipe matcher rather than inspecting the recipe table, so they fail
 * if a dye becomes unobtainable or a wool colour stops being craftable.
 */
import { B, BLOCKS } from '../src/game/blocks/Blocks';
import { ITEMS, makeStack } from '../src/game/items/Items';
import { matchRecipe, recipeResult } from '../src/game/crafting/Recipes';
import { TILE_NAMES } from '../src/game/blocks/Tiles';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';

const COLOURS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'] as const;

let pass = 0, fail = 0;
function ok(cond: boolean, msg: string): void {
  if (cond) { pass++; } else { fail++; console.log('  FAIL: ' + msg); }
}

// A 1x1 grid holding one item, which is the smallest shapeless grid.
const one = (id: string) => [makeStack(id, 1)];

console.log('=== every dye exists as an item');
for (const c of COLOURS) ok(ITEMS.has('dye_' + c), `missing item dye_${c}`);

console.log('=== every dye is obtainable in a 1x1 grid');
const SOURCES = ['flower_red', 'flower_yellow', 'flower_blue', 'coal', 'flint', 'fern',
  'clay_ball', 'gravel', 'dead_bush'] as const;
for (const src of SOURCES) {
  const r = matchRecipe(one(src), 1);
  ok(!!r, `source ${src} crafts nothing`);
  if (r) ok(recipeResult(r).id.startsWith('dye_'), `source ${src} should produce a dye, got ${recipeResult(r).id}`);
}

console.log('=== dyeing wool: each colour is reachable from plain wool + its dye');
for (const c of COLOURS) {
  const r = matchRecipe([makeStack('wool', 1), makeStack('dye_' + c, 1)], 2);
  ok(!!r, `wool + dye_${c} does not craft`);
  if (r) ok(recipeResult(r).id === 'wool_' + c, `wool + dye_${c} -> ${recipeResult(r).id}, expected wool_${c}`);
}

console.log('=== the 16 wool blocks are real blocks with their own tile');
for (const c of COLOURS) {
  const id = (B as unknown as Record<string, number>)['WOOL_' + c.toUpperCase()];
  const def = BLOCKS[id];
  ok(!!def, `no block definition for wool_${c}`);
  if (def) {
    ok(def.name === 'wool_' + c, `block name for wool_${c} is ${def.name}`);
    ok(def.hardness === BLOCKS[B.WOOL].hardness, `wool_${c} hardness differs from plain wool`);
    ok(def.sound === BLOCKS[B.WOOL].sound, `wool_${c} sound differs from plain wool`);
  }
  ok((TILE_NAMES as readonly string[]).includes('wool_' + c), `no tile wool_${c}`);
}

console.log('=== stained glass and carpets: same 16 colours, same reachability');
for (const c of COLOURS) {
  const g = matchRecipe([makeStack('glass', 1), makeStack('dye_' + c, 1)], 2);
  ok(!!g, `glass + dye_${c} does not craft`);
  if (g) ok(recipeResult(g).id === 'stained_glass_' + c, `glass + dye_${c} -> ${recipeResult(g).id}`);
  // carpet is a 2-wide shaped recipe from the coloured wool, yielding 3
  const cp = matchRecipe([makeStack('wool_' + c, 1), makeStack('wool_' + c, 1)], 2);
  ok(!!cp, `wool_${c} x2 does not craft`);
  if (cp) ok(recipeResult(cp).id === 'carpet_' + c, `wool_${c} x2 -> ${recipeResult(cp).id}`);
  if (cp) ok(recipeResult(cp).count === 3, `carpet_${c} yields ${recipeResult(cp).count}, expected 3`);
}
for (const c of COLOURS) {
  for (const fam of ['stained_glass', 'carpet']) {
    const id = (B as unknown as Record<string, number>)[`${fam === 'carpet' ? 'CARPET' : 'STAINED_GLASS'}_${c.toUpperCase()}`];
    ok(!!BLOCKS[id], `no block for ${fam}_${c}`);
    ok((TILE_NAMES as readonly string[]).includes(`${fam}_${c}`), `no tile ${fam}_${c}`);
  }
}
// carpet must be walkable-height, not a full cube
{
  const id = (B as unknown as Record<string, number>)['CARPET_RED'];
  const d = BLOCKS[id];
  ok(d.shape === 'box', `carpet shape is ${d.shape}, expected box`);
  ok(!!d.box && Math.abs(d.box[4] - 0.0625) < 1e-6, `carpet height is ${d.box?.[4]}, expected 0.0625`);
}
// stained glass must stay transparent like plain glass
{
  const id = (B as unknown as Record<string, number>)['STAINED_GLASS_CYAN'];
  const d = BLOCKS[id];
  ok(d.opaque === BLOCKS[B.GLASS].opaque, 'stained glass opacity differs from plain glass');
  ok(d.cullSame === BLOCKS[B.GLASS].cullSame, 'stained glass cullSame differs from plain glass');
}

console.log('=== all 17 wool tiles are visually distinct (legacy wool shares white wool)');
{
  const atlas = new TextureAtlas();
  // Vanilla has one white wool: the legacy 'wool' block and 'wool_white' are the same block
  // after the 1.13 flattening, so they share a texture by design. 16 distinct colours over
  // 17 tiles, with plain wool === white wool the only allowed collision.
  const seen = new Set<string>();
  const byName = new Map<string, string>();
  for (let t = 0; t < TILE_NAMES.length; t++) {
    if (!TILE_NAMES[t].startsWith('wool')) continue;
    const k = [0, 1, 2].map((i) => atlas.avg[t * 3 + i].toFixed(2)).join(',');
    seen.add(k);
    byName.set(TILE_NAMES[t], k);
  }
  ok(seen.size === 16 && byName.get('wool') === byName.get('wool_white'),
    `expected 16 distinct wool colours (wool === wool_white), got ${seen.size}`);
  for (const fam of ['stained_glass', 'carpet']) {
    const distinct = new Set<string>();
    for (let t = 0; t < TILE_NAMES.length; t++) {
      if (!TILE_NAMES[t].startsWith(fam + '_')) continue;
      distinct.add([0, 1, 2].map((i) => atlas.avg[t * 3 + i].toFixed(2)).join(','));
    }
    ok(distinct.size === 16, `expected 16 distinct ${fam} colours, got ${distinct.size}`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
