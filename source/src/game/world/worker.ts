/// <reference lib="webworker" />
import { Generator, type GenOptions } from './Generator';
import { Region, meshChunk, type MeshParams } from './Mesher';
import { CHUNK_SIZE, blockIndex, chunkIndex } from '../core/types';

interface StoredChunk { data: Uint8Array; biomes: Uint8Array; heights: Uint8Array }

let gen: Generator | null = null;
let smooth = true;
let meshParams: Partial<MeshParams> | undefined;
const chunks = new Map<number, StoredChunk>();
const region = new Region();
const pendingEdits = new Map<number, Map<number, number>>();

const source = { get: (cx: number, cz: number) => chunks.get(chunkIndex(cx, cz)) };

self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  switch (m.type) {
    case 'init': {
      gen = new Generator(m.opts as GenOptions);
      smooth = m.smooth;
      meshParams = m.mesh;
      break;
    }
    case 'settings': {
      smooth = m.smooth;
      if (m.mesh) meshParams = m.mesh;
      break;
    }
    case 'gen': {
      if (!gen) return;
      const key = chunkIndex(m.cx, m.cz);
      let stored = chunks.get(key);
      let spawns: any[] = [], loot: any[] = [];
      if (!stored) {
        const r = gen.generateChunk(m.cx, m.cz);
        stored = { data: r.data, biomes: r.biomes, heights: r.heights };
        spawns = r.spawns; loot = r.loot;
        // apply saved edits
        const ed: number[] = m.edits || [];
        for (let i = 0; i < ed.length; i += 2) stored.data[ed[i]] = ed[i + 1];
        const pe = pendingEdits.get(key);
        if (pe) { for (const [idx, id] of pe) stored.data[idx] = id; pendingEdits.delete(key); }
        chunks.set(key, stored);
      }
      // send copies (chunk data stays in worker for meshing)
      const data = stored.data.slice();
      const biomes = stored.biomes.slice();
      const heights = stored.heights.slice();
      (self as any).postMessage({ type: 'chunk', cx: m.cx, cz: m.cz, data, biomes, heights, spawns, loot }, [data.buffer, biomes.buffer, heights.buffer]);
      break;
    }
    case 'mesh': {
      const key = chunkIndex(m.cx, m.cz);
      if (!chunks.has(key)) return;
      region.load(source, m.cx, m.cz);
      region.computeLight();
      const res = meshChunk(region, m.cx, m.cz, smooth, true, meshParams);
      const meshTransfer = [res.opaque, res.cutout, res.translucent, res.water].flatMap((mesh) => [
        mesh.pos.buffer, mesh.uv.buffer, mesh.light.buffer, mesh.color.buffer, mesh.flags.buffer, mesh.alpha.buffer, mesh.tile.buffer, mesh.index.buffer,
      ]);
      const transfer = [...meshTransfer, res.light.buffer];
      (self as any).postMessage({ type: 'mesh', cx: m.cx, cz: m.cz, id: m.id, opaque: res.opaque, cutout: res.cutout, translucent: res.translucent, water: res.water, light: res.light }, transfer);
      break;
    }
    case 'set': {
      const cx = Math.floor(m.x / CHUNK_SIZE), cz = Math.floor(m.z / CHUNK_SIZE);
      const key = chunkIndex(cx, cz);
      const c = chunks.get(key);
      const idx = blockIndex(m.x, m.y, m.z); // must match the main thread's layout exactly
      if (c) c.data[idx] = m.id;
      else {
        let pe = pendingEdits.get(key);
        if (!pe) { pe = new Map(); pendingEdits.set(key, pe); }
        pe.set(idx, m.id);
      }
      break;
    }
    case 'unload': {
      chunks.delete(chunkIndex(m.cx, m.cz));
      break;
    }
  }
};
