import { B, BLOCKS, type ToolKind } from '../blocks/Blocks';
import type { ItemStack } from '../core/types';

export type ItemType = 'block' | 'tool' | 'food' | 'material' | 'armor' | 'bow' | 'shield' | 'misc';

export interface ToolStats { kind: ToolKind; tier: number; speed: number; damage: number; durability: number }
export interface ArmorStats { slot: number; defense: number; durability: number }
export interface FoodStats { hunger: number; saturation: number; effect?: 'regen' | 'speed' | 'strength' }

export interface ItemDef {
  id: string;
  name: string;
  type: ItemType;
  block?: number;
  maxStack: number;
  tool?: ToolStats;
  armor?: ArmorStats;
  food?: FoodStats;
  fuel?: number;
  /** spawn eggs: the mob type this hatches when used */
  spawnMob?: string;
  icon: { art: string; colors?: Record<string, string> } | { block: number };
  desc?: string;
}

export const ITEMS = new Map<string, ItemDef>();

export function add(def: ItemDef): void {
  ITEMS.set(def.id, def);
}

// Block items
for (const b of BLOCKS) {
  if (!b.hasItem || b.id === B.AIR) continue;
  add({
    id: b.name, name: b.label, type: 'block', block: b.id, maxStack: 64, icon: { block: b.id },
    fuel: b.flammable ? (b.name.includes('log') ? 15 : b.name.includes('planks') ? 15 : b.name.includes('sapling') ? 5 : b.flammable ? 10 : undefined) : undefined,
  });
}
ITEMS.get('coal_ore')!.fuel = undefined;

const mat = (id: string, name: string, art: string, colors: Record<string, string>, extra: Partial<ItemDef> = {}) =>
  add({ id, name, type: 'material', maxStack: 64, icon: { art, colors }, ...extra });

// ---- dyes -------------------------------------------------------------------------------
// 16 dyes in vanilla's order. Each is a small pinch of colour drawn with the same icon art and
// only the palette swapped, which is exactly how vanilla's dye sprites relate to one another.
// They exist so wool, beds and glass can be coloured -- see the dyeing recipes in Recipes.ts.
const DYE_COLOURS: [string, string, string, string][] = [
  ['white', 'White Dye', '#f0f4f4', '#c8d0d0'],
  ['orange', 'Orange Dye', '#f07613', '#c05a08'],
  ['magenta', 'Magenta Dye', '#bd44b3', '#8e2c86'],
  ['light_blue', 'Light Blue Dye', '#3aafd9', '#2487ab'],
  ['yellow', 'Yellow Dye', '#f8c627', '#c99a14'],
  ['lime', 'Lime Dye', '#70b919', '#548c10'],
  ['pink', 'Pink Dye', '#ed8dac', '#c46886'],
  ['gray', 'Gray Dye', '#3e4447', '#282c2e'],
  ['light_gray', 'Light Gray Dye', '#8e8e86', '#6a6a63'],
  ['cyan', 'Cyan Dye', '#158991', '#0c666c'],
  ['purple', 'Purple Dye', '#792aac', '#571d7d'],
  ['blue', 'Blue Dye', '#35399d', '#242870'],
  ['brown', 'Brown Dye', '#724728', '#523018'],
  ['green', 'Green Dye', '#546d1b', '#3d5011'],
  ['red', 'Red Dye', '#a12722', '#7a1a16'],
  ['black', 'Black Dye', '#141519', '#000000'],
];
for (const [key, label, A, B] of DYE_COLOURS) mat('dye_' + key, label, 'powder', { A, B, C: A });

mat('stick', 'Stick', 'stick', { A: '#8a6a3a', B: '#6a4a24' }, { fuel: 5 });
mat('coal', 'Coal', 'lump', { A: '#2a2a2a', B: '#141414', C: '#404040' }, { fuel: 80 });
mat('charcoal', 'Charcoal', 'lump', { A: '#3a3028', B: '#1c1814', C: '#504840' }, { fuel: 80 });
mat('raw_copper', 'Raw Copper', 'chunk', { A: '#c87a45', B: '#9a5a30', C: '#e0a070', o: '#7a4a26' });
mat('copper_ingot', 'Copper Ingot', 'ingot', { A: '#d88a55', B: '#a0603a', C: '#f0b080' });
mat('raw_iron', 'Raw Iron', 'chunk', { A: '#dcb090', B: '#a88070', C: '#f0d0b0', o: '#8a6a52' });
mat('iron_ingot', 'Iron Ingot', 'ingot', { A: '#a8a8a8', B: '#5f5f5f', C: '#dedede' });
mat('raw_gold', 'Raw Gold', 'chunk', { A: '#f2d243', B: '#b89a20', C: '#fff0a0', o: '#8a6420' });
mat('gold_ingot', 'Gold Ingot', 'ingot', { A: '#f6d64a', B: '#c0a020', C: '#fff6b0' });
mat('ember_dust', 'Ember Dust', 'dust', { A: '#f04a20', B: '#a02a10', C: '#ffa060' });
mat('sulfur', 'Sulfur', 'dust', { A: '#d8d044', B: '#989020', C: '#f0e878' });
mat('cinnabar', 'Cinnabar', 'lump', { A: '#c83a38', B: '#801c22', C: '#f07058' });
mat('name_tag', 'Name Tag', 'tag', { A: '#ead2a4', B: '#c0a068', C: '#f8ecc4', D: '#8a6a3e', M: '#5a4020' }, { desc: 'Use on a creature to give it a persistent name.' });
// Creeper gunpowder, using the same dust sprite as every other powder so the icon set stays coherent.
mat('gunpowder', 'Gunpowder', 'dust', { A: '#8a8a84', B: '#5a5a56', C: '#b8b8b0' });
mat('ender_pearl', 'Ender Pearl', 'orb', { A: '#256b58', B: '#15594d', C: '#5fae94' });
mat('slimeball', 'Slimeball', 'orb', { A: '#8ad86a', B: '#4a9a30', C: '#c0f0a0' });
mat('sky_crystal', 'Sky Crystal', 'gem', { A: '#5fe8e0', B: '#2aa8a0', C: '#d0fffc' });
mat('lumen_shard', 'Lumen Shard', 'dust', { A: '#f6e27a', B: '#c0a030', C: '#fff8c0' });
mat('flint', 'Flint', 'lump', { A: '#3a3a3a', B: '#202020', C: '#5a5a5a' });
mat('string', 'String', 'string', { A: '#dbdbdb', B: '#2f4547', C: '#ffffff', o: '#2f4547' });
mat('feather', 'Feather', 'feather', { A: '#f4f4f4', B: '#d8d8d8', C: '#c4c4c4', o: '#9a9a9a' });
mat('leather', 'Leather', 'leather', { A: '#a8623a', B: '#7a4424' });
mat('clay_ball', 'Clay Ball', 'lump', { A: '#9ea4b0', B: '#6e7480' });
mat('brick', 'Brick', 'ingot', { A: '#9a4a3a', B: '#6a2a20', C: '#c07060' });
mat('snowball', 'Snowball', 'ball', { A: '#f4f8ff', B: '#c0d0e0' }, { maxStack: 16 });
mat('ice_ball', 'Ice Ball', 'ball', { A: '#dcfaff', B: '#83d8f2', C: '#ffffff' }, { maxStack: 16, type: 'misc', desc: 'A packed frost projectile. Right-click to chill a creature.' });
mat('bone', 'Bone', 'bone', { A: '#f0ead8', B: '#cbc4a8', o: '#9a967e' });
mat('wheat', 'Wheat', 'wheat', { A: '#d8b040', B: '#a88020', C: '#e8d060' });
mat('wheat_seeds', 'Wheat Seeds', 'seeds', { A: '#c8d488', B: '#8aa84f', o: '#6a8a3e' });
mat('egg', 'Egg', 'egg', { A: '#f4efe2', B: '#c9bda6', C: '#ffffff' }, { maxStack: 16 });
mat('arrow', 'Arrow', 'arrow', { A: '#9a7a48', B: '#d8d8d8', C: '#f4f4f4', o: '#8a7a5c' });
mat('fire_striker', 'Fire Striker', 'striker', { A: '#909090', B: '#3a3a3a', C: '#ff8a20' }, { maxStack: 1, type: 'misc' });
mat('oak_door', 'Oak Door', 'door', { A: '#9c7a4a', B: '#6a4f2c', C: '#bfe8ff', D: '#2e2e38' }, { block: B.DOOR_LOWER_Z, type: 'block' });
mat('spider_silk', 'Crawler Silk', 'string', { A: '#c8c0e0', B: '#8880a0' });
mat('void_essence', 'Void Essence', 'gem', { A: '#7a3ad0', B: '#3a1a70', C: '#d0a0ff' });
mat('voidsteel_ingot', 'Voidsteel Ingot', 'ingot', { A: '#9a6ae8', B: '#5a34b0', C: '#d8bcff' });
mat('shadow_wing', 'Shadow Wing', 'feather', { A: '#3a3050', B: '#201a30', C: '#6a5a90' });

// The pail and its two filled states. Fluids in FABLE are static sources, so the pail is a
// straight pick-up/put-down tool -- see game/items/Bucket.ts for the fill/empty rules.
mat('pail', 'Pail', 'pail', { A: '#b8bcc4', B: '#7a8088', C: '#e0e4ec', D: '#5a6068' }, { maxStack: 16 });
mat('pail_water', 'Pail of Water', 'pail', { A: '#b8bcc4', B: '#7a8088', C: '#e0e4ec', D: '#3a7ad0' }, { maxStack: 1 });
mat('pail_lava', 'Pail of Lava', 'pail', { A: '#b8bcc4', B: '#7a8088', C: '#e0e4ec', D: '#e86a18' }, { maxStack: 1, fuel: 800 });

// Alchemy glassware and the draughts brewed in it. The flask is the base every recipe starts
// from; each draught reuses the same flask silhouette retinted to its own liquid, so the shelf
// reads as one family at a glance. Ingredients and effects live in game/brewing/Brewing.ts.
mat('glass_flask', 'Glass Flask', 'flask', { A: '#b3cfec', B: '#5d8fc2', C: '#eef4fc', D: '#b85c34', o: '#8fb4cc' });

const draught = (id: string, name: string, colors: Record<string, string>, desc: string) =>
  add({ id, name, type: 'misc', maxStack: 16, icon: { art: 'flask', colors }, desc });

draught('draught_mending',   'Mending Draught',   { A: '#e8496a', B: '#a82848', C: '#ffd0dc', D: '#8a6a3a' }, 'Knits wounds closed on the spot.');
draught('draught_swift',     'Swift Draught',     { A: '#4ac8e8', B: '#2080a8', C: '#d0f4ff', D: '#8a6a3a' }, 'Quickens the stride.');
draught('draught_stonehide', 'Stonehide Draught', { A: '#9aa0ac', B: '#666c78', C: '#e0e4ec', D: '#8a6a3a' }, 'Hardens the skin against blows.');
draught('draught_owlsight',  'Owlsight Draught',  { A: '#2a3a7a', B: '#141e4a', C: '#8aa0e0', D: '#8a6a3a' }, 'Draws light out of the dark.');
draught('draught_emberskin', 'Emberskin Draught', { A: '#f08030', B: '#b04a10', C: '#ffd8a0', D: '#8a6a3a' }, 'Lets flame wash over you.');
draught('draught_tidelung',  'Tidelung Draught',  { A: '#3aa88a', B: '#1a6a58', C: '#b0f0dc', D: '#8a6a3a' }, 'Turns water to air in the lungs.');

const food = (id: string, name: string, art: string, colors: Record<string, string>, hunger: number, saturation: number, effect?: FoodStats['effect']) =>
  add({ id, name, type: 'food', maxStack: 64, icon: { art, colors }, food: { hunger, saturation, effect } });
food('apple', 'Apple', 'apple', { A: '#e03030', B: '#a01818', C: '#5a8a2a', D: '#fff' }, 4, 2.4);
food('honey_apple', 'Honey Apple', 'apple', { A: '#f2c030', B: '#c08010', C: '#5a8a2a', D: '#fff' }, 4, 9.6, 'regen');
food('bread', 'Bread', 'bread', { A: '#bd8a2f', B: '#7c5a1e', C: '#d9a94e' }, 5, 6);
food('carrot', 'Carrot', 'carrot', { A: '#f08030', B: '#c05a10', C: '#4a9a30' }, 3, 3.6);
food('potato', 'Potato', 'potato', { A: '#d8b060', B: '#a88040', C: '#e8c880' }, 1, 0.6);
food('baked_potato', 'Baked Potato', 'baked', { A: '#b57e34', B: '#7a521e', C: '#e0aa58' }, 5, 6);
food('melon_slice', 'Melon Slice', 'melon', { A: '#e04040', B: '#6fae4a', C: '#202020' }, 2, 1.2);
food('raw_beef', 'Raw Bovin Steak', 'meat', { A: '#d04848', B: '#902828', C: '#f2ece0' }, 3, 1.8);
food('fable_flesh', 'Fable Flesh', 'meat', { A: '#6a8a4a', B: '#3e5a28', C: '#e2e8c4' }, 3, 1.8);
food('cooked_beef', 'Cooked Steak', 'meat', { A: '#8a5030', B: '#5a3018', C: '#ecdcbe' }, 8, 12.8);
food('raw_mutton', 'Raw Mutton', 'meat', { A: '#d86060', B: '#a03838', C: '#f2e4d2' }, 2, 1.2);
food('cooked_mutton', 'Cooked Mutton', 'meat', { A: '#9a6038', B: '#6a3a1c', C: '#ecdcbe' }, 6, 9.6);
food('raw_porkchop', 'Raw Porkchop', 'meat', { A: '#f0a0a8', B: '#c07078', C: '#fff4e8' }, 3, 1.8);
food('cooked_porkchop', 'Cooked Porkchop', 'meat', { A: '#d09a68', B: '#9a6f3c', C: '#f4e4c4' }, 8, 12.8);
food('raw_chicken', 'Raw Clucker', 'drumstick', { A: '#eec9b8', B: '#c49a84', C: '#f4ecdc' }, 2, 1.2);
food('cooked_chicken', 'Cooked Clucker', 'drumstick', { A: '#c98a4e', B: '#96602e', C: '#f0e6d2' }, 6, 7.2);
food('mushroom_stew', 'Mushroom Stew', 'stew', { A: '#8a6a4a', B: '#c0a080', C: '#7a3b22', D: '#d8b088' }, 6, 7.2);
food('berry', 'Sweet Berries', 'berry', { A: '#c81e3c', B: '#8a1228', C: '#f0788a' }, 2, 0.4);

interface Tier { name: string; label: string; tier: number; speed: number; dmg: number; dur: number; colors: Record<string, string> }
const TIERS: Tier[] = [
  { name: 'wood', label: 'Wooden', tier: 1, speed: 2, dmg: 0, dur: 59, colors: { M: '#64451f', m: '#42300f' } },
  { name: 'stone', label: 'Stone', tier: 2, speed: 4, dmg: 1, dur: 131, colors: { M: '#6a6a6a', m: '#454545' } },
  { name: 'copper', label: 'Copper', tier: 2, speed: 5, dmg: 1, dur: 190, colors: { M: '#b06a34', m: '#74461f' } },
  { name: 'iron', label: 'Iron', tier: 3, speed: 6, dmg: 2, dur: 250, colors: { M: '#9a9a9a', m: '#5c5c5c' } },
  { name: 'gold', label: 'Golden', tier: 2, speed: 12, dmg: 0, dur: 32, colors: { M: '#d8b83a', m: '#9a7c14' } },
  { name: 'crystal', label: 'Crystal', tier: 4, speed: 8, dmg: 3, dur: 950, colors: { M: '#4ad8cc', m: '#1e8a80' } },
  { name: 'diamond', label: 'Diamond', tier: 4, speed: 8, dmg: 3, dur: 1561, colors: { M: '#33ebcb', m: '#189a90' } },
  { name: 'netherite', label: 'Netherite', tier: 5, speed: 9, dmg: 4, dur: 2031, colors: { M: '#6a5c54', m: '#453a34' } },
  { name: 'voidsteel', label: 'Voidsteel', tier: 5, speed: 9, dmg: 5, dur: 2400, colors: { M: '#8a5ae0', m: '#4a2a8a' } },
];
// Vanilla-traced tool art: each tier+kind sprite is pixel-exact 1.21.9 item texture, so the
// palette is the texture's own colours. Crystal re-uses the diamond sprites recoloured to
// FABLE's crystal teal; voidsteel re-uses netherite recoloured to ember purple.
const TOOL_TIER_FILE: Record<string, string> = {"wood":"wooden","stone":"stone","copper":"copper","iron":"iron","gold":"golden","crystal":"diamond","diamond":"diamond","netherite":"netherite","voidsteel":"netherite"};
const TOOL_ART_COLORS: Record<string, Record<string, string>> = {"wood_pickaxe":{"o":"#20180a","a":"#6a501e","b":"#281e0b","c":"#493615","d":"#372910","e":"#886626","f":"#755821"},"wood_axe":{"o":"#6b511f","a":"#281e0b","b":"#493615","c":"#372910","d":"#20180a","e":"#866526","f":"#684e1e","g":"#896727","h":"#755821","i":"#594319"},"wood_shovel":{"o":"#493615","a":"#281e0b","b":"#866526","c":"#20180a","d":"#372910","e":"#896727","f":"#6b511f","g":"#755821","h":"#684e1e"},"wood_hoe":{"o":"#20180a","a":"#493615","b":"#372910","c":"#896726","d":"#684e1e","e":"#755821","f":"#6b511f"},"wood_sword":{"o":"#372910","a":"#20180a","b":"#755821","c":"#594319","d":"#866526","e":"#473614","f":"#493615","g":"#684e1e","h":"#281e0b","i":"#896727"},"stone_pickaxe":{"o":"#181818","a":"#281e0b","b":"#493615","c":"#494949","d":"#7f7f7f","e":"#898989","f":"#684e1e","g":"#896727","h":"#9a9a9a"},"stone_axe":{"o":"#7f7f7f","a":"#281e0b","b":"#493615","c":"#494949","d":"#181818","e":"#9a9a9a","f":"#684e1e","g":"#896727","h":"#898989","i":"#6c6c6c"},"stone_shovel":{"o":"#493615","a":"#281e0b","b":"#9a9a9a","c":"#181818","d":"#494949","e":"#896727","f":"#7f7f7f","g":"#898989","h":"#684e1e"},"stone_hoe":{"o":"#181818","a":"#493615","b":"#494949","c":"#684e1e","d":"#896727","e":"#898989","f":"#7f7f7f","g":"#9a9a9a"},"stone_sword":{"o":"#494949","a":"#212121","b":"#95918d","c":"#787777","d":"#b3b1af","e":"#5a5a5a","f":"#493615","g":"#684e1e","h":"#281e0b","i":"#896727"},"copper_pickaxe":{"o":"#421c11","a":"#281e0b","b":"#493615","c":"#5f2c1c","d":"#d66d48","e":"#e3826c","f":"#684e1e","g":"#896727","h":"#fc9982"},"copper_axe":{"o":"#d66d48","a":"#281e0b","b":"#493615","c":"#5f2c1c","d":"#421c11","e":"#fc9982","f":"#684e1e","g":"#896727","h":"#e3826c","i":"#9c4e31"},"copper_shovel":{"o":"#493615","a":"#281e0b","b":"#fc9982","c":"#421c11","d":"#5f2c1c","e":"#896727","f":"#d66d48","g":"#e3826c","h":"#684e1e"},"copper_hoe":{"o":"#281e0b","a":"#493615","b":"#5f2c1c","c":"#421c11","d":"#684e1e","e":"#896727","f":"#e3826c","g":"#d66d48","h":"#fc9982"},"copper_sword":{"o":"#5f2c1c","a":"#421c11","b":"#fc9982","c":"#fdd4cb","d":"#e3826c","e":"#803921","f":"#9c4e31","g":"#493615","h":"#684e1e","i":"#281e0b","j":"#896727"},"iron_pickaxe":{"o":"#181818","a":"#281e0b","b":"#493615","c":"#444444","d":"#c1c1c1","e":"#d8d8d8","f":"#684e1e","g":"#896727","h":"#ffffff"},"iron_axe":{"o":"#c1c1c1","a":"#281e0b","b":"#493615","c":"#444444","d":"#181818","e":"#ffffff","f":"#684e1e","g":"#896727","h":"#d8d8d8","i":"#969696"},"iron_shovel":{"o":"#493615","a":"#281e0b","b":"#ffffff","c":"#181818","d":"#444444","e":"#896727","f":"#c1c1c1","g":"#d8d8d8","h":"#684e1e"},"iron_hoe":{"o":"#181818","a":"#493615","b":"#444444","c":"#684e1e","d":"#896727","e":"#d8d8d8","f":"#c1c1c1","g":"#ffffff"},"iron_sword":{"o":"#444444","a":"#181818","b":"#d8d8d8","c":"#ffffff","d":"#bebebe","e":"#6b6b6b","f":"#969696","g":"#493615","h":"#684e1e","i":"#281e0b","j":"#896727"},"gold_pickaxe":{"o":"#3f2e0e","a":"#281e0b","b":"#493615","c":"#825d16","d":"#e9b115","e":"#eaee57","f":"#684e1e","g":"#896727","h":"#fdff76"},"gold_axe":{"o":"#e9b115","a":"#281e0b","b":"#493615","c":"#825d16","d":"#3f2e0e","e":"#fdff76","f":"#684e1e","g":"#896727","h":"#eaee57","i":"#dc9613"},"gold_shovel":{"o":"#493615","a":"#281e0b","b":"#fdff76","c":"#3f2e0e","d":"#825d16","e":"#896727","f":"#e9b115","g":"#eaee57","h":"#684e1e"},"gold_hoe":{"o":"#493615","a":"#281e0b","b":"#825d16","c":"#3f2e0e","d":"#684e1e","e":"#896727","f":"#eaee57","g":"#e9b115","h":"#fdff76"},"gold_sword":{"o":"#825d16","a":"#3f2e0e","b":"#fdff76","c":"#ffffff","d":"#eaee57","e":"#dc9613","f":"#e9b115","g":"#493615","h":"#684e1e","i":"#281e0b","j":"#896727"},"crystal_pickaxe":{"o":"#082520","a":"#281e0b","b":"#493615","c":"#155550","d":"#67c5b6","e":"#75d9c9","f":"#684e1e","g":"#896727","h":"#8ffce9"},"crystal_axe":{"o":"#67c5b6","a":"#281e0b","b":"#493615","c":"#155550","d":"#082520","e":"#8ffce9","f":"#684e1e","g":"#896727","h":"#75d9c9","i":"#4a9e93"},"crystal_shovel":{"o":"#493615","a":"#281e0b","b":"#8ffce9","c":"#082520","d":"#155550","e":"#896727","f":"#67c5b6","g":"#75d9c9","h":"#684e1e"},"crystal_hoe":{"o":"#281e0b","a":"#493615","b":"#155550","c":"#082520","d":"#684e1e","e":"#896727","f":"#75d9c9","g":"#67c5b6","h":"#8ffce9"},"crystal_sword":{"o":"#155550","a":"#082520","b":"#6ecebf","c":"#8ffce9","d":"#5bb5a8","e":"#276e67","f":"#3c8a80","g":"#493615","h":"#684e1e","i":"#281e0b","j":"#896727"},"diamond_pickaxe":{"o":"#082520","a":"#281e0b","b":"#493615","c":"#0e3f36","d":"#27b29a","e":"#2bc7ac","f":"#684e1e","g":"#896727","h":"#33ebcb"},"diamond_axe":{"o":"#27b29a","a":"#281e0b","b":"#493615","c":"#0e3f36","d":"#082520","e":"#33ebcb","f":"#684e1e","g":"#896727","h":"#2bc7ac","i":"#1e8a77"},"diamond_shovel":{"o":"#493615","a":"#281e0b","b":"#33ebcb","c":"#082520","d":"#0e3f36","e":"#896727","f":"#27b29a","g":"#2bc7ac","h":"#684e1e"},"diamond_hoe":{"o":"#281e0b","a":"#493615","b":"#0e3f36","c":"#082520","d":"#684e1e","e":"#896727","f":"#2bc7ac","g":"#27b29a","h":"#33ebcb"},"diamond_sword":{"o":"#0e3f36","a":"#082520","b":"#33ebcb","c":"#a4fdf0","d":"#2bc7ac","e":"#156355","f":"#1e8a77","g":"#493615","h":"#684e1e","i":"#281e0b","j":"#896727"},"netherite_pickaxe":{"o":"#231012","a":"#2f2122","b":"#4a2940","c":"#867b86","d":"#5d565d","e":"#734543","f":"#4f3c3e","g":"#706770","h":"#603432","i":"#3b393b","j":"#434043"},"netherite_axe":{"o":"#231012","a":"#4f3c3e","b":"#4a2940","c":"#2f2122","d":"#867b86","e":"#5d565d","f":"#603432","g":"#706770","h":"#734543","i":"#434043","j":"#322727","k":"#3b393b"},"netherite_shovel":{"o":"#231012","a":"#2f2122","b":"#4a2940","c":"#5d565d","d":"#706770","e":"#867b86","f":"#734543","g":"#4f3c3e","h":"#3b393b","i":"#603432","j":"#434043"},"netherite_hoe":{"o":"#1b1415","a":"#2f2122","b":"#4a293e","c":"#867b86","d":"#734543","e":"#603432","f":"#706770","g":"#5d565d","h":"#434043","i":"#322727","j":"#4f3c3e","k":"#3b393b"},"netherite_sword":{"o":"#231012","a":"#4a2940","b":"#322727","c":"#867b86","d":"#706770","e":"#51444e","f":"#4f3c3e","g":"#5d565d","h":"#2f2122","i":"#603432","j":"#734543","k":"#3b393b","l":"#160814"},"voidsteel_pickaxe":{"o":"#241536","a":"#35214f","b":"#4a2940","c":"#9a6ae0","d":"#6f4ba2","e":"#734543","f":"#55387d","g":"#8359be","h":"#603432","i":"#4c3270","j":"#54387c"},"voidsteel_axe":{"o":"#241536","a":"#55387d","b":"#4a2940","c":"#35214f","d":"#9a6ae0","e":"#6f4ba2","f":"#603432","g":"#8359be","h":"#734543","i":"#54387c","j":"#3b2557","k":"#4c3270"},"voidsteel_shovel":{"o":"#241536","a":"#35214f","b":"#4a2940","c":"#6f4ba2","d":"#8359be","e":"#9a6ae0","f":"#734543","g":"#55387d","h":"#4c3270","i":"#603432","j":"#54387c"},"voidsteel_hoe":{"o":"#241536","a":"#35214e","b":"#4a293e","c":"#9a6ae0","d":"#734543","e":"#603432","f":"#8359be","g":"#6f4ba2","h":"#54387b","i":"#3a2556","j":"#55387d","k":"#4c326f"},"voidsteel_sword":{"o":"#2d1b42","a":"#4a2940","b":"#422a61","c":"#9a6ae0","d":"#845ac1","e":"#62418f","f":"#5a3c84","g":"#724da6","h":"#3d2759","i":"#603432","j":"#734543","k":"#523678","l":"#241536"}};
const TOOL_BASE: Record<string, number> = { sword: 4, axe: 3, pickaxe: 2, shovel: 1.5, hoe: 1, spear: 3 };
for (const t of TIERS) {
  for (const kind of ['pickaxe', 'axe', 'shovel', 'hoe', 'sword', 'spear'] as ToolKind[]) {
    add({
      id: `${t.name}_${kind}`, name: `${t.label} ${kind[0].toUpperCase()}${kind.slice(1)}`, type: 'tool', maxStack: 1,
      icon: kind === 'spear'
        ? { art: 'spear', colors: { ...t.colors, H: '#684e1e', h: '#3f2d12' } }
        : { art: `${kind}_${TOOL_TIER_FILE[t.name]}`, colors: TOOL_ART_COLORS[`${t.name}_${kind}`] },
      tool: { kind, tier: t.tier, speed: t.speed, damage: TOOL_BASE[kind] + t.dmg, durability: t.dur },
      fuel: t.name === 'wood' ? 10 : undefined,
    });
  }
}
// ---- Trackway, Ore Cart and Skiff ---------------------------------------------------------------
// Vehicles are placed rather than held: using the cart on a Trackway or the skiff on water spawns
// the rideable entity and consumes the item. The shape rules live in game/world/Rails.ts and the
// float rules in game/world/Boating.ts.
// Trackway already has an auto-generated block item (B.TRACK_NS has hasItem), so its `block` field
// must be preserved or the block could not be placed. Only the icon is overridden here: the
// isometric cube icon reads poorly for a flat plate, so it uses a drawn sprite instead.
{ 
  const tw = ITEMS.get('trackway');
  if (tw) tw.icon = { art: 'track', colors: { A: '#b8bcc4', B: '#74593c', C: '#e0e4ec' } };
}
// Bed, lantern, torch and cushion are small boxes in the world, so their isometric block icon
// reads as a smudge at inventory size; like vanilla they get a drawn side-view sprite instead.
{
  const bedItem = ITEMS.get('bed');
  if (bedItem) bedItem.icon = { art: 'bed', colors: { A: '#b03030', B: '#7e1f1f', C: '#f2f2f2', D: '#8a6a3f', M: '#2a1c10' } };
  const strawBedItem = ITEMS.get('straw_bed');
  if (strawBedItem) strawBedItem.icon = { art: 'bed', colors: { A: '#cfa652', B: '#9a7a34', C: '#e8d088', D: '#8a6a3f', M: '#2a1c10' } };
  const lanternItem = ITEMS.get('lantern');
  if (lanternItem) lanternItem.icon = { art: 'lantern', colors: { A: '#e07a2e', B: '#5a4632', C: '#ffd76a', D: '#ffe3a3', M: '#141419', o: '#3e4453' } };
  const torchItem = ITEMS.get('torch');
  if (torchItem) torchItem.icon = { art: 'torch', colors: { A: '#a8824e', B: '#5a4020', C: '#f07800', D: '#ffd800', M: '#2a1c0e' } };
  const cushionItem = ITEMS.get('cushion');
  if (cushionItem) cushionItem.icon = { art: 'cushion', colors: { A: '#e6e1d4', B: '#aaa28e', C: '#fbf8f0', M: '#3a362c' } };
}
mat('ore_cart', 'Ore Cart', 'cart', { A: '#8a8a94', B: '#55555e', C: '#6e5230', D: '#3a3a42' }, { maxStack: 1 });
mat('skiff', 'Skiff', 'skiff', { A: '#a8763f', B: '#7a5228', C: '#5a4630' }, { maxStack: 1 });

// ---- The Ancient Blade ------------------------------------------------------------------------
// A greatsword that doubles as a world landmark: used on the ground it drives into the block and
// becomes a StuckBlade world object, and it is a real weapon in the hand. Crystal-tier damage, but
// slow and heavy, so it is a trophy rather than a strict upgrade.
add({
  id: 'ancient_blade', name: 'Ancient Blade', type: 'tool', maxStack: 1,
  icon: { art: 'sword_diamond', colors: {"o":"#3a3a42","a":"#082520","b":"#b8b8c0","c":"#e8e8f0","d":"#9e9ea6","e":"#54545c","f":"#717179","g":"#493615","h":"#684e1e","i":"#281e0b","j":"#896727"} },
  tool: { kind: 'sword', tier: 4, speed: 4, damage: 9, durability: 1200 },
  desc: 'Use it on the ground to drive it in.',
});

add({ id: 'bow', name: 'Bow', type: 'bow', maxStack: 1, icon: { art: 'bow', colors: {"o":"#493615","a":"#281e0b","b":"#444444","c":"#896727","d":"#684e1e","e":"#6b6b6b","f":"#969696"} }, tool: { kind: 'none', tier: 0, speed: 1, damage: 1, durability: 384 } });
// Shield: goes in the off-hand slot. While held there, hold sneak to raise it and block most melee / arrow damage.
add({ id: 'shield', name: 'Shield', type: 'shield', maxStack: 1, icon: { art: 'shield', colors: { A: '#8a6a3a', B: '#5a4020', C: '#b8b8b8', D: '#6e6e6e' } }, tool: { kind: 'none', tier: 0, speed: 1, damage: 1, durability: 336 }, desc: 'Hold Sneak to block while it is in your off-hand.' });
add({ id: 'mace', name: 'Mace', type: 'tool', maxStack: 1, icon: { art: 'mace', colors: {"o":"#424752","a":"#1e2229","b":"#99a1ae","c":"#2e333b","d":"#555c69","e":"#7c8491","f":"#bfcee7","g":"#506390","h":"#234269","i":"#666c7a","j":"#7a82c4","k":"#b5a5ca"} }, tool: { kind: 'mace', tier: 3, speed: 3, damage: 7, durability: 600 }, desc: 'Devastating up close — harder still if you fall onto your target.' });
add({ id: 'totem_of_undying', name: 'Totem of Undying', type: 'misc', maxStack: 1, icon: { art: 'totem', colors: { A: '#eed88a', B: '#c9a13b', C: '#8a6a1e', D: '#2fd44f' } }, desc: 'Hold it in your hand: when a hit would kill you, the totem pops instead.' });
add({ id: 'throwing_disk', name: 'Throwing Disk', type: 'misc', maxStack: 16, icon: { art: 'disk', colors: { A: '#c8ccd4', B: '#7d838e', C: '#454b54', D: '#ffd75e' } }, desc: 'Right-click to throw: 6 damage, and it drops where it lands.' });
// ---- Vanilla sweep: materials ------------------------------------------------------------------
mat('diamond', 'Diamond', 'gem', { A: '#63f2e4', B: '#2fb8a8', C: '#c8fff8' });
mat('emerald', 'Emerald', 'gem', { A: '#3fe065', B: '#1d9e48', C: '#a8ffc0' });
mat('amethyst_shard', 'Amethyst Shard', 'gem', { A: '#b48ce0', B: '#7a4fb8', C: '#e8d8ff' });
mat('echo_shard', 'Echo Shard', 'echo_shard', { A: '#0d5a68', B: '#03222c', C: '#1d8a94', D: '#35e0e8' });
mat('netherite_ingot', 'Netherite Ingot', 'ingot', { A: '#6a5c54', B: '#3f393b', C: '#8a7a6e' });
mat('netherite_scrap', 'Netherite Scrap', 'lump', { A: '#6e5a52', B: '#40342e', C: '#8a766c' });
mat('blaze_powder', 'Blaze Powder', 'dust', { A: '#f0a830', B: '#c07818', C: '#ffd888' });
mat('blaze_rod', 'Blaze Rod', 'blaze_rod', { A: '#f0b830', B: '#b88018', C: '#ffe08a' });
mat('ghast_tear', 'Ghast Tear', 'ghast_tear', { A: '#b5dbdb', B: '#8fb8b8', C: '#e8fafa', o: '#385858' });
mat('magma_cream', 'Magma Cream', 'ball', { A: '#e07828', B: '#a84810' });
mat('phantom_membrane', 'Phantom Membrane', 'membrane', { A: '#b8ab90', B: '#8a7468', C: '#e2ddc4', D: '#6f516c', o: '#6f516c' });
mat('dragon_breath', "Dragon's Breath", 'dragon_breath', { A: '#c98ab4', B: '#a83a78', C: '#f2e2ee', D: '#b85c34', o: '#5d8fc2' }, { maxStack: 16 });
mat('shulker_shell', 'Shulker Shell', 'shulker_shell', { A: '#976997', B: '#6c486b', C: '#c09ac0', D: '#4a2a52', o: '#523460' });
mat('turtle_scute', 'Turtle Scute', 'lump', { A: '#7a9a48', B: '#55702e', C: '#a8c068' });
mat('armadillo_scute', 'Armadillo Scute', 'lump', { A: '#9a8a76', B: '#6e6252', C: '#c0b098' });
mat('nautilus_shell', 'Nautilus Shell', 'nautilus_shell', { A: '#e8d8c0', B: '#a86848', C: '#f8f0e0' });
mat('heart_of_the_sea', 'Heart of the Sea', 'heart_sea', { A: '#2180a1', B: '#0d485f', C: '#4fc8d8', D: '#1dc2d1' });
mat('prismarine_shard', 'Prismarine Shard', 'gem', { A: '#7fd8c8', B: '#3a9a88', C: '#d0f8ec' });
mat('prismarine_crystals', 'Prismarine Crystals', 'gem', { A: '#a8ecd8', B: '#63c8b0', C: '#e8fff8' });
mat('bone_meal', 'Bone Meal', 'dust', { A: '#f4f2ea', B: '#c8c4b4', C: '#ffffff' });
mat('sugar', 'Sugar', 'dust', { A: '#ffffff', B: '#dcdce8', C: '#ffffff' });
mat('paper', 'Paper', 'paper', { A: '#f0ead8', B: '#c8bfa8' });
mat('redstone', 'Redstone Dust', 'dust', { A: '#e02020', B: '#a01010', C: '#ff7070' });
mat('lapis_lazuli', 'Lapis Lazuli', 'gem', { A: '#2a5fd0', B: '#1a3f98', C: '#8ab0ff' });
mat('glowstone_dust', 'Glowstone Dust', 'dust', { A: '#f0c050', B: '#c09028', C: '#ffe0a0' });
mat('nether_wart', 'Nether Wart', 'lump', { A: '#c03028', B: '#801818', C: '#e86858' });
mat('brown_mushroom', 'Brown Mushroom', 'lump', { A: '#c8a878', B: '#8a6a44', C: '#e8d0b0' });
mat('red_mushroom', 'Red Mushroom', 'mushroom', { A: '#e8251e', B: '#a8121a', C: '#e8e0b8', o: '#a9121a' });
mat('rabbit_hide', 'Rabbit Hide', 'lump', { A: '#b09a80', B: '#786450', C: '#d0bfa8' });
mat('rabbit_foot', "Rabbit's Foot", 'rabbit_foot', { A: '#c79e67', B: '#826041', C: '#e8c898', o: '#654e39' });
mat('ink_sac', 'Ink Sac', 'ink_sac', { A: '#4a4a58', B: '#353451', o: '#23233a' });
mat('glow_ink_sac', 'Glow Ink Sac', 'glow_ink_sac', { A: '#2f9799', B: '#175050', C: '#80ffc0', o: '#175050' });
mat('honeycomb', 'Honeycomb', 'honeycomb', { A: '#e57b24', B: '#c4631a', C: '#fade29', o: '#d56b2b' });
mat('iron_nugget', 'Iron Nugget', 'nugget', { A: '#b8b8b8', B: '#6e6e6e', C: '#e4e4e4' });
mat('gold_nugget', 'Gold Nugget', 'nugget', { A: '#f6d64a', B: '#c0a020', C: '#fff6b0' });
mat('raw_iron', 'Raw Iron', 'chunk', { A: '#d8a898', B: '#a87868', C: '#f0c8b8', o: '#8a6a52' });
mat('raw_gold', 'Raw Gold', 'chunk', { A: '#f0c848', B: '#b89028', C: '#ffe088', o: '#8a6420' });
mat('slime_ball', 'Slime Ball', 'orb', { A: '#7fd86a', B: '#4a9a38' });
mat('glass_bottle', 'Glass Bottle', 'flask', { A: '#b3cfec', B: '#5d8fc2', C: '#eef4fc', D: '#b85c34', o: '#8fb4cc' });
mat('bowl', 'Bowl', 'bowl', { A: '#6a4e30', B: '#8a6a44', C: '#463009' });
mat('fermented_spider_eye', 'Fermented Spider Eye', 'spider_eye', { A: '#c8b898', B: '#a02828', C: '#2a2a2a' });
mat('glistering_melon_slice', 'Glistering Melon Slice', 'melon', { A: '#e04040', B: '#6fae4a', C: '#f6d64a' });
mat('bamboo', 'Bamboo', 'stick', { A: '#9ab85a', B: '#6e8a38' }, { fuel: 10 });
mat('sugar_cane', 'Sugar Cane', 'stick', { A: '#8ab86a', B: '#5f8a44' });
mat('kelp', 'Kelp', 'lump', { A: '#4a7a38', B: '#2f5523', C: '#6fae4a' });
mat('seagrass', 'Seagrass', 'lump', { A: '#5f9a48', B: '#3a6e2a', C: '#8ac468' });
mat('pitcher_pod', 'Pitcher Pod', 'ball', { A: '#8a5a3c', B: '#684434', C: '#a87a54' });
mat('torchflower_seeds', 'Torchflower Seeds', 'seeds', { A: '#8a9a54', B: '#567546', C: '#aab86a', o: '#4a5f30' });
mat('melon_seeds', 'Melon Seeds', 'seeds', { A: '#6a5a34', B: '#393018', C: '#8a7a4a', o: '#2e2614' });
mat('pumpkin_seeds', 'Pumpkin Seeds', 'seeds', { A: '#ddd2a0', B: '#b0a068', C: '#f2ecc8', o: '#9a8a5e' });
mat('beetroot_seeds', 'Beetroot Seeds', 'seeds', { A: '#c8b098', B: '#988048', C: '#e8d8c0' });
mat('breeze_rod', 'Breeze Rod', 'breeze_rod', { A: '#6c76ab', B: '#3e5e87', C: '#b5a5ca', o: '#2f527f' });
mat('heavy_core', 'Heavy Core', 'heavy_core', { A: '#7c8293', B: '#3a3d42', C: '#a9b0c0' });
mat('trial_key', 'Trial Key', 'trial_key', { A: '#f0c848', B: '#b88818' });
mat('ominous_trial_key', 'Ominous Trial Key', 'trial_key', { A: '#c87a48', B: '#8a4d28' });
mat('eye_of_ender', 'Eye of Ender', 'orb', { A: '#3fae7a', B: '#1d5a40' });
mat('experience_bottle', 'Bottle o\u2019 Enchanting', 'xp_bottle', { A: '#c2e45a', B: '#6fae3c', C: '#f5ff8f', D: '#513c03', o: '#2d2102' });
mat('ominous_bottle', 'Ominous Bottle', 'flask', { A: '#5a3a78', B: '#38204c', C: '#a880c8', D: '#8a6a3a', o: '#38204c' });
mat('fire_charge', 'Fire Charge', 'ball', { A: '#7a4a22', B: '#4a2c12', C: '#b87a3a' });
mat('spectral_arrow', 'Spectral Arrow', 'arrow', { A: '#d8aa34', B: '#f0d060', C: '#e8c840', o: '#a88830' });
mat('tipped_arrow', 'Tipped Arrow', 'arrow', { A: '#8a6a3a', B: '#b0b0b8', C: '#c85fd0' });
mat('firework_rocket', 'Firework Rocket', 'firework', { A: '#c83830', B: '#f0e0c8', C: '#f8c828' });
mat('end_crystal', 'End Crystal', 'end_crystal', { A: '#be95d4', B: '#e02030', C: '#eef8f8', D: '#954dbb', E: '#5f277d', o: '#eef8f8' });
mat('popped_chorus_fruit', 'Popped Chorus Fruit', 'ball', { A: '#9a68bc', B: '#6a3f8e', C: '#c09ad8' });
// ---- Vanilla sweep: buckets (pail family) ------------------------------------------------------
mat('bucket', 'Bucket', 'pail', { A: '#b8bcc4', B: '#7d838e', C: '#e8ecf4' });
mat('water_bucket', 'Water Bucket', 'pail', { A: '#4a90d8', B: '#2a62a8', C: '#a8d4f8' });
mat('lava_bucket', 'Lava Bucket', 'pail', { A: '#a8a8a8', B: '#7a7a7a', C: '#f07818', D: '#8f8f8f' });
mat('powder_snow_bucket', 'Powder Snow Bucket', 'pail', { A: '#eaf4ff', B: '#a8c4d8', C: '#ffffff' });
add({ id: 'milk_bucket', name: 'Milk Bucket', type: 'misc', maxStack: 1, icon: { art: 'pail', colors: { A: '#f2f2f2', B: '#c8c8c8', C: '#ffffff' } }, desc: 'Drink it to wash away effects. (Drinking arrives with the draughts.)' });
for (const [fid, flabel] of [['cod_bucket', 'Cod'], ['salmon_bucket', 'Salmon'], ['tropical_fish_bucket', 'Tropical Fish'], ['pufferfish_bucket', 'Pufferfish'], ['tadpole_bucket', 'Tadpole'], ['axolotl_bucket', 'Axolotl']] as const) {
  add({ id: fid, name: flabel + ' Bucket', type: 'misc', maxStack: 1, icon: { art: 'pail', colors: { A: '#b8bcc4', B: '#7d838e', C: '#7fd8c8' } }, desc: 'A bucket holding a ' + flabel.toLowerCase() + '. (Bucketing mobs is not wired yet.)' });
}
// ---- Vanilla sweep: tools and gear --------------------------------------------------------------
add({ id: 'trident', name: 'Trident', type: 'tool', maxStack: 1, icon: { art: 'trident', colors: {"o":"#2e5e50","a":"#164739","b":"#ffffff","c":"#d8d8d8","d":"#969696","e":"#6b6b6b","f":"#589d8e","g":"#407969"} }, tool: { kind: 'trident', tier: 3, speed: 4, damage: 9, durability: 250 }, desc: 'Right-click to throw it — it sticks in blocks and can be picked back up.' });
add({ id: 'crossbow', name: 'Crossbow', type: 'bow', maxStack: 1, icon: { art: 'crossbow', colors: {"o":"#4d2e11","a":"#6d4218","b":"#1f1206","c":"#2a1a09","d":"#90581f","e":"#444444","f":"#3b240d","g":"#6d6d6d","h":"#969696","i":"#36200b","j":"#979797","k":"#b5732f","l":"#482b10"} }, tool: { kind: 'none', tier: 0, speed: 1, damage: 1, durability: 465 }, desc: 'Hold right-click to charge, release to loose an arrow.' });
add({ id: 'fishing_rod', name: 'Fishing Rod', type: 'tool', maxStack: 1, icon: { art: 'fishing_rod', colors: {"o":"#493615","a":"#281e0b","b":"#444444","c":"#646464","d":"#684e1e","e":"#896727","f":"#353535","g":"#b4b3b3","h":"#ffffff","i":"#969696","j":"#747474"} }, tool: { kind: 'none', tier: 0, speed: 1, damage: 1, durability: 64 }, desc: 'Cast into water, wait for a bite, then reel in your catch.' });
add({ id: 'shears', name: 'Shears', type: 'tool', maxStack: 1, icon: { art: 'shears', colors: { A: '#a8a8a8', B: '#5c5c5c', C: '#e2e2e2', H: '#a64f3f', h: '#6f352b', o: '#54301f' } }, tool: { kind: 'none', tier: 0, speed: 1, damage: 1, durability: 238 }, desc: 'Shear sheep, leaves and cobwebs.' });
add({ id: 'flint_and_steel', name: 'Flint and Steel', type: 'tool', maxStack: 1, icon: { art: 'flintsteel', colors: { A: '#9e9e9e', B: '#4a4a4a', C: '#cfcfcf', o: '#141414' } }, tool: { kind: 'none', tier: 0, speed: 1, damage: 1, durability: 64 }, desc: 'Sparks for lighting fires.' });
add({ id: 'brush', name: 'Brush', type: 'tool', maxStack: 1, icon: { art: 'brush', colors: { A: '#c8a878', B: '#8a6a3a', C: '#d8d8d8' } }, tool: { kind: 'none', tier: 0, speed: 1, damage: 1, durability: 64 }, desc: 'For brushing suspicious blocks. (Archaeology is not wired yet.)' });
add({ id: 'spyglass', name: 'Spyglass', type: 'misc', maxStack: 1, icon: { art: 'spyglass', colors: { A: '#bd6a28', B: '#7a4510', C: '#f4b84a', M: '#339090', m: '#1e6566', L: '#68bdbd', H: '#96685a', h: '#4a2a1e', o: '#331712' } }, desc: 'Hold right-click to look through it and zoom in on distant shores.' });
add({ id: 'goat_horn', name: 'Goat Horn', type: 'misc', maxStack: 1, icon: { art: 'goat_horn', colors: { A: '#7a766c', B: '#494845', C: '#a3a393', D: '#292724', o: '#292724' } }, desc: 'Toot it to rally the world.' });
add({ id: 'elytra', name: 'Elytra', type: 'armor', maxStack: 1, icon: { art: 'elytra', colors: { A: '#9a8a76', B: '#6e6252', C: '#c8bda8' } }, armor: { slot: 1, defense: 0, durability: 432 }, desc: 'Fold out your wings and glide. (Gliding is not wired yet.)' });
add({ id: 'turtle_shell', name: 'Turtle Shell', type: 'armor', maxStack: 1, icon: { art: 'turtle_shell', colors: { A: '#7a9a48', B: '#55702e', C: '#a8c068' } }, armor: { slot: 0, defense: 2, durability: 275 }, desc: 'A helmet grown, not forged. Breathe easy underwater.' });
add({ id: 'saddle', name: 'Saddle', type: 'misc', maxStack: 1, icon: { art: 'saddle', colors: { A: '#8a5a30', B: '#5f3d1e', C: '#c8ccd4' } }, desc: 'For riding mounts.' });
add({ id: 'wolf_armor', name: 'Wolf Armor', type: 'misc', maxStack: 1, icon: { art: 'wolf_armor', colors: { A: '#9a6a4e', B: '#6e4a34', C: '#b8885e' } }, desc: 'Plate for a good boy.' });
for (const [hid, hlabel, ha, hb, hc] of [
  ['leather_horse_armor', 'Leather', '#a8623a', '#7a4424', '#5f3d1e'],
  ['copper_horse_armor', 'Copper', '#c99058', '#9a6a3e', '#7a5230'],
  ['iron_horse_armor', 'Iron', '#acacac', '#6e6e6e', '#8a8a8a'],
  ['golden_horse_armor', 'Golden', '#f6d64a', '#b89a20', '#8a6a10'],
  ['diamond_horse_armor', 'Diamond', '#63d8c8', '#35b8a8', '#2a9a8e'],
] as const) {
  add({ id: hid, name: hlabel + ' Horse Armor', type: 'misc', maxStack: 1, icon: { art: 'horse_armor', colors: { A: ha, B: hb, C: hc } }, desc: 'Dress for your horse. (Equipping is not wired yet.)' });
}
for (const [nid, nlabel, na, nb, nc, nd] of [
  ['copper_nautilus_armor', 'Copper', '#d88a50', '#a86434', '#f0b070', '#7a4a24'],
  ['iron_nautilus_armor', 'Iron', '#9a9a9a', '#6e6e6e', '#c8c8c8', '#4a4a4a'],
  ['gold_nautilus_armor', 'Golden', '#f0cc3a', '#c09a20', '#ffec9a', '#8a6a10'],
  ['diamond_nautilus_armor', 'Diamond', '#43dec9', '#199b91', '#a1fbe8', '#147e7a'],
  ['netherite_nautilus_armor', 'Netherite', '#6a5a52', '#4a3a34', '#8a7a6e', '#33261f'],
] as const) {
  add({ id: nid, name: nlabel + ' Nautilus Armor', type: 'misc', maxStack: 1, icon: { art: 'nautilus_armor', colors: { A: na, B: nb, C: nc, D: nd, o: nd } }, desc: 'Plate for your zombie nautilus.' });
}
add({ id: 'compass', name: 'Compass', type: 'misc', maxStack: 1, icon: { art: 'compass', colors: { A: '#e8e8e8', B: '#c02828', C: '#3a3a40', D: '#b8b8b8' } }, desc: 'The needle points back to your spawn.' });
add({ id: 'recovery_compass', name: 'Recovery Compass', type: 'misc', maxStack: 1, icon: { art: 'compass', colors: { A: '#a8e8f0', B: '#28a8c0', C: '#2a4a52', D: '#e8f8ff' } }, desc: 'The needle yearns for your last death.' });
add({ id: 'clock', name: 'Clock', type: 'misc', maxStack: 1, icon: { art: 'clock', colors: { A: '#e8e0c8', B: '#b89838', C: '#3a3a40' } }, desc: 'Tells the time of day.' });
add({ id: 'map', name: 'Map', type: 'misc', maxStack: 20, icon: { art: 'map', colors: { A: '#efe6c8', B: '#b89a58', C: '#d5c498', D: '#8ab868' } }, desc: 'Blank parchment, ready to chart the wilds. (Cartography is not wired yet.)' });
add({ id: 'filled_map', name: 'Filled Map', type: 'misc', maxStack: 20, icon: { art: 'map', colors: { A: '#e8ecc8', B: '#a8b878', C: '#8ab868', D: '#5f9ad8' } }, desc: 'A chart of explored land. (Cartography is not wired yet.)' });
mat('book', 'Book', 'book', { A: '#6e4a22', B: '#d8d0b8', C: '#4a3016' });
add({ id: 'writable_book', name: 'Book and Quill', type: 'misc', maxStack: 1, icon: { art: 'book', colors: { A: '#7a4a28', B: '#e8dfc8', C: '#c8b898' } }, desc: 'Write your tale. (Writing is not wired yet.)' });
add({ id: 'written_book', name: 'Written Book', type: 'misc', maxStack: 16, icon: { art: 'book', colors: { A: '#5a3a1a', B: '#d8c8a8', C: '#3f2810' } }, desc: 'Bound and finished — a story in hand.' });
add({ id: 'knowledge_book', name: 'Book of Knowledge', type: 'misc', maxStack: 1, icon: { art: 'book', colors: { A: '#4b7749', B: '#dce8c8', C: '#2f4f2c' } }, desc: 'For experiments with crafting.' });
add({ id: 'enchanted_book', name: 'Enchanted Book', type: 'misc', maxStack: 1, icon: { art: 'book', colors: { A: '#8a5a34', B: '#e8dfc8', C: '#5f3d1e' } }, desc: 'A book humming with bound runes. Its glint gives it away.' });
add({ id: 'lead', name: 'Lead', type: 'misc', maxStack: 64, icon: { art: 'lead', colors: { A: '#b8884a', B: '#7a5326' } }, desc: 'Walk a friend home on a rope.' });
add({ id: 'wind_charge', name: 'Wind Charge', type: 'misc', maxStack: 64, icon: { art: 'orb', colors: { A: '#e8f4ff', B: '#8ab8d8' } }, desc: 'A swirling gust from the trial chambers. (Throwing is not wired yet.)' });
add({ id: 'potion', name: 'Potion', type: 'misc', maxStack: 1, icon: { art: 'flask', colors: { A: '#b3cfec', B: '#5d8fc2', C: '#eef4fc', D: '#b85c34', o: '#5d8fc2' } }, desc: 'Brewed at a brewing stand — draughts are FABLE\u2019s bottled potions.' });
add({ id: 'splash_potion', name: 'Splash Potion', type: 'misc', maxStack: 1, icon: { art: 'flask', colors: { A: '#b3cfec', B: '#5d8fc2', C: '#eef4fc', D: '#b85c34', o: '#5d8fc2' } }, desc: 'Throw it at your feet (or theirs). (Splashing is not wired yet.)' });
add({ id: 'lingering_potion', name: 'Lingering Potion', type: 'misc', maxStack: 1, icon: { art: 'flask', colors: { A: '#b3cfec', B: '#5d8fc2', C: '#eef4fc', D: '#b85c34', o: '#5d8fc2' } }, desc: 'A cloud that clings. (Lingering is not wired yet.)' });
// ---- Vanilla sweep: foods -----------------------------------------------------------------------
food('beetroot', 'Beetroot', 'beetroot', { A: '#c02848', B: '#8a1830', C: '#3f8a26' }, 1, 0.6);
food('pumpkin_pie', 'Pumpkin Pie', 'pumpkin_pie', { A: '#eba84c', B: '#a05e18', C: '#f8d088' }, 8, 4.8);
food('cookie', 'Cookie', 'cookie', { A: '#c47a38', B: '#8b4b2b', C: '#eaa858', D: '#4b2817', o: '#503018' }, 2, 0.4);
food('dried_kelp', 'Dried Kelp', 'dried_kelp', { A: '#615c50', B: '#332e24', C: '#8a8272' }, 1, 0.6);
food('honey_bottle', 'Honey Bottle', 'honey_bottle', { A: '#f08c14', B: '#b45f16', C: '#ffd94a', D: '#b85c34', o: '#8badd0' }, 6, 1.2);
food('chorus_fruit', 'Chorus Fruit', 'chorus_fruit', { A: '#a86ac8', B: '#6e3f96', C: '#d8b8f0' }, 4, 2.4);
food('golden_carrot', 'Golden Carrot', 'carrot', { A: '#f8c828', B: '#c89810', C: '#e8f0c8' }, 6, 14.4);
food('golden_apple', 'Golden Apple', 'apple', { A: '#f6d64a', B: '#c0a020', C: '#fff6b0', D: '#ffffff' }, 4, 9.6, 'regen');
food('enchanted_golden_apple', 'Enchanted Golden Apple', 'apple', { A: '#ffe98a', B: '#d8a838', C: '#fffbe8', D: '#aac8ff' }, 4, 9.6, 'regen');
food('cod', 'Cod', 'fish', { A: '#b08a5e', B: '#7a5c38', C: '#d8bc90' }, 2, 0.4);
food('salmon', 'Salmon', 'fish', { A: '#a86a52', B: '#6e4232', C: '#c89070' }, 2, 0.4);
food('tropical_fish', 'Tropical Fish', 'fish', { A: '#f8c828', B: '#f07818', C: '#3f76d8' }, 1, 0.2);
food('pufferfish', 'Pufferfish', 'puffer', { A: '#e09a14', B: '#8a5510', C: '#ffd23e', D: '#4a9ab8', o: '#1d2c26' }, 3, 0.6);
food('cooked_cod', 'Cooked Cod', 'fish', { A: '#d0aa6e', B: '#a37c3e', C: '#ecd09c' }, 5, 6);
food('cooked_salmon', 'Cooked Salmon', 'fish', { A: '#e07848', B: '#a84818', C: '#f8a878' }, 6, 9.6);
food('rabbit', 'Raw Rabbit', 'drumstick', { A: '#eec9c0', B: '#c49a90', C: '#f8ece0' }, 3, 1.8);
food('cooked_rabbit', 'Cooked Rabbit', 'drumstick', { A: '#c98a5a', B: '#96602e', C: '#f0dcbc' }, 5, 6);
food('rotten_flesh', 'Rotten Flesh', 'meat', { A: '#7a8a48', B: '#4a5a28', C: '#a8b868' }, 4, 0.8);
food('spider_eye', 'Spider Eye', 'spider_eye', { A: '#c8c0b0', B: '#a02828', C: '#202020' }, 2, 3.2);
food('poisonous_potato', 'Poisonous Potato', 'baked', { A: '#8a9a48', B: '#5a6a28', C: '#b8c868' }, 2, 1.2);
food('glow_berries', 'Glow Berries', 'berry', { A: '#e8862a', B: '#b85c14', C: '#f7e26b', D: '#ffd76a' }, 2, 0.4);
food('sweet_berries', 'Sweet Berries', 'berry', { A: '#c81e3c', B: '#8a1228', C: '#f0788a' }, 2, 0.4);
food('beetroot_soup', 'Beetroot Soup', 'stew', { A: '#6e5638', B: '#a88860', C: '#7a1e28', D: '#c0a072' }, 6, 7.2);
food('rabbit_stew', 'Rabbit Stew', 'stew', { A: '#8a6a4a', B: '#c0a080', C: '#6e4520', D: '#d8b088' }, 10, 12);
food('suspicious_stew', 'Suspicious Stew', 'stew', { A: '#8a6a4a', B: '#c0a080', C: '#a88858', D: '#e84858' }, 6, 7.2);
// ---- Vanilla sweep: music discs -----------------------------------------------------------------
for (const [did, dlabel, dc] of [
  ['13', '13', '#7d9ac8'], ['cat', 'Cat', '#5fb85f'], ['blocks', 'Blocks', '#f0c848'], ['chirp', 'Chirp', '#e04848'],
  ['far', 'Far', '#4878d8'], ['mall', 'Mall', '#e87838'], ['mellohi', 'Mellohi', '#e8a8c8'], ['stal', 'Stal', '#a88858'],
  ['strad', 'Strad', '#a868d8'], ['ward', 'Ward', '#48c8c0'], ['11', '11', '#38486e'], ['wait', 'Wait', '#68b868'],
  ['otherside', 'Otherside', '#8a58c8'], ['5', '5', '#3a7a4a'], ['pigstep', 'Pigstep', '#d8a838'],
  ['relic', 'Relic', '#38b8a8'], ['precipice', 'Precipice', '#e07828'], ['creator', 'Creator', '#8ae8c8'],
  ['creator_music_box', 'Creator Music Box', '#c8b8e8'], ['tears', 'Tears', '#e8a8d8'], ['lava_chicken', 'Lava Chicken', '#f8d038'],
] as const) {
  mat('music_disc_' + did, 'Music Disc \u2014 ' + dlabel, 'disc', did === 'tears' ? { A: '#c2ccd0', B: '#9faaac', C: '#eef4f6' } : did === 'creator_music_box' ? { A: '#b57a4e', B: '#86603a', C: '#d0a468' } : did === 'creator' ? { A: '#6f8a74', B: '#50665a', C: '#8da892' } : did === 'precipice' ? { A: '#6a6c62', B: '#4a4c44', C: '#8a8c80' } : did === 'relic' ? { A: '#7a554c', B: '#543a34', C: '#9a7668' } : { A: '#3a3a40', B: '#232328', C: dc });
}

interface ArmorTier { name: string; label: string; def: number[]; dur: number; colors: Record<string, string> }
const ARMOR_TIERS: ArmorTier[] = [
  { name: 'leather', label: 'Leather', def: [1, 3, 2, 1], dur: 80, colors: { A: '#a8623a', B: '#7a4424', C: '#c8824e', D: '#5f3d1e', N: '#3a2812', o: '#4a3418' } },
  { name: 'iron', label: 'Iron', def: [2, 6, 5, 2], dur: 240, colors: { A: '#b8b8b8', B: '#8a8a8a', C: '#e8e8e8', D: '#747474', N: '#3a3a3a', o: '#4a4a4a' } },
  { name: 'gold', label: 'Golden', def: [2, 5, 3, 1], dur: 110, colors: { A: '#f0d040', B: '#c09a20', C: '#ffef9a', D: '#a87a10', N: '#5f4510', o: '#6e5410' } },
  { name: 'crystal', label: 'Crystal', def: [3, 8, 6, 3], dur: 520, colors: { A: '#6ae8dc', B: '#3ac0b4', C: '#b8f8f0', D: '#28a098', N: '#14504a', o: '#1a5a52' } },
  { name: 'diamond', label: 'Diamond', def: [3, 8, 6, 3], dur: 364, colors: { A: '#4aedd9', B: '#20c5b5', C: '#a1fbe8', D: '#1aaaa7', N: '#082520', o: '#0e3f36' } },
  { name: 'netherite', label: 'Netherite', def: [3, 8, 7, 3], dur: 407, colors: { A: '#6a5c52', B: '#4a3c34', C: '#8a7868', D: '#38291f', N: '#1e1611', o: '#2a2019' } },
  { name: 'voidsteel', label: 'Voidsteel', def: [3, 8, 7, 3], dur: 720, colors: { A: '#9a6ae8', B: '#5f3ab8', C: '#c9a8ff', D: '#452a86', N: '#241245', o: '#3a2670' } },
];
const ARMOR_SLOTS = ['helmet', 'chestplate', 'leggings', 'boots'];
for (const a of ARMOR_TIERS) {
  ARMOR_SLOTS.forEach((slot, i) => {
    add({
      id: `${a.name}_${slot}`, name: `${a.label} ${slot[0].toUpperCase()}${slot.slice(1)}`, type: 'armor', maxStack: 1,
      icon: { art: slot, colors: a.colors }, armor: { slot: i, defense: a.def[i], durability: Math.round(a.dur * [0.7, 1, 0.95, 0.8][i]) },
    });
  });
}

export function itemDef(id: string): ItemDef | undefined {
  return ITEMS.get(id);
}
export function maxStack(id: string): number {
  return ITEMS.get(id)?.maxStack ?? 64;
}
export function makeStack(id: string, count = 1): ItemStack {
  const def = ITEMS.get(id);
  const s: ItemStack = { id, count };
  if (def?.tool) s.durability = def.tool.durability;
  else if (def?.armor) s.durability = def.armor.durability;
  return s;
}
export function maxDurability(id: string): number {
  const def = ITEMS.get(id);
  return def?.tool?.durability ?? def?.armor?.durability ?? 0;
}
export function canStack(a: ItemStack, b: ItemStack): boolean {
  return a.id === b.id && a.durability === undefined && b.durability === undefined && !a.ench && !b.ench;
}

export const TAGS: Record<string, string[]> = {
  planks: ['oak_planks', 'birch_planks', 'spruce_planks', 'dark_planks', 'poplar_planks'],
  log: ['oak_log', 'birch_log', 'spruce_log', 'dark_log', 'poplar_log', 'stripped_log'],
  stone_tool_material: ['cobblestone', 'deep_stone'],
  coal: ['coal', 'charcoal'],
  sapling: ['oak_sapling', 'birch_sapling', 'spruce_sapling', 'poplar_sapling'],
};
export function matchesTag(tag: string, id: string): boolean {
  return TAGS[tag]?.includes(id) ?? false;
}

export const ALL_ITEM_IDS = (): string[] => Array.from(ITEMS.keys());
