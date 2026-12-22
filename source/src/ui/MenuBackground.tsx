import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getAtlas } from '../game/blocks/TextureAtlas';
import { World } from '../game/world/World';
import { Environment } from '../game/renderer/Environment';
import { settings, mesherParamsOf } from '../game/core/Settings';

const titlePanorama = new URL('../../site/assets/shot-sunset.webp', import.meta.url).href;

/**
 * The title screen uses a known, composed panorama rather than a randomly seeded camera position.
 * The procedural preview is still used on the other menu pages, but its random spawn could put the
 * camera inside a tree or against a cliff and leave the title view looking broken.
 */
export function MenuBackground({ titleScreen = false }: { titleScreen?: boolean }) {
  return titleScreen ? <TitlePanorama /> : <ProceduralMenuBackground />;
}

function TitlePanorama() {
  return (
    <div className="menu-title-backdrop" aria-hidden="true">
      <img src={titlePanorama} alt="" draggable={false} fetchPriority="low" />
    </div>
  );
}

function ProceduralMenuBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // Generating the backdrop world allocates and meshes chunks synchronously, which used to happen
    // while the title screen was still settling - the first click could land mid-block and appear to
    // do nothing. Paint the menu first, then build the backdrop on the next idle slice.
    const idle = (window as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => number);
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const start = () => { if (!cancelled) cleanup = boot(canvas); };
    if (idle) idle(start, { timeout: 400 }); else setTimeout(start, 60);
    return () => { cancelled = true; cleanup?.(); };
  }, []);
  return <canvas ref={ref} className="menu-bg-canvas" />;
}

/** Sets up the renderer/world/rAF loop. Returns the teardown for the effect above. */
function boot(canvas: HTMLCanvasElement): () => void {
  {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    } catch { return () => undefined; }
    // The backdrop is decorative and remains behind an opaque, high-contrast menu. Cap its
    // resolution separately from the gameplay renderer so high-DPI displays do not multiply the
    // cost of every animated frame.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 240);
    camera.rotation.order = 'YXZ';
    getAtlas();
    const seed = (Math.random() * 1e9) | 0;
    const menuMesh = { ...mesherParamsOf(settings.value), smoothLevel: 1, biomeBlend: 1, shadowMul: 0.35, aoMul: 0.5 };
    const world = new World({ seed, worldType: 'default', structures: true, dimension: 'overworld' }, 1, menuMesh);
    world.renderDistance = Math.max(2, Math.min(5, settings.value.renderDistance));
    world.chunkSpeed = 1;
    scene.add(world.group);
    const env = new Environment();
    scene.add(env.group);
    let dayTime = 1500;
    let angle = Math.random() * Math.PI * 2;
    let raf = 0;
    let alive = true;
    // Stay in the centre of the opening chunk and well above tree canopies so random world seeds
    // cannot start the menu camera embedded in leaves or a trunk.
    const cx = 8, cz = 8;
    const resize = () => {
      const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener('resize', resize);
    let last = performance.now();
    let lastFrame = 0;
    let camY = 120;
    const tint = new THREE.Color(1, 1, 1);
    const frameInterval = 1000 / 30;
    const loop = () => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      if (document.hidden) { last = now; lastFrame = now; return; }
      if (now - lastFrame < frameInterval) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      lastFrame = now;
      angle += dt * 0.035;
      dayTime = (dayTime + dt * 60) % 24000;
      world.update(cx, cz);
      const groundY = world.isLoaded(cx, cz) ? world.surfaceY(cx, cz) : 70;
      const targetY = Math.max(groundY + 32, 104);
      camY += (targetY - camY) * Math.min(1, dt * 2);
      camera.position.set(cx, camY, cz);
      camera.rotation.set(-0.12, angle, 0);
      env.update(dt, dayTime, camera.position, (x, z) => world.getTop(x, z), true);
      const [near, far] = env.fogRange(world.renderDistance);
      world.setTime(now / 1000);
      world.setLighting(env.daylight, env.fogColor, near, far, tint);
      renderer.render(scene, camera);
    };
    loop();
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      world.dispose();
      env.dispose();
      renderer.dispose();
    };
  }
}
