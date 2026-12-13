// Render a particle effect to a PNG so VFX can be inspected instead of assumed.
//
// The particle system is a single THREE.Points object with a custom shader, so there is nothing to
// rasterise through three's normal path here. Instead this reads the *geometry attributes* the
// system writes -- position, size, colour -- and draws them as squares in a software camera. That
// is close enough to the real shader for the question that matters: does the effect read?
//
//   node dist/fx-render.mjs out.png sweep|dust|explosion|hit
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';

(globalThis as unknown as { document: unknown }).document = {
  createElement: (tag: string) => {
    if (tag !== 'canvas') throw new Error(`unsupported ${tag}`);
    return createCanvas(1, 1);
  },
};

const { ParticleSystem } = await import('../src/game/particles/Particles');

const CELL = 320;
const FOCAL = 1.6; // roughly a 65-degree vertical FOV at unit distance

type Snap = { x: number; y: number; z: number; size: number; r: number; g: number; b: number };

/** Pull live particles out of the system's geometry buffers. */
function snapshot(ps: ParticleSystem): Snap[] {
  const geo = ps.points.geometry;
  const n = geo.drawRange.count;
  const pos = geo.getAttribute('position').array as Float32Array;
  const col = geo.getAttribute('aCol').array as Float32Array;
  const size = geo.getAttribute('aSize').array as Float32Array;
  const out: Snap[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: pos[i * 3], y: pos[i * 3 + 1], z: pos[i * 3 + 2],
      size: size[i], r: col[i * 3], g: col[i * 3 + 1], b: col[i * 3 + 2],
    });
  }
  return out;
}

function draw(parts: Snap[], label: string): ReturnType<typeof createCanvas> {
  const c = createCanvas(CELL, CELL);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6a8ab0';
  ctx.fillRect(0, 0, CELL, CELL);
  // Ground plane, so vertical motion is legible.
  ctx.fillStyle = '#4a6a3a';
  ctx.fillRect(0, CELL * 0.72, CELL, CELL * 0.28);

  // Camera at (0, 1.2, 3.5) looking at (0, 0.8, 0).
  const camY = 1.2, camZ = 3.5;
  const HORIZON = CELL * 0.72; // the ground line, where a point at exactly camera height projects
  const project = (x: number, y: number, z: number): [number, number] | null => {
    const dz = camZ - z;
    if (dz <= 0.05) return null;
    const s = (FOCAL * CELL * 0.42) / dz;
    // Screen y grows *down*. A point below the camera must land below the horizon, so the (camY - y)
    // term is added, not subtracted -- getting this backwards floats every ground effect in the air.
    return [CELL / 2 + x * s, HORIZON + (camY - y) * s];
  };

  // Painter's order: far particles first.
  const sorted = [...parts].sort((a, b) => a.z - b.z);
  for (const p of sorted) {
    const pt = project(p.x, p.y, p.z);
    if (!pt) continue;
    const dz = camZ - p.z;
    const px = Math.max(1.5, (p.size * FOCAL * CELL * 0.42) / dz);
    ctx.fillStyle = `rgb(${Math.round(p.r * 255)},${Math.round(p.g * 255)},${Math.round(p.b * 255)})`;
    ctx.fillRect(pt[0] - px / 2, pt[1] - px / 2, px, px);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, CELL - 22, CELL, 22);
  ctx.fillStyle = '#fff';
  ctx.font = '14px sans-serif';
  ctx.fillText(`${label}  (${parts.length} particles)`, 8, CELL - 6);
  return c;
}

function build(kind: string): { ps: ParticleSystem; steps: number } {
  const ps = new ParticleSystem();
  ps.getBlock = () => 0;
  switch (kind) {
    case 'sweep':
      ps.attackSweep(0, 1.0, 0, 0, false);
      return { ps, steps: 3 };
    case 'sweepcrit':
      ps.attackSweep(0, 1.0, 0, 0, true);
      return { ps, steps: 3 };
    case 'dust':
      ps.knockbackDust(0, 0.0, 0, 1, 0);
      return { ps, steps: 4 };
    case 'explosion':
      ps.explosion(0, 0.6, 0, 3);
      return { ps, steps: 6 };
    case 'hit':
      ps.hit(0, 1.0, 0, true);
      return { ps, steps: 3 };
    default:
      throw new Error(`unknown effect ${kind}`);
  }
}

async function main() {
  const [out, ...kinds] = process.argv.slice(2);
  if (!out) {
    console.error('usage: fx-render.mjs out.png <effect>...');
    process.exit(1);
  }
  const cols = Math.min(kinds.length, 3);
  const rows = Math.ceil(kinds.length / cols);
  const sheet = createCanvas(cols * CELL, rows * CELL);
  const sctx = sheet.getContext('2d');
  kinds.forEach((k, i) => {
    const { ps, steps } = build(k);
    // Advance the simulation so the effect is caught mid-flight, which is when it is judged.
    for (let s = 0; s < steps; s++) ps.update(1 / 60);
    const c = draw(snapshot(ps), k);
    sctx.drawImage(c, (i % cols) * CELL, Math.floor(i / cols) * CELL);
  });
  writeFileSync(out, sheet.toBuffer('image/png'));
  console.log(`wrote ${out}`);
}

await main();
