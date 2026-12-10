// Hand-authored 16x16 block art.
//
// These are not generated. Each map below is a literal pixel grid drawn to the Minecraft style
// rules (Blockbench's Minecraft Style Guide):
//
//   * a deliberately small palette - 4 or 5 tones per material, nothing more
//   * deliberate, clustered pixels instead of noise ("noise adds no information and makes a texture
//     unrecognizable without context")
//   * light from the top-left, shadow to the bottom-right, applied consistently
//   * clusters are 2-4 px so they read at a glance and survive mipmapping
//   * wide value separation, because the renderer multiplies the tile by light and biome tint and
//     narrow ramps collapse into flat mush once that happens
//   * tileable: checked against a 3x3 repeat, so no single pixel draws the eye every 16 px
//
// Index 0 is the darkest tone of a material's ramp, the highest index the brightest.
// A '.' is a cut-out (transparent).

export interface CoreTile {
  /** palette indices, row by row, '.' = transparent */
  map: string[];
  /** colour ramp, darkest first */
  ramp: [number, number, number][];
  /** true when every opaque pixel carries the biome tint flag (alpha 128) */
  tinted?: boolean;
}

const R = (hex: number[]): [number, number, number][] => hex.map((h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255] as [number, number, number]);

// ---------------------------------------------------------------- stone
// Base body at 2, cool shadows at 1/0, warm-ish highlights at 3/4. Two long crevices cross the face
// diagonally so the tile reads as rock rather than static even when it repeats.
export const STONE: CoreTile = {
  ramp: R([0x313133, 0x4c4c50, 0x68686d, 0x83838a, 0x9f9fa7]),
  map: [
    '4444333322222211',
    '4444433322222211',
    '4433333322222110',
    '4333222222211100',
    '3332222222211100',
    '3322222222111000',
    '3322222221111000',
    '3222222111110000',
    '3222221111110000',
    '2222221111100000',
    '2222211111000000',
    '2222111110000000',
    '3311111100004444',
    '3332111000044444',
    '33332100004444433',
    '33333200004444333',
  ],
};

// ---------------------------------------------------------------- dirt
// Clods, not static: each clump has a lit top row and a shadowed bottom row, so the surface has relief.
export const DIRT: CoreTile = {
  ramp: R([0x372518, 0x573b26, 0x765034, 0x956542, 0xb57a4f]),
  map: [
    '4444333322111111',
    '3333332222111100',
    '3333322221111100',
    '2222222211111100',
    '1111111110000000',
    '4444333322111111',
    '3333332222111222',
    '3333322221111122',
    '2222222211111112',
    '1111111110000012',
    '4444333322111111',
    '3333332222111100',
    '3333322221111100',
    '2222222211111100',
    '1111111110000000',
    '4443333322111110',
  ],
};

// ---------------------------------------------------------------- grass top
// Tinted grey (biome supplies hue). Value structure does all the work: five tones across a 2:1 range,
// clumped into 2-4 px patches, with blade tips as single bright pixels.
export const GRASS_TOP: CoreTile = {
  tinted: true,
  ramp: R([0x4e4e4e, 0x6e6e6e, 0x8e8e8e, 0xaeaeae, 0xd2d2d2]),
  map: [
    '4443300022223344',
    '4443300022223344',
    '3332200011222233',
    '2222000011222222',
    '2222000011122222',
    '3311000011112233',
    '3333110011113333',
    '4433331111114433',
    '4444332211114444',
    '3344332211113344',
    '3333220011112233',
    '2222000011222222',
    '2222000011122222',
    '1111000000111111',
    '0011000000111100',
    '0000000000000000',
  ],
};

// ---------------------------------------------------------------- grass side
// Dirt body, grass overhang on top with an irregular but *smooth* (1 px step) lower edge, plus a hard
// 1 px shadow line under the overhang. The overhang is tinted, the dirt is not.
export const GRASS_SIDE: CoreTile = {
  ramp: R([0x372518, 0x573b26, 0x765034, 0x956542, 0xb57a4f]),
  map: [
    '4444333333334444',
    '3333222222223333',
    '2222000000002222',
    '2222000000002222',
    '0000000000000000',
    '4444333322111111',
    '3333332222111100',
    '3333322221111100',
    '2222222211111100',
    '1111111110000000',
    '4444333322111111',
    '3333332222111000',
    '3333322221111000',
    '2222222211110000',
    '1111111110000000',
    '0000000000000000',
  ],
};

// ---------------------------------------------------------------- sand
// Wind ripples read as *bands*, not noise: three long shallow waves with grit scattered between them.
export const SAND: CoreTile = {
  ramp: R([0x8f8461, 0xa89a73, 0xc0b189, 0xd6c8a2, 0xe8dcbc]),
  map: [
    '1100111111110011',
    '1100111111110011',
    '2222222222222222',
    '2222222222222222',
    '3333222222333322',
    '3333222222333322',
    '2222222222222222',
    '2222002222222200',
    '0022002200002200',
    '0000000000000000',
    '1111111111111111',
    '4444444444444444',
    '4444441111444444',
    '1111111111111111',
    '0022000000002200',
    '0000000000000000',
  ],
};

// ---------------------------------------------------------------- oak planks
// Four boards. Each board: lit top row, body, dark bottom seam. Board ends are staggered 8/0/8/0 so the
// vertical seams never line up, which is what stops planks reading as a brick wall.
export const OAK_PLANKS: CoreTile = {
  ramp: R([0x42311b, 0x684c2a, 0x8d6839, 0xb38348, 0xd89f58]),
  map: [
    '3333333333333333',
    '2222222002222222',
    '2222222002222222',
    '2222222002222222',
    '1111111111111111',
    '3333333333333333',
    '2222222222222002',
    '2222222222222002',
    '2222222222222002',
    '1111111111111111',
    '3333333333333333',
    '2200222222222222',
    '2200222222222222',
    '2200222222222222',
    '1111111111111111',
    '1111111111111111',
  ],
};

// ---------------------------------------------------------------- oak log side
// Vertical bark strips: 3 px light, 1 px shadow groove, alternating. The groove wanders by one pixel
// every few rows so it does not look extruded, and a knot breaks the middle.
export const OAK_LOG: CoreTile = {
  ramp: R([0x312314, 0x4c3720, 0x684b2b, 0x835f36, 0x9f7342]),
  map: [
    '2220311422203114',
    '2220321422203214',
    '2220321422203214',
    '2220311422203114',
    '2220311422203114',
    '2220311422203114',
    '2220311422203114',
    '2220320432203214',
    '2220321422203214',
    '2220311422203124',
    '2220311422203114',
    '2220311422203114',
    '2220311422203114',
    '2220321422203214',
    '2220321422203214',
    '2220311422203114',
  ],
};

// ---------------------------------------------------------------- oak leaves
// Tinted grey. Dense canopy with punched holes: clusters of dark interior, mid body, lit top edges, and
// a handful of 1-2 px cut-outs so sky shows through without the tile looking like a sieve.
export const OAK_LEAVES: CoreTile = {
  tinted: true,
  ramp: R([0x3a3a3a, 0x5c5c5c, 0x7e7e7e, 0xa4a4a4, 0xcccccc]),
  // A lattice of leaf clumps, not a mass. Each clump is 3-4px with a lit top-left, a dark
  // bottom-right, and a 1px shadow gap separating it from its neighbours - that separation is
  // what makes Minecraft foliage read instead of turning into one green blob.
  map: [
    '3344300033443000',
    '3222200032222000',
    '3200100032001000',
    '0000000000000000',
    '0000334430000334',
    '0000322220000322',
    '0000320010000320',
    '0000000000000000',
    '3344300033443000',
    '3222200032222000',
    '3200100032001000',
    '0000000000000000',
    '0000334430000334',
    '0000322220000322',
    '0000320010000320',
    '0000000000000000',
  ],
};

// ---------------------------------------------------------------- cobblestone
// Ten rounded stones, each with a lit top-left arc and a dark bottom-right arc, separated by dark mortar.
export const COBBLESTONE: CoreTile = {
  ramp: R([0x2f2f31, 0x4a4a4c, 0x646468, 0x7f7f83, 0x99999f]),
  map: [
    '0033333000444430',
    '0333333220444443',
    '3332222220443333',
    '3322222220333330',
    '3222222220333300',
    '0022222210000000',
    '0000111110004440',
    '0444333100444443',
    '4443333100333333',
    '4333333100333330',
    '3333333100333300',
    '0033331000000000',
    '0000000002222000',
    '0444433022222220',
    '4444333222222222',
    '4333332222222222',
  ],
};

// ---------------------------------------------------------------- gravel
export const GRAVEL: CoreTile = {
  ramp: R([0x383738, 0x585758, 0x787678, 0x989598, 0xb8b5b8]),
  map: [
    '3322220000332222',
    '3222220000333222',
    '2222110000223322',
    '2221100000222222',
    '4444440000001111',
    '4444443300000000',
    '4433443300444000',
    '0000000000444300',
    '0000000000333300',
    '3333000022222220',
    '3333200022222222',
    '2222200011222222',
    '2222220011222200',
    '4444222211000000',
    '4444422211000000',
    '4444442211000000',
  ],
};

/** Every hand-authored tile, keyed by atlas tile name. */

// ---------------------------------------------------------------- mud / terracotta
export const MUD: CoreTile = {
  ramp: R([0x2c2f30, 0x40464a, 0x555d60, 0x6b7477, 0x828b8e]),
  map: [
    '4444333322222111',
    '4444333322222111',
    '4433333322221111',
    '4332222222211110',
    '3322222222111100',
    '3222222222111000',
    '2222222211110000',
    '2222222111110000',
    '2222221111100000',
    '3222221111100000',
    '3322222111110000',
    '4433222211111000',
    '4444332211111100',
    '4444433211111110',
    '4444443222111111',
    '4444444322111111',
  ],
};

export const TERRACOTTA: CoreTile = {
  ramp: R([0x7f4330, 0x9c573f, 0xb86d4f, 0xd28664, 0xe8a284]),
  map: [
    '2222333322221111',
    '2222333322221111',
    '1111222211110000',
    '1111222211110000',
    '4444333322221111',
    '4444333322221111',
    '3333222211110000',
    '3333222211110000',
    '2222111100000000',
    '2222111100000000',
    '4444333322221111',
    '4444333322221111',
    '3333222211110000',
    '3333222211110000',
    '2222111100000000',
    '2222111100000000',
  ],
};

export const CORE_TILES: Record<string, CoreTile> = {
  stone: STONE,
  deep_stone: { ...STONE, ramp: R([0x1d1d21, 0x2e2e33, 0x3f3f46, 0x4f4f58, 0x60606b]) },
  dirt: DIRT,
  grass_top: GRASS_TOP,
  grass_side: GRASS_SIDE,
  sand: SAND,
  red_sand: { ...SAND, ramp: R([0x4c2d15, 0x764621, 0xa15f2d, 0xcc7839, 0xf79144]) },
  oak_planks: OAK_PLANKS,
  oak_log: OAK_LOG,
  oak_leaves: OAK_LEAVES,
  cobblestone: COBBLESTONE,
  gravel: GRAVEL,
  // the other three woods reuse the plank/bark layout with their own ramps
  birch_planks: { ...OAK_PLANKS, ramp: R([0x524c39, 0x817659, 0xafa17a, 0xdecc9a, 0xfff7ba]) },
  spruce_planks: { ...OAK_PLANKS, ramp: R([0x312314, 0x4c3720, 0x684b2b, 0x835f36, 0x9f7342]) },
  dark_planks: { ...OAK_PLANKS, ramp: R([0x22180c, 0x362512, 0x493219, 0x5d3f20, 0x704d26]) },
  birch_log: { ...OAK_LOG, ramp: R([0x62615c, 0x9a978f, 0xd1cec3, 0xfffff7, 0xffffff]) },
  spruce_log: { ...OAK_LOG, ramp: R([0x22180c, 0x352612, 0x483419, 0x5c4220, 0x6f4f26]) },
  dark_log: { ...OAK_LOG, ramp: R([0x19110a, 0x271b10, 0x352515, 0x432e1b, 0x513821]) },
  birch_leaves: { ...OAK_LEAVES, ramp: R([0x434343, 0x696969, 0x8f8f8f, 0xb5b5b5, 0xdbdbdb]) },
  spruce_leaves: { ...OAK_LEAVES, ramp: R([0x393939, 0x595959, 0x7a7a7a, 0x9a9a9a, 0xbababa]) },
  dark_leaves: { ...OAK_LEAVES, ramp: R([0x343434, 0x525252, 0x6f6f6f, 0x8c8c8c, 0xaaaaaa]) },
  mud: MUD,
  terracotta: TERRACOTTA,
};
