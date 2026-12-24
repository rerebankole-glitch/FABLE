import { BLOCKS } from '../blocks/Blocks';
import { CHUNK_HEIGHT, CHUNK_SIZE } from '../core/types';

/**
 * Validate persisted voxel edits at the save boundary and again when a world applies them.
 * Chunk buffers are Uint8Arrays, so an out-of-range block id silently wraps and may later crash
 * the worker mesher when it looks up that block's definition. Indices are local to one chunk and
 * must match blockIndex()'s x/z/y layout.
 */
export function sanitizeChunkEdits(input: unknown): Record<string, number[]> {
  const output: Record<string, number[]> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return output;
  const edits = input as Record<string, unknown>;
  const maxIndex = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;

  for (const [key, value] of Object.entries(edits)) {
    // Overworld keys are "cx,cz" and the void dimension is saved as "v:cx,cz".
    const coords = (key.startsWith('v:') ? key.slice(2) : key).split(',');
    if (coords.length !== 2 || coords.some((coord) => !/^-?\d+$/.test(coord) || !Number.isSafeInteger(Number(coord)))) continue;
    if (!Array.isArray(value) || value.length % 2 !== 0) continue;

    const valid = new Map<number, number>();
    for (let i = 0; i < value.length; i += 2) {
      const index = value[i], id = value[i + 1];
      if (typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < maxIndex &&
          typeof id === 'number' && Number.isInteger(id) && !!BLOCKS[id]) valid.set(index, id);
    }
    if (valid.size === 0) continue;
    const pairs: number[] = [];
    for (const [index, id] of valid) pairs.push(index, id);
    output[key] = pairs;
  }
  return output;
}
