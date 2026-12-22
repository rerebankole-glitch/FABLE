import React, { useEffect, useRef, useState } from 'react';
import { fullscreenSupported, isFullscreen, onFullscreenChange, toggleFullscreen } from './fullscreen';
import { Btn, Slider, Toggle, Cycle, TextInput } from './components';
import { store, useStore } from './store';
import { settings, t, keyName, KEY_LABELS, DEFAULT_KEYS, LANGUAGES, graphicsModeOf, type Settings, type QualityPreset } from '../game/core/Settings';
import { audio } from '../game/audio/Audio';
import { loadResourcePack, clearResourcePack } from '../game/core/ResourcePacks';
import { currentGame, loadWorld } from './session';
import { SaveManager, type WorldSummary } from '../game/save/SaveManager';
import { loadSkinFile, getSkinCanvas, prepareSkinCanvas, activeSkinCanvas, activeSkinKey } from '../game/core/SkinTexture';
import { FigureView } from './PlayerPreview';
import { PresetFigure } from './SkinFigure';
import { SKIN_PRESETS, presetById, type SkinPreset } from '../game/core/Skins';
import { DIMENSIONS } from '../game/world/Dimensions';
import { GAME_NAME } from './Menus';
import type { Difficulty } from '../game/core/types';

const pct = (v: number) => Math.round(v * 100) + '%';
const wholePct = (v: number) => Math.round(v) + '%';
type Page = 'main' | 'video' | 'shaders' | 'audio' | 'controls' | 'mouse' | 'language' | 'chat' | 'multiplayer' | 'gameplay' | 'storage' | 'credits' | 'accessibility' | 'interface' | 'skins' | 'packs';
const DIFFS: Difficulty[] = ['peaceful', 'easy', 'normal', 'hard'];

/**
 * Options screen laid out like the classic one: a hub page with FOV / Difficulty on top and a
 * two-column grid of 15 category buttons. Mouse settings have their own page; keyboard bindings
 * and touch controls share Controls. Every control writes a real setting that Game.ts applies live —
 * there are no decorative buttons.
 */
export function SettingsScreen() {
  const [, force] = useState(0);
  const [page, setPage] = useState<Page>('main');
  const [packMsg, setPackMsg] = useState('');
  const [binding, setBinding] = useState<string | null>(null);
  const [fs, setFs] = useState(isFullscreen());
  const [skinMsg, setSkinMsg] = useState('');
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [storageMsg, setStorageMsg] = useState('');
  const skinInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const sync = (v: boolean) => { setFs(v); settings.set('fullscreen', v); };
    sync(isFullscreen());
    return onFullscreenChange(sync);
  }, []);
  const prev = useStore((s) => s.prevScreen);
  const inGame = prev === 'game';
  const game = currentGame();
  const s = settings.value;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    settings.set(k, v);
    force((n) => n + 1);
    if (game) game.applySettings();
    if (k.endsWith('Volume')) audio.applyVolumes();
  };
  const onSkinFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const r = await loadSkinFile(f);
    if (r.ok) {
      set('skinUrl', r.skin.url);
      set('skinSlim', r.skin.slim);
      set('skinPreset', 'custom');
      setSkinMsg('');
    } else {
      setSkinMsg(r.error);
    }
  };
  const removeSkin = () => { const p = presetById('steve'); set('skinUrl', ''); set('skinSlim', false); set('skinPreset', 'steve'); set('skin', { skin: p.skin, hair: p.hair, shirt: p.shirt, pants: p.pants }); setSkinMsg(''); };
  const pickPreset = (p: SkinPreset) => { set('skinUrl', ''); set('skinSlim', !!p.slim); set('skinPreset', p.id); set('skin', { skin: p.skin, hair: p.hair, shirt: p.shirt, pants: p.pants }); };

  useEffect(() => {
    if (!binding) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Escape') { setBinding(null); return; }
      settings.setKey(binding, e.code);
      setBinding(null); force((n) => n + 1);
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 0) return;
      e.preventDefault();
      settings.setKey(binding, 'Mouse' + e.button);
      setBinding(null); force((n) => n + 1);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onMouse, true); };
  }, [binding]);

  // Storage page data: the world list plus the browser's own storage estimate.
  useEffect(() => {
    if (page !== 'storage') return;
    let dead = false;
    SaveManager.list().then((l) => { if (!dead) setWorlds(l); }).catch(() => { if (!dead) setWorlds([]); });
    const nav = navigator as Navigator & { storage?: { estimate?: () => Promise<{ usage?: number; quota?: number }> } };
    nav.storage?.estimate?.().then((u) => { if (!dead && u.usage !== undefined) setUsage({ usage: u.usage, quota: u.quota ?? 0 }); }).catch(() => { /* estimate unsupported */ });
    return () => { dead = true; };
  }, [page]);

  const back = () => {
    game?.applySettings();
    if (inGame) store.set({ screen: 'game', prevScreen: 'menu' });
    else store.goto('menu');
  };
  const done = () => { if (page === 'main') back(); else setPage('main'); };

  // Escape closes the current page (and, in-game, the whole screen) instead of reaching the game's pause handling.
  useEffect(() => {
    if (binding) return;
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const conflicts = new Set<string>();
  { const seen = new Map<string, string>(); for (const [a, c] of Object.entries(s.keys)) { if (seen.has(c)) { conflicts.add(a); conflicts.add(seen.get(c)!); } seen.set(c, a); } }

  const difficulty = game?.options.difficulty ?? 'normal';
  const canChangeDifficulty = !!game && !game.transport.connected && game.options.mode !== 'hardcore';
  const cycleDifficulty = () => { if (!game || !canChangeDifficulty) return; const next = DIFFS[(DIFFS.indexOf(difficulty) + 1) % DIFFS.length]; game.setDifficulty(next); force((n) => n + 1); };
  const TITLES: Record<Page, string> = {
    main: t('options').replace('...', ''), video: 'Video Settings', audio: t('music_sounds').replace('...', ''),
    controls: 'Controls', mouse: 'Mouse Settings',
    language: t('language'), chat: 'Chat Settings', multiplayer: 'Multiplayer Settings', gameplay: 'Gameplay Settings',
    storage: 'Storage', credits: t('credits'), shaders: 'Shader Pack', interface: 'Interface & Hand',
    skins: 'Skin Customization', packs: 'Resource Packs', accessibility: t('accessibility_btn').replace('...', ''),
  };
  const title = TITLES[page];
  const fmtBytes = (n: number) => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' KB' : n + ' B';

  return (
    <div className={'menu-screen ' + (inGame ? 'menu-dim' : 'dirt-bg')}>
      <div className="menu-header">{title}</div>
      <div className="menu-center settings-scroll">
        {page === 'main' && (
          <>
            <div className="settings-top">
              <Slider label={t('fov')} value={s.fov} min={30} max={110} onChange={(v) => set('fov', v)} format={(v) => v === 70 ? 'Normal' : v === 110 ? 'Quake Pro' : String(v)} />
              <Btn disabled={!canChangeDifficulty} onClick={cycleDifficulty}>
                {t('difficulty_label')}: {t(difficulty)}
              </Btn>
            </div>
            <div className="settings-divider" />
            <div className="settings-grid">
              <Btn onClick={() => setPage('accessibility')}>{t('accessibility_btn')}</Btn>
              <Btn onClick={() => setPage('video')}>{t('video')}</Btn>
              <Btn onClick={() => setPage('audio')}>{t('music_sounds')}</Btn>
              <Btn onClick={() => setPage('controls')}>{t('controls_btn')}</Btn>
              <Btn onClick={() => setPage('mouse')}>Mouse Settings...</Btn>
              <Btn onClick={() => setPage('language')}>{t('language_btn')}</Btn>
              <Btn onClick={() => setPage('chat')}>Chat Settings...</Btn>
              <Btn onClick={() => setPage('multiplayer')}>Multiplayer Settings...</Btn>
              <Btn onClick={() => setPage('shaders')}>Shader Pack... {s.shaders ? '(On)' : '(Off)'}</Btn>
              <Btn onClick={() => setPage('interface')}>Interface & Hand...</Btn>
              <Btn onClick={() => setPage('skins')}>Skin Customization...{s.skinUrl ? ' (File)' : ''}</Btn>
              <Btn onClick={() => setPage('packs')}>Resource Packs...{s.resourcePack ? ' (On)' : ''}</Btn>
              <Btn onClick={() => setPage('gameplay')}>Gameplay Settings...</Btn>
              <Btn onClick={() => setPage('storage')}>Storage...</Btn>
              <Btn onClick={() => setPage('credits')}>{t('credits')}...</Btn>
              <Btn danger onClick={() => { settings.reset(); force((n) => n + 1); game?.applySettings(); audio.applyVolumes(); }}>{t('reset')}</Btn>
            </div>
          </>
        )}
        {page === 'video' && (
          <>
          <div className="settings-grid">
            <Cycle label="Graphics" value={s.quality} options={['performance', 'low', 'medium', 'high', 'ultra', 'custom'] as const} labels={{ performance: 'Performance (120 FPS)', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', custom: 'Custom' }}
              onChange={(v: QualityPreset) => { settings.applyPreset(v); force((n) => n + 1); game?.applySettings(); }} />
            <Cycle label="Graphics Mode" value={graphicsModeOf(s)} options={['fast', 'fancy', 'fabulous', 'custom'] as const} labels={{ fast: 'Fast', fancy: 'Fancy', fabulous: 'Fabulous', custom: 'Custom' }}
              onChange={(v) => { if (v !== 'custom') { settings.applyGraphicsMode(v); force((n) => n + 1); game?.applySettings(); } }} />
            <Toggle label="Auto Performance (Dynamic FPS)" value={s.autoPerformance} onChange={(v) => set('autoPerformance', v)} on={t('on')} off={t('off')} />
            {fullscreenSupported() && <Toggle label="Fullscreen" value={fs} onChange={() => { void toggleFullscreen(); }} on={t('on')} off={t('off')} />}
            <Toggle label="VSync" value={s.vsync} onChange={(v) => set('vsync', v)} on={t('on')} off={t('off')} />
            <Cycle label="Resolution" value={s.resolutionMode} options={['auto', 'native', '720p', '1080p', '1440p', '4k'] as const} labels={{ auto: 'Auto (Render Scale)', native: 'Native', '720p': '1280 x 720', '1080p': '1920 x 1080', '1440p': '2560 x 1440', '4k': '3840 x 2160' }} onChange={(v) => set('resolutionMode', v)} />
            <Slider label="Render Distance" value={s.renderDistance} min={2} max={32} onChange={(v) => set('renderDistance', v)} format={(v) => v + ' chunks'} />
            <Slider label="Simulation Distance" value={s.simulationDistance} min={4} max={12} onChange={(v) => set('simulationDistance', v)} format={(v) => v + ' chunks'} />
            <Slider label="Max Framerate" value={s.maxFps} min={0} max={240} step={10} onChange={(v) => set('maxFps', v)} format={(v) => v === 0 || v >= 240 ? 'Unlimited' : v + ' fps'} />
            <Slider label="Render Scale (Auto)" value={s.renderScale} min={0.5} max={2} step={0.25} onChange={(v) => set('renderScale', v)} format={(v) => v === 1 ? '1.00x native' : v.toFixed(2) + 'x'} />
            <Cycle label="GUI Scale" value={s.guiScaleMode} options={['auto', '1', '2', '3', '4'] as const} labels={{ auto: 'Auto', '1': '1x', '2': '2x', '3': '3x', '4': '4x' }} onChange={(v) => set('guiScaleMode', v)} />
            <Slider label="Brightness" value={s.brightness} min={0} max={1} step={0.05} onChange={(v) => set('brightness', v)} format={(v) => v <= 0 ? 'Moody' : v >= 1 ? 'Bright' : pct(v)} />
            <Toggle label="Dynamic Lighting" value={s.dynamicLighting} onChange={(v) => set('dynamicLighting', v)} on={t('on')} off={t('off')} />
            <Cycle label="Chunk Updates" value={String(s.chunkSpeed) as '1' | '2' | '3'} options={['1', '2', '3']} labels={{ '1': 'Slow', '2': 'Normal', '3': 'Fast' }} onChange={(v) => set('chunkSpeed', parseInt(v))} />
            <Cycle label="Particles" value={String(s.particles) as '0' | '1' | '2'} options={['2', '1', '0']} labels={{ '0': 'Minimal', '1': 'Decreased', '2': 'All' }} onChange={(v) => set('particles', parseInt(v))} />
            <Cycle label="Smooth Lighting" value={s.smoothLightingMode} options={['off', 'minimum', 'maximum'] as const} labels={{ off: 'Off', minimum: 'Minimum', maximum: 'Maximum' }} onChange={(v) => set('smoothLightingMode', v)} />
            <Slider label="Ambient Occlusion" value={s.ambientOcclusion} min={0} max={100} step={5} onChange={(v) => set('ambientOcclusion', v)} format={wholePct} />
            <Slider label="Mipmap Levels" value={s.mipmapLevels} min={0} max={4} onChange={(v) => set('mipmapLevels', v)} format={(v) => String(v)} />
            <Cycle label="Texture Resolution" value={s.textureResolution} options={['high', 'medium', 'low'] as const} labels={{ high: 'High (64px)', medium: 'Medium (32px)', low: 'Low (16px)' }} onChange={(v) => set('textureResolution', v)} />
            <Cycle label="Anisotropic Filtering" value={String(s.anisotropicFiltering) as '1' | '2' | '4' | '8' | '16'} options={['1', '2', '4', '8', '16']} labels={{ '1': '1x', '2': '2x', '4': '4x', '8': '8x', '16': '16x' }} onChange={(v) => set('anisotropicFiltering', parseInt(v))} />
            <Cycle label="Anti-Aliasing" value={s.antialias} options={['off', 'fxaa', 'msaa'] as const} labels={{ off: 'Off', fxaa: 'FXAA', msaa: 'MSAA 4x' }} onChange={(v) => set('antialias', v)} />
            <Slider label="Biome Blend" value={s.biomeBlend} min={0} max={7} onChange={(v) => set('biomeBlend', v)} format={(v) => v === 0 ? 'Off' : v + ' blocks'} />
            <Slider label="Entity Distance" value={s.entityDistancePercent} min={50} max={500} step={10} onChange={(v) => set('entityDistancePercent', v)} format={(v) => v + '%'} />
            <Toggle label="Entity Shadows" value={s.entityShadows} onChange={(v) => set('entityShadows', v)} on={t('on')} off={t('off')} />
            <Cycle label="Shadow Quality" value={s.shadowQuality} options={['off', 'low', 'high'] as const} labels={{ off: 'Off', low: 'Low', high: 'High' }} onChange={(v) => set('shadowQuality', v)} />
            <Cycle label="Clouds" value={s.cloudsMode} options={['off', 'fast', 'fancy'] as const} labels={{ off: 'Off', fast: 'Fast', fancy: 'Fancy' }} onChange={(v) => set('cloudsMode', v)} />
            <Slider label="Cloud Height" value={s.cloudHeight} min={100} max={220} step={4} onChange={(v) => set('cloudHeight', v)} format={(v) => v + ' blocks'} />
            <Toggle label="Weather" value={s.weather} onChange={(v) => set('weather', v)} on={t('on')} off={t('off')} />
            <Cycle label="Leaves" value={s.leavesMode} options={['fast', 'fancy'] as const} labels={{ fast: 'Fast', fancy: 'Fancy' }} onChange={(v) => set('leavesMode', v)} />
            <Toggle label="Fog" value={s.fog} onChange={(v) => set('fog', v)} on={t('on')} off={t('off')} />
            <Slider label="Distortion Effects" value={s.distortionEffects} min={0} max={100} step={5} onChange={(v) => set('distortionEffects', v)} format={wholePct} />
            <Slider label="FOV Effects" value={s.fovEffects} min={0} max={100} step={5} onChange={(v) => set('fovEffects', v)} format={wholePct} />
            <Toggle label="Vignette" value={s.vignette} onChange={(v) => set('vignette', v)} on={t('on')} off={t('off')} />
            <Toggle label="Water Reflections (Shader Pack)" value={s.shaderWater} onChange={(v) => set('shaderWater', v)} on={t('on')} off={t('off')} />
            <Slider label="Water Opacity" value={s.waterTransparency} min={0} max={100} step={5} onChange={(v) => set('waterTransparency', v)} format={wholePct} />
            <Cycle label="Shader Selection" value={shaderPresetOf(s)} options={['off', 'lite', 'full'] as const} labels={{ off: 'Off', lite: 'Lite', full: 'Full', custom: 'Custom' }}
              onChange={(v) => { applyShaderPreset(v, set); }} />
            <Toggle label="Shader Pack" value={s.shaders} onChange={(v) => set('shaders', v)} on={t('on')} off={t('off')} />
            <Btn onClick={() => setPage('shaders')}>Shader Pack Settings...</Btn>
            {/* The one-file build is served beside the split build, so this is a real download rather
                than a rebuild instruction. A plain anchor is deliberate: the browser's own download
                UI beats anything worth writing for a 1.6 MB file. */}
            <a className="mc-btn download-btn" href="./fable.html" download="fable.html"
               title="Download the whole game as one self-contained HTML file">
              Download as one file
            </a>
          </div>
          <div className="menu-text small settings-note">Simulation Distance controls how far away mobs keep thinking; Render Distance controls how far the world draws. Render Scale is used in Auto resolution mode; Native and fixed resolutions override it. VSync tells Auto Performance whether to target the display refresh or 60 fps; the browser still synchronizes canvas presentation. Water Reflections need the Shader Pack on — Water Opacity applies either way; lower values make water more transparent.</div>
          </>
        )}
        {page === 'shaders' && (
          <>
            <div className="menu-text small settings-note">
              The shader pack layers extra effects over the pixel-art renderer. Each effect can be switched off on its own; the master switch turns them all off at once and costs nothing when off.
            </div>
            <div className="settings-grid">
              <Toggle label="Shader Pack" value={s.shaders} onChange={(v) => set('shaders', v)} on={t('on')} off={t('off')} />
              <Cycle label="Preset" value={shaderPresetOf(s)} options={['off', 'lite', 'full'] as const} labels={{ off: 'Off', lite: 'Lite', full: 'Full', custom: 'Custom' }}
                onChange={(v) => { applyShaderPreset(v, set); }} />
              <Toggle label="Waving Leaves & Plants" value={s.shaderWaving} onChange={(v) => set('shaderWaving', v)} on={t('on')} off={t('off')} />
              <Toggle label="Water Reflections" value={s.shaderWater} onChange={(v) => set('shaderWater', v)} on={t('on')} off={t('off')} />
              <Toggle label="Directional Sunlight" value={s.shaderSunlight} onChange={(v) => set('shaderSunlight', v)} on={t('on')} off={t('off')} />
              <Toggle label="Sun Glow & Rays" value={s.shaderGodrays} onChange={(v) => set('shaderGodrays', v)} on={t('on')} off={t('off')} />
              <Toggle label="Colour Grading" value={s.shaderGrade} onChange={(v) => set('shaderGrade', v)} on={t('on')} off={t('off')} />
              <Toggle label="Bloom" value={s.shaderBloom} onChange={(v) => set('shaderBloom', v)} on={t('on')} off={t('off')} />
              <Toggle label="Shader Pack Vignette" value={s.shaderVignette} onChange={(v) => set('shaderVignette', v)} on={t('on')} off={t('off')} />
              <Toggle label="Sun Glare &amp; Ghosts" value={s.shaderSunshafts} onChange={(v) => set('shaderSunshafts', v)} on={t('on')} off={t('off')} />
              <Toggle label="Volume Haze" value={s.shaderVolumetrics} onChange={(v) => set('shaderVolumetrics', v)} on={t('on')} off={t('off')} />
              <Toggle label="Filmic Grade" value={s.shaderGrade2} onChange={(v) => set('shaderGrade2', v)} on={t('on')} off={t('off')} />
              <Toggle label="Screen-Space Reflections" value={s.screenSpaceReflections} onChange={(v) => set('screenSpaceReflections', v)} on={t('on')} off={t('off')} />
              <Slider label="Colour Temperature" value={s.shaderColorTemp} min={-1} max={1} step={0.1} onChange={(v) => set('shaderColorTemp', v)} format={(v) => Math.abs(v) < 0.05 ? 'Neutral' : v < 0 ? 'Cool ' + Math.round(-v * 100) + '%' : 'Warm ' + Math.round(v * 100) + '%'} />
              <Slider label="Bloom Strength" value={s.bloomStrength} min={0} max={100} step={5} onChange={(v) => set('bloomStrength', v)} format={wholePct} />
              <Slider label="Volumetric Fog Density" value={s.volumetricDensity} min={0} max={100} step={5} onChange={(v) => set('volumetricDensity', v)} format={wholePct} />
              <Slider label="Motion Blur" value={s.motionBlur} min={0} max={100} step={5} onChange={(v) => set('motionBlur', v)} format={wholePct} />
              <Slider label="Depth of Field" value={s.depthOfField} min={0} max={100} step={5} onChange={(v) => set('depthOfField', v)} format={wholePct} />
            </div>
          </>
        )}
        {page === 'interface' && (
          <div className="settings-grid">
            <Toggle label="Show Hand" value={s.showHand} onChange={(v) => set('showHand', v)} on={t('on')} off={t('off')} />
            <Toggle label="Arm Holds Items" value={s.heldArm} onChange={(v) => set('heldArm', v)} on={t('on')} off={t('off')} />
            <Toggle label="Main Hand" value={s.mainHand === 'left'} onChange={(v) => set('mainHand', v ? 'left' : 'right')} on="Left" off="Right" />
            <Cycle label="Crosshair" value={s.crosshairStyle} options={['cross', 'dot', 'circle'] as const} labels={{ cross: 'Cross', dot: 'Dot', circle: 'Circle' }} onChange={(v) => set('crosshairStyle', v)} />
            <Slider label="Crosshair Size" value={s.crosshairSize} min={0.5} max={2} step={0.1} onChange={(v) => set('crosshairSize', v)} format={(v) => v.toFixed(1) + 'x'} />
            <Slider label="Crosshair Opacity" value={s.crosshairOpacity} min={0.2} max={1} step={0.05} onChange={(v) => set('crosshairOpacity', v)} format={pct} />
            <Cycle label="Crosshair Color" value={s.crosshairColor} options={['#ffffff', '#ffff00', '#00ff88', '#ff4444', '#44aaff', '#000000']} labels={{ '#ffffff': 'White', '#ffff00': 'Yellow', '#00ff88': 'Green', '#ff4444': 'Red', '#44aaff': 'Blue', '#000000': 'Black' }} onChange={(v) => set('crosshairColor', v)} />
            <Slider label="HUD Opacity" value={s.hudOpacity} min={0.3} max={1} step={0.05} onChange={(v) => set('hudOpacity', v)} format={pct} />
            <Slider label="HUD Scale" value={s.hudScale} min={0.6} max={1.6} step={0.1} onChange={(v) => set('hudScale', v)} format={(v) => v.toFixed(1) + 'x'} />
            <Toggle label="Held Item Names" value={s.heldItemTooltips} onChange={(v) => set('heldItemTooltips', v)} on={t('on')} off={t('off')} />
            <Toggle label="Damage Tint" value={s.damageTint} onChange={(v) => set('damageTint', v)} on={t('on')} off={t('off')} />
            <Btn onClick={() => setPage('skins')}>Open Skin Selector...</Btn>
          </div>
        )}
        {page === 'skins' && (
          <>
            <div className="menu-text small settings-note">
              Choose a built-in skin or upload your own. Built-in skins are drawn from the same
              colours as the character figure and apply to the in-game player, the first-person
              arm, and every preview instantly. Your choice is saved automatically.
            </div>
            <div className="skin-preset-grid">
              {SKIN_PRESETS.map((sp) => {
                const on = !s.skinUrl && s.skinPreset === sp.id;
                return (
                  <button key={sp.id} type="button" className={'skin-preset-card' + (on ? ' on' : '')}
                    onClick={() => pickPreset(sp)} aria-pressed={on} title={sp.name}>
                    <PresetFigure preset={sp} height={104} />
                    <span className="skin-preset-name">{sp.name}</span>
                    {on && <span className="skin-preset-check">Equipped</span>}
                  </button>
                );
              })}
            </div>
            <div className="settings-divider" />
            <div className="skin-preview-row">
              <div className="skin-figures">
                <FigureView width={132} height={200} />
                <p className="menu-text small skin-fig-cap">Your skin, 3D</p>
              </div>
              <div className="skin-col">
                <FlatSkinPreview url={s.skinUrl} />
                <p className="menu-text small skin-fig-cap">Full skin sheet</p>
              </div>
              <div className="skin-col">
                <input ref={skinInput} type="file" accept="image/png,image/jpeg" style={{ display: 'none' }}
                  onChange={(e) => { void onSkinFile(e); }} />
                <Btn onClick={() => skinInput.current?.click()}>{s.skinUrl ? 'Replace Skin…' : 'Upload Skin…'}</Btn>
                {!!s.skinUrl && <Btn onClick={removeSkin}>Remove Skin</Btn>}
                <p className="menu-text small skin-fig-cap">{s.skinUrl ? (s.skinSlim ? 'Slim arms detected' : 'Classic (wide) arms') : 'Minecraft-style skin image (PNG/JPEG, 64×64 or 64×32)'}</p>
                {!!skinMsg && <p className="menu-text small" style={{ color: '#ff9a8a' }}>{skinMsg}</p>}
              </div>
            </div>
          </>
        )}
        {page === 'audio' && (
          <div className="settings-grid">
            <Slider label="Master Volume" value={s.masterVolume} min={0} max={1} step={0.05} onChange={(v) => set('masterVolume', v)} format={pct} />
            <Slider label="Music" value={s.musicVolume} min={0} max={1} step={0.05} onChange={(v) => set('musicVolume', v)} format={pct} />
            <Slider label="Ambient" value={s.envVolume} min={0} max={1} step={0.05} onChange={(v) => set('envVolume', v)} format={pct} />
            <Slider label="Weather" value={s.weatherVolume} min={0} max={1} step={0.05} onChange={(v) => set('weatherVolume', v)} format={pct} />
            <Slider label="Friendly & Hostile Creatures" value={s.mobVolume} min={0} max={1} step={0.05} onChange={(v) => set('mobVolume', v)} format={pct} />
            <Slider label="Blocks" value={s.blockVolume} min={0} max={1} step={0.05} onChange={(v) => set('blockVolume', v)} format={pct} />
            <Slider label="Interface" value={s.uiVolume} min={0} max={1} step={0.05} onChange={(v) => { set('uiVolume', v); audio.play('ui'); }} format={pct} />
            <Slider label="Player" value={s.playerVolume} min={0} max={1} step={0.05} onChange={(v) => set('playerVolume', v)} format={pct} />
          </div>
        )}
        {page === 'mouse' && (
          <>
            <div className="settings-grid">
              <Slider label="Mouse Sensitivity" value={s.sensitivity} min={0.05} max={1} step={0.05} onChange={(v) => set('sensitivity', v)} format={pct} />
              <Toggle label="Invert Mouse Y" value={s.invertMouse} onChange={(v) => set('invertMouse', v)} on={t('on')} off={t('off')} />
              <Toggle label="Invert Scroll Wheel" value={s.invertWheel} onChange={(v) => set('invertWheel', v)} on={t('on')} off={t('off')} />
            </div>
            <div className="menu-text small settings-note">Mouse sensitivity applies to pointer-lock look; touch look has its own multiplier under Controls. The wheel option reverses hotbar selection order.</div>
          </>
        )}
        {page === 'controls' && (
          <>
            <div className="settings-section">Keyboard</div>
            <div className="settings-grid">
              <Toggle label="Sprint" value={s.toggleSprint} onChange={(v) => set('toggleSprint', v)} on="Toggle" off="Hold" />
              <Toggle label="Sneak" value={s.sneakToggle} onChange={(v) => set('sneakToggle', v)} on="Toggle" off="Hold" />
              <Toggle label="Auto Jump" value={s.autoJump} onChange={(v) => set('autoJump', v)} on={t('on')} off={t('off')} />
              <Toggle label="Camera Shake" value={s.cameraShake} onChange={(v) => set('cameraShake', v)} on={t('on')} off={t('off')} />
            </div>
            <div className="menu-text small settings-note">Sprint uses Left Ctrl (or double-tap W); sneak uses Left Shift. Toggle mode switches either action from hold to tap-to-toggle.</div>
            <div className="settings-section">Key Binds</div>
            <div className="settings-keys">
              {Object.keys(DEFAULT_KEYS).map((action) => (
                <div key={action} className={'key-row' + (conflicts.has(action) ? ' key-conflict' : '')}>
                  <span className="key-label">{KEY_LABELS[action] ?? action}</span>
                  <Btn small className={binding === action ? 'mc-btn-active' : undefined} onClick={() => setBinding(binding === action ? null : action)}>{binding === action ? '> ??? <' : keyName(s.keys[action])}</Btn>
                  <Btn small onClick={() => { settings.setKey(action, DEFAULT_KEYS[action]); force((n) => n + 1); }} disabled={s.keys[action] === DEFAULT_KEYS[action]}>Reset</Btn>
                </div>
              ))}
              {binding && <div className="menu-text small">Press a key or mouse button for "{KEY_LABELS[binding]}" (Esc to cancel)</div>}
              <div className="key-row">
                <span className="key-label">All bindings</span>
                <Btn small onClick={() => { settings.set('keys', { ...DEFAULT_KEYS }); force((n) => n + 1); }}>Reset All Keys</Btn>
              </div>
            </div>
            <div className="settings-section">Touch Controls</div>
            <div className="settings-grid">
              <Toggle label="Touch Controls" value={s.touchEnabled} onChange={(v) => set('touchEnabled', v)} on={t('on')} off={t('off')} />
              <Toggle label="Joystick Sprint at Full Push" value={s.touchSprint} onChange={(v) => set('touchSprint', v)} on={t('on')} off={t('off')} />
              <Slider label="Look Sensitivity" value={s.touchLookSensitivity} min={0.5} max={3} step={0.1} onChange={(v) => set('touchLookSensitivity', v)} format={(v) => v.toFixed(1) + 'x'} />
              <Slider label="Joystick Sensitivity" value={s.touchMoveScale} min={0.5} max={2} step={0.1} onChange={(v) => set('touchMoveScale', v)} format={(v) => v.toFixed(1) + 'x'} />
              <Slider label="Button Size" value={s.touchButtonScale} min={0.8} max={1.5} step={0.1} onChange={(v) => set('touchButtonScale', v)} format={(v) => v.toFixed(1) + 'x'} />
              <Slider label="Hold to Mine Time" value={s.touchHoldMs} min={100} max={400} step={25} onChange={(v) => set('touchHoldMs', v)} format={(v) => v + ' ms'} />
            </div>
            <div className="menu-text small settings-note">On touchscreens: move with the left joystick, drag on the right side to look, tap to use and press-and-hold to mine. Turn Touch Controls off to hide the overlays.</div>
          </>
        )}
        {page === 'gameplay' && (
          <div className="settings-grid">
            <Cycle label="Day Cycle Speed" value={String(s.timeSpeed) as '0.5' | '1' | '2' | '4'} options={['1', '0.5', '2', '4']} labels={{ '0.5': 'Half', '1': 'Normal', '2': 'Double', '4': 'Quadruple' }} onChange={(v) => set('timeSpeed', parseFloat(v))} />
            <Cycle label="Autosave" value={String(s.autosaveSeconds) as '0' | '30' | '60' | '90' | '180' | '300'} options={['90', '0', '30', '60', '180', '300']} labels={{ '0': 'Off', '30': '30 sec', '60': '1 min', '90': '1.5 min', '180': '3 min', '300': '5 min' }} onChange={(v) => set('autosaveSeconds', parseInt(v))} />
            <Toggle label="Auto Jump" value={s.autoJump} onChange={(v) => set('autoJump', v)} on={t('on')} off={t('off')} />
            <Toggle label="Show Coordinates" value={s.showCoordinates} onChange={(v) => set('showCoordinates', v)} on={t('on')} off={t('off')} />
            <Btn disabled={!canChangeDifficulty} onClick={cycleDifficulty}>{t('difficulty_label')}: {t(difficulty)}</Btn>
          </div>
        )}
        {page === 'chat' && (
          <>
            <div className="settings-grid">
              <Toggle label="Chat" value={s.chatEnabled} onChange={(v) => set('chatEnabled', v)} on={t('on')} off={t('off')} />
              <Toggle label="Chat Colors" value={s.chatColors} onChange={(v) => set('chatColors', v)} on={t('on')} off={t('off')} />
              <Toggle label="Timestamps" value={s.chatTimestamps} onChange={(v) => set('chatTimestamps', v)} on={t('on')} off={t('off')} />
              <Slider label="Opacity" value={s.chatOpacity} min={10} max={100} step={5} onChange={(v) => set('chatOpacity', v)} format={wholePct} />
              <Slider label="Scale" value={s.chatScale} min={0.6} max={1.6} step={0.1} onChange={(v) => set('chatScale', v)} format={(v) => v.toFixed(1) + 'x'} />
              <Slider label="Width" value={s.chatWidth} min={30} max={90} onChange={(v) => set('chatWidth', v)} format={(v) => v + '%'} />
            </div>
            <div className="menu-text small settings-note">Colour codes in chat come from multiplayer servers (§0–§f). Turning Chat Colors off strips them back to plain text.</div>
          </>
        )}
        {page === 'multiplayer' && (
          <>
            <div className="settings-grid">
              <Toggle label="Multiplayer" value={s.multiplayerEnabled} onChange={(v) => set('multiplayerEnabled', v)} on={t('on')} off={t('off')} />
              <TextInput label="Player Name" value={s.playerName} maxLength={16} onChange={(v) => set('playerName', v)} />
              <TextInput label="Last Server" value={s.lastServer} placeholder="play.example.net:25565" onChange={(v) => { set('lastServer', v); try { localStorage.setItem('fable.lastServer', v); } catch { /* same guard as elsewhere */ } }} />
            </div>
            <div className="menu-text small settings-note">Your player name is how servers greet you. Turning Multiplayer off blocks joining servers (singleplayer worlds are unaffected). The last server address is remembered for the join screen.</div>
          </>
        )}
        {page === 'packs' && (
          <>
            <div className="menu-text small settings-note">
              Load a <b>Minecraft resource pack</b> (.zip or .mcpack — e.g. Faithful) and its textures replace FABLE's built-in art everywhere: blocks in the world, items in the hotbar, inventory and your hand, and mob skins on the creatures around you. Mob-only packs (such as Fresh Animations) work too — they recolour FABLE's creatures. The pack is saved in your browser and re-applies on reload.
            </div>
            <div className="settings-grid">
              <label className="mc-btn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <input type="file" accept=".zip,.mcpack,application/zip" style={{ display: 'none' }} onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setPackMsg('Loading ' + f.name + '...');
                  try {
                    const r = await loadResourcePack(f);
                    const parts = [];
                    if (r.tiles) parts.push(r.tiles + ' block textures');
                    if (r.items) parts.push(r.items + ' item textures');
                    if (r.mobs) parts.push(r.mobs + ' mob skins');
                    setPackMsg(r.name + ': ' + parts.join(', '));
                    force((n) => n + 1);
                  } catch (err) {
                    setPackMsg('Failed: ' + (err instanceof Error ? err.message : 'unreadable file'));
                  }
                  audio.play('ui');
                }} />
                {s.resourcePack ? 'Replace Pack...' : 'Load Pack (.zip / .mcpack)...'}
              </label>
              <Btn disabled={!s.resourcePack} onClick={async () => { await clearResourcePack(); setPackMsg('Pack removed — built-in art restored.'); force((n) => n + 1); }}>Clear Pack</Btn>
            </div>
            <div className={'menu-text small' + (packMsg ? '' : ' muted')}>{packMsg || (s.resourcePack ? 'Loaded: ' + s.resourcePack : 'No pack loaded.')}</div>
          </>
        )}
        {page === 'language' && (
          <div className="lang-list">
            {Object.entries(LANGUAGES).map(([code, l]) => (
              <Btn key={code} className={code === s.language ? 'mc-btn-active' : undefined} onClick={() => { settings.set('language', code); force((n) => n + 1); }}>{l.name}</Btn>
            ))}
          </div>
        )}
        {page === 'storage' && (
          <>
            <div className="menu-text small settings-note">
              Worlds are saved in this browser's IndexedDB.
              {usage ? ` Storage used so far: ${fmtBytes(usage.usage)}${usage.quota ? ` of ${fmtBytes(usage.quota)} available` : ''}.` : ''}
              {' '}Export a world to keep a backup file you can re-import from the world list.
            </div>
            {worlds === null && <div className="menu-text small muted">Reading saved worlds...</div>}
            {worlds !== null && worlds.length === 0 && <div className="menu-text small muted">No worlds yet. Create one from Singleplayer.</div>}
            {worlds !== null && worlds.map((w) => (
              <div key={w.id} className="storage-row">
                <div className="storage-meta">
                  <div className="storage-name">{w.name}</div>
                  <div className="menu-text small muted">{w.mode} · {t(w.difficulty)} · Day {w.day} · {w.size} edited chunks · played {new Date(w.lastPlayed).toLocaleDateString()}</div>
                </div>
                {confirmDelete === w.id ? (
                  <>
                    <Btn small danger onClick={async () => { await SaveManager.delete(w.id); setConfirmDelete(null); setStorageMsg(`Deleted "${w.name}".`); SaveManager.list().then(setWorlds).catch(() => setWorlds([])); }}>Confirm Delete</Btn>
                    <Btn small onClick={() => setConfirmDelete(null)}>Keep</Btn>
                  </>
                ) : (
                  <>
                    <Btn small onClick={() => { void loadWorld(w.id).catch((e) => setStorageMsg(e instanceof Error ? e.message : 'Could not load that world.')); }}>Play</Btn>
                    <Btn small onClick={async () => {
                      const json = await SaveManager.exportWorld(w.id);
                      if (!json) { setStorageMsg('Export failed for that world.'); return; }
                      const blob = new Blob([json], { type: 'application/json' });
                      const a = document.createElement('a');
                      a.href = URL.createObjectURL(blob);
                      a.download = 'fable-' + w.name.replace(/[^\w-]+/g, '-').toLowerCase() + '.json';
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
                      setStorageMsg(`Exported "${w.name}" — keep the file somewhere safe.`);
                    }}>Export</Btn>
                    <Btn small danger onClick={() => { setConfirmDelete(w.id); setStorageMsg(''); }}>Delete</Btn>
                  </>
                )}
              </div>
            ))}
            {storageMsg && <div className="menu-text small">{storageMsg}</div>}
            {worlds !== null && worlds.length > 0 && <div className="menu-text small muted">{worlds.length} saved {worlds.length === 1 ? 'world' : 'worlds'} on this device.</div>}
          </>
        )}
        {page === 'credits' && (
          <div className="credits-scroll">
            <h2>{GAME_NAME}</h2>
            <p>A voxel sandbox that runs entirely in your browser.</p>
            <p className="muted">An original open-source voxel game. Every texture, sound, font and model is generated or drawn for this project.</p>
            <h3>Engine</h3>
            <p>TypeScript · three.js · React · Vite</p>
            <p>Procedural textures, sounds, terrain, structures and items — no external assets.</p>
            <h3>World</h3>
            <p>Simplex-noise continents, rivers, 20 biomes, caves, ores, villages, temples, towers, shipwrecks and dungeons.</p>
            <p>{DIMENSIONS.overworld.name} above, {DIMENSIONS.void.name} beyond the portal. Beware the Wyrm.</p>
            <h3>Controls</h3>
            <p>WASD move · Space jump · Ctrl sprint (or double-tap W) · Shift sneak · E inventory · Q drop · T chat · F3 debug · Esc pause</p>
            <p>Double-tap Space to fly in Creative.</p>
            <h3>Typeface</h3>
            <p>Fable Pixel, an original 8-px pixel font made for this game (SIL Open Font License 1.1).</p>
            <h3>Thanks for playing!</h3>
          </div>
        )}
        {page === 'accessibility' && (
          <div className="settings-grid">
            <Toggle label="Motion Effects" value={s.motionEffects} onChange={(v) => set('motionEffects', v)} on={t('on')} off={t('off')} />
            <Toggle label="Camera Shake" value={s.cameraShake} onChange={(v) => set('cameraShake', v)} on={t('on')} off={t('off')} />
            <Toggle label="View Bobbing" value={s.viewBobbing} onChange={(v) => set('viewBobbing', v)} on={t('on')} off={t('off')} />
            <Toggle label="Reduced Flashing" value={s.reducedFlashing} onChange={(v) => set('reducedFlashing', v)} on={t('on')} off={t('off')} />
            <Toggle label="Block Outline" value={s.highContrastOutline} onChange={(v) => set('highContrastOutline', v)} on="White" off="Black" />
            <Slider label="Text Size" value={s.textScale} min={0.8} max={1.5} step={0.1} onChange={(v) => set('textScale', v)} format={(v) => v.toFixed(1) + 'x'} />
          </div>
        )}
      </div>
      <div className="menu-bottom">
        <div className="menu-row"><Btn onClick={done}>{t('done')}</Btn></div>
      </div>
    </div>
  );
}

type ShaderPreset = 'off' | 'lite' | 'full' | 'custom';
const SHADER_KEYS = ['shaderWaving', 'shaderWater', 'shaderGrade', 'shaderSunlight', 'shaderGodrays', 'shaderBloom', 'shaderVignette', 'shaderSunshafts', 'shaderVolumetrics', 'shaderGrade2'] as const;
const LITE: Record<(typeof SHADER_KEYS)[number], boolean> = { shaderWaving: true, shaderWater: true, shaderGrade: false, shaderSunlight: true, shaderGodrays: false, shaderBloom: false, shaderVignette: false, shaderSunshafts: false, shaderVolumetrics: false, shaderGrade2: false };

function shaderPresetOf(s: Settings): ShaderPreset {
  if (!s.shaders) return 'off';
  if (SHADER_KEYS.every((k) => s[k])) return 'full';
  if (SHADER_KEYS.every((k) => s[k] === LITE[k])) return 'lite';
  return 'custom';
}

function applyShaderPreset(p: ShaderPreset, set: <K extends keyof Settings>(k: K, v: Settings[K]) => void): void {
  if (p === 'off') { set('shaders', false); return; }
  set('shaders', true);
  if (p === 'full') for (const k of SHADER_KEYS) set(k, true);
  else if (p === 'lite') for (const k of SHADER_KEYS) set(k, LITE[k]);
}

/** The player's full 64x64 skin sheet, painted pixel-exact on a checkerboard so transparency shows.
 * Shows the uploaded file, or the built-in preset's own sheet when one is equipped. */
function FlatSkinPreview({ url }: { url: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let dead = false;
    void prepareSkinCanvas(url).then(() => {
      if (dead) return;
      // Render at the panel's real device resolution (128 CSS px x dpr) and scale once with
      // smoothing off, so the 64x64 sheet is pixel-exact at 1080p rather than compositor-stretched.
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const px = Math.round(128 * dpr);
      cv.width = px; cv.height = px;
      const g = cv.getContext('2d');
      if (!g) return;
      const block = px / 8; // 8 CSS px of checkerboard
      for (let y = 0; y < px; y += block) for (let x = 0; x < px; x += block) {
        g.fillStyle = ((x / block + y / block) % 2 === 0) ? '#c8cede' : '#8d97ab';
        g.fillRect(x, y, block, block);
      }
      const baked = url ? getSkinCanvas(url) : activeSkinCanvas();
      if (baked) {
        g.imageSmoothingEnabled = false;
        g.drawImage(baked, 0, 0, px, px);
      }
    });
    return () => { dead = true; };
  }, [url, activeSkinKey()]);
  return <canvas ref={ref} width={128} height={128} className="skin-flat" aria-label="full skin sheet preview" />;
}
