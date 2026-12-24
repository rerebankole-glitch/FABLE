import { B, BLOCKS, isLog, orientLog } from '../src/game/blocks/Blocks';
import { ITEMS } from '../src/game/items/Items';
import { RECIPES } from '../src/game/crafting/Recipes';
import { BIOME, BIOMES } from '../src/game/world/Biomes';
import { Generator, placeTree } from '../src/game/world/Generator';
import { MOBS, coldCubeWaterTrail, findBlueIceForSulfurCube, isColdCubeSlidingSurface, selectCaveHostile, sulfurCubeArchetypeForAbsorption } from '../src/game/entities/Entities';
import { JUKEBOX_PLAYLISTS, JUKEBOX_TRACKS, jukeboxAttenuation } from '../src/game/audio/Audio';
import { Environment, buildVoxelCloudTile } from '../src/game/renderer/Environment';
import { CHUNK_FRAG } from '../src/game/renderer/Shaders';
import { DEFAULT_SETTINGS } from '../src/game/core/Settings';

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
  B.BRITTLE_ICE, B.BLUE_ICE, B.FROSTED_ICE, B.JUKEBOX,
]) ok(!!BLOCKS[id], `${BLOCKS[id]?.name} is registered as a block`);
ok(ITEMS.has('name_tag') && RECIPES.some((r) => r.result.id === 'name_tag'), 'name tags are obtainable by crafting');
ok(ITEMS.has('ice_ball') && RECIPES.some((r) => r.result.id === 'ice_ball'), 'Ice Balls are registered and craftable');
ok(ITEMS.has('blue_ice') && RECIPES.some((r) => r.result.id === 'blue_ice'), 'Blue Ice can be crafted from Packed Ice and used to form the cold archetype');
ok(!ITEMS.has('frosted_ice') && BLOCKS[B.FROSTED_ICE].solid, 'Frosted Ice is a temporary solid block, not a placeable inventory item');
ok(RECIPES.some((r) => r.result.id === 'golden_dandelion'), 'golden dandelions are craftable');
ok(RECIPES.some((r) => r.result.id === 'straw_bed') && RECIPES.some((r) => r.result.id === 'cushion'), 'camp furnishings are craftable');
ok(isLog(B.POPLAR_LOG) && orientLog(B.POPLAR_LOG, 'x') === B.POPLAR_LOG_X, 'poplar logs preserve axis placement');
ok(!BLOCKS[B.BRITTLE_ICE].opaque && BLOCKS[B.BRITTLE_ICE].solid, 'brittle ice is transparent but supports the player');

console.log('=== poplar forest generation');
ok(BIOMES[BIOME.DAPPLED_FOREST].trees.includes('poplar'), 'dappled forest grows poplar trees');
const tree = new Map<string, number>();
placeTree('poplar', 0, 64, 0, () => 0.2, (x, y, z, id) => tree.set(`${x},${y},${z}`, id));
ok([...tree.values()].includes(B.POPLAR_LOG) && [...tree.values()].includes(B.POPLAR_LEAVES), 'poplar tree places its own trunk and canopy');

console.log('=== superflat generation');
const flatChunk = new Generator({ seed: 781, structures: false, worldType: 'flat', dimension: 'overworld' }).generateChunk(0, 0);
let flatGaps = 0;
for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
  const base = (x * 16 + z) * 128;
  for (let y = 1; y <= 64; y++) if (flatChunk.data[base + y] === B.AIR) { flatGaps++; break; }
}
ok(flatGaps === 0, 'Superflat keeps continuous build layers instead of noise-carved caves and ravines');

console.log('=== underground update features');
const generated = new Generator({ seed: 264, structures: false, worldType: 'default', dimension: 'overworld' }).generateChunk(0, 0);
const has = (id: number) => generated.data.includes(id);
ok(has(B.SULFUR_ORE), 'world generation includes sulfur ore');
ok(has(B.CINNABAR_ORE), 'world generation includes cinnabar ore');
const frozenChunk = new Generator({ seed: 264, structures: false, worldType: 'default', dimension: 'overworld' }).generateChunk(-29, 28);
ok(frozenChunk.data.includes(B.BRITTLE_ICE) && frozenChunk.data.includes(B.PACKED_ICE), 'cold caves generate brittle and packed ice formations');
ok(Object.hasOwn(MOBS, 'sulfur_cube') && Object.hasOwn(MOBS, 'cold_sulfur_cube') && Object.hasOwn(MOBS, 'frostbite_zombie'), 'sulfur cubes, cold sulfur cubes, and frostbite zombies are registered mobs');
ok(selectCaveHostile(0.1, true, true, 20) === 'sulfur_cube', 'cold sulfur caves naturally spawn the regular Sulfur Cube archetype');
ok(selectCaveHostile(0.1, false, true, 20) === 'sulfur_cube', 'warm sulfur caves naturally spawn regular Sulfur Cubes');
ok(selectCaveHostile(0.1, true, false, 20) === 'frostbite_zombie', 'cold caves retain Frostbite Zombie spawns');
ok(sulfurCubeArchetypeForAbsorption('sulfur_cube', B.BLUE_ICE) === 'cold_sulfur_cube', 'absorbing Blue Ice upgrades a Sulfur Cube to the Cold archetype');
ok(sulfurCubeArchetypeForAbsorption('sulfur_cube', B.ICE) === null && sulfurCubeArchetypeForAbsorption('cold_sulfur_cube', B.BLUE_ICE) === null, 'only a regular Sulfur Cube can absorb Blue Ice to change archetype');
ok(MOBS.cold_sulfur_cube.speed > MOBS.sulfur_cube.speed, 'Cold Sulfur Cubes are faster than regular Sulfur Cubes');
ok(isColdCubeSlidingSurface(B.BLUE_ICE) && isColdCubeSlidingSurface(B.FROSTED_ICE) && !isColdCubeSlidingSurface(B.STONE), 'Cold Sulfur Cubes keep their sliding momentum on ice');
const touchIce = new Map<string, number>([['3,64,4', B.BLUE_ICE]]);
const touchWorld = { getBlock: (x: number, y: number, z: number) => touchIce.get(`${x},${y},${z}`) ?? B.AIR };
const absorbedIce = findBlueIceForSulfurCube(touchWorld, 3.5, 65, 4.5);
ok(absorbedIce?.x === 3 && absorbedIce.y === 64 && absorbedIce.z === 4, 'Sulfur Cube absorption finds Blue Ice under its feet');
ok(findBlueIceForSulfurCube({ getBlock: () => B.AIR }, 3.5, 65, 4.5) === null, 'Sulfur Cubes do not transform without nearby Blue Ice');
const waterWorld = { getBlock: (x: number, y: number, z: number) => x === 3 && y === 64 && z === 4 ? B.WATER : B.AIR };
const frostTrail = coldCubeWaterTrail(waterWorld, 'cold_sulfur_cube', 3.5, 65, 4.5, 0.5);
ok(frostTrail?.x === 3 && frostTrail.y === 64 && frostTrail.z === 4, 'a moving Cold Sulfur Cube creates frosted ice over water');
ok(coldCubeWaterTrail(waterWorld, 'cold_sulfur_cube', 3.5, 65, 4.5, 0.1) === null && coldCubeWaterTrail(waterWorld, 'sulfur_cube', 3.5, 65, 4.5, 1) === null, 'stationary or regular Sulfur Cubes leave water unchanged');

console.log('=== jukebox playlist behavior');
ok(JUKEBOX_PLAYLISTS.length > 1 && JUKEBOX_PLAYLISTS[0].tracks.length === JUKEBOX_TRACKS.length, 'jukebox exposes selectable soundtrack playlists');
const shippedTracks = new Set<string>(JUKEBOX_TRACKS);
ok(JUKEBOX_PLAYLISTS.every((p) => p.tracks.every((track) => shippedTracks.has(track))), 'jukebox playlists only reference shipped FABLE tracks');
const flurry = JUKEBOX_PLAYLISTS.find((playlist) => playlist.name === 'Flurry');
ok(!!flurry && flurry.tracks.length >= 3 && flurry.tracks.every((track) => shippedTracks.has(track)), 'Flurry playlist references shipped FABLE tracks');
ok(jukeboxAttenuation(0) === 1 && jukeboxAttenuation(16) === 0.5 && jukeboxAttenuation(32) === 0, 'jukebox volume fades with distance');

console.log('=== cold-weather fog');
const fog = new Environment();
const clearFogRange = fog.fogRange(12);
fog.cold = true;
fog.weatherIntensity = 1;
const coldStormRange = fog.fogRange(12);
ok(coldStormRange[1] < clearFogRange[1], 'cold storms pull the fog edge inward for reduced visibility');
fog.weatherIntensity = 0;
fog.coldCave = true;
const iceCaveRange = fog.fogRange(12);
ok(iceCaveRange[0] < clearFogRange[0] && iceCaveRange[1] < clearFogRange[1], 'ice caves use shorter, cool-toned fog distances');
fog.underwater = true;
const underwaterRange = fog.fogRange(12);
ok(underwaterRange[1] < iceCaveRange[1], 'underwater fog retains priority over the cold-cave profile');

console.log('=== Improved Fog video setting');
ok(DEFAULT_SETTINGS.improvedFog, 'Improved Fog defaults on for new settings profiles');
ok(CHUNK_FRAG.includes('if (uImprovedFog > 0.5)') && CHUNK_FRAG.includes('mix(uFogSkyHorizon, uFogSkyTop, skyT)'), 'terrain fog can blend toward the vertical sky gradient');

console.log('=== shader-reference clouds');
const cloudTileA = buildVoxelCloudTile(731, 0.54);
const cloudTileB = buildVoxelCloudTile(731, 0.54);
const cloudPositionsA = cloudTileA.getAttribute('position').array;
const cloudPositionsB = cloudTileB.getAttribute('position').array;
ok(cloudTileA.getAttribute('position').count > 0, 'fancy clouds create an extruded cloud surface');
ok(cloudTileA.getAttribute('color').count === cloudTileA.getAttribute('position').count, 'voxel cloud faces carry per-face sky shading');
ok(cloudPositionsA.length === cloudPositionsB.length && cloudPositionsA.every((v, i) => v === cloudPositionsB[i]), 'voxel cloud tiles are deterministic for the same seed');
const cloudTileOther = buildVoxelCloudTile(732, 0.54);
ok(cloudTileOther.getAttribute('position').array.some((v, i) => v !== cloudPositionsA[i]), 'different cloud seeds produce distinct silhouettes');
ok(!!cloudTileA.boundingSphere && Number.isFinite(cloudTileA.boundingSphere.radius), 'voxel cloud tile has a finite bound for rendering');
cloudTileA.dispose(); cloudTileB.dispose(); cloudTileOther.dispose();

console.log(`\n${passed} passed, 0 failed`);
