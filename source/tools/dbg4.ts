import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { TILE_NAMES } from '../src/game/blocks/Tiles';
const a = new TextureAtlas();
const sat = (t: Uint8ClampedArray) => {
  let s = 0, n = 0, alpha128 = 0;
  for (let i = 0; i < t.length; i += 4) {
    if (t[i + 3] === 0) continue;
    if (t[i + 3] === 128) alpha128++;
    const r = t[i], g = t[i + 1], b = t[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    s += mx === 0 ? 0 : (mx - mn) / mx; n++;
  }
  return { sat: s / n, alpha128: alpha128 / (n || 1) };
};
const rows = ['grass_top', 'grass_side', 'dirt', 'stone', 'oak_leaves', 'birch_leaves', 'spruce_leaves', 'sand', 'oak_planks', 'oak_log', 'water', 'gravel'];
for (const n of rows) {
  const i = TILE_NAMES.indexOf(n as never);
  const { sat: s, alpha128 } = sat(a.tiles[i]);
  console.log(n.padEnd(14), 'saturation', s.toFixed(3), ' alpha=128 px', (alpha128 * 100).toFixed(0) + '%');
}
// how many tiles in the whole atlas are effectively greyscale?
let grey = 0, total = 0;
for (let i = 0; i < TILE_NAMES.length; i++) {
  const { sat: s } = sat(a.tiles[i]);
  if (s < 0.06) grey++;
  total++;
}
console.log('\ngreyscale tiles:', grey, '/', total, '=', ((grey / total) * 100).toFixed(0) + '%');
