// Colour-space correctness for the shader pack.
//
// The world materials and the PostFX composite pass must agree on WHO performs the single sRGB
// encode. They did not: the chunk and sky shaders always encoded, and PostFX encoded again on top,
// so with shaders on every midtone was lifted ~41% (linear 0.25 reached 0.75 instead of 0.53) and
// the world looked washed out. PostFX's own comment claimed a LINEAR_OUT define handled this; the
// define did not exist. These checks pin the contract so it cannot silently regress again.
import * as THREE from 'three';
import { CHUNK_VERT, CHUNK_FRAG, SKY_FRAG, SHADERS_OFF, type ShaderFeatures } from '../src/game/renderer/Shaders';
import { isWaterSurface, markWaterSurface, WATER_RENDER_LAYER } from '../src/game/renderer/RenderLayers';
import { shaderFeatures, postFxActive, DEFAULT_SETTINGS, effectiveEntityDistance, effectiveUiScale, smoothLevelOf, mesherParamsOf, migrateStoredSettings, graphicsModeOf, type Settings } from '../src/game/core/Settings';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); c ? pass++ : fail++; };

// ---- the shaders must guard their encode behind the define
ok('chunk shader guards its sRGB encode with LINEAR_OUT', /#ifndef\s+LINEAR_OUT[\s\S]*?1\.0 \/ 2\.2[\s\S]*?#endif/.test(CHUNK_FRAG));
ok('sky shader guards its sRGB encode with LINEAR_OUT', /#ifdef\s+LINEAR_OUT/.test(SKY_FRAG) && /1\.0 \/ 2\.2/.test(SKY_FRAG));
ok('chunk shader encodes exactly once in its source', (CHUNK_FRAG.match(/1\.0 \/ 2\.2/g) ?? []).length === 1);
ok('chunk shader clamps repeated UVs to the selected atlas tile',
  /clamp\(fract\(vUv\),\s*uTexelInset,\s*1\.0\s*-\s*uTexelInset\)/.test(CHUNK_FRAG) &&
  /texture2D\(uAtlas,\s*vTile\.xy\s*\+\s*cell\s*\*\s*vTile\.zw\)/.test(CHUNK_FRAG));
ok('water vertex displacement uses smooth crossing waves', CHUNK_VERT.includes('waterWaveHeight(wp.xz, uTime)') && CHUNK_VERT.includes('dot(p, vec2(0.72, 0.32))'));
ok('water shader derives a Fresnel normal and sky-gradient reflection', CHUNK_FRAG.includes('0.025 + 0.975 * pow(1.0 - ndv, 4.0)') && CHUNK_FRAG.includes('mix(uFogSkyHorizon, uFogSkyTop, skyT)'));
const waterProbe = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
markWaterSurface(waterProbe);
const mainLayer = new THREE.Layers(); mainLayer.set(0);
const reflectionLayer = new THREE.Layers(); reflectionLayer.set(WATER_RENDER_LAYER);
const opaqueProbe = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
ok('water keeps the main render layer and opts into its private reflection layer', waterProbe.layers.test(mainLayer) && waterProbe.layers.test(reflectionLayer));
ok('the reflection layer excludes ordinary opaque geometry', !opaqueProbe.layers.test(reflectionLayer));
ok('only explicitly tagged chunk water is collected for SSR', isWaterSurface(waterProbe) && !isWaterSurface(opaqueProbe));
waterProbe.geometry.dispose(); (waterProbe.material as THREE.Material).dispose();
opaqueProbe.geometry.dispose(); (opaqueProbe.material as THREE.Material).dispose();

// ---- the flag must track the PostFX predicate exactly, across the whole settings space
const mk = (o: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...o } as Settings);
const CASES: [string, Partial<Settings>][] = [
  ['shaders off',                 { shaders: false }],
  ['shaders off + bloom on',      { shaders: false, shaderBloom: true }],
  ['shaders on, no post effects', { shaders: true, shaderBloom: false, shaderVignette: false, shaderColorTemp: 0 }],
  ['shaders on + bloom',          { shaders: true, shaderBloom: true, shaderVignette: false, shaderColorTemp: 0 }],
  ['shaders on + vignette',       { shaders: true, shaderBloom: false, shaderVignette: true, shaderColorTemp: 0 }],
  ['shaders on + colour temp',    { shaders: true, shaderBloom: false, shaderVignette: false, shaderColorTemp: 0.5 }],
  ['shaders on + everything',     { shaders: true, shaderBloom: true, shaderVignette: true, shaderColorTemp: -0.5 }],
];
for (const [label, patch] of CASES) {
  const s = mk(patch);
  const f = shaderFeatures(s);
  ok(`${label}: linearOut matches postFxActive`, f.linearOut === postFxActive(s), `linearOut=${f.linearOut} postFx=${postFxActive(s)}`);
  // exactly one encode happens: either the material does it, or PostFX does -- never both, never neither
  const encodes = (f.linearOut ? 0 : 1) + (postFxActive(s) ? 1 : 0);
  ok(`${label}: colour is sRGB-encoded exactly once`, encodes === 1, `encodes=${encodes}`);
}

// ---- the off-state must be complete (a missing key would silently read as undefined/false)
ok('SHADERS_OFF declares linearOut', 'linearOut' in SHADERS_OFF);
const keys: (keyof ShaderFeatures)[] = ['waving', 'water', 'grade', 'sunlight', 'godrays', 'linearOut'];
for (const k of keys) ok(`shaderFeatures() always returns '${k}'`, k in shaderFeatures(mk({ shaders: false })));

// ---- the numeric consequence the bug actually caused
const enc = (v: number) => Math.pow(v, 1 / 2.2);
const lin = 0.25;
ok('double encoding really does wash out midtones (the bug being prevented)',
  Math.abs(enc(enc(lin)) - enc(lin)) > 0.2, `single=${enc(lin).toFixed(3)} double=${enc(enc(lin)).toFixed(3)}`);

// ---- extended options: derived values remain in sync with the engine contracts
ok('default entity draw radius preserves the old 64-block radius', effectiveEntityDistance(DEFAULT_SETTINGS) === 64);
ok('entity distance percent scales with render distance', effectiveEntityDistance(mk({ renderDistance: 16, entityDistancePercent: 50 })) === 128);
ok('entity distance is capped at 1024 blocks', effectiveEntityDistance(mk({ renderDistance: 32, entityDistancePercent: 500 })) === 1024);
ok('entity distance percent clamps to its 50% minimum', effectiveEntityDistance(mk({ renderDistance: 8, entityDistancePercent: 0 })) === 64);
ok('auto GUI scale is 1 at 1080p', effectiveUiScale(mk({ guiScaleMode: 'auto' }), 1920, 1080) === 1);
ok('auto GUI scale is 2 at 1440p', effectiveUiScale(mk({ guiScaleMode: 'auto' }), 2560, 1440) === 2);
ok('manual GUI scale is pinned', effectiveUiScale(mk({ guiScaleMode: '4' }), 1920, 1080) === 4);
ok('smooth-lighting modes map to mesher levels', smoothLevelOf(mk({ smoothLightingMode: 'off' })) === 0 && smoothLevelOf(mk({ smoothLightingMode: 'minimum' })) === 1 && smoothLevelOf(mk({ smoothLightingMode: 'maximum' })) === 2);
const meshSettings = mesherParamsOf(mk({ smoothLightingMode: 'minimum', biomeBlend: 4, leavesMode: 'fast', shadowQuality: 'low', ambientOcclusion: 40 }));
ok('video options derive all mesher parameters', meshSettings.smoothLevel === 1 && meshSettings.biomeBlend === 4 && meshSettings.leavesFast && meshSettings.shadowMul === 0.5 && meshSettings.aoMul === 0.4);
ok('legacy settings migrate to equivalent extended options', (() => {
  const old = migrateStoredSettings(DEFAULT_SETTINGS, { renderDistance: 8, entityDistance: 64, smoothLighting: false, clouds: false, sprintFov: false, uiScale: 2 });
  return old.entityDistancePercent === 50 && old.entityDistance === 64 && old.smoothLightingMode === 'off' && old.cloudsMode === 'off' && old.fovEffects === 0 && old.guiScaleMode === '2';
})());
ok('legacy graphics bundle detection identifies the default Fancy mode', graphicsModeOf(DEFAULT_SETTINGS) === 'fancy');
ok('manual graphics changes break the preset match', graphicsModeOf(mk({ leavesMode: 'fast' })) === 'custom');
ok('MSAA can activate PostFX without the shader pack', postFxActive(mk({ shaders: false, antialias: 'msaa' })));
ok('motion blur can activate PostFX without the shader pack', postFxActive(mk({ shaders: false, motionBlur: 1 })));
ok('depth of field can activate PostFX without the shader pack', postFxActive(mk({ shaders: false, depthOfField: 1 })));
ok('screen-space reflections can activate PostFX without the shader pack', postFxActive(mk({ shaders: false, screenSpaceReflections: true })));
ok('no shader or post effects leaves PostFX inactive', !postFxActive(mk({ shaders: false, antialias: 'off', motionBlur: 0, depthOfField: 0, screenSpaceReflections: false })));
ok('shader vignette obeys the global vignette switch', !postFxActive(mk({ shaders: true, shaderBloom: false, shaderVignette: true, vignette: false, shaderColorTemp: 0, shaderSunshafts: false, shaderVolumetrics: false, shaderGrade2: false })));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
