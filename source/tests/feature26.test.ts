import { B, BLOCKS, isLog, orientLog } from '../src/game/blocks/Blocks';
import { ITEMS } from '../src/game/items/Items';
import { RECIPES } from '../src/game/crafting/Recipes';
import { BIOME, BIOMES } from '../src/game/world/Biomes';
import { Generator, placeTree } from '../src/game/world/Generator';
import { MOBS } from '../src/game/entities/Entities';
import { JUKEBOX_PLAYLISTS, JUKEBOX_TRACKS, jukeboxAttenuation } from '../src/game/audio/Audio';

let passed = 0;
const ok = (condition: boolean, message: string): void => {
  if (!condition) throw new Error('FAIL: ' + message);
  passed++;
  console.log('PASS ' + message);
};

console.log('=== 2026 content registries');
for (const id of [
  B.GOLDEN_DANDELION, B.POPLAR_LOG, B.POPLAR_PLANKS, B.POPLAR_LEAVES, B.POPLAR_SAPLING,
  B.SULFUR_ORE, B.SULFUR_BLOCK, B.CINNABAR_ORE, B.CINNABAR_BLOCK, B.STRAW_BED, B.CUSHION,
  B.BRITTLE_ICE, B.JUKEBOX,
]) ok(!!BLOCKS[id], `${BLOCKS[id]?.name} is registered as a block`);
ok(ITEMS.has('name_tag') && RECIPES.some((r) => r.result.id === 'name_tag'), 'name tags are obtainable by crafting');
ok(RECIPES.some((r) => r.result.id === 'golden_dandelion'), 'golden dandelions are craftable');
ok(RECIPES.some((r) => r.result.id === 'straw_bed') && RECIPES.some((r) => r.result.id === 'cushion'), 'camp furnishings are craftable');
ok(isLog(B.POPLAR_LOG) && orientLog(B.POPLAR_LOG, 'x') === B.POPLAR_LOG_X, 'poplar logs preserve axis placement');
ok(!BLOCKS[B.BRITTLE_ICE].opaque && BLOCKS[B.BRITTLE_ICE].solid, 'brittle ice is transparent but supports the player');

console.log('=== poplar forest generation');
ok(BIOMES[BIOME.DAPPLED_FOREST].trees.includes('poplar'), 'dappled forest grows poplar trees');
const tree = new Map<string, number>();
placeTree('poplar', 0, 64, 0, () => 0.2, (x, y, z, id) => tree.set(`${x},${y},${z}`, id));
ok([...tree.values()].includes(B.POPLAR_LOG) && [...tree.values()].includes(B.POPLAR_LEAVES), 'poplar tree places its own trunk and canopy');

console.log('=== underground update features');
const generated = new Generator({ seed: 264, structures: false, worldType: 'default', dimension: 'overworld' }).generateChunk(0, 0);
const has = (id: number) => generated.data.includes(id);
ok(has(B.SULFUR_ORE), 'world generation includes sulfur ore');
ok(has(B.CINNABAR_ORE), 'world generation includes cinnabar ore');
ok(Object.hasOwn(MOBS, 'sulfur_cube') && Object.hasOwn(MOBS, 'frostbite_zombie'), 'sulfur cubes and frostbite zombies are registered mobs');

console.log('=== jukebox playlist behavior');
ok(JUKEBOX_PLAYLISTS.length > 1 && JUKEBOX_PLAYLISTS[0].tracks.length === JUKEBOX_TRACKS.length, 'jukebox exposes selectable soundtrack playlists');
const shippedTracks = new Set<string>(JUKEBOX_TRACKS);
ok(JUKEBOX_PLAYLISTS.every((p) => p.tracks.every((track) => shippedTracks.has(track))), 'jukebox playlists only reference shipped FABLE tracks');
ok(jukeboxAttenuation(0) === 1 && jukeboxAttenuation(16) === 0.5 && jukeboxAttenuation(32) === 0, 'jukebox volume fades with distance');

console.log(`\n${passed} passed, 0 failed`);
