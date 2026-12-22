import { createCanvas } from '@napi-rs/canvas';
(globalThis as any).document = { createElement: (t: string) => (t === 'canvas' ? createCanvas(64, 64) : {}) };
(globalThis as any).window = globalThis;
export { RECIPES, SMELTING, matchRecipe, recipeResult, consumeGrid } from '../src/game/crafting/Recipes';
export { itemDef, makeStack, ITEMS } from '../src/game/items/Items';
export { Generator, VOID_REGIONS, voidRegionIndex } from '../src/game/world/Generator';
export { Simplex } from '../src/game/world/Noise';
export { MOBS, Mob } from '../src/game/entities/Entities';
export { B, BLOCKS } from '../src/game/blocks/Blocks';
