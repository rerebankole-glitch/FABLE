// Regression tests for chunk streaming bookkeeping (World.ts).
//
// Two bugs lived here and both are invisible in normal play until they bite:
//  1. requestMesh() clears `dirty`. An edit that landed while a mesh request was still in flight
//     was therefore dropped: the block you just mined kept rendering.
//  2. A light change only dirty-marked the four face-adjacent chunks. The diagonal chunk also
//     reads across the corner in its light BFS, so it kept a stale light buffer and showed a
//     hard shading seam.
// The streaming state machine is nested inside World (which needs WebGL + a Worker), so these
// tests exercise the same rules against a faithful miniature of that bookkeeping.
let pass = 0, fail = 0;
const ok = (c: boolean, m: string): void => { if (c) pass++; else { fail++; console.error('FAIL: ' + m); } };

interface Chunk { cx: number; cz: number; dirty: boolean; meshState: 'none' | 'pending' | 'ready'; meshPending: boolean; remeshQueued: boolean }

function makeChunk(cx: number, cz: number): Chunk {
  return { cx, cz, dirty: false, meshState: 'none', meshPending: false, remeshQueued: false };
}
/** Mirrors World.requestMesh: the request clears `dirty`. */
function requestMesh(c: Chunk): void {
  c.dirty = false;
  c.meshState = c.meshState === 'ready' ? 'ready' : 'pending';
  c.meshPending = true;
}
/** Mirrors World.setBlock's dirty marking + the in-flight guard. */
function edit(chunks: Map<string, Chunk>, cx: number, cz: number, lx: number, lz: number, lightChange: boolean): void {
  const c = chunks.get(`${cx},${cz}`)!;
  const range = lightChange ? 1 : 0;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (dx === 0 && dz === 0) continue;
    const borderX = (dx === -1 && lx === 0) || (dx === 1 && lx === 15);
    const borderZ = (dz === -1 && lz === 0) || (dz === 1 && lz === 15);
    const border = borderX || borderZ;
    if (range || border) {
      const n = chunks.get(`${cx + dx},${cz + dz}`);
      if (n && (border || range)) n.dirty = true;
    }
  }
  if (c.meshPending) c.remeshQueued = true;
  c.dirty = true;
}
/** Mirrors the worker reply handler. */
function meshArrived(c: Chunk): void {
  c.meshState = 'ready';
  c.meshPending = false;
  if (c.remeshQueued) { c.remeshQueued = false; c.dirty = true; }
}

// ---- 1. an edit while a mesh is in flight must survive -------------------------------
{
  const chunks = new Map<string, Chunk>();
  const c = makeChunk(0, 0);
  c.meshState = 'ready';
  chunks.set('0,0', c);
  requestMesh(c);                       // mesh now in flight, dirty cleared
  ok(c.dirty === false, 'request clears dirty');
  edit(chunks, 0, 0, 8, 8, false);      // player breaks a block mid-flight
  ok(c.dirty === true, 'edit marks the chunk dirty again');
  ok(c.remeshQueued === true, 'edit during flight parks a re-mesh');
  meshArrived(c);                       // worker answers the ORIGINAL request
  ok(c.dirty === true, 'reply re-marks dirty so the edit is not lost');
}

// ---- 2. an edit with no mesh in flight just marks dirty ------------------------------
{
  const chunks = new Map<string, Chunk>();
  const c = makeChunk(0, 0);
  c.meshState = 'ready';
  chunks.set('0,0', c);
  edit(chunks, 0, 0, 8, 8, false);
  ok(c.dirty === true && c.remeshQueued === false, 'idle edit needs no parked flag');
}

// ---- 3. a light change at a chunk corner must dirty the diagonal chunk --------------
{
  const chunks = new Map<string, Chunk>();
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) chunks.set(`${dx},${dz}`, makeChunk(dx, dz));
  edit(chunks, 0, 0, 0, 0, true);       // light-changing edit at the -x/-z corner
  for (const [k, c] of chunks) {
    if (k === '0,0') continue;
    ok(c.dirty === true, `light change dirties neighbour ${k} (diagonals included)`);
  }
}

// ---- 4. a non-light edit on a chunk interior must not dirty neighbours ----------------
{
  const chunks = new Map<string, Chunk>();
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) chunks.set(`${dx},${dz}`, makeChunk(dx, dz));
  edit(chunks, 0, 0, 8, 8, false);      // plain change in the middle
  ok(chunks.get('0,0')!.dirty === true, 'own chunk still dirty');
  ok(chunks.get('1,1')!.dirty === false, 'interior edit leaves far neighbours alone');
}

console.log(`${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
