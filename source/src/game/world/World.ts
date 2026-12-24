import * as THREE from 'three';
import GenWorker from './worker?worker&inline';
import { B, BLOCKS, LIGHT } from '../blocks/Blocks';
import { CHUNK_HEIGHT, CHUNK_SIZE, Emitter, blockIndex, chunkIndex, chunkKey, type ItemStack } from '../core/types';
import type { GenOptions, LootHint, SpawnHint } from './Generator';
import { DEFAULT_MESH_PARAMS, type MeshBuffers, type MeshParams } from './Mesher';
import { createChunkMaterial, setShaderFeatures, type ShaderFeatures } from '../renderer/Shaders';
import { markWaterSurface } from '../renderer/RenderLayers';
import { getAtlas } from '../blocks/TextureAtlas';
import { shouldScanChunks } from './Streaming';
import { sanitizeChunkEdits } from './ChunkEdits';
import { SUN_DIR } from './SunShadow';

export interface Chunk {
  cx: number; cz: number;
  data: Uint8Array;
  biomes: Uint8Array;
  heights: Uint8Array;
  light: Uint8Array | null;
  opaque: THREE.Mesh | null;
  cutout: THREE.Mesh | null;
  translucent: THREE.Mesh | null;
  water: THREE.Mesh | null;
  meshState: 'none' | 'pending' | 'ready';
  /** True from the moment a mesh request is posted until its reply lands. `meshState` cannot
   *  express this: a re-mesh of an already-built chunk keeps meshState 'ready' for the whole
   *  flight, which is exactly the case an edit is most likely to hit. */
  meshPending: boolean;
  /** An edit landed while this chunk's mesh was in flight; re-mesh as soon as it returns.
   *  requestMesh() clears `dirty`, so without this the edit would be lost and the block the
   *  player just broke would keep rendering until the chunk happened to be rebuilt. */
  remeshQueued: boolean;
  dirty: boolean;
  meshId: number;
}

export interface BlockEntity {
  type: 'chest' | 'furnace' | 'barrel' | 'altar' | 'hearth' | 'jukebox';
  items: (ItemStack | null)[];
  burn?: number; burnMax?: number; cook?: number; lit?: boolean;
  playing?: boolean;
  playlist?: string[];
  playlistIndex?: number;
  loot?: string;
}

type WorldEvents = {
  chunkLoaded: [Chunk, SpawnHint[], LootHint[], boolean];
  blockChanged: [number, number, number, number, number];
};

const S = CHUNK_SIZE;

export class World {
  chunks = new Map<number, Chunk>();
  edits = new Map<string, Map<number, number>>();
  blockEntities = new Map<string, BlockEntity>();
  visited = new Set<string>();
  group = new THREE.Group();
  events = new Emitter<WorldEvents>();
  opaqueMat: THREE.ShaderMaterial;
  cutoutMat: THREE.ShaderMaterial;
  translucentMat: THREE.ShaderMaterial;
  waterMat: THREE.ShaderMaterial;
  private worker: Worker;
  private genInFlight = new Set<string>();
  /** set when any chunk is marked dirty; cleared by update() */
  private anyDirty = true;
  private meshInFlight = 0;
  private offsets: [number, number, number][] = [];
  private offsetsRadius = -1;
  private nextMeshId = 1;
  private _renderDistance = 6;
  get renderDistance(): number { return this._renderDistance; }
  set renderDistance(v: number) { if (v !== this._renderDistance) { this._renderDistance = v; this.anyDirty = true; } }
  chunkSpeed = 2;
  stats = { loaded: 0, meshed: 0, pendingGen: 0 };
  dimension: 'overworld' | 'void';

  mesherParams: MeshParams;
  /** Last sun direction baked into the worker meshes; small changes are ignored to avoid remesh churn. */
  private shadowSunDir = { ...SUN_DIR };

  constructor(public opts: GenOptions, smooth: boolean | number = true, mesher?: Partial<MeshParams>) {
    this.dimension = opts.dimension;
    const atlas = getAtlas();
    this.opaqueMat = createChunkMaterial(atlas.texture, false);
    this.cutoutMat = createChunkMaterial(atlas.texture, false);
    this.translucentMat = createChunkMaterial(atlas.texture, false, undefined, true);
    this.waterMat = createChunkMaterial(atlas.texture, true);
    this.mesherParams = { ...DEFAULT_MESH_PARAMS, ...mesher, smoothLevel: typeof smooth === 'number' ? smooth : smooth ? 2 : 0 };
    if (mesher?.smoothLevel !== undefined) this.mesherParams.smoothLevel = mesher.smoothLevel;
    this.worker = new GenWorker();
    this.worker.onmessage = (e: MessageEvent) => this.onWorkerMessage(e.data);
    this.worker.postMessage({ type: 'init', opts, smooth: this.mesherParams.smoothLevel > 0, mesh: this.mesherParams });
  }

  setSmooth(smooth: boolean): void {
    this.setMesherParams({ smoothLevel: smooth ? 2 : 0 });
  }

  /**
   * Mesher parameters behind Video Settings (smooth level, biome blend, leaves, shadow, AO).
   * No-ops when nothing actually changed, so Game.applySettings can call this on every settings
   * write without triggering a remesh storm while unrelated sliders drag.
   */
  setMesherParams(p: Partial<MeshParams>): void {
    const next = { ...this.mesherParams, ...p };
    if ((Object.keys(next) as (keyof MeshParams)[]).every((k) => next[k] === this.mesherParams[k])) return;
    this.mesherParams = next;
    this.worker.postMessage({ type: 'settings', smooth: next.smoothLevel > 0, mesh: next });
    for (const c of this.chunks.values()) c.dirty = true;
    this.anyDirty = true;
  }

  /**
   * Re-bake terrain shadows after the sun moves a noticeable amount. The renderer's chunk queue
   * spreads the resulting work across worker replies, so no full-world remesh happens on a frame.
   */
  setSunDirection(direction: THREE.Vector3): void {
    if (this.mesherParams.shadowMul <= 0) return;
    const length = direction.length();
    if (!(length > 1e-6)) return;
    const x = direction.x / length, y = direction.y / length, z = direction.z / length;
    if (y <= 0.05) return; // below the horizon there is no direct-sun shadow to re-bake
    const dot = this.shadowSunDir.x * x + this.shadowSunDir.y * y + this.shadowSunDir.z * z;
    if (dot >= Math.cos(14 * Math.PI / 180)) return;
    const next = { x, y, z };
    this.shadowSunDir = next;
    this.setMesherParams({ sunDir: next });
  }

  /** Rebind the (possibly rebuilt) atlas texture after a mipmap/resolution change. */
  applyAtlasTexture(): void {
    const atlas = getAtlas();
    for (const m of [this.opaqueMat, this.cutoutMat, this.translucentMat, this.waterMat]) {
      m.uniforms.uAtlas.value = atlas.texture;
      (m.uniforms.uTexelInset.value as THREE.Vector2).set(0.5 / atlas.effTilePx, 0.5 / atlas.effTilePx);
      m.needsUpdate = true;
    }
  }

  /** Water transparency (0..1) and reflection strength (0..1) for the water material. */
  setWaterParams(opacity: number, reflect: number): void {
    this.waterMat.uniforms.uWaterOpacity.value = opacity;
    this.waterMat.uniforms.uReflect.value = reflect;
  }

  /** Keep per-block tone variation subtle on composed vistas without changing gameplay materials. */
  setBlockToneStrength(value: number): void {
    const strength = Math.max(0, Math.min(0.2, value));
    for (const m of [this.opaqueMat, this.cutoutMat, this.translucentMat, this.waterMat]) m.uniforms.uBlockToneStrength.value = strength;
  }

  /** Dynamic lighting: block light on/off in the chunk shader (both materials share the uniform). */
  setDynamicLighting(on: boolean): void {
    const value = on ? 1 : 0;
    for (const m of [this.opaqueMat, this.cutoutMat, this.translucentMat, this.waterMat]) m.uniforms.uDynLight.value = value;
  }

  private onWorkerMessage(m: any): void {
    if (m.type === 'chunk') {
      const key = chunkKey(m.cx, m.cz);
      const ck = chunkIndex(m.cx, m.cz);
      this.genInFlight.delete(key);
      this.anyDirty = true; // free generation capacity; schedule the next nearest chunk
      if (this.chunks.has(ck)) return;
      const chunk: Chunk = { cx: m.cx, cz: m.cz, data: m.data, biomes: m.biomes, heights: m.heights, light: null, opaque: null, cutout: null, translucent: null, water: null, meshState: 'none', meshPending: false, dirty: false, remeshQueued: false, meshId: 0 };
      this.chunks.set(ck, chunk);
      this.anyDirty = true; // neighbours may now be meshable
      const first = !this.visited.has(key);
      this.visited.add(key);
      this.events.emit('chunkLoaded', chunk, m.spawns, m.loot, first);
    } else if (m.type === 'mesh') {
      this.meshInFlight = Math.max(0, this.meshInFlight - 1);
      this.anyDirty = true; // a worker slot opened; refill the prioritized mesh queue
      const chunk = this.chunks.get(chunkIndex(m.cx, m.cz));
      if (!chunk) return;
      if (m.id !== chunk.meshId) return; // stale: a newer request supersedes this reply
      chunk.meshPending = false;
      this.applyMesh(chunk, m.opaque, m.cutout, m.translucent, m.water, m.light);
      if (chunk.remeshQueued) { chunk.remeshQueued = false; chunk.dirty = true; this.anyDirty = true; }
    }
  }

  private buildGeometry(buf: MeshBuffers): THREE.BufferGeometry | null {
    if (buf.index.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(buf.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(buf.uv, 2));
    g.setAttribute('aLight', new THREE.BufferAttribute(buf.light, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(buf.color, 3));
    g.setAttribute('aFlags', new THREE.BufferAttribute(buf.flags, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(buf.alpha, 1));
    g.setAttribute('aTile', new THREE.BufferAttribute(buf.tile, 4));
    g.setIndex(new THREE.BufferAttribute(buf.index, 1));
    g.computeBoundingSphere();
    return g;
  }

  private applyMesh(chunk: Chunk, opaque: MeshBuffers, cutout: MeshBuffers, translucent: MeshBuffers, water: MeshBuffers, light: Uint8Array): void {
    this.disposeMeshes(chunk);
    chunk.light = light;
    const attach = (buffers: MeshBuffers, material: THREE.ShaderMaterial, transparent = false, waterSurface = false): THREE.Mesh | null => {
      const geometry = this.buildGeometry(buffers);
      if (!geometry) return null;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(chunk.cx * S, 0, chunk.cz * S);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      // Transparent chunk objects share a renderOrder so Three.js can sort their bounds back-to-front.
      if (transparent) mesh.renderOrder = 1;
      if (waterSurface) markWaterSurface(mesh);
      this.group.add(mesh);
      return mesh;
    };
    chunk.opaque = attach(opaque, this.opaqueMat);
    chunk.cutout = attach(cutout, this.cutoutMat);
    chunk.translucent = attach(translucent, this.translucentMat, true);
    chunk.water = attach(water, this.waterMat, true, true);
    chunk.meshState = 'ready';
  }

  private disposeMeshes(chunk: Chunk): void {
    for (const key of ['opaque', 'cutout', 'translucent', 'water'] as const) {
      const mesh = chunk[key];
      if (!mesh) continue;
      this.group.remove(mesh);
      mesh.geometry.dispose();
      chunk[key] = null;
    }
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkIndex(cx, cz));
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= CHUNK_HEIGHT) return B.AIR;
    const c = this.chunks.get(chunkIndex(Math.floor(x / S), Math.floor(z / S)));
    if (!c) return B.AIR;
    return c.data[blockIndex(x, y, z)];
  }

  isLoaded(x: number, z: number): boolean {
    return this.chunks.has(chunkIndex(Math.floor(x / S), Math.floor(z / S)));
  }

  /** Returns [skyLight, blockLight] 0..15 */
  getLight(x: number, y: number, z: number): [number, number] {
    if (y < 0) return [0, 0];
    if (y >= CHUNK_HEIGHT) return [15, 0];
    const c = this.chunks.get(chunkIndex(Math.floor(x / S), Math.floor(z / S)));
    if (!c || !c.light) return [15, 0];
    const v = c.light[blockIndex(x, y, z)];
    return [v >> 4, v & 15];
  }

  getTop(x: number, z: number): number {
    const c = this.chunks.get(chunkIndex(Math.floor(x / S), Math.floor(z / S)));
    if (!c) return 0;
    return c.heights[(x & 15) * S + (z & 15)];
  }

  /** Highest non-air block at column (searching down from top). */
  surfaceY(x: number, z: number): number {
    const c = this.chunks.get(chunkIndex(Math.floor(x / S), Math.floor(z / S)));
    if (!c) return 64;
    const base = blockIndex(x, 0, z);
    for (let y = CHUNK_HEIGHT - 1; y > 0; y--) {
      const id = c.data[base + y];
      if (id !== B.AIR && BLOCKS[id].solid) return y;
    }
    return 0;
  }

  getBiome(x: number, z: number): number {
    const c = this.chunks.get(chunkIndex(Math.floor(x / S), Math.floor(z / S)));
    if (!c) return 3;
    return c.biomes[(x & 15) * S + (z & 15)];
  }

  setBlock(x: number, y: number, z: number, id: number, record = true): boolean {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || y < 0 || y >= CHUNK_HEIGHT || !Number.isInteger(id) || !BLOCKS[id]) return false;
    const cx = Math.floor(x / S), cz = Math.floor(z / S);
    const key = chunkKey(cx, cz); // saved edits keep the string form: it is the on-disk format
    const c = this.chunks.get(chunkIndex(cx, cz));
    if (!c) return false;
    const idx = blockIndex(x, y, z);
    const old = c.data[idx];
    if (old === id) return false;
    c.data[idx] = id;
    // heights
    const hi = (x & 15) * S + (z & 15);
    if (id !== B.AIR && y > c.heights[hi]) c.heights[hi] = y;
    else if (id === B.AIR && y === c.heights[hi]) {
      let yy = y; while (yy > 0 && c.data[blockIndex(x, yy, z)] === B.AIR) yy--;
      c.heights[hi] = yy;
    }
    if (record) {
      let m = this.edits.get(key);
      if (!m) { m = new Map(); this.edits.set(key, m); }
      m.set(idx, id);
    }
    this.worker.postMessage({ type: 'set', x, y, z, id });
    const pk = x + ',' + y + ',' + z;
    if (this.blockEntities.has(pk) && !BLOCK_ENTITY_BLOCKS.has(id)) this.blockEntities.delete(pk);
    // dirty marking
    const lightChange = LIGHT[old] !== LIGHT[id] || BLOCKS[old].opaque !== BLOCKS[id].opaque;
    const lx = x & 15, lz = z & 15;
    const range = lightChange ? 1 : 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      const borderX = (dx === -1 && lx === 0) || (dx === 1 && lx === 15);
      const borderZ = (dz === -1 && lz === 0) || (dz === 1 && lz === 15);
      const border = borderX || borderZ;
      // A light change on a chunk EDGE also reaches the diagonally-adjacent chunk: its BFS reads
      // across the corner into this one. Without the diagonal case that chunk keeps an old light
      // buffer and shows a hard seam in the shading at the corner.
      if (range || border) {
        const n = this.chunks.get(chunkIndex(cx + dx, cz + dz));
        // border  -> the edit touches this chunk's face, so its culling/geometry changes
        // range   -> light propagates up to 15 blocks, so every neighbour (diagonals included)
        //            may need to recompute. A corner light change otherwise leaves a seam.
        if (n && (border || range)) n.dirty = true;
      }
    }
    // If a mesh request for this chunk is already in flight, requestMesh() has cleared `dirty`
    // and this edit would never reach the GPU. Park it so the worker reply triggers a re-mesh.
    if (c.meshPending) c.remeshQueued = true;
    c.dirty = true;
    this.anyDirty = true;
    this.events.emit('blockChanged', x, y, z, old, id);
    return true;
  }

  getBlockEntity(x: number, y: number, z: number): BlockEntity | undefined {
    return this.blockEntities.get(x + ',' + y + ',' + z);
  }

  setBlockEntity(x: number, y: number, z: number, be: BlockEntity): void {
    this.blockEntities.set(x + ',' + y + ',' + z, be);
  }

  private ensureOffsets(r: number): void {
    if (this.offsetsRadius === r) return;
    this.offsetsRadius = r;
    this.offsets = [];
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d <= r + 0.5) this.offsets.push([dx, dz, d]);
    }
    this.offsets.sort((a, b) => a[2] - b[2]);
  }

  /** Facing direction (unit xz) used to prioritise chunks in front of the camera; set by Game each frame. */
  viewDirX = 0;
  viewDirZ = -1;
  private lastUpdateCx = NaN;
  private lastUpdateCz = NaN;
  private updateSkip = 0;

  update(px: number, pz: number): void {
    const R = this.renderDistance;
    this.ensureOffsets(R + 1);
    const pcx = Math.floor(px / S), pcz = Math.floor(pz / S);
    // Worker jobs can take many frames. Rescanning the full ring on every one of those frames
    // wastes CPU at large render distances; replies mark anyDirty and refill the queue once a slot
    // opens, with an idle scan every few frames as a recovery safety net.
    const moved = pcx !== this.lastUpdateCx || pcz !== this.lastUpdateCz;
    if (!shouldScanChunks(moved, this.anyDirty, this.updateSkip)) { this.updateSkip++; return; }
    this.updateSkip = 0;
    this.lastUpdateCx = pcx; this.lastUpdateCz = pcz;
    this.anyDirty = false;
    const genLimit = 3 + this.chunkSpeed * 2;
    const meshLimit = 2 + this.chunkSpeed * 2;
    // dirty chunks first (player edits)
    if (this.meshInFlight < meshLimit + 2) {
      for (const c of this.chunks.values()) {
        if (c.dirty && !c.meshPending && Math.abs(c.cx - pcx) <= R && Math.abs(c.cz - pcz) <= R && this.neighborsLoaded(c.cx, c.cz)) {
          this.requestMesh(c);
          if (this.meshInFlight >= meshLimit + 2) break;
        }
      }
    }
    // Two passes: chunks in front of the camera first (so the view fills in fastest), then the rest.
    for (let pass = 0; pass < 2; pass++) {
      for (const [dx, dz, d] of this.offsets) {
        const inFront = d < 1.5 || dx * this.viewDirX + dz * this.viewDirZ > -0.2 * d;
        if ((pass === 0) !== inFront) continue;
        const cx = pcx + dx, cz = pcz + dz;
        const key = chunkKey(cx, cz);
        const c = this.chunks.get(chunkIndex(cx, cz));
        if (!c) {
          if (this.genInFlight.size < genLimit && !this.genInFlight.has(key)) {
            this.genInFlight.add(key);
            const ed = this.edits.get(key);
            const edits: number[] = [];
            if (ed) for (const [i, id] of ed) edits.push(i, id);
            this.worker.postMessage({ type: 'gen', cx, cz, edits });
          }
          continue;
        }
        if (d <= R && c.meshState === 'none' && !c.meshPending && this.meshInFlight < meshLimit && this.neighborsLoaded(cx, cz)) this.requestMesh(c);
      }
    }
    // unload
    for (const c of this.chunks.values()) {
      if (Math.abs(c.cx - pcx) > R + 2 || Math.abs(c.cz - pcz) > R + 2) {
        this.disposeMeshes(c);
        this.chunks.delete(chunkIndex(c.cx, c.cz));
        this.worker.postMessage({ type: 'unload', cx: c.cx, cz: c.cz });
      } else if (c.meshState === 'ready' && (Math.abs(c.cx - pcx) > R || Math.abs(c.cz - pcz) > R)) {
        this.disposeMeshes(c);
        c.meshState = 'none';
      }
    }
    this.stats.loaded = this.chunks.size;
    this.stats.pendingGen = this.genInFlight.size;
  }

  private neighborsLoaded(cx: number, cz: number): boolean {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (!this.chunks.has(chunkIndex(cx + dx, cz + dz))) return false;
    return true;
  }

  private requestMesh(c: Chunk): void {
    // A dirty chunk can be edited again while a worker mesh is in flight. Keep the dirty bit until
    // that reply opens the slot; posting a second job here wastes worker time and makes its reply stale.
    if (c.meshPending) return;
    c.dirty = false;
    c.meshState = c.meshState === 'ready' ? 'ready' : 'pending';
    c.meshPending = true;
    c.meshId = this.nextMeshId++;
    this.meshInFlight++;
    this.worker.postMessage({ type: 'mesh', cx: c.cx, cz: c.cz, id: c.meshId });
  }

  /** Fraction of chunks within radius r of a point that are meshed. */
  readiness(px: number, pz: number, r: number): number {
    const pcx = Math.floor(px / S), pcz = Math.floor(pz / S);
    let total = 0, ready = 0;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      total++;
      const c = this.chunks.get(chunkIndex(pcx + dx, pcz + dz));
      if (c && c.meshState === 'ready') ready++;
    }
    return ready / total;
  }

  serializeEdits(): Record<string, number[]> {
    const out: Record<string, number[]> = {};
    for (const [k, m] of this.edits) {
      const arr: number[] = [];
      for (const [i, id] of m) arr.push(i, id);
      out[k] = arr;
    }
    return out;
  }

  loadEdits(e: Record<string, number[]>): void {
    this.edits.clear();
    for (const [key, pairs] of Object.entries(sanitizeChunkEdits(e))) {
      const m = new Map<number, number>();
      for (let i = 0; i < pairs.length; i += 2) m.set(pairs[i], pairs[i + 1]);
      this.edits.set(key, m);
    }
  }

  setTime(t: number): void {
    for (const m of [this.opaqueMat, this.cutoutMat, this.translucentMat, this.waterMat]) m.uniforms.uTime.value = t;
  }

  setLighting(
    daylight: number, fog: THREE.Color, near: number, far: number, tint: THREE.Color,
    sunDir?: THREE.Vector3, sunStrength = 1, wind = 0,
    improvedFog = false, skyTop: THREE.Color = fog, skyHorizon: THREE.Color = fog,
  ): void {
    for (const m of [this.opaqueMat, this.cutoutMat, this.translucentMat, this.waterMat]) {
      m.uniforms.uDaylight.value = daylight;
      (m.uniforms.uFogColor.value as THREE.Color).copy(fog);
      (m.uniforms.uFogSkyTop.value as THREE.Color).copy(skyTop);
      (m.uniforms.uFogSkyHorizon.value as THREE.Color).copy(skyHorizon);
      m.uniforms.uImprovedFog.value = improvedFog ? 1 : 0;
      m.uniforms.uFogNear.value = near;
      m.uniforms.uFogFar.value = far;
      (m.uniforms.uSkyTint.value as THREE.Color).copy(tint);
      if (sunDir) (m.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
      m.uniforms.uSunStrength.value = sunStrength;
      m.uniforms.uWind.value = wind;
    }
  }

  /** Brightness / gamma setting (0 = authored look, 1 = lifted shadows). */
  setBrightness(v: number): void {
    for (const m of [this.opaqueMat, this.cutoutMat, this.translucentMat, this.waterMat]) m.uniforms.uBrightness.value = v;
  }

  /** Switch the shader-pack features on the chunk materials (recompiles the two shaders once). */
  setShaderFeatures(f: ShaderFeatures): void {
    setShaderFeatures(this.opaqueMat, f);
    setShaderFeatures(this.cutoutMat, f);
    setShaderFeatures(this.translucentMat, f);
    setShaderFeatures(this.waterMat, f);
  }

  dispose(): void {
    for (const c of this.chunks.values()) this.disposeMeshes(c);
    this.chunks.clear();
    this.worker.terminate();
    this.opaqueMat.dispose();
    this.cutoutMat.dispose();
    this.translucentMat.dispose();
    this.waterMat.dispose();
  }
}

export const BLOCK_ENTITY_BLOCKS = new Set<number>([B.CHEST, B.FURNACE, B.FURNACE_LIT, B.BARREL, B.RUNE_ALTAR, B.BREWING_HEARTH, B.JUKEBOX]);
