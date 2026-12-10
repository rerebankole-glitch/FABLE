import { Generator } from '../src/game/world/Generator';
import { BLOCKS } from '../src/game/blocks/Blocks';
import { blockIndex } from '../src/game/core/types';
const gen = new Generator({ seed: 1337, structures: true, worldType: 'normal', dimension: 'overworld' });
const c = gen.generateChunk(0, 0);
console.log('data length', c.data.length);
console.log('heights[0..8]', Array.from(c.heights.slice(0, 8)));
// what is the top solid block at x=8,z=8?
for (let y = 127; y > 30; y--) {
  const id = c.data[blockIndex(8, y, 8)];
  if (id) { console.log('topmost solid at y=' + y, 'id=' + id, BLOCKS[id]?.name, 'solid=' + BLOCKS[id]?.solid, 'transparent=' + BLOCKS[id]?.transparent); break; }
}
for (let y = 66; y >= 52; y--) { const id = c.data[blockIndex(8, y, 8)]; console.log(' y=' + y, id, BLOCKS[id]?.name ?? '', 'solid=' + (BLOCKS[id]?.solid ?? '-')); }
