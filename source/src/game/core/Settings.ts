import type { MeshParams } from '../world/Mesher';

export interface Settings {
  renderDistance: number;
  fov: number;
  smoothLighting: boolean;
  particles: number; // 0 none, 1 reduced, 2 all
  viewBobbing: boolean;
  clouds: boolean;
  fog: boolean;
  /** Blend the sky gradient into render-distance fog to soften the sky/terrain seam. */
  improvedFog: boolean;
  chunkSpeed: number; // 1..3
  masterVolume: number;
  musicVolume: number;
  envVolume: number;
  weatherVolume: number;
  mobVolume: number;
  blockVolume: number;
  uiVolume: number;
  /** player action cues (swing / hurt / eat / level-up) */
  playerVolume: number;
  friendlyCreatureVolume: number;
  hostileCreatureVolume: number;
  footstepVolume: number;
  waterVolume: number;
  caveVolume: number;
  windVolume: number;
  /** ambient music scheduling frequency: 0 = rare, 100 = frequent */
  musicFrequency: number;
  /** use Web Audio's positional panner for world sounds */
  positionalAudio: boolean;
  /** speech synthesis volume (the browser provides the actual voice/output device) */
  speechVolume: number;
  /** optional output device id when the browser exposes AudioContext.setSinkId */
  audioDeviceId: string;
  sensitivity: number;
  invertMouse: boolean;
  rawMouseInput: boolean;
  mouseAcceleration: number;
  wheelSensitivity: number;
  toggleSprint: boolean;
  uiScale: number;
  cameraShake: boolean;
  motionEffects: boolean;
  crosshairSize: number;
  crosshairColor: string;
  language: string;
  keys: Record<string, string>;
  playerName: string;
  flyKey: string;
  /** hop up one-block ledges automatically while walking */
  autoJump: boolean;
  /** one-time mouse-look migration marker: see the note in the store below */
  migratedSensitivity: boolean;
  /** one-time safety migration: the shader pack used to default on and broke rendering on some GPUs */
  migratedShaderDefault: boolean;
  /** internal: set once the auto-jump default migration has been applied to a saved profile */
  migratedAutoJump: boolean;
  /** one-time marker: weak devices were offered the performance preset automatically */
  migratedPerf: boolean;
  /** one-time marker: profiles still on the old 1.5x supersampling default were moved to native */
  migratedResolution: boolean;
  /** one-time marker: the old untouched 60 fps cap was raised to 120 */
  migratedFps120: boolean;
  /** dynamically step render scale / distance / effects down (and back up) to hold the target fps */
  autoPerformance: boolean;
  /** 0 = unlimited (vsync) */
  maxFps: number;
  /** render scale: multiplier on the native device pixel ratio (0.5 .. 2, applied relative to the
   *  panel's real resolution so 1 = native crispness and 1.5-2 supersamples above it) */
  renderScale: number;
  /** show autosave indicator + coordinates in the HUD */
  showCoordinates: boolean;
  /** rain / snow rendering */
  weather: boolean;
  /** entity / mob render distance in blocks */
  entityDistance: number;
  /** name of the preset the current video settings were derived from ('custom' when hand-tuned) */
  quality: QualityPreset;
  /** text size multiplier for chat / tooltips */
  textScale: number;
  /** flash the screen less when hurt */
  reducedFlashing: boolean;
  /** dismissed getting-started checklist in the recipe book */
  hideChecklist: boolean;
  /** show distinct outline colours for hostile / passive mobs when looked at */
  highContrastOutline: boolean;
  highContrastUI: boolean;
  colorblindUI: boolean;
  narrator: boolean;
  narratorSpeed: number;
  narrateChat: boolean;
  narrateMenus: boolean;
  soundCaptions: boolean;
  menuBlur: number;
  showHud: boolean;
  showStatusEffects: boolean;
  showHitMarkers: boolean;
  sneakToggle: boolean;
  /** shader pack master switch (individual features below only apply while this is on) */
  shaders: boolean;
  shaderWaving: boolean;
  shaderWater: boolean;
  shaderGrade: boolean;
  shaderSunlight: boolean;
  shaderGodrays: boolean;
  shaderBloom: boolean;
  shaderVignette: boolean;
  /** shader vignette strength, percentage (0..100) */
  shaderVignetteStrength: number;
  /** overall brightness / gamma lift (0 = default, 1 = bright) */
  brightness: number;
  /** cloud height in blocks */
  cloudHeight: number;
  /** hide the first-person hand */
  showHand: boolean;
  /** 'right' | 'left' main hand side */
  mainHand: 'right' | 'left';
  /** crosshair style */
  crosshairStyle: 'cross' | 'dot' | 'circle';
  /** hotbar / HUD opacity 0.3..1 */
  hudOpacity: number;
  /** extra scale for the in-game HUD (hearts / hunger / xp / hotbar), 1 = follow GUI scale */
  hudScale: number;
  /** show a small tooltip with the held item's name when scrolling the hotbar */
  heldItemTooltips: boolean;
  /** hurt screen tint */
  damageTint: boolean;
  /** lens dirt / chromatic touches on bloom (subtle) */
  shaderColorTemp: number; // -1 cool .. 1 warm
  /** anamorphic sun glare: procedural ghosts + spectral streaks across the frame when looking at the sun */
  shaderSunshafts: boolean;
  /** contact shadows: short ambient-occlusion rays cast from the base of lit geometry */
  shaderContactAO: boolean;
  /** volumetric light shafts pushed through the sky dome when facing the sun (separate from the fog glow) */
  shaderVolumetrics: boolean;
  /** gentle analytic vignette plus a soft filmic shoulder, independent of bloom */
  shaderGrade2: boolean;
  /** name of the loaded resource pack ('' = none); the pack file itself lives in IndexedDB */
  resourcePack: string;
  /** sprint/bow FOV zoom effect */
  sprintFov: boolean;
  /**
   * "Show Arm" in the first person, Minecraft's own "Hide Hand": off takes away the arm of an empty
   * hand and the arm under a held block, and leaves a held sprite item (a sword, a pickaxe, a torch)
   * in the arm that holds it, as Minecraft draws it even with the hand hidden.
   */
  heldArm: boolean;
  /** skin-sheet overlay toggles, applied to the live avatar and previews */
  skinHat: boolean;
  skinJacket: boolean;
  skinSleeves: boolean;
  skinPants: boolean;
  capeEnabled: boolean;
  /** day cycle speed multiplier (1 = vanilla 20-minute day) */
  timeSpeed: number;
  /** crosshair opacity 0.2..1 */
  crosshairOpacity: number;
  /** player appearance palette used when no skin texture is uploaded */
  skin: { skin: string; hair: string; shirt: string; pants: string };
  /** uploaded player skin texture (data URL); empty = none */
  skinUrl: string;
  /** slim (3px) arms detected on the uploaded skin */
  skinSlim: boolean;
  /** which built-in skin preset is equipped ('custom' when a file was uploaded) */
  skinPreset: string;
  /** built-in pixel-art outfit style retained when a palette is customized in the dressing room */
  skinStyle: string;
  /** equipped headwear cosmetic ('none' | 'crown' | 'miner' | ...) */
  headwear: string;
  // ---- extended options (Minecraft-style categories) ----
  /** chunk radius (4..12) inside which entities keep ticking AI; rendered chunks beyond it idle */
  simulationDistance: number;
  /** pace frames to the display refresh (browsers always pace rAF; this also targets the display rate in auto-performance) */
  vsync: boolean;
  /** mirrors the real fullscreen state (synced by the UI) */
  fullscreen: boolean;
  /** drawing-buffer target: 'auto' follows renderScale, 'native' is panel DPI, the rest cap buffer height */
  resolutionMode: 'auto' | 'native' | '720p' | '1080p' | '1440p' | '4k';
  /** GUI scale mode; 'auto' picks from window size (see effectiveUiScale) */
  guiScaleMode: 'auto' | '1' | '2' | '3' | '4';
  /** cloud layer mode: off / flat fast layer / fancy blocky double layer */
  cloudsMode: 'off' | 'fast' | 'fancy';
  /** smooth lighting: off / minimum (interpolated light, faint AO) / maximum (full AO) */
  smoothLightingMode: 'off' | 'minimum' | 'maximum';
  /** entity draw distance as % of render distance (50..500); `entityDistance` blocks is derived */
  entityDistancePercent: number;
  /** portal / water screen distortion amount 0..100 (%) */
  distortionEffects: number;
  /** sprint + bow FOV effect amount 0..100 (%) */
  fovEffects: number;
  /** standalone CSS vignette (works without the shader pack) */
  vignette: boolean;
  leavesMode: 'fast' | 'fancy';
  /** last applied graphics bundle ('custom' when the knobs were moved by hand) */
  graphicsMode: 'fast' | 'fancy' | 'fabulous' | 'custom';
  /** baked sun-shadow strength in the mesher: off / softened / full */
  shadowQuality: 'off' | 'low' | 'high';
  /** blob shadows under entities */
  entityShadows: boolean;
  /** water surface opacity 0..100 (%) */
  waterTransparency: number;
  /** mesher ambient-occlusion strength 0..100 (%) */
  ambientOcclusion: number;
  /** anti-aliasing: none / FXAA-lite filter / MSAA render target samples */
  antialias: 'off' | 'fxaa' | 'msaa';
  /** atlas texel resolution: 64 / 32 / 16 px per tile (downsampled from the master art) */
  textureResolution: 'high' | 'medium' | 'low';
  /** block light (torches, lava, glow) contribution in the chunk shader */
  dynamicLighting: boolean;
  /** bloom strength 0..100 (%) of the tuned default */
  bloomStrength: number;
  /** camera-motion blur amount 0..100 (%) */
  motionBlur: number;
  /** depth-of-field amount 0..100 (%) */
  depthOfField: number;
  /** volumetric in-scatter density 0..100 (%) */
  volumetricDensity: number;
  /** depth-based screen-space reflection raymarch in the composite pass */
  screenSpaceReflections: boolean;
  /** texture anisotropic filtering 1/2/4/8/16 (clamped to device capability) */
  anisotropicFiltering: number;
  /** biome colour blend radius in blocks 0..7 (0 = per-column, no blend) */
  biomeBlend: number;
  /** mipmap levels 0..4 (4 = full chain from the full-res atlas, 0 = none) */
  mipmapLevels: number;
  /** autosave interval in seconds (0 = off; one of 30/60/90/180/300) */
  autosaveSeconds: number;
  /** invert the mouse-wheel hotbar scroll direction */
  invertWheel: boolean;
  chatEnabled: boolean;
  /** render § colour codes in chat (multiplayer servers send them) */
  chatColors: boolean;
  chatOpacity: number; // 10..100 (%)
  chatScale: number;
  chatWidth: number; // 30..90 (% of viewport width)
  chatTimestamps: boolean;
  chatNames: boolean;
  profanityFilter: boolean;
  chatBackgroundOpacity: number;
  chatDelaySeconds: number;
  chatNotifications: boolean;
  commandSuggestions: boolean;
  mutedPlayers: string[];
  blockedPlayers: string[];
  multiplayerEnabled: boolean;
  /** last multiplayer server address (mirrors the join screen's remembered address) */
  lastServer: string;
  touchEnabled: boolean;
  touchLookSensitivity: number;
  touchMoveScale: number;
  touchButtonScale: number;
  touchHoldMs: number;
  touchSprint: boolean;
  touchJumpButton: boolean;
  touchSneakButton: boolean;
  touchSprintButton: boolean;
  touchMineButton: boolean;
  touchJoystickScale: number;
  touchJoystickOpacity: number;
  touchButtonOpacity: number;
  touchSplitControls: boolean;
  touchCrosshair: boolean;
  touchLeftHanded: boolean;
  touchJoystickX: number;
  touchJoystickBottom: number;
  touchButtonsX: number;
  touchButtonsBottom: number;
  /** advanced camera / interaction controls */
  cameraSmoothing: number;
  thirdPersonDistance: number;
  reachDistance: number;
  pickupRange: number;
  /** resource-pack state: one browser-local pack can be imported at a time */
  resourcePackEnabled: boolean;
}

export type QualityPreset = 'performance' | 'low' | 'medium' | 'high' | 'ultra' | 'custom';

/** Video values applied by each quality preset (everything else is left as the player set it). */
export const QUALITY_PRESETS: Record<Exclude<QualityPreset, 'custom'>, Partial<Settings>> = {
  // Tuned to hold high frame rates on weak integrated GPUs (Chromebooks, older laptops):
  // native resolution, short draw distance, gentle chunk loading, shader pack off, but the
  // Minecraft look itself (clouds, weather, smooth lighting) stays on.
  performance: { renderDistance: 5, smoothLightingMode: 'maximum', particles: 1, cloudsMode: 'fancy', fog: true, weather: true, renderScale: 1, entityDistancePercent: 70, chunkSpeed: 1, shaders: false },
  low: { renderDistance: 4, smoothLightingMode: 'off', particles: 0, cloudsMode: 'off', fog: true, weather: false, renderScale: 0.75, entityDistancePercent: 75, chunkSpeed: 1, shaders: false },
  medium: { renderDistance: 6, smoothLightingMode: 'maximum', particles: 1, cloudsMode: 'fancy', fog: true, weather: true, renderScale: 1, entityDistancePercent: 67, chunkSpeed: 2, shaders: true },
  high: { renderDistance: 8, smoothLightingMode: 'maximum', particles: 2, cloudsMode: 'fancy', fog: true, weather: true, renderScale: 1.5, entityDistancePercent: 75, chunkSpeed: 2, shaders: true },
  ultra: { renderDistance: 12, smoothLightingMode: 'maximum', particles: 2, cloudsMode: 'fancy', fog: true, weather: true, renderScale: 2, entityDistancePercent: 67, chunkSpeed: 3, shaders: true },
};

export const DEFAULT_KEYS: Record<string, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ControlLeft', sneak: 'ShiftLeft',
  inventory: 'KeyE', drop: 'KeyQ', chat: 'KeyT', fly: 'KeyF', debug: 'F3', perspective: 'F5', pause: 'Escape',
  tabPlayers: 'Tab', screenshot: 'F2', advancements: 'KeyL', fullscreen: 'F11', swapHands: 'KeyG',
  attack: 'Mouse0', pickBlock: 'Mouse1', use: 'Mouse2',
  slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3', slot4: 'Digit4', slot5: 'Digit5', slot6: 'Digit6', slot7: 'Digit7', slot8: 'Digit8', slot9: 'Digit9',
};

export const KEY_LABELS: Record<string, string> = {
  forward: 'Walk Forward', back: 'Walk Backward', left: 'Strafe Left', right: 'Strafe Right', jump: 'Jump', sprint: 'Sprint', sneak: 'Sneak',
  inventory: 'Inventory', drop: 'Drop Item', chat: 'Chat / Commands', fly: 'Toggle Flight', debug: 'Debug Overlay', perspective: 'Perspective', pause: 'Pause',
  tabPlayers: 'Player List', screenshot: 'Screenshot', advancements: 'Advancements', fullscreen: 'Toggle Fullscreen', swapHands: 'Swap Main / Off Hand',
  attack: 'Attack / Mine', pickBlock: 'Pick Block', use: 'Use / Place',
  slot1: 'Hotbar 1', slot2: 'Hotbar 2', slot3: 'Hotbar 3', slot4: 'Hotbar 4', slot5: 'Hotbar 5', slot6: 'Hotbar 6', slot7: 'Hotbar 7', slot8: 'Hotbar 8', slot9: 'Hotbar 9',
};

export const DEFAULT_SETTINGS: Settings = {
  // 8 chunks (128 blocks) rather than 6 (96). Vanilla's default is 12 and the screenshots that
  // players share are almost always 12-16: depth is the largest single contributor to a wide shot
  // looking open rather than boxed in. 8 is a deliberate middle -- it is a material improvement in
  // how far a vista reads while still being a load most devices already handle at 'medium', and
  // the quality presets below still scale all the way down to 4 for weaker hardware.
  renderDistance: 8, fov: 75, smoothLighting: true, particles: 2, viewBobbing: true, clouds: true, fog: true, improvedFog: true, chunkSpeed: 2,
  masterVolume: 0.8, musicVolume: 0.5, envVolume: 0.8, weatherVolume: 0.8, mobVolume: 0.9, blockVolume: 0.9, uiVolume: 0.8, playerVolume: 1,
  friendlyCreatureVolume: 1, hostileCreatureVolume: 1, footstepVolume: 1, waterVolume: 1, caveVolume: 1, windVolume: 1,
  musicFrequency: 50, positionalAudio: true, speechVolume: 0.8, audioDeviceId: '',
  sensitivity: 0.3, invertMouse: false, rawMouseInput: false, mouseAcceleration: 0, wheelSensitivity: 1, toggleSprint: false, uiScale: 1, cameraShake: true, motionEffects: true,
  crosshairSize: 1, crosshairColor: '#ffffff', language: 'en', keys: { ...DEFAULT_KEYS }, playerName: 'Player', flyKey: 'KeyF',
  autoJump: true, migratedAutoJump: true, migratedShaderDefault: true, migratedSensitivity: true, migratedPerf: false, migratedFps120: false, migratedResolution: false, autoPerformance: true, maxFps: 120, renderScale: 1, showCoordinates: false, weather: true, entityDistance: 64, quality: 'medium', textScale: 1,
  reducedFlashing: false, highContrastOutline: false, highContrastUI: false, colorblindUI: false,
  narrator: false, narratorSpeed: 1, narrateChat: true, narrateMenus: false, soundCaptions: false, menuBlur: 0,
  showHud: true, showStatusEffects: true, showHitMarkers: true, sneakToggle: false, hideChecklist: false,
  shaders: false, shaderWaving: true, shaderWater: true, shaderGrade: true, shaderSunlight: true, shaderGodrays: true, shaderBloom: true, shaderVignette: true, shaderVignetteStrength: 12,
  brightness: 0, cloudHeight: 150, showHand: true, mainHand: 'right', crosshairStyle: 'cross', hudOpacity: 1, hudScale: 1, heldItemTooltips: true, damageTint: true,
  skinHat: true, skinJacket: true, skinSleeves: true, skinPants: true, capeEnabled: false, shaderColorTemp: 0,
  shaderSunshafts: false, shaderContactAO: true, shaderVolumetrics: true, shaderGrade2: false,
  resourcePack: '', resourcePackEnabled: true, sprintFov: true, heldArm: true, timeSpeed: 1, crosshairOpacity: 1,
  skin: { skin: '#d8a878', hair: '#5a3a22', shirt: '#3f6f9f', pants: '#3b3b5a' }, skinUrl: '', skinSlim: false, skinPreset: 'steve', skinStyle: 'steve', headwear: 'none',
  // Extended options. Defaults reproduce the previous behaviour exactly: sim radius 8 chunks maps to
  // the old 64-block Manhattan AI-tick radius, entity distance 50% matches the old 64-block draw
  // radius at the default 8-chunk render distance, biome blend 2 is the old
  // fixed 5x5 blend, AO/shadow/water at 100% is the old baked look, and every post effect the old
  // build had hard-coded (bloom 0.18, volumetric density 0.30) lands on its tuned value at 100/30.
  simulationDistance: 8, vsync: true, fullscreen: false, resolutionMode: 'auto', guiScaleMode: 'auto',
  cloudsMode: 'fancy', smoothLightingMode: 'maximum', entityDistancePercent: 50, distortionEffects: 100, fovEffects: 100,
  vignette: true, leavesMode: 'fancy', graphicsMode: 'fancy', shadowQuality: 'high', entityShadows: true,
  waterTransparency: 100, ambientOcclusion: 100, antialias: 'off', textureResolution: 'high', dynamicLighting: true,
  bloomStrength: 100, motionBlur: 0, depthOfField: 0, volumetricDensity: 30, screenSpaceReflections: false,
  anisotropicFiltering: 4, biomeBlend: 2, mipmapLevels: 4, autosaveSeconds: 90, invertWheel: false,
  chatEnabled: true, chatColors: true, chatOpacity: 100, chatScale: 1, chatWidth: 70, chatTimestamps: false, chatNames: true, profanityFilter: false,
  chatBackgroundOpacity: 50, chatDelaySeconds: 10, chatNotifications: true, commandSuggestions: true, mutedPlayers: [], blockedPlayers: [],
  multiplayerEnabled: true, lastServer: '',
  touchEnabled: true, touchLookSensitivity: 1, touchMoveScale: 1, touchButtonScale: 1, touchHoldMs: 200, touchSprint: true,
  touchJumpButton: true, touchSneakButton: true, touchSprintButton: false, touchMineButton: true,
  touchJoystickScale: 1, touchJoystickOpacity: 0.55, touchButtonOpacity: 0.7, touchSplitControls: true, touchCrosshair: false, touchLeftHanded: false,
  touchJoystickX: 28, touchJoystickBottom: 110, touchButtonsX: 24, touchButtonsBottom: 110,
  cameraSmoothing: 0, thirdPersonDistance: 4.5, reachDistance: 4.5, pickupRange: 0.9,
};

// Settings key history: 'mwe-settings-v1' (previous builds) is migrated on first launch.
const KEY = 'fable-settings-v1';
const LEGACY_KEYS = ['mwe-settings-v1'];

/**
 * Applies every one-time migration to a stored settings payload. Pure and exported so the headless
 * playtest can prove that an untouched old profile moves over while a deliberately tuned one does
 * not - this runs against real saved profiles, so it is worth being able to test it directly.
 */
function clampNum(v: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo)); }

/** Entity draw distance in blocks, derived from the % setting (the engine field `entityDistance`). */
export function effectiveEntityDistance(s: Settings): number {
  const pct = clampNum(s.entityDistancePercent, 50, 500);
  return clampNum(Math.round(s.renderDistance * 16 * pct / 100), 16, 1024);
}

/**
 * GUI scale actually applied. Manual modes pin 1..4; Auto follows the window like the reference:
 * one step per 1280x720 tier (1080p -> 1, 1440p -> 2, 4K -> 3), never below 1.
 */
export function effectiveUiScale(s: Settings, w?: number, h?: number): number {
  if (s.guiScaleMode && s.guiScaleMode !== 'auto') return clampNum(parseInt(s.guiScaleMode, 10) || 1, 1, 4);
  const W = w ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const H = h ?? (typeof window !== 'undefined' ? window.innerHeight : 720);
  return clampNum(Math.floor(Math.min(W / 1280, H / 720)), 1, 4);
}

/** Mesher smooth-lighting level: 0 off, 1 minimum (interpolated light, faint AO), 2 maximum (full AO). */
export function smoothLevelOf(s: Settings): number {
  return s.smoothLightingMode === 'maximum' ? 2 : s.smoothLightingMode === 'minimum' ? 1 : 0;
}

/** The mesher parameters implied by the video settings (see MeshParams in Mesher.ts). */
export function mesherParamsOf(s: Settings): MeshParams {
  return {
    smoothLevel: smoothLevelOf(s),
    biomeBlend: s.biomeBlend,
    leavesFast: s.leavesMode === 'fast',
    shadowMul: s.shadowQuality === 'off' ? 0 : s.shadowQuality === 'low' ? 0.5 : 1,
    aoMul: s.ambientOcclusion / 100,
  };
}

/** Keep the legacy derived fields (clouds/smoothLighting/sprintFov/entityDistance/uiScale) in step. */
export function syncDerivedSettings(s: Settings): void {
  s.smoothLighting = s.smoothLightingMode !== 'off';
  s.clouds = s.cloudsMode !== 'off';
  s.sprintFov = s.fovEffects > 0;
  s.entityDistance = effectiveEntityDistance(s);
  s.uiScale = effectiveUiScale(s);
}

export function migrateStoredSettings(base: Settings, parsed: Partial<Settings>): Settings {
  let value: Settings = { ...base, ...parsed, keys: { ...base.keys, ...(parsed.keys || {}) } };
  value.renderDistance = clampNum(value.renderDistance | 0, 2, 32);
  value.sensitivity = clampNum(value.sensitivity, 0, 2);
  value.musicFrequency = clampNum(value.musicFrequency, 0, 100);
  value.speechVolume = clampNum(value.speechVolume, 0, 1);
  value.audioDeviceId = typeof value.audioDeviceId === 'string' ? value.audioDeviceId.slice(0, 256) : '';
  value.skinStyle = typeof value.skinStyle === 'string' ? value.skinStyle.slice(0, 32) : base.skinStyle;
  value.friendlyCreatureVolume = clampNum(value.friendlyCreatureVolume, 0, 1);
  value.hostileCreatureVolume = clampNum(value.hostileCreatureVolume, 0, 1);
  value.footstepVolume = clampNum(value.footstepVolume, 0, 1);
  value.waterVolume = clampNum(value.waterVolume, 0, 1);
  value.caveVolume = clampNum(value.caveVolume, 0, 1);
  value.windVolume = clampNum(value.windVolume, 0, 1);
  value.mouseAcceleration = clampNum(value.mouseAcceleration, 0, 100);
  value.wheelSensitivity = clampNum(value.wheelSensitivity, 0.25, 3);
  value.narratorSpeed = clampNum(value.narratorSpeed, 0.5, 2);
  value.menuBlur = clampNum(value.menuBlur, 0, 20);
  // Minecraft control scheme (Sneak = Shift, Sprint = Ctrl): players who never rebound keep
  // the old defaults (Sprint = Shift / Sneak = Ctrl) and are switched over automatically.
  if (value.keys.sprint === 'ShiftLeft' && value.keys.sneak === 'ControlLeft') {
    value = { ...value, keys: { ...value.keys, sprint: 'ControlLeft', sneak: 'ShiftLeft' } };
  }
  // Auto-jump became the default: a profile saved before that change has autoJump:false only
  // because it was the old default, so it is switched over once. Anyone who turns the option
  // off after this sticks, because the flag is stored with their settings.
  if (parsed.autoJump === false && !parsed.migratedAutoJump) value = { ...value, autoJump: true, migratedAutoJump: true };
  // Mouse look was too fast out of the box: the old default (0.5) turned about 0.115 deg per pixel,
  // roughly 50% quicker than the reference scheme, which reads as twitchy. New profiles use 0.3
  // (~0.086 deg/px); a profile still on the untouched old default moves over once, and anyone who
  // has since tuned the slider keeps their number.
  if (!parsed.migratedSensitivity) {
    value = { ...value, migratedSensitivity: true, ...(parsed.sensitivity === 0.5 ? { sensitivity: 0.3 } : {}) };
  }
  // One-time safety migration (external playtesting found the shader pack rendering broken
  // magenta/washed-out on software renderers and mobile GPUs): profiles saved before this
  // point had shaders ON because it used to be the default, so it is switched OFF once and
  // "Unlimited" max framerate (the old default, a battery drain) is capped at 60. Anyone who
  // changes either setting afterwards keeps their choice - the flag is stored with settings.
  if (!parsed.migratedShaderDefault) {
    value = { ...value, shaders: false, migratedShaderDefault: true, ...(parsed.maxFps === 0 ? { maxFps: 60 } : {}) };
  }
  // The old untouched profile was capped at 60 fps. Displays now commonly run 120 Hz and the
  // game can hold it with the performance scaler, so an untouched 60 moves to 120 once; anyone
  // who deliberately set 60 keeps it (and can set it again after this one-time move).
  if (!parsed.migratedFps120) {
    value = { ...value, migratedFps120: true, ...(parsed.maxFps === 60 ? { maxFps: 120 } : {}) };
  }
  // The old default drew the world at 1.5x the screen's own resolution -- 2.25x the pixels of
  // native, every frame, for a voxel game -- while the 'medium' preset it claimed to be has always
  // said native. It is the single largest cost in a frame, and it was on for everyone who never
  // opened the video settings. New profiles are native; a profile still sitting on the untouched
  // old default moves down once. Anyone who deliberately chose 1.5 (or anything else) keeps it.
  if (!parsed.migratedResolution) {
    value = { ...value, migratedResolution: true, ...(parsed.renderScale === 1.5 && parsed.quality !== 'custom' ? { renderScale: 1 } : {}) };
  }
  // Extended options: older profiles predate these fields, so derive the primaries from the legacy
  // fields they do have (once — a profile that has the new fields keeps exactly what it saved).
  if (!parsed.smoothLightingMode) value.smoothLightingMode = value.smoothLighting ? 'maximum' : 'off';
  if (!parsed.cloudsMode) value.cloudsMode = value.clouds ? 'fancy' : 'off';
  if (parsed.fovEffects === undefined && parsed.sprintFov === false) value.fovEffects = 0;
  if (parsed.entityDistancePercent === undefined && parsed.entityDistance) {
    value.entityDistancePercent = clampNum(Math.round(parsed.entityDistance / Math.max(1, value.renderDistance * 16) * 100), 50, 500);
  }
  if (!parsed.guiScaleMode && parsed.uiScale !== undefined && parsed.uiScale !== 1) {
    value.guiScaleMode = String(clampNum(Math.round(parsed.uiScale), 1, 4)) as Settings['guiScaleMode'];
  }
  value.simulationDistance = clampNum(value.simulationDistance | 0, 4, 12);
  value.entityDistancePercent = clampNum(value.entityDistancePercent, 50, 500);
  value.distortionEffects = clampNum(value.distortionEffects, 0, 100);
  value.fovEffects = clampNum(value.fovEffects, 0, 100);
  value.waterTransparency = clampNum(value.waterTransparency, 0, 100);
  value.ambientOcclusion = clampNum(value.ambientOcclusion, 0, 100);
  value.bloomStrength = clampNum(value.bloomStrength, 0, 100);
  value.shaderVignetteStrength = clampNum(value.shaderVignetteStrength, 0, 100);
  value.motionBlur = clampNum(value.motionBlur, 0, 100);
  value.depthOfField = clampNum(value.depthOfField, 0, 100);
  value.volumetricDensity = clampNum(value.volumetricDensity, 0, 100);
  value.biomeBlend = clampNum(value.biomeBlend | 0, 0, 7);
  value.mipmapLevels = clampNum(value.mipmapLevels | 0, 0, 4);
  value.anisotropicFiltering = clampNum(value.anisotropicFiltering | 0, 1, 16);
  if (![0, 30, 60, 90, 180, 300].includes(value.autosaveSeconds)) value.autosaveSeconds = 90;
  value.chatOpacity = clampNum(value.chatOpacity, 10, 100);
  value.chatBackgroundOpacity = clampNum(value.chatBackgroundOpacity, 0, 100);
  value.chatDelaySeconds = clampNum(value.chatDelaySeconds, 1, 60);
  value.chatScale = clampNum(value.chatScale || 1, 0.6, 1.6);
  value.chatWidth = clampNum(value.chatWidth || 70, 30, 90);
  value.mutedPlayers = Array.isArray(value.mutedPlayers) ? value.mutedPlayers.filter((n): n is string => typeof n === 'string').slice(0, 100) : [];
  value.blockedPlayers = Array.isArray(value.blockedPlayers) ? value.blockedPlayers.filter((n): n is string => typeof n === 'string').slice(0, 100) : [];
  value.touchJoystickScale = clampNum(value.touchJoystickScale, 0.7, 1.8);
  value.touchJoystickOpacity = clampNum(value.touchJoystickOpacity, 0.2, 1);
  value.touchButtonOpacity = clampNum(value.touchButtonOpacity, 0.2, 1);
  value.touchJoystickX = clampNum(value.touchJoystickX, 8, 180);
  value.touchJoystickBottom = clampNum(value.touchJoystickBottom, 20, 220);
  value.touchButtonsX = clampNum(value.touchButtonsX, 8, 160);
  value.touchButtonsBottom = clampNum(value.touchButtonsBottom, 20, 220);
  value.cameraSmoothing = clampNum(value.cameraSmoothing, 0, 100);
  value.thirdPersonDistance = clampNum(value.thirdPersonDistance, 1, 8);
  value.reachDistance = clampNum(value.reachDistance, 1, 8);
  value.pickupRange = clampNum(value.pickupRange, 0.3, 3);
  value.touchLookSensitivity = clampNum(value.touchLookSensitivity || 1, 0.5, 3);
  value.touchMoveScale = clampNum(value.touchMoveScale || 1, 0.5, 2);
  value.touchButtonScale = clampNum(value.touchButtonScale || 1, 0.8, 1.5);
  value.touchHoldMs = clampNum(value.touchHoldMs || 200, 100, 400);
  syncDerivedSettings(value);
  return value;
}

/** The fast/fancy/fabulous graphics bundles (applied like quality presets, over the current profile). */
export const GRAPHICS_MODE_BUNDLES: Record<'fast' | 'fancy' | 'fabulous', Partial<Settings>> = {
  fast: { leavesMode: 'fast', cloudsMode: 'fast', smoothLightingMode: 'minimum' },
  fancy: { leavesMode: 'fancy', cloudsMode: 'fancy', smoothLightingMode: 'maximum' },
  fabulous: { leavesMode: 'fancy', cloudsMode: 'fancy', smoothLightingMode: 'maximum', shaderWater: true, ambientOcclusion: 100, waterTransparency: 100 },
};

/** Which graphics bundle the current knobs match ('custom' once any of them is moved by hand). */
export function graphicsModeOf(s: Settings = settings.value): 'fast' | 'fancy' | 'fabulous' | 'custom' {
  const match = (b: Partial<Settings>) => (Object.keys(b) as (keyof Settings)[]).every((k) => s[k] === b[k]);
  if (match(GRAPHICS_MODE_BUNDLES.fast)) return 'fast';
  if (match(GRAPHICS_MODE_BUNDLES.fancy)) return s.graphicsMode === 'fabulous' && match(GRAPHICS_MODE_BUNDLES.fabulous) ? 'fabulous' : 'fancy';
  if (match(GRAPHICS_MODE_BUNDLES.fabulous)) return 'fabulous';
  return 'custom';
}

class SettingsStore {
  value: Settings;
  private listeners = new Set<() => void>();
  constructor() {
    this.value = { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } };
    try {
      let raw = localStorage.getItem(KEY);
      if (!raw) for (const k of LEGACY_KEYS) { raw = localStorage.getItem(k); if (raw) break; }
      if (raw) this.value = migrateStoredSettings(this.value, JSON.parse(raw) as Partial<Settings>);
    } catch { /* ignore */ }
  }
  /** Apply a quality preset; the individual values can still be tweaked afterwards (preset then reads 'custom'). */
  applyPreset(preset: QualityPreset): void {
    if (preset === 'custom') { this.set('quality', 'custom'); return; }
    this.value = { ...this.value, ...QUALITY_PRESETS[preset], quality: preset };
    syncDerivedSettings(this.value);
    this.save();
  }
  /** Apply a Fast/Fancy/Fabulous graphics bundle over the current profile. */
  applyGraphicsMode(mode: 'fast' | 'fancy' | 'fabulous'): void {
    this.value = { ...this.value, ...GRAPHICS_MODE_BUNDLES[mode], graphicsMode: mode };
    syncDerivedSettings(this.value);
    this.save();
  }
  /** Returns the preset that matches the current video values, or 'custom'. */
  detectPreset(): QualityPreset {
    for (const [name, vals] of Object.entries(QUALITY_PRESETS) as [Exclude<QualityPreset, 'custom'>, Partial<Settings>][]) {
      let same = true;
      for (const k of Object.keys(vals) as (keyof Settings)[]) if (this.value[k] !== vals[k]) { same = false; break; }
      if (same) return name;
    }
    return 'custom';
  }
  /** Update a related group of settings and notify live consumers once (used by preset/profile apply). */
  setMany(patch: Partial<Settings>): void {
    const value = { ...this.value, ...patch };
    if (patch.smoothLighting !== undefined && patch.smoothLightingMode === undefined) value.smoothLightingMode = patch.smoothLighting ? 'maximum' : 'off';
    if (patch.clouds !== undefined && patch.cloudsMode === undefined) value.cloudsMode = patch.clouds ? 'fancy' : 'off';
    if (patch.sprintFov !== undefined && patch.fovEffects === undefined) value.fovEffects = patch.sprintFov ? 100 : 0;
    if (patch.entityDistance !== undefined && patch.entityDistancePercent === undefined) value.entityDistancePercent = clampNum(Math.round(patch.entityDistance / Math.max(1, value.renderDistance * 16) * 100), 50, 500);
    if (patch.uiScale !== undefined && patch.guiScaleMode === undefined) value.guiScaleMode = String(clampNum(Math.round(patch.uiScale), 1, 4)) as Settings['guiScaleMode'];
    this.value = value;
    syncDerivedSettings(this.value);
    if (patch.quality === undefined && Object.keys(patch).some((key) => key in QUALITY_PRESETS.medium)) this.value.quality = this.detectPreset();
    this.save();
  }
  set<K extends keyof Settings>(k: K, v: Settings[K]): void {
    const value = { ...this.value, [k]: v };
    // Legacy writers (older code paths/tests) set the derived field; fold them back into the primary.
    if (k === 'smoothLighting') value.smoothLightingMode = v ? 'maximum' : 'off';
    if (k === 'clouds') value.cloudsMode = v ? 'fancy' : 'off';
    if (k === 'sprintFov') value.fovEffects = v ? 100 : 0;
    if (k === 'entityDistance') value.entityDistancePercent = clampNum(Math.round((v as number) / Math.max(1, value.renderDistance * 16) * 100), 50, 500);
    if (k === 'uiScale') value.guiScaleMode = String(clampNum(Math.round(v as number), 1, 4)) as Settings['guiScaleMode'];
    this.value = value;
    syncDerivedSettings(this.value);
    if (k !== 'quality' && k in QUALITY_PRESETS.medium) this.value.quality = this.detectPreset();
    this.save();
  }
  setKey(action: string, code: string): void {
    this.value = { ...this.value, keys: { ...this.value.keys, [action]: code } };
    this.save();
  }
  reset(): void {
    this.value = { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } };
    this.save();
  }
  save(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.value)); } catch { /* ignore */ }
    this.listeners.forEach((l) => l());
  }
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

export const settings = new SettingsStore();

/**
 * The chunk-shader feature set implied by the current settings (all off when the pack is disabled).
 *
 * `linearOut` is set when the PostFX composite pass is active: the world materials then write
 * LINEAR colour and PostFX performs the single sRGB encode. It mirrors exactly the condition
 * Game.ts uses to enable postFx, so the two can never disagree.
 */
export function shaderFeatures(s: Settings = settings.value): { waving: boolean; water: boolean; grade: boolean; sunlight: boolean; godrays: boolean; linearOut: boolean } {
  const linearOut = postFxActive(s);
  if (!s.shaders) return { waving: false, water: false, grade: false, sunlight: false, godrays: false, linearOut };
  return { waving: s.shaderWaving, water: s.shaderWater, grade: s.shaderGrade, sunlight: s.shaderSunlight, godrays: s.shaderGodrays, linearOut };
}

/** True when the PostFX composite pass runs this frame (single source of truth for both callers). */
export function postFxActive(s: Settings = settings.value): boolean {
  // Widen the gate as new composite stages arrive: bloom / vignette / temperature used to be the only
  // reason to pay for the chain, but sun glare, filmic grading and volume haze are now real work too.
  // Colour grading (shaderGrade) is a chunk-shader feature and must NOT enable this pass.
  return (s.shaders && (s.shaderBloom || (s.vignette && s.shaderVignette) || Math.abs(s.shaderColorTemp) > 0.01 || s.shaderSunshafts || s.shaderVolumetrics || s.shaderGrade2))
    || s.antialias !== 'off' || s.motionBlur > 0 || s.depthOfField > 0 || s.screenSpaceReflections;
}

/**
 * Cheap "is this a weak device" heuristic, used once to offer the performance preset:
 * few CPU cores, little RAM (Chromebooks are typically 4 cores / 4 GB), a mobile-class GPU
 * or a mobile browser. GPU name needs a WebGL context, so Game.ts passes it in when it has one.
 */
export function isWeakDevice(gpu = ''): boolean {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (!nav) return false;
    const cores = nav.hardwareConcurrency || 8;
    const mem = (nav as Navigator & { deviceMemory?: number }).deviceMemory || 8;
    const ua = nav.userAgent || '';
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const gpuWeak = /swiftshader|llvmpipe|softpipe|software raster|mali|adreno [3-6]\d\d|apple a[0-9]\b|intel.*\b(hd|uhd) ?(4|5|6)\d\d/i.test(gpu);
    return cores <= 4 || mem <= 4 || mobile || gpuWeak;
  } catch { return false; }
}

export function keyName(code: string): string {
  if (!code) return 'None';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = { Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', Escape: 'Esc', Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB' };
  return map[code] || code;
}

// ---------------- i18n ----------------
type Dict = Record<string, string>;
const en: Dict = {
  options: 'Options...', quit: 'Quit Game', game_menu: 'Game Menu', play_selected: 'Play Selected World', more_options: 'More World Options...', disconnect: 'Disconnect', video: 'Video Settings...', music_sounds: 'Music & Sounds...', controls_btn: 'Controls...', language_btn: 'Language...', accessibility_btn: 'Accessibility Settings...', fov: 'FOV', difficulty_label: 'Difficulty', saving: 'Saving world', saved: 'Saved!',
  play: 'Play', singleplayer: 'Single Player', multiplayer: 'Multiplayer', friends: 'Friends', settings: 'Settings', language: 'Language', credits: 'Credits',
  back: 'Back', done: 'Done', cancel: 'Cancel', create_world: 'Create New World', world_name: 'World Name', seed: 'Seed',
  game_mode: 'Game Mode', difficulty: 'Difficulty', world_type: 'World Type', structures: 'Generate Structures', bonus_items: 'Bonus Starting Items',
  keep_inventory: 'Keep Inventory', cheats: 'Allow Cheats', generate: 'Generate World', select_world: 'Select World', delete: 'Delete', rename: 'Rename',
  resume: 'Back to Game', save: 'Save World', exit_menu: 'Save & Quit to Title', you_died: 'You Died!', respawn: 'Respawn', main_menu: 'Title Screen', game_over: 'Game Over!', hardcore_hint: 'Hardcore: death deletes this world!', delete_world: 'Delete World',
  survival: 'Survival', creative: 'Creative', spectator: 'Spectator', hardcore: 'Hardcore', peaceful: 'Peaceful', easy: 'Easy', normal: 'Normal', hard: 'Hard',
  loading: 'Loading world...', on: 'ON', off: 'OFF', graphics: 'Graphics', audio: 'Audio', controls: 'Controls', accessibility: 'Accessibility',
  connect: 'Connect', server_address: 'Server Address', no_worlds: 'No worlds yet. Create one to start playing.', last_played: 'Last played',
  new_world: 'New World', random: 'Random', direct_connect: 'Direct Connect', reset: 'Reset to Defaults',
};
const es: Dict = {
  options: 'Opciones...', quit: 'Salir del juego', game_menu: 'Menú del juego', play_selected: 'Jugar mundo seleccionado', more_options: 'Más opciones de mundo...', disconnect: 'Desconectar', video: 'Ajustes de vídeo...', music_sounds: 'Música y sonidos...', controls_btn: 'Controles...', language_btn: 'Idioma...', accessibility_btn: 'Accesibilidad...', fov: 'Campo de visión', difficulty_label: 'Dificultad', saving: 'Guardando mundo', saved: '¡Guardado!',
  play: 'Jugar', singleplayer: 'Un jugador', multiplayer: 'Multijugador', settings: 'Ajustes', language: 'Idioma', credits: 'Créditos',
  back: 'Atrás', done: 'Hecho', cancel: 'Cancelar', create_world: 'Crear mundo', world_name: 'Nombre del mundo', seed: 'Semilla',
  game_mode: 'Modo de juego', difficulty: 'Dificultad', world_type: 'Tipo de mundo', structures: 'Generar estructuras', bonus_items: 'Objetos iniciales',
  keep_inventory: 'Conservar inventario', cheats: 'Permitir trucos', generate: 'Generar mundo', select_world: 'Seleccionar mundo', delete: 'Borrar', rename: 'Renombrar',
  resume: 'Volver al juego', save: 'Guardar mundo', exit_menu: 'Guardar y salir', you_died: '¡Has muerto!', respawn: 'Reaparecer', main_menu: 'Menú principal', game_over: '¡Fin del juego!', hardcore_hint: 'Extremo: ¡la muerte borra este mundo!', delete_world: 'Borrar mundo',
  survival: 'Supervivencia', creative: 'Creativo', spectator: 'Espectador', hardcore: 'Extremo', peaceful: 'Pacífico', easy: 'Fácil', normal: 'Normal', hard: 'Difícil',
  loading: 'Cargando mundo...', on: 'SÍ', off: 'NO', graphics: 'Gráficos', audio: 'Sonido', controls: 'Controles', accessibility: 'Accesibilidad',
  connect: 'Conectar', server_address: 'Dirección del servidor', no_worlds: 'Aún no hay mundos. Crea uno para empezar.', last_played: 'Última partida',
  new_world: 'Nuevo mundo', random: 'Aleatoria', direct_connect: 'Conexión directa', reset: 'Restablecer',
};
const de: Dict = {
  options: 'Optionen...', quit: 'Spiel beenden', game_menu: 'Spielmenü', play_selected: 'Ausgewählte Welt spielen', more_options: 'Weitere Weltoptionen...', disconnect: 'Verbindung trennen', video: 'Grafikeinstellungen...', music_sounds: 'Musik & Geräusche...', controls_btn: 'Steuerung...', language_btn: 'Sprache...', accessibility_btn: 'Barrierefreiheit...', fov: 'Sichtfeld', difficulty_label: 'Schwierigkeit', saving: 'Welt wird gespeichert', saved: 'Gespeichert!',
  play: 'Spielen', singleplayer: 'Einzelspieler', multiplayer: 'Mehrspieler', settings: 'Einstellungen', language: 'Sprache', credits: 'Mitwirkende',
  back: 'Zurück', done: 'Fertig', cancel: 'Abbrechen', create_world: 'Neue Welt', world_name: 'Weltname', seed: 'Startwert',
  game_mode: 'Spielmodus', difficulty: 'Schwierigkeit', world_type: 'Welttyp', structures: 'Bauwerke generieren', bonus_items: 'Startgegenstände',
  keep_inventory: 'Inventar behalten', cheats: 'Cheats erlauben', generate: 'Welt erstellen', select_world: 'Welt auswählen', delete: 'Löschen', rename: 'Umbenennen',
  resume: 'Zurück zum Spiel', save: 'Welt speichern', exit_menu: 'Speichern und beenden', you_died: 'Du bist gestorben!', respawn: 'Wiederbeleben', main_menu: 'Hauptmenü', game_over: 'Spiel vorbei!', hardcore_hint: 'Hardcore: Tod löscht diese Welt!', delete_world: 'Welt löschen',
  survival: 'Überleben', creative: 'Kreativ', spectator: 'Zuschauer', hardcore: 'Hardcore', peaceful: 'Friedlich', easy: 'Einfach', normal: 'Normal', hard: 'Schwer',
  loading: 'Welt wird geladen...', on: 'AN', off: 'AUS', graphics: 'Grafik', audio: 'Ton', controls: 'Steuerung', accessibility: 'Barrierefreiheit',
  connect: 'Verbinden', server_address: 'Serveradresse', no_worlds: 'Noch keine Welten. Erstelle eine, um zu spielen.', last_played: 'Zuletzt gespielt',
  new_world: 'Neue Welt', random: 'Zufällig', direct_connect: 'Direktverbindung', reset: 'Zurücksetzen',
};
const fr: Dict = {
  options: 'Options...', quit: 'Quitter le jeu', game_menu: 'Menu du jeu', play_selected: 'Jouer au monde sélectionné', more_options: "Plus d'options de monde...", disconnect: 'Se déconnecter', video: 'Options graphiques...', music_sounds: 'Musique et sons...', controls_btn: 'Commandes...', language_btn: 'Langue...', accessibility_btn: 'Accessibilité...', fov: 'Champ de vision', difficulty_label: 'Difficulté', saving: 'Sauvegarde du monde', saved: 'Sauvegardé !',
  play: 'Jouer', singleplayer: 'Solo', multiplayer: 'Multijoueur', settings: 'Options', language: 'Langue', credits: 'Crédits',
  back: 'Retour', done: 'Terminé', cancel: 'Annuler', create_world: 'Créer un monde', world_name: 'Nom du monde', seed: 'Graine',
  game_mode: 'Mode de jeu', difficulty: 'Difficulté', world_type: 'Type de monde', structures: 'Générer les structures', bonus_items: 'Objets de départ',
  keep_inventory: "Garder l'inventaire", cheats: 'Autoriser les triches', generate: 'Générer le monde', select_world: 'Choisir un monde', delete: 'Supprimer', rename: 'Renommer',
  resume: 'Retour au jeu', save: 'Sauvegarder', exit_menu: 'Sauvegarder et quitter', you_died: 'Vous êtes mort !', respawn: 'Réapparaître', main_menu: 'Menu principal', game_over: 'Partie terminée !', hardcore_hint: 'Hardcore : la mort supprime ce monde !', delete_world: 'Supprimer le monde',
  survival: 'Survie', creative: 'Créatif', spectator: 'Spectateur', hardcore: 'Hardcore', peaceful: 'Paisible', easy: 'Facile', normal: 'Normal', hard: 'Difficile',
  loading: 'Chargement du monde...', on: 'OUI', off: 'NON', graphics: 'Graphismes', audio: 'Audio', controls: 'Commandes', accessibility: 'Accessibilité',
  connect: 'Se connecter', server_address: 'Adresse du serveur', no_worlds: 'Aucun monde. Créez-en un pour jouer.', last_played: 'Dernière partie',
  new_world: 'Nouveau monde', random: 'Aléatoire', direct_connect: 'Connexion directe', reset: 'Réinitialiser',
};
const it: Dict = {
  options: 'Opzioni...', quit: 'Esci dal gioco', game_menu: 'Menu di gioco', play_selected: 'Gioca al mondo selezionato', more_options: 'Altre opzioni del mondo...', disconnect: 'Disconnetti', video: 'Impostazioni video...', music_sounds: 'Musica e suoni...', controls_btn: 'Controlli...', language_btn: 'Lingua...', accessibility_btn: 'Accessibilità...', fov: 'Campo visivo', difficulty_label: 'Difficoltà', saving: 'Salvataggio mondo', saved: 'Salvato!',
  play: 'Gioca', singleplayer: 'Giocatore singolo', multiplayer: 'Multigiocatore', settings: 'Impostazioni', language: 'Lingua', credits: 'Crediti',
  back: 'Indietro', done: 'Fatto', cancel: 'Annulla', create_world: 'Crea nuovo mondo', world_name: 'Nome del mondo', seed: 'Seed',
  game_mode: 'Modalità di gioco', difficulty: 'Difficoltà', world_type: 'Tipo di mondo', structures: 'Genera strutture', bonus_items: 'Oggetti iniziali',
  keep_inventory: 'Mantieni inventario', cheats: 'Consenti trucchi', generate: 'Genera mondo', select_world: 'Seleziona mondo', delete: 'Elimina', rename: 'Rinomina',
  resume: 'Torna al gioco', save: 'Salva mondo', exit_menu: 'Salva ed esci', you_died: 'Sei morto!', respawn: 'Rinasci', main_menu: 'Menu principale', game_over: 'Game over!', hardcore_hint: 'Hardcore: la morte elimina questo mondo!', delete_world: 'Elimina mondo',
  survival: 'Sopravvivenza', creative: 'Creativa', spectator: 'Spettatore', hardcore: 'Hardcore', peaceful: 'Pacifica', easy: 'Facile', normal: 'Normale', hard: 'Difficile',
  loading: 'Caricamento mondo...', on: 'SÌ', off: 'NO', graphics: 'Grafica', audio: 'Audio', controls: 'Comandi', accessibility: 'Accessibilità',
  connect: 'Connetti', server_address: 'Indirizzo server', no_worlds: 'Nessun mondo. Creane uno per iniziare.', last_played: 'Ultima partita',
  new_world: 'Nuovo mondo', random: 'Casuale', direct_connect: 'Connessione diretta', reset: 'Ripristina',
};
const pt: Dict = {
  options: 'Opções...', quit: 'Sair do jogo', game_menu: 'Menu do jogo', play_selected: 'Jogar mundo selecionado', more_options: 'Mais opções do mundo...', disconnect: 'Desconectar', video: 'Configurações de vídeo...', music_sounds: 'Música e sons...', controls_btn: 'Controles...', language_btn: 'Idioma...', accessibility_btn: 'Acessibilidade...', fov: 'Campo de visão', difficulty_label: 'Dificuldade', saving: 'Salvando mundo', saved: 'Salvo!',
  play: 'Jogar', singleplayer: 'Um jogador', multiplayer: 'Multijogador', settings: 'Configurações', language: 'Idioma', credits: 'Créditos',
  back: 'Voltar', done: 'Concluído', cancel: 'Cancelar', create_world: 'Criar novo mundo', world_name: 'Nome do mundo', seed: 'Seed',
  game_mode: 'Modo de jogo', difficulty: 'Dificuldade', world_type: 'Tipo de mundo', structures: 'Gerar estruturas', bonus_items: 'Itens iniciais',
  keep_inventory: 'Manter inventário', cheats: 'Permitir truques', generate: 'Gerar mundo', select_world: 'Selecionar mundo', delete: 'Excluir', rename: 'Renomear',
  resume: 'Voltar ao jogo', save: 'Salvar mundo', exit_menu: 'Salvar e sair', you_died: 'Você morreu!', respawn: 'Renascer', main_menu: 'Menu principal', game_over: 'Fim de jogo!', hardcore_hint: 'Hardcore: a morte exclui este mundo!', delete_world: 'Excluir mundo',
  survival: 'Sobrevivência', creative: 'Criativo', spectator: 'Espectador', hardcore: 'Hardcore', peaceful: 'Pacífico', easy: 'Fácil', normal: 'Normal', hard: 'Difícil',
  loading: 'Carregando mundo...', on: 'SIM', off: 'NÃO', graphics: 'Gráficos', audio: 'Áudio', controls: 'Controles', accessibility: 'Acessibilidade',
  connect: 'Conectar', server_address: 'Endereço do servidor', no_worlds: 'Nenhum mundo ainda. Crie um para começar.', last_played: 'Última partida',
  new_world: 'Novo mundo', random: 'Aleatório', direct_connect: 'Conexão direta', reset: 'Redefinir',
};
const ru: Dict = {
  options: 'Настройки...', quit: 'Выйти из игры', game_menu: 'Меню игры', play_selected: 'Играть выбранный мир', more_options: 'Доп. настройки мира...', disconnect: 'Отключиться', video: 'Настройки графики...', music_sounds: 'Музыка и звуки...', controls_btn: 'Управление...', language_btn: 'Язык...', accessibility_btn: 'Спец. возможности...', fov: 'Поле зрения', difficulty_label: 'Сложность', saving: 'Сохранение мира', saved: 'Сохранено!',
  play: 'Играть', singleplayer: 'Одиночная игра', multiplayer: 'Сетевая игра', settings: 'Настройки', language: 'Язык', credits: 'Авторы',
  back: 'Назад', done: 'Готово', cancel: 'Отмена', create_world: 'Создать новый мир', world_name: 'Название мира', seed: 'Зерно',
  game_mode: 'Игровой режим', difficulty: 'Сложность', world_type: 'Тип мира', structures: 'Генерировать строения', bonus_items: 'Стартовые предметы',
  keep_inventory: 'Сохранять инвентарь', cheats: 'Разрешить читы', generate: 'Создать мир', select_world: 'Выбрать мир', delete: 'Удалить', rename: 'Переименовать',
  resume: 'Вернуться в игру', save: 'Сохранить мир', exit_menu: 'Сохранить и выйти', you_died: 'Вы погибли!', respawn: 'Возродиться', main_menu: 'Главное меню', game_over: 'Игра окончена!', hardcore_hint: 'Хардкор: смерть удаляет мир!', delete_world: 'Удалить мир',
  survival: 'Выживание', creative: 'Творческий', spectator: 'Наблюдатель', hardcore: 'Хардкор', peaceful: 'Мирный', easy: 'Легко', normal: 'Норма', hard: 'Сложно',
  loading: 'Загрузка мира...', on: 'ВКЛ', off: 'ВЫКЛ', graphics: 'Графика', audio: 'Звук', controls: 'Управление', accessibility: 'Доступность',
  connect: 'Подключиться', server_address: 'Адрес сервера', no_worlds: 'Миров пока нет. Создайте один, чтобы начать.', last_played: 'Последняя игра',
  new_world: 'Новый мир', random: 'Случайно', direct_connect: 'Прямое подключение', reset: 'Сбросить',
};
const ja: Dict = {
  options: '設定...', quit: 'ゲームを終了', game_menu: 'ゲームメニュー', play_selected: '選択したワールドで遊ぶ', more_options: 'ワールドの詳細設定...', disconnect: '切断', video: '映像設定...', music_sounds: '音楽とサウンド...', controls_btn: '操作設定...', language_btn: '言語...', accessibility_btn: 'アクセシビリティ...', fov: '視野角', difficulty_label: '難易度', saving: 'ワールド保存中', saved: '保存しました！',
  play: 'プレイ', singleplayer: 'シングルプレイ', multiplayer: 'マルチプレイ', settings: '設定', language: '言語', credits: 'クレジット',
  back: '戻る', done: '完了', cancel: 'キャンセル', create_world: '新しいワールドを作成', world_name: 'ワールド名', seed: 'シード',
  game_mode: 'ゲームモード', difficulty: '難易度', world_type: 'ワールドタイプ', structures: '構造物を生成', bonus_items: '初期アイテム',
  keep_inventory: 'インベントリを保持', cheats: 'チートを許可', generate: 'ワールド生成', select_world: 'ワールド選択', delete: '削除', rename: '名前変更',
  resume: 'ゲームに戻る', save: 'ワールドを保存', exit_menu: '保存して終了', you_died: '死亡しました！', respawn: 'リスポーン', main_menu: 'タイトルへ', game_over: 'ゲームオーバー！', hardcore_hint: 'ハードコア：死亡するとワールドが削除されます！', delete_world: 'ワールドを削除',
  survival: 'サバイバル', creative: 'クリエイティブ', spectator: 'スペクテイター', hardcore: 'ハードコア', peaceful: 'ピースフル', easy: 'イージー', normal: 'ノーマル', hard: 'ハード',
  loading: 'ワールドを読み込み中...', on: 'オン', off: 'オフ', graphics: 'グラフィック', audio: 'オーディオ', controls: '操作', accessibility: 'アクセシビリティ',
  connect: '接続', server_address: 'サーバーアドレス', no_worlds: 'ワールドがありません。作成して始めましょう。', last_played: '最終プレイ',
  new_world: '新しいワールド', random: 'ランダム', direct_connect: '直接接続', reset: 'リセット',
};
const zh: Dict = {
  options: '选项...', quit: '退出游戏', game_menu: '游戏菜单', play_selected: '进入选中的世界', more_options: '更多世界选项...', disconnect: '断开连接', video: '视频设置...', music_sounds: '音乐和声音...', controls_btn: '控制...', language_btn: '语言...', accessibility_btn: '辅助功能...', fov: '视场角', difficulty_label: '难度', saving: '正在保存世界', saved: '已保存！',
  play: '开始游戏', singleplayer: '单人游戏', multiplayer: '多人游戏', settings: '设置', language: '语言', credits: '制作人员',
  back: '返回', done: '完成', cancel: '取消', create_world: '创建新的世界', world_name: '世界名称', seed: '种子',
  game_mode: '游戏模式', difficulty: '难度', world_type: '世界类型', structures: '生成建筑', bonus_items: '初始物品',
  keep_inventory: '保留物品栏', cheats: '允许作弊', generate: '生成世界', select_world: '选择世界', delete: '删除', rename: '重命名',
  resume: '回到游戏', save: '保存世界', exit_menu: '保存并退出', you_died: '你死了！', respawn: '重生', main_menu: '标题界面', game_over: '游戏结束！', hardcore_hint: '极限模式：死亡将删除此世界！', delete_world: '删除世界',
  survival: '生存', creative: '创造', spectator: '旁观', hardcore: '极限', peaceful: '和平', easy: '简单', normal: '普通', hard: '困难',
  loading: '正在加载世界...', on: '开', off: '关', graphics: '图形', audio: '音频', controls: '控制', accessibility: '辅助功能',
  connect: '连接', server_address: '服务器地址', no_worlds: '还没有世界。创建一个开始游戏。', last_played: '上次游玩',
  new_world: '新的世界', random: '随机', direct_connect: '直接连接', reset: '重置',
};
const ko: Dict = {
  options: '설정...', quit: '게임 종료', game_menu: '게임 메뉴', play_selected: '선택한 월드 플레이', more_options: '월드 추가 설정...', disconnect: '연결 끊기', video: '비디오 설정...', music_sounds: '음악 및 소리...', controls_btn: '조작...', language_btn: '언어...', accessibility_btn: '접근성 설정...', fov: '시야', difficulty_label: '난이도', saving: '월드 저장 중', saved: '저장됨!',
  play: '플레이', singleplayer: '싱글플레이', multiplayer: '멀티플레이', settings: '설정', language: '언어', credits: '제작진',
  back: '뒤로', done: '완료', cancel: '취소', create_world: '새 월드 만들기', world_name: '월드 이름', seed: '시드',
  game_mode: '게임 모드', difficulty: '난이도', world_type: '월드 유형', structures: '구조물 생성', bonus_items: '보너스 상자',
  keep_inventory: '인벤토리 유지', cheats: '치트 허용', generate: '월드 생성', select_world: '월드 선택', delete: '삭제', rename: '이름 변경',
  resume: '게임으로 돌아가기', save: '월드 저장', exit_menu: '저장 후 나가기', you_died: '사망했습니다!', respawn: '리스폰', main_menu: '메인 메뉴', game_over: '게임 오버!', hardcore_hint: '하드코어: 사망하면 월드가 삭제됩니다!', delete_world: '월드 삭제',
  survival: '서바이벌', creative: '크리에이티브', spectator: '관전자', hardcore: '하드코어', peaceful: '평화로움', easy: '쉬움', normal: '보통', hard: '어려움',
  loading: '월드 불러오는 중...', on: '켜짐', off: '꺼짐', graphics: '그래픽', audio: '오디오', controls: '조작', accessibility: '접근성',
  connect: '연결', server_address: '서버 주소', no_worlds: '월드가 없습니다. 새 월드를 만들어 시작하세요.', last_played: '최근 플레이',
  new_world: '새 월드', random: '무작위', direct_connect: '직접 연결', reset: '초기화',
};
export const LANGUAGES: Record<string, { name: string; dict: Dict }> = {
  en: { name: 'English', dict: en }, 'en-US': { name: 'English (US)', dict: en }, 'en-GB': { name: 'English (UK)', dict: en },
  'en-CA': { name: 'English (Canada)', dict: en }, 'en-AU': { name: 'English (Australia)', dict: en },
  es: { name: 'Español', dict: es }, 'es-MX': { name: 'Español (México)', dict: es }, de: { name: 'Deutsch', dict: de }, fr: { name: 'Français', dict: fr },
  it: { name: 'Italiano', dict: it }, pt: { name: 'Português (Brasil)', dict: pt }, 'pt-PT': { name: 'Português (Portugal)', dict: pt },
  ru: { name: 'Русский', dict: ru }, ja: { name: '日本語', dict: ja }, ko: { name: '한국어', dict: ko }, zh: { name: '简体中文', dict: zh },
  nl: { name: 'Nederlands', dict: en }, pl: { name: 'Polski', dict: en }, uk: { name: 'Українська', dict: en }, tr: { name: 'Türkçe', dict: en },
  sv: { name: 'Svenska', dict: en }, da: { name: 'Dansk', dict: en }, cs: { name: 'Čeština', dict: en }, ro: { name: 'Română', dict: en },
  el: { name: 'Ελληνικά', dict: en }, hi: { name: 'हिन्दी', dict: en }, id: { name: 'Bahasa Indonesia', dict: en }, vi: { name: 'Tiếng Việt', dict: en },
  'zh-TW': { name: '繁體中文', dict: en },
};
export function t(key: string): string {
  const lang = LANGUAGES[settings.value.language] || LANGUAGES.en;
  return lang.dict[key] ?? en[key] ?? key;
}
