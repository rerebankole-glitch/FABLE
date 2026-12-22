import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getAtlas } from '../game/blocks/TextureAtlas';
import { World } from '../game/world/World';
import { Environment } from '../game/renderer/Environment';
import { settings, mesherParamsOf } from '../game/core/Settings';

/** Animated voxel panorama behind the menus. The title uses a fixed snowy-river vista. */
export function MenuBackground({ titleScreen = false }: { titleScreen?: boolean }) {
  return <ProceduralMenuBackground titleScreen={titleScreen} />;
}

function ProceduralMenuBackground({ titleScreen }: { titleScreen: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // Let the menu paint first; terrain is streamed in the background and the title canvas fades in
    // only after the nearby chunks are meshed, so the panorama never opens on hollow chunk gaps.
    const idle = (window as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => number);
    const cancelIdle = (window as any).cancelIdleCallback as undefined | ((id: number) => void);
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    let idleId: number | undefined;
    let timeoutId: number | undefined;
    const start = () => { if (!cancelled) cleanup = boot(canvas, titleScreen); };
    if (idle) idleId = idle(start, { timeout: titleScreen ? 100 : 400 });
    else timeoutId = window.setTimeout(start, titleScreen ? 24 : 60);
    return () => {
      cancelled = true;
      if (idleId !== undefined) cancelIdle?.(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      cleanup?.();
    };
  }, [titleScreen]);

  return (
    <>
      {titleScreen && <div className="menu-bg-title-fallback" aria-hidden="true" />}
      <canvas
        ref={ref}
        className={titleScreen ? 'menu-bg-canvas menu-bg-canvas-title' : 'menu-bg-canvas'}
        aria-hidden="true"
      />
    </>
  );
}

/** Sets up the renderer/world/rAF loop. Returns the teardown for the effect above. */
function boot(canvas: HTMLCanvasElement, titleScreen: boolean): () => void {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  } catch {
    canvas.classList.add('menu-bg-canvas-ready');
    return () => undefined;
  }

  // The preview is decorative. Cap its resolution independently so a high-DPI display does not
  // multiply the cost of every animated frame.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, titleScreen ? 1.25 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(titleScreen ? 68 : 70, 1, 0.1, titleScreen ? 280 : 240);
  camera.rotation.order = 'YXZ';

  const atlas = getAtlas();
  // Atlas mip generation averages neighbouring cells together at distance, which makes the title
  // terrain look washed out and draws pale seams around block faces. Keep the source texels intact
  // for this small, moving panorama; restore the user's chosen setting when it unmounts.
  const savedMipmaps = settings.value.mipmapLevels;
  const restoreMipmaps = titleScreen && savedMipmaps !== 0;
  if (titleScreen) atlas.setMipmapLevels(0);

  // A fixed snowy river valley gives the title a repeatable composition rather than random spawns.
  const centerX = titleScreen ? 384 : 8;
  const centerZ = titleScreen ? -84 : 8;
  const titleYaw = 2.45;
  const titleTerrainYaw = titleYaw - Math.PI / 2;
  const titlePitch = -0.08;
  const seed = titleScreen ? 32 : (Math.random() * 1e9) | 0;
  const menuMesh = {
    ...mesherParamsOf(settings.value),
    smoothLevel: 1,
    biomeBlend: titleScreen ? 2 : 1,
    // Softer baked AO and sun shadow keep the block faces textured without outlining each cube.
    shadowMul: titleScreen ? 0.28 : 0.35,
    aoMul: titleScreen ? 0.42 : 0.5,
  };
  const world = new World({ seed, worldType: 'default', structures: !titleScreen, dimension: 'overworld' }, 1, menuMesh);
  world.renderDistance = titleScreen ? 5 : Math.max(2, Math.min(5, settings.value.renderDistance));
  world.chunkSpeed = titleScreen ? 4 : 1;
  if (titleScreen) {
    world.opaqueMat.transparent = false;
    world.opaqueMat.depthWrite = true;
    world.opaqueMat.depthTest = true;
    world.opaqueMat.blending = THREE.NoBlending;
    world.opaqueMat.needsUpdate = true;
    world.setShaderFeatures({ waving: true, water: true, grade: false, sunlight: true, godrays: false, linearOut: false });
    world.setWaterParams(1, 0.35);
    world.setBlockToneStrength(0.01);
    world.setBrightness(0.14);
    // Treat the distant river as a solid reflective surface, not a transparent window into missing
    // chunks. Terrain and ice remain the game's actual atlas-textured voxel meshes.
    world.waterMat.transparent = false;
    world.waterMat.depthWrite = true;
    world.waterMat.depthTest = true;
    world.waterMat.blending = THREE.NoBlending;
    world.waterMat.needsUpdate = true;
  }

  const terrainPivot = new THREE.Group();
  if (titleScreen) {
    // Rotate the landscape around the camera's fixed valley position, slowly enough to read as a
    // panorama while keeping the river and cliffs in view.
    terrainPivot.position.set(centerX, 0, centerZ);
    terrainPivot.rotation.y = titleTerrainYaw;
    world.group.position.set(-centerX, 0, -centerZ);
    terrainPivot.add(world.group);
    scene.add(terrainPivot);
  } else {
    scene.add(world.group);
  }

  const env = new Environment();
  env.skyGlow = titleScreen ? 0.34 : 0;
  if (titleScreen) {
    env.cold = true;
    env.weather = 'clear';
    env.renderPrecipitation = false;
  }
  scene.add(env.group);
  let dayTime = titleScreen ? 11800 : 1500;
  let angle = titleScreen ? 0 : Math.random() * Math.PI * 2;
  let raf = 0;
  let alive = true;
  let revealed = !titleScreen;
  let camY = titleScreen ? 108 : 120;
  const tint = new THREE.Color(1, 1, 1);
  const startedAt = performance.now();
  const frameInterval = 1000 / 30;

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);
  let last = performance.now();
  let lastFrame = 0;

  const loop = () => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    if (document.hidden) { last = now; lastFrame = now; return; }
    if (now - lastFrame < frameInterval) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    lastFrame = now;

    angle = (angle + dt * (titleScreen ? 0.007 : 0.035)) % (Math.PI * 2);
    dayTime = (dayTime + dt * (titleScreen ? 0.25 : 60)) % 24000;
    if (titleScreen) terrainPivot.rotation.y = titleTerrainYaw + angle;

    // Load chunks ahead of the slow orbit so newly revealed terrain is already solid and meshed.
    const facingYaw = titleScreen ? titleYaw - titleTerrainYaw - angle : angle;
    world.viewDirX = -Math.sin(facingYaw);
    world.viewDirZ = -Math.cos(facingYaw);
    world.update(centerX, centerZ);

    if (titleScreen && !revealed && (world.readiness(centerX, centerZ, 1) >= 0.98 || now - startedAt > 6500)) {
      canvas.classList.add('menu-bg-canvas-ready');
      revealed = true;
    }

    const groundY = world.isLoaded(centerX, centerZ) ? world.surfaceY(centerX, centerZ) : 70;
    const targetY = Math.max(groundY + (titleScreen ? 24 : 32), titleScreen ? 96 : 104);
    camY += (targetY - camY) * Math.min(1, dt * 2);
    camera.position.set(centerX, camY, centerZ);
    camera.rotation.set(titleScreen ? titlePitch : -0.12, titleScreen ? titleYaw : angle, 0);

    env.update(dt, dayTime, camera.position, (x, z) => world.getTop(x, z), true);
    const [near, far] = env.fogRange(world.renderDistance);
    const sunUp = Math.max(0, Math.min(1, (env.sunDir.y + 0.05) / 0.25));
    world.setTime(now / 1000);
    world.setLighting(
      env.daylight,
      env.fogColor,
      settings.value.fog ? near : far * 4,
      settings.value.fog ? far : far * 5,
      titleScreen ? env.sunTint : tint,
      titleScreen ? env.sunDir : undefined,
      titleScreen ? sunUp : 1,
      0,
      settings.value.fog && settings.value.improvedFog,
      env.skyTopColor,
      env.skyTint,
    );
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
    if (restoreMipmaps) atlas.setMipmapLevels(savedMipmaps);
  };
}
