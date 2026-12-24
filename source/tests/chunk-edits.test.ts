import { B } from '../src/game/blocks/Blocks';
import { sanitizeChunkEdits } from '../src/game/world/ChunkEdits';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../src/game/core/types';

let passed = 0;
function check(value: unknown, message: string): void {
  if (!value) throw new Error(message);
  passed++;
}
function same(actual: number[] | undefined, expected: number[]): boolean {
  return !!actual && actual.length === expected.length && actual.every((n, i) => n === expected[i]);
}

const lastIndex = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT - 1;
const cleaned = sanitizeChunkEdits({
  '0,0': [0, B.STONE, lastIndex, B.AIR],
  'v:-2,3': [5, B.DIRT, 5, B.STONE], // repeated positions use the last saved value
  'bad-coordinate': [0, B.STONE],
  '1,2': [0], // malformed pair count
  '3,4': [0, B.STONE, CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT, B.DIRT, 1, 255, 2.5, B.DIRT],
  '9007199254740992,0': [0, B.STONE],
  'o:1,2': [0, B.STONE], // only the void dimension has a persisted prefix
});
check(same(cleaned['0,0'], [0, B.STONE, lastIndex, B.AIR]), 'valid boundary voxel indices and air removals survive');
check(same(cleaned['v:-2,3'], [5, B.STONE]), 'void chunk coordinates and last-write-wins edits survive');
check(same(cleaned['3,4'], [0, B.STONE]), 'invalid pairs are filtered without discarding valid edits in the chunk');
check(Object.keys(cleaned).length === 3, 'invalid chunk keys and malformed or empty chunks are dropped');
check(Object.keys(sanitizeChunkEdits(null)).length === 0, 'non-object edit payloads normalize to an empty registry');

console.log(`${passed} chunk edit persistence checks passed`);
