// Render mob models headlessly, without a GPU.
//
// The mobs are built as three.js groups of box meshes, each with a baked 3x2 canvas atlas. This tool
// walks every box, projects its eight corners with a plain perspective camera, and paint-fills the
// faces back to front with the correct atlas pixel for each screen pixel -- an orthographic-ish
// software rasteriser that is enough to answer the only question that matters: does the thing look
// like the creature it is supposed to be?
//
//   node dist/mob-render.mjs out.png creeper zombie skeleton spider
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';

// The art layer only needs `document.createElement('canvas')`. Install that shim before importing any
// game module, because the import graph builds textures at module-evaluation time.
(globalThis as unknown as { document: unknown }).document = {
  createElement: (tag: string) => {
    if (tag !== 'canvas') throw new Error(`unsupported element ${tag}`);
    return createCanvas(1, 1);
  },
};

const { buildMobModel } = await import('../src/game/entities/Entities');

const CELL = 260;

type Tri = {
  depth: number;
  pts: [number, number][];
  uv: [number, number][];
  tex: { data: Uint8ClampedArray; w: number; h: number };
  /** 0..1 lambert term, so the six faces of a box do not all paint the same flat tone */
  light: number;
  /** 0..1, from the material's opacity -- translucent shells must blend, not overwrite */
  alpha: number;
};

function textureOf(mesh: THREE.Mesh): { data: Uint8ClampedArray; w: number; h: number } | null {
  const mat = mesh.material as THREE.MeshLambertMaterial;
  const img = mat.map?.image as { width: number; height: number; getContext?: (k: string) => CanvasRenderingContext2D } | undefined;
  if (!img) {
    // Emissive boxes (eyes, glows) carry no map -- the material colour *is* the appearance, and in
    // the game they are unlit. Paint them from the colour so they show up here too.
    const c = mat.color;
    const px = [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255];
    return { data: new Uint8ClampedArray(px), w: 1, h: 1 };
  }
  const cv = img as unknown as HTMLCanvasElement;
  const ctx = cv.getContext?.('2d');
  if (!ctx) return null;
  const d = ctx.getImageData(0, 0, img.width, img.height);
  return { data: new Uint8ClampedArray(d.data), w: img.width, h: img.height };
}

function renderMob(type: string, phase = 0, yawDeg = 0): ReturnType<typeof createCanvas> {
  const { group, parts } = buildMobModel(type);
  // Pose the walk cycle at `phase` so animation can be checked frame by frame, not just assumed.
  if (phase) {
    const swing = Math.sin(phase);
    parts.legs.forEach((l) => {
      if (type === 'creeper') {
        const front = l.position.z < 0 ? 0 : Math.PI, left = l.position.x < 0 ? 0 : Math.PI;
        l.rotation.x = Math.sin(phase + front + left) * 0.55;
      } else if (type === 'spider') {
        l.rotation.z = (l.position.x >= 0 ? 1 : -1) * 0.62 + swing * 0.16;
      } else l.rotation.x = swing * 0.5;
    });
  }
  if (yawDeg) group.rotation.y = (yawDeg * Math.PI) / 180;
  group.updateMatrixWorld(true);

  const canvas = createCanvas(CELL, CELL);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8fb8e8';
  ctx.fillRect(0, 0, CELL, CELL);

  // Collect the world-space triangles of every box.
  const tris: Tri[] = [];
  group.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const mesh = o as THREE.Mesh;
    const geo = mesh.geometry as THREE.BoxGeometry;
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const idx = geo.index;
    const tex = textureOf(mesh);
    if (!tex) return;
    const v = new THREE.Vector3();
    const world = (i: number) => {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      return [v.x, v.y, v.z] as [number, number, number];
    };
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      const pa = world(a), pb = world(b), pc = world(c);
      const n = new THREE.Vector3(...pb).sub(new THREE.Vector3(...pa))
        .cross(new THREE.Vector3(...pc).sub(new THREE.Vector3(...pa))).normalize();
      // Key light over the viewer's left shoulder plus a little ambient -- the same relationship the
      // game's MeshLambertMaterial uses, so what this shows matches what the game draws.
      const KEY = new THREE.Vector3(-0.45, 0.72, -0.53).normalize();
      const light = Math.max(0, n.dot(KEY)) * 0.62 + 0.38;
      tris.push({
        // viewed from the -Z side, so nearer geometry has the smaller z; negate to sort near-last
        depth: -(pa[2] + pb[2] + pc[2]) / 3,
        pts: [[pa[0], pa[1]], [pb[0], pb[1]], [pc[0], pc[1]]],
        uv: [[uv.getX(a), uv.getY(a)], [uv.getX(b), uv.getY(b)], [uv.getX(c), uv.getY(c)]],
        tex,
        light,
        alpha: (mesh.material as THREE.MeshLambertMaterial).opacity ?? 1,
      });
    }
  });

  if (!tris.length) return canvas;

  // Fit the model in the cell.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const t of tris) for (const [x, y] of t.pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const pad = 22;
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const scale = (CELL - pad * 2) / span;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const toScreen = ([x, y]: [number, number]): [number, number] => [
    CELL / 2 + (x - cx) * scale,
    CELL / 2 - (y - cy) * scale,
  ];

  tris.sort((p, q) => p.depth - q.depth);

  const img = ctx.createImageData(CELL, CELL);
  const out = img.data;
  // existing background
  const bg = ctx.getImageData(0, 0, CELL, CELL).data;
  out.set(bg);

  const zbuf = new Float32Array(CELL * CELL).fill(-Infinity);

  for (const t of tris) {
    const s = t.pts.map(toScreen);
    const zs = t.pts.map((p) => -p[2]);
    const minSx = Math.max(0, Math.floor(Math.min(...s.map((p) => p[0]))));
    const maxSx = Math.min(CELL - 1, Math.ceil(Math.max(...s.map((p) => p[0]))));
    const minSy = Math.max(0, Math.floor(Math.min(...s.map((p) => p[1]))));
    const maxSy = Math.min(CELL - 1, Math.ceil(Math.max(...s.map((p) => p[1]))));
    const [x0, y0] = s[0], [x1, y1] = s[1], [x2, y2] = s[2];
    const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(den) < 1e-9) continue;
    for (let py = minSy; py <= maxSy; py++) {
      for (let px = minSx; px <= maxSx; px++) {
        const sx = px + 0.5, sy = py + 0.5;
        const w0 = ((y1 - y2) * (sx - x2) + (x2 - x1) * (sy - y2)) / den;
        const w1 = ((y2 - y0) * (sx - x2) + (x0 - x2) * (sy - y2)) / den;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * zs[0] + w1 * zs[1] + w2 * zs[2];
        const o = py * CELL + px;
        if (z <= zbuf[o]) continue;
        // interpolate UV and sample the atlas
        const u = w0 * t.uv[0][0] + w1 * t.uv[1][0] + w2 * t.uv[2][0];
        const vv = w0 * t.uv[0][1] + w1 * t.uv[1][1] + w2 * t.uv[2][1];
        const tx = Math.min(t.tex.w - 1, Math.max(0, Math.floor(u * t.tex.w)));
        const ty = Math.min(t.tex.h - 1, Math.max(0, Math.floor((1 - vv) * t.tex.h)));
        const ti = (ty * t.tex.w + tx) * 4;
        if (t.tex.data[ti + 3] < 8) continue;
        zbuf[o] = z;
        const L = t.tex.w === 1 ? 1 : t.light; // emissive single-pixel swatches stay full brightness
        const a = t.alpha;
        out[o * 4] = out[o * 4] * (1 - a) + t.tex.data[ti] * L * a;
        out[o * 4 + 1] = out[o * 4 + 1] * (1 - a) + t.tex.data[ti + 1] * L * a;
        out[o * 4 + 2] = out[o * 4 + 2] * (1 - a) + t.tex.data[ti + 2] * L * a;
        out[o * 4 + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, CELL - 20, CELL, 20);
  ctx.fillStyle = '#fff';
  ctx.font = '14px sans-serif';
  ctx.fillText(type, 8, CELL - 6);
  return canvas;
}

async function main() {
  const raw = process.argv.slice(2);
  const yawArg = raw.find((a) => a.startsWith('--yaw='));
  const yaw = yawArg ? Number(yawArg.slice(6)) : 0;
  const phaseArg = raw.find((a) => a.startsWith('--phase='));
  const phase = phaseArg ? Number(phaseArg.slice(8)) : 0;
  const [outPath, ...types] = raw.filter((a) => !a.startsWith('--'));
  if (!outPath || !types.length) {
    console.error('usage: mob-render.mjs out.png <mob>...');
    process.exit(1);
  }
  const cols = Math.min(types.length, 4);
  const rows = Math.ceil(types.length / cols);
  const sheet = createCanvas(cols * CELL, rows * CELL);
  const sctx = sheet.getContext('2d');
  types.forEach((t, i) => {
    const c = renderMob(t, phase, yaw);
    sctx.drawImage(c, (i % cols) * CELL, Math.floor(i / cols) * CELL);
  });
  const { writeFileSync } = await import('node:fs');
  writeFileSync(outPath, sheet.toBuffer('image/png'));
  console.log(`wrote ${outPath} (${types.length} mobs)`);
}

void main();
