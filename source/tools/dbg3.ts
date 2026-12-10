import { Generator } from '../src/game/world/Generator';
import { BLOCKS } from '../src/game/blocks/Blocks';
import { blockIndex } from '../src/game/core/types';
const gen = new Generator({ seed: 1337, structures: true, worldType: 'normal', dimension: 'overworld' });
const chunks = new Map<string, any>();
for (let cx = -6; cx <= 6; cx++) for (let cz = -6; cz <= 6; cz++) chunks.set(cx + ',' + cz, gen.generateChunk(cx, cz));
const get = (x: number, y: number, z: number) => { const c = chunks.get(Math.floor(x / 16) + ',' + Math.floor(z / 16)); return c && y >= 0 && y < 128 ? c.data[blockIndex(x, y, z)] : 0; };
// column at 18,-36
console.log('column (18,-36):');
for (let y = 80; y >= 60; y--) { const b = get(18, y, -36); if (b) console.log(' y=' + y, BLOCKS[b]?.name, 'solid=' + BLOCKS[b]?.solid); }
console.log('\nradius test at y=74..76 around 18,-36 (what blocks the sky?):');
for (const y of [74, 75, 76, 78, 80]) {
  let row = '';
  for (let x = 10; x <= 26; x++) { const b = get(x, y, -36); row += b ? (BLOCKS[b].name[0]) : '.'; }
  console.log('y=' + y, row);
}
// how much of the map is above y=70?
let above = 0, total = 0;
for (let x = -40; x <= 40; x += 2) for (let z = -40; z <= 40; z += 2) {
  total++;
  let top = 0;
  for (let y = 127; y > 0; y--) { const b = get(x, y, z); if (b && BLOCKS[b]?.solid) { top = y; break; } }
  if (top > 70) above++;
}
console.log('\nfraction of columns with surface above y=70:', (above / total).toFixed(2));
