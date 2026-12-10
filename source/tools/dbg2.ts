import { Generator } from '../src/game/world/Generator';
import { BLOCKS } from '../src/game/blocks/Blocks';
import { blockIndex } from '../src/game/core/types';
const gen = new Generator({ seed: 1337, structures: true, worldType: 'normal', dimension: 'overworld' });
const chunks = new Map<string, any>();
for (let cx = -6; cx <= 6; cx++) for (let cz = -6; cz <= 6; cz++) chunks.set(cx + ',' + cz, gen.generateChunk(cx, cz));
const get = (x: number, y: number, z: number) => {
  const c = chunks.get(Math.floor(x / 16) + ',' + Math.floor(z / 16));
  if (!c || y < 0 || y >= 128) return 0;
  return c.data[blockIndex(x, y, z)];
};
// What does the surface look like around origin? Print a heightmap slice.
console.log('heightmap around (0,-4):');
for (let z = -8; z <= 2; z++) {
  let row = '';
  for (let x = -8; x <= 8; x++) {
    let top = 0, name = 'air';
    for (let y = 127; y > 0; y--) { const b = get(x, y, z); if (b && BLOCKS[b]?.solid) { top = y; name = BLOCKS[b].name; break; } }
    row += String(top).padStart(4);
  }
  console.log('z=' + String(z).padStart(3), row);
}
console.log('\ncolumn (0,-4) top-down:');
for (let y = 70; y >= 25; y--) { const b = get(0, y, -4); if (b) console.log(' y=' + y, BLOCKS[b]?.name, 'solid=' + BLOCKS[b]?.solid, 'liquid=' + BLOCKS[b]?.liquid, 'transparent=' + BLOCKS[b]?.transparent); }
