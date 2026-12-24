import { settings } from '../core/Settings';
import {
  SOUND_RANGE, UNDERWATER_CUTOFF, UNDERWATER_GAIN, VoiceLimiter,
  caveMoodStep, linearAttenuation, occlusion, soundRangeFor, vanillaPitch,
} from './Soundscape';

type Bus = 'music' | 'env' | 'weather' | 'mobs' | 'blocks' | 'ui' | 'player' | 'friendly' | 'hostile' | 'steps' | 'water' | 'cave' | 'wind';
/** The buses that carry the world (everything but the interface and the music). */
const WORLD_BUSES: Bus[] = ['env', 'weather', 'mobs', 'blocks', 'friendly', 'hostile', 'steps', 'water', 'cave', 'wind'];
/** Sound kinds that belong to the player's own actions (routed to the 'player' mixer bus). */
const PLAYER_CUES = new Set(['hurt', 'death', 'eat', 'levelup', 'orb', 'pickup', 'drop', 'select', 'inv', 'jump', 'land', 'swing', 'splash', 'swim', 'shield', 'bow']);

interface PlayOpts { pos?: [number, number, number]; volume?: number; pitch?: number; bus?: Bus; name?: string; range?: number; occlude?: boolean }

export const JUKEBOX_TRACKS = ['FABLE', 'FABLE (1)', 'FABLE (2)', 'Driftwood Valleys', 'Driftwood Valleys (1)'] as const;
export const JUKEBOX_PLAYLISTS = [
  { name: 'Full Cycle', tracks: [...JUKEBOX_TRACKS] },
  { name: 'FABLE Themes', tracks: ['FABLE', 'FABLE (1)', 'FABLE (2)'] },
  { name: 'Driftwood', tracks: ['Driftwood Valleys', 'Driftwood Valleys (1)'] },
  // Cold-biome ambience playlist: curated only from FABLE's shipped original soundtrack.
  { name: 'Flurry', tracks: ['FABLE (2)', 'Driftwood Valleys', 'Driftwood Valleys (1)'] },
] as const;

export function jukeboxAttenuation(distance: number): number {
  return Math.max(0, Math.min(1, 1 - Math.max(0, distance) / 32));
}

function soundCaption(name: string): string {
  const [kind, ...parts] = name.split('.');
  const detail = parts.join(' ').replace(/_/g, ' ').trim();
  const title = (value: string) => value ? value.replace(/\b\w/g, (c) => c.toUpperCase()) : '';
  if (kind === 'step') return detail ? `Footsteps on ${detail}` : 'Footsteps';
  if (kind === 'mob') return detail ? `${title(detail)} nearby` : 'Creature nearby';
  if (kind === 'env') return detail ? title(detail) : 'Ambient sound';
  const labels: Record<string, string> = { thunder: 'Thunder', explosion: 'Explosion', hit: 'Impact', arrowhit: 'Arrow impact', splash: 'Splash', swim: 'Swimming', door: 'Door', chest: 'Chest', portal: 'Portal', lava: 'Lava bubbling' };
  return labels[kind] ?? title(detail || kind);
}

// Measured mining-hit envelope durations; placement scales these tails down.
export const DIG_SOUND_SECONDS: Readonly<Record<string, number>> = {
  grass: 0.5, plant: 0.5, stone: 0.49, wood: 0.49, sand: 0.31, snow: 0.31,
  gravel: 0.49, glass: 0.2, cloth: 0.2, liquid: 0.25, metal: 0.25, leaves: 0.2,
};

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<Bus, GainNode>;
  private noiseBuf!: AudioBuffer;
  private reverb!: ConvolverNode;
  private rainGain: GainNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private waterLfo: OscillatorNode | null = null;
  private musicTimer = 0;
  private musicPlaying = false;
  private generatedGain: GainNode | null = null;
  jukeboxPlaying = false;
  private musicEndsAt = 0;
  private nextMusic = 420 + Math.random() * 480; // legacy initial interval; applyVolumes remaps it to Music Frequency
  private appliedMusicFrequency = -1;
  onCaption?: (text: string) => void;
  // File-backed soundtrack: the deployed game ships music/*.mp3 next to index.html.
  // Tracks play back-to-back (with a gap, like Minecraft) and the generative pieces
  // in playMusicPiece() remain as the fallback whenever files are unavailable.
  private static TRACKS = [...JUKEBOX_TRACKS];
  private static FILE_VOLUME = 0.5; // mastered tracks are louder than the generative pads
  private fileEl: HTMLAudioElement | null = null;
  private fileReady = false;
  private fileFailAt = 0;
  private fileDead = false; // a file attempt failed: use generative pieces for the rest of this session
  private trackI = -1;
  private playlistTracks: string[] = [];
  private jukeboxPosition: [number, number, number] | null = null;
  private jukeboxLevel = 1;
  private caveTimer = 10;
  private windPhase = 0;
  private duckLevel = 1;
  /** Refuses a fourth identical sound inside one frame, and caps the total in the air (see VoiceLimiter). */
  private limiter = new VoiceLimiter({ perName: 3, window: 0.05, maxVoices: 28 });
  /** Seconds: the engine's own clock, advanced by update(), used by the voice limiter. */
  private clock = 0;
  /** Cave-sound mood, 0..1 -- see caveMoodStep (this is how Minecraft times its cavern noise). */
  private moodLevel = 0;
  /** Last values written to the ambience AudioParams, so update() only touches them when they really change. */
  private appliedWind = -1;
  private appliedWindFreq = -1;
  private appliedRain = -1;
  private appliedWater = -1;
  private appliedUnderwater: boolean | null = null;
  /** Low-pass on the world buses while the eye is under water (vanilla muffles the world, not just its level). */
  private worldFilter: BiquadFilterNode | null = null;
  private worldFilterGain: GainNode | null = null;
  /** How much of a world sound is sent to the cave reverb, 0..1 (0 on the surface, more underground). */
  private caveSend: GainNode | null = null;
  private appliedCaveSend = -1;
  /** Set by the game: how many solid blocks lie between the listener and a world position (0 = clear). */
  occlusionAt: ((x: number, y: number, z: number) => number) | null = null;
  /** True when the listener's eye is in water (set every frame by update()). */
  private underwaterNow = false;
  /** The nodes built for the sound currently being started (see out()). */
  private chain: { dest: AudioNode; nodes: AudioNode[]; live: number } | null = null;

  /** Duck world-action buses underwater; UI and music are unaffected. */
  private duck(level: number): void {
    if (level === this.duckLevel || !this.ctx) return;
    this.duckLevel = level;
    const s = settings.value;
    const t = this.ctx.currentTime;
    this.buses.blocks.gain.setTargetAtTime(s.blockVolume * level, t, 0.25);
    this.buses.mobs.gain.setTargetAtTime(s.mobVolume * level, t, 0.25);
    this.buses.friendly.gain.setTargetAtTime(s.mobVolume * s.friendlyCreatureVolume * level, t, 0.25);
    this.buses.hostile.gain.setTargetAtTime(s.mobVolume * s.hostileCreatureVolume * level, t, 0.25);
    this.buses.steps.gain.setTargetAtTime(s.footstepVolume * level, t, 0.25);
    this.buses.water.gain.setTargetAtTime(s.waterVolume * s.envVolume * level, t, 0.25);
    this.buses.player.gain.setTargetAtTime(s.playerVolume * level, t, 0.25);
  }
  listenerPos: [number, number, number] = [0, 0, 0];
  mood: 'day' | 'night' | 'cave' | 'void' = 'day';
  enabled = false;

  init(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    // The world's sounds share one low-pass, so a head under water muffles all of them at once
    // (Minecraft does this; ducking the gains alone just made the game go quiet). The interface
    // and the music stay out of it, which is why this sits between the world buses and the master
    // rather than on the master itself.
    this.worldFilter = ctx.createBiquadFilter();
    this.worldFilter.type = 'lowpass';
    this.worldFilter.frequency.value = 20000;
    this.worldFilter.Q.value = 0.0001;
    this.worldFilterGain = ctx.createGain();
    this.worldFilterGain.gain.value = 1;
    this.worldFilter.connect(this.worldFilterGain);
    this.worldFilterGain.connect(this.master);
    this.buses = {
      music: ctx.createGain(), env: ctx.createGain(), weather: ctx.createGain(), mobs: ctx.createGain(), blocks: ctx.createGain(), ui: ctx.createGain(), player: ctx.createGain(),
      friendly: ctx.createGain(), hostile: ctx.createGain(), steps: ctx.createGain(), water: ctx.createGain(), cave: ctx.createGain(), wind: ctx.createGain(),
    };
    for (const [name, b] of Object.entries(this.buses)) {
      if (WORLD_BUSES.includes(name as Bus)) b.connect(this.worldFilter);
      else b.connect(this.master);
    }
    // noise buffer
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // reverb impulse
    const len = ctx.sampleRate * 2.5;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    const rg = ctx.createGain(); rg.gain.value = 0.35;
    this.reverb.connect(rg); rg.connect(this.buses.music);
    // The same impulse answers the world when the player is underground: a second send whose
    // gain is 0 on the surface and comes up in a cave, so a placed block or a footstep down a
    // mineshaft has a short stone tail. (Vanilla gained reverb in 1.19; before that caves were
    // dry. It is kept low -- 0 on the surface, at most 0.22 underground -- so the overworld is
    // untouched and only the places that ought to echo do.)
    this.caveSend = ctx.createGain();
    this.caveSend.gain.value = 0;
    for (const name of WORLD_BUSES) this.buses[name].connect(this.caveSend);
    this.caveSend.connect(this.reverb);
    this.applyVolumes();
    this.enabled = true;
    if (settings.value.audioDeviceId) void this.setOutputDevice(settings.value.audioDeviceId).catch(() => { /* unsupported device id: keep system default */ });
  }

  get supportsOutputDeviceSelection(): boolean {
    return typeof (this.ctx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null)?.setSinkId === 'function';
  }

  async listOutputDevices(): Promise<Array<{ deviceId: string; label: string }>> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'audiooutput').map((d) => ({ deviceId: d.deviceId, label: d.label || 'Audio output' }));
    } catch { return []; }
  }

  async setOutputDevice(deviceId: string): Promise<boolean> {
    const ctx = this.ctx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!ctx?.setSinkId) return false;
    await ctx.setSinkId(deviceId || '');
    return true;
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    const s = settings.value;
    this.master.gain.value = s.masterVolume;
    this.buses.music.gain.value = s.musicVolume;
    this.buses.env.gain.value = s.envVolume;
    this.buses.weather.gain.value = s.weatherVolume * s.envVolume;
    this.buses.mobs.gain.value = s.mobVolume * this.duckLevel;
    this.buses.friendly.gain.value = s.mobVolume * s.friendlyCreatureVolume * this.duckLevel;
    this.buses.hostile.gain.value = s.mobVolume * s.hostileCreatureVolume * this.duckLevel;
    this.buses.blocks.gain.value = s.blockVolume * this.duckLevel;
    this.buses.steps.gain.value = s.footstepVolume * this.duckLevel;
    this.buses.water.gain.value = s.waterVolume * s.envVolume * this.duckLevel;
    this.buses.cave.gain.value = s.caveVolume * s.envVolume;
    this.buses.wind.gain.value = s.windVolume * s.envVolume;
    this.buses.ui.gain.value = s.uiVolume;
    this.buses.player.gain.value = s.playerVolume * this.duckLevel;
    if (this.fileEl) this.fileEl.volume = AudioEngine.FILE_VOLUME * s.musicVolume * s.masterVolume * this.jukeboxLevel;
    if (this.appliedMusicFrequency !== s.musicFrequency) {
      this.appliedMusicFrequency = s.musicFrequency;
      if (!this.jukeboxPlaying) { this.musicTimer = 0; this.nextMusic = this.musicDelay(); }
    }
  }

  private musicDelay(): number {
    const average = 60 + (100 - settings.value.musicFrequency) * 12;
    return average * (0.64 + Math.random() * 0.72);
  }

  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
    if (!this.ctx) return;
    this.listenerPos = [x, y, z];
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
      l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      (l as any).setPosition(x, y, z);
      (l as any).setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /**
   * Build the destination one play() call writes into: its own gain, plus -- for a sound with a
   * place in the world -- a panner, and a low-pass when there are blocks in the way.
   *
   * Level follows Minecraft: a straight line to silence at the sound's own range (16 blocks for
   * most things, see soundRangeFor), not the inverse roll-off to 40 blocks this used to use,
   * which is why mobs two chunks away used to be plainly audible through the terrain.
   *
   * The nodes built here are remembered on `this.chain` so they can be disconnected once the last
   * source playing into them has finished. Before this, every sound ever played left a gain node
   * wired to its bus -- and a node connected towards the destination is retained by the browser
   * -- so the audio graph grew for the whole session. In an hour of play that is tens of
   * thousands of nodes, and it is a large part of why the game got slower the longer it was left
   * running.
   */
  private out(opts: PlayOpts, bus: Bus): AudioNode | null {
    const ctx = this.ctx!;
    let level = opts.volume ?? 1;
    let cutoff = 20000;
    let positional = false;
    // How far off is it, and should it be heard at all? This is asked BEFORE anything is built, so
    // a sound that is out of earshot costs one square root and not an audio graph -- which matters
    // because the game asks for far more distant sounds every frame than it ever plays.
    const at = opts.pos && settings.value.positionalAudio ? opts.pos : null;
    if (at) {
      const dx = at[0] - this.listenerPos[0], dy = at[1] - this.listenerPos[1], dz = at[2] - this.listenerPos[2];
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const range = opts.range ?? soundRangeFor(opts.name ?? '');
      const fall = linearAttenuation(distance, range);
      if (fall <= 0) { this.chain = null; return null; } // out of earshot: the caller skips synthesis
      level *= fall;
      positional = true;
    }
    const g = ctx.createGain();
    const chain: { dest: AudioNode; nodes: AudioNode[]; live: number } = { dest: g, nodes: [g], live: 0 };
    this.chain = chain;
    if (positional) {
      // a wall in the way takes a little off the top (subtle on purpose -- see occlusion())
      if (this.occlusionAt && opts.occlude !== false) {
        const o = occlusion(this.occlusionAt(at![0], at![1], at![2]));
        level *= o.gain;
        cutoff = Math.min(cutoff, o.cutoff);
      }
      const p = ctx.createPanner();
      p.panningModel = 'equalpower';
      // Distances are already applied above exactly the way Minecraft applies them, so the
      // panner is left to do direction only: refDistance/maxDistance wide open, no roll-off.
      p.distanceModel = 'inverse'; p.refDistance = 10000; p.maxDistance = 10000; p.rolloffFactor = 0;
      if (p.positionX) { p.positionX.value = at![0]; p.positionY.value = at![1]; p.positionZ.value = at![2]; }
      else (p as any).setPosition(at![0], at![1], at![2]);
      chain.nodes.push(p);
      let tail: AudioNode = p;
      if (cutoff < 19000) {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 0.0001;
        f.connect(p); tail = f; chain.nodes.push(f);
      }
      g.connect(tail); p.connect(this.buses[opts.bus ?? bus]);
    } else g.connect(this.buses[opts.bus ?? bus]);
    // under water the world itself is muffled (the low-pass on the world buses does that), and
    // pulled down a little further than the ducking alone does
    if (this.underwaterNow && WORLD_BUSES.includes(opts.bus ?? bus)) level *= UNDERWATER_GAIN;
    g.gain.value = level;
    return g;
  }

  /**
   * Remember a source that has just been created for the sound being built, so the whole chain
   * can be torn down when the last one finishes (see out()). Also releases the voice limiter.
   */
  private trackSource(src: AudioScheduledSourceNode): void {
    const chain = this.chain;
    if (!chain) return;
    chain.live++;
    const done = () => {
      chain.live--;
      if (chain.live > 0) return;
      for (const n of chain.nodes) { try { n.disconnect(); } catch { /* already torn down */ } }
      if (this.chain === chain) this.chain = null;
      this.limiter.release();
    };
    try { src.onended = done; } catch { /* exotic node: fall back to the timer below */ }
  }

  private noise(dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number, attack = 0.005, freqEnd?: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t); src.stop(t + dur + 0.05);
    this.trackSource(src);
  }

  private tone(dest: AudioNode, t: number, dur: number, type: OscillatorType, f0: number, f1: number, gain: number, attack = 0.005): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    this.trackSource(o);
  }

  play(name: string, opts: PlayOpts = {}): void {
    if (!this.ctx || !this.enabled) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;
    // The same sound asked for many times in one frame (a wall of gravel coming down, a hail of
    // arrows) is refused after the third copy, and there is a ceiling on how many sounds are in
    // the air at once. Without this, one explosion or one efficiency-V mine could queue forty
    // copies of the same synthesised sample in a single frame: loud, clipped, and the single most
    // expensive thing this engine can ask a weak CPU to do.
    if (!this.limiter.request(name, t, opts.volume ?? 1)) return;
    const p = opts.pitch ?? 1;
    const [kind, mat] = name.split('.');
    // player action cues get their own mixer channel; weather loops (rain/wind) hang off the weather bus
    const bus: Bus = opts.bus ?? (kind === 'ui' || kind === 'click' ? 'ui' : kind === 'mob' ? 'mobs' : kind === 'env' ? 'env'
      : kind === 'step' ? 'steps' : kind === 'splash' || kind === 'swim' ? 'water'
        : PLAYER_CUES.has(kind) ? 'player' : 'blocks');
    if (settings.value.soundCaptions && this.onCaption && kind !== 'ui' && kind !== 'click' && kind !== 'inv') this.onCaption(soundCaption(name));
    const d = this.out({ ...opts, name }, bus);
    if (!d) { this.limiter.release(); return; }
    // Minecraft varies the pitch of nearly every world sound by (rand - rand) * 0.4 -- a
    // triangular spread around 1, so a run of footsteps never sounds like one sample being
    // retriggered. Interface sounds keep their exact pitch, as they do there.
    const r = kind === 'ui' || kind === 'click' || kind === 'select' || kind === 'inv' ? () => 1 : () => vanillaPitch();
    switch (kind) {
      case 'step': this.stepSound(d, t, mat, p * r()); break;
      case 'dig': this.digSound(d, t, mat, p * r(), 0.5); break;
      case 'break': this.digSound(d, t, mat, p * r() * 0.8, 1.2, 0.8); this.noise(d, t, 0.25, 'lowpass', 900 * p, 0.7, 0.5); break;
      case 'place': this.digSound(d, t, mat, p * r() * 0.9, 0.9, 0.55); break;
      case 'ui': this.tone(d, t, 0.06, 'square', 900, 700, 0.12); this.tone(d, t + 0.03, 0.05, 'square', 1200, 1000, 0.08); break;
      case 'click': this.tone(d, t, 0.05, 'sine', 2000, 1400, 0.2, 0.001); this.noise(d, t, 0.03, 'highpass', 4500, 1, 0.1, 0.001); break;
      case 'inv': this.noise(d, t, 0.05, 'bandpass', 2200, 2, 0.12, 0.002); this.tone(d, t, 0.04, 'triangle', 600, 500, 0.06); break;
      case 'jump': this.noise(d, t, 0.06, 'bandpass', 900 * p, 1, 0.1, 0.003); break;
      case 'land': this.noise(d, t, 0.14, 'lowpass', 500 * p, 0.8, 0.5, 0.002, 120); this.tone(d, t, 0.1, 'sine', 90, 50, 0.3, 0.002); break;
      case 'select': this.tone(d, t, 0.03, 'square', 1500, 1400, 0.05, 0.001); break;
      case 'drop': this.noise(d, t, 0.06, 'bandpass', 1200, 1, 0.12, 0.003); this.tone(d, t, 0.05, 'triangle', 500, 350, 0.06); break;
      // vanilla random_pop: 0.17 s, centre ~770 Hz, and the loudest single sound in the game
      // (RMS 0.099 against a 0.007 grass step). A short downward pop, not an upward sweep.
      case 'pickup': this.tone(d, t, 0.17, 'sine', 900 * p, 620 * p, 0.42); this.tone(d, t, 0.05, 'square', 1500 * p, 1200 * p, 0.06); break;
      case 'hurt': this.tone(d, t, 0.18, 'sawtooth', 320 * p, 180 * p, 0.35); this.noise(d, t, 0.15, 'bandpass', 800, 1, 0.3); break;
      case 'death': this.tone(d, t, 0.5, 'sawtooth', 300, 80, 0.4); this.noise(d, t, 0.5, 'lowpass', 600, 1, 0.3); break;
      case 'eat': for (let i = 0; i < 3; i++) this.noise(d, t + i * 0.14, 0.09, 'bandpass', 900 + Math.random() * 500, 2, 0.35); break;
      // vanilla random_levelup: 1.75 s, centre ~4408 Hz, but built from a low-to-high chime
      // arpeggio. Keep the arpeggio shape (it is what makes it read as a jingle) and move the
      // whole thing up so the spectral centre lands where vanilla's does.
      case 'levelup': [1047, 1319, 1568, 2093, 2637, 3136].forEach((f, i) => this.tone(d, t + i * 0.16, 0.9, 'triangle', f, f, 0.14)); break;
      case 'discover': this.tone(d, t, 0.28, 'triangle', 660 * p, 660 * p, 0.16); this.tone(d, t + 0.11, 0.42, 'triangle', 990 * p, 990 * p, 0.18); break;
      // vanilla random_orb: 0.77 s, spectral centre ~4454 Hz. Our version sat around 1.2-2 kHz,
      // an octave and a half too low, so XP never sparkled.
      case 'orb': this.tone(d, t, 0.70, 'sine', 3400 * r(), 4600, 0.13); this.tone(d, t + 0.05, 0.50, 'sine', 4400 * r(), 5200, 0.07); break;
      case 'splash': this.noise(d, t, 0.35, 'lowpass', 1800, 0.5, 0.6, 0.01, 400); break;
      case 'swim': this.noise(d, t, 0.25, 'lowpass', 1200, 0.5, 0.2, 0.05, 500); break;
      case 'bow': this.noise(d, t, 0.2, 'bandpass', 1400, 1.5, 0.35, 0.005, 400); this.tone(d, t, 0.12, 'triangle', 500, 200, 0.2); break;
      case 'arrowhit': this.tone(d, t, 0.06, 'square', 900, 400, 0.2); this.noise(d, t, 0.08, 'highpass', 2000, 1, 0.3); break;
      case 'hit': this.noise(d, t, 0.1, 'lowpass', 900, 1, 0.5); this.tone(d, t, 0.08, 'triangle', 240 * p, 120, 0.3); break;
      case 'shield': this.tone(d, t, 0.14, 'triangle', 180 * p, 90, 0.4, 0.002); this.noise(d, t, 0.08, 'lowpass', 1400, 1, 0.35); this.tone(d, t + 0.02, 0.1, 'square', 520 * p, 300, 0.08); break;
      case 'crit': this.noise(d, t, 0.12, 'bandpass', 2400, 2, 0.4); this.tone(d, t, 0.15, 'square', 800, 1600, 0.15); break;
      case 'swing': this.noise(d, t, 0.12, 'bandpass', 700, 1, 0.12, 0.02, 1800); break;
      case 'explosion': this.noise(d, t, 1.2, 'lowpass', 400, 0.5, 1.2, 0.01, 60); this.tone(d, t, 0.6, 'sine', 90, 30, 0.8); break;
      case 'thunder': this.noise(d, t + Math.random() * 0.5, 2.5, 'lowpass', 300 + Math.random() * 200, 0.5, 0.9, 0.05, 60); this.noise(d, t, 0.3, 'lowpass', 1200, 0.5, 0.6); break;
      case 'door': this.noise(d, t, 0.12, 'bandpass', 500, 2, 0.35); this.tone(d, t, 0.1, 'square', 180, 220, 0.12); break;
      // Vanilla has a different sound for a door opening and for it shutting: the creak up and
      // the thunk down. One sound for both made every door in the game sound like the same clunk.
      case 'door_open': this.noise(d, t, 0.16, 'bandpass', 620, 2.4, 0.3, 0.01, 1100); this.tone(d, t, 0.12, 'square', 200 * p, 300 * p, 0.14, 0.01); break;
      case 'door_close': this.noise(d, t, 0.14, 'lowpass', 900, 1.4, 0.4, 0.002, 300); this.tone(d, t, 0.1, 'square', 240 * p, 150 * p, 0.2, 0.002); break;
      // A trapdoor is shorter and higher than a door; a fence gate is a wooden clack.
      case 'trapdoor_open': this.noise(d, t, 0.1, 'bandpass', 900, 2.6, 0.26, 0.004, 1500); this.tone(d, t, 0.06, 'square', 320 * p, 420 * p, 0.1); break;
      case 'trapdoor_close': this.noise(d, t, 0.09, 'lowpass', 1200, 1.6, 0.3, 0.002, 400); this.tone(d, t, 0.07, 'square', 360 * p, 220 * p, 0.14, 0.002); break;
      case 'gate_open': this.noise(d, t, 0.11, 'bandpass', 1400, 2.2, 0.24, 0.003); this.tone(d, t + 0.03, 0.06, 'square', 520 * p, 700 * p, 0.1); break;
      case 'gate_close': this.noise(d, t, 0.11, 'bandpass', 1100, 2.2, 0.3, 0.002); this.tone(d, t, 0.07, 'square', 600 * p, 380 * p, 0.13, 0.002); break;
      // Buttons and levers are their own sounds in vanilla, not the interface click this used to play.
      case 'button': this.noise(d, t, 0.04, 'bandpass', 1800 * p, 3, 0.3, 0.001); this.tone(d, t, 0.05, 'square', 700 * p, 520 * p, 0.12, 0.001); break;
      case 'lever': this.noise(d, t, 0.07, 'bandpass', 1100 * p, 2.5, 0.28, 0.002); this.tone(d, t, 0.08, 'square', 420 * p, 300 * p, 0.14, 0.002); break;
      // Climbing: a short wooden tick per rung, quieter than a footstep (vanilla's ladder step).
      case 'ladder': this.noise(d, t, 0.16, 'bandpass', 1500 * p, 1.6, 0.16, 0.004); this.tone(d, t, 0.08, 'triangle', 260 * p, 200 * p, 0.08); break;
      // Fall damage comes in two sizes in vanilla -- a small one and a bone-breaking one -- and
      // neither is the soft 'land' thud this used to play for every drop.
      case 'fall_small': this.noise(d, t, 0.12, 'lowpass', 700 * p, 1, 0.3, 0.002, 200); this.tone(d, t, 0.1, 'sine', 150 * p, 90 * p, 0.22, 0.002); break;
      case 'fall_big': this.noise(d, t, 0.3, 'lowpass', 900 * p, 0.8, 0.5, 0.002, 150); this.tone(d, t, 0.22, 'sine', 120 * p, 55 * p, 0.4, 0.002); this.noise(d, t + 0.02, 0.1, 'bandpass', 2200, 2, 0.16); break;
      // A tool wearing out: a dry crack, not the glass break this used to borrow.
      case 'itembreak': this.noise(d, t, 0.09, 'highpass', 2600 * p, 1.2, 0.4, 0.001); this.tone(d, t, 0.1, 'square', 900 * p, 260 * p, 0.16, 0.001); this.noise(d, t + 0.05, 0.12, 'bandpass', 1400, 2, 0.18); break;
      // Fire on the player: the hiss while burning, and the puff when it goes out.
      case 'burn': this.noise(d, t, 0.35, 'highpass', 2200 * p, 0.8, 0.2, 0.05); this.noise(d, t, 0.25, 'bandpass', 900, 1, 0.1, 0.05); break;
      case 'extinguish': this.noise(d, t, 0.4, 'highpass', 3000 * p, 0.7, 0.28, 0.01, 1200); this.tone(d, t + 0.02, 0.25, 'sine', 400 * p, 180 * p, 0.1, 0.01); break;
      // Buckets: filling is a rising gulp, emptying is a pour.
      case 'bucket_fill': this.noise(d, t, 0.2, 'lowpass', 1400 * p, 0.8, 0.32, 0.01, 300); this.tone(d, t + 0.04, 0.16, 'sine', 320 * p, 700 * p, 0.16, 0.02); break;
      case 'bucket_empty': this.noise(d, t, 0.3, 'lowpass', 1800 * p, 0.6, 0.34, 0.02, 500); this.tone(d, t, 0.22, 'sine', 620 * p, 260 * p, 0.12, 0.02); break;
      // The burp that finishes a meal (vanilla's entity.player.burp) -- the one sound that says
      // "you are full now", which this game simply did not have.
      case 'burp': this.tone(d, t, 0.3, 'sawtooth', 150 * p, 78 * p, 0.22, 0.02); this.tone(d, t, 0.26, 'triangle', 220 * p, 110 * p, 0.1, 0.02); this.noise(d, t, 0.18, 'bandpass', 500, 1.4, 0.07, 0.03); break;
      case 'chest': this.noise(d, t, 0.2, 'lowpass', 700, 1, 0.3); this.tone(d, t + 0.05, 0.15, 'triangle', 200, 260, 0.12); break;
      case 'craft': this.noise(d, t, 0.1, 'bandpass', 1200, 1.5, 0.3); this.noise(d, t + 0.1, 0.1, 'bandpass', 900, 1.5, 0.3); break;
      case 'furnace': this.noise(d, t, 0.3, 'bandpass', 500 + Math.random() * 1500, 4, 0.12); break;
      case 'fire': this.noise(d, t, 0.4, 'bandpass', 800 + Math.random() * 2000, 3, 0.1); break;
      case 'lava': this.noise(d, t, 0.6, 'lowpass', 250, 1, 0.3, 0.1, 80); break;
      case 'portal': this.tone(d, t, 1.2, 'sine', 120 * p, 480 * p, 0.25, 0.3); this.tone(d, t, 1.2, 'sine', 180 * p, 90, 0.2, 0.3); break;
      // Hammer on an iron faceplate: a bright strike with a short metallic ring after it.
      case 'anvil':
        this.noise(d, t, 0.09, 'bandpass', 3000, 2.5, 0.42);
        this.tone(d, t, 0.12, 'square', 320 * p, 180 * p, 0.3);
        this.tone(d, t + 0.01, 0.7, 'triangle', 900 * p, 860 * p, 0.12, 0.004);
        this.tone(d, t + 0.02, 0.5, 'sine', 1500 * p, 1440 * p, 0.06, 0.01);
        break;
      // A greatsword driven into stone: a low thud of displaced rock, a metallic clang, and a
      // long ringing tail as the blade settles. Heavy, not flashy.
      case 'bladeimpact':
        this.noise(d, t, 0.5, 'lowpass', 260, 0.7, 0.85, 0.002, 70);
        this.tone(d, t, 0.3, 'sine', 110, 42, 0.55);
        this.noise(d, t + 0.01, 0.16, 'bandpass', 2600, 2.5, 0.4);
        this.tone(d, t + 0.01, 1.5, 'triangle', 740 * p, 700 * p, 0.14, 0.004);
        this.tone(d, t + 0.02, 1.9, 'sine', 1180 * p, 1120 * p, 0.09, 0.01);
        break;
      // Drawing it back out: the ring without the rock.
      case 'bladepull':
        this.noise(d, t, 0.28, 'bandpass', 1900, 1.6, 0.3, 0.004, 3200);
        this.tone(d, t, 1.1, 'triangle', 620 * p, 940 * p, 0.13, 0.006);
        this.tone(d, t + 0.03, 1.3, 'sine', 1320 * p, 1500 * p, 0.07, 0.02);
        break;
      case 'enchant': [880, 1320, 1760, 2200].forEach((f, i) => this.tone(d, t + i * 0.05, 0.6, 'sine', f * r(), f, 0.15)); break;
      case 'mob': this.mobSound(d, t, mat, p); break;
      case 'env': this.envSound(d, t, mat); break;
      default: this.tone(d, t, 0.1, 'square', 440, 440, 0.1);
    }
  }

  /**
   * Footsteps, calibrated against the real vanilla step sounds.
   *
   * The numbers below are not guesses: the vanilla .ogg files were measured (duration, RMS and
   * spectral centre via zero-crossing rate against a calibrated bandpass reference, zcr ~= 2.38
   * * centre Hz) and compared with this synth's previous output. Two materials were badly wrong:
   *
   *   gravel  real centre 2893 Hz, we played 1000 Hz  -> 3x too dark, a soft thud instead of crunch
   *   grass   real centre 7516 Hz, we played ~700 Hz  -> 10x too dark, a dull rumble instead of
   *                                                     dry leaf-rustle
   *
   * Stone (real 941 vs ours 1500) was also too bright and too clicky, and wood's real sound is
   * darker than the lowpassed noise we were using. Reference files and the measurement scripts
   * live in source/reference/mc-video.
   */
  private stepSound(d: AudioNode, t: number, mat: string, p: number): void {
    // Durations and relative loudness are measured from the vanilla step sounds, not chosen.
    // Vanilla footfalls are almost all ~0.5 s long; this synth was emitting 0.08-0.16 s ticks,
    // so a footstep read as a click rather than a step. Vanilla's relative RMS across materials
    // is also very uneven -- grass is nearly inaudible (0.007) while wood is 6x louder (0.041) --
    // and a flat synth level loses that, which is why every surface sounded alike.
    // Reference and measurement method: source/reference/mc-video/README.md.
    switch (mat) {
      // dry, high and wide: the whole character is air, not tone. Vanilla grass is the quietest
      // step in the game by a wide margin, so it is mixed well down and left mostly air.
      case 'grass': case 'plant': this.noise(d, t, 0.42, 'bandpass', 4200 * p, 0.55, 0.07, 0.02); this.noise(d, t + 0.02, 0.30, 'highpass', 6500, 0.8, 0.028); break;
      // real stone is mostly low with a short gritty top, not a bright tick
      case 'stone': this.noise(d, t, 0.44, 'bandpass', 950 * p, 1.0, 0.20, 0.004); this.noise(d, t, 0.20, 'highpass', 2600, 1, 0.07); this.tone(d, t, 0.16, 'triangle', 200 * p, 150, 0.06); break;
      // wood is a hollow knock and the loudest of the four -- a muted low tone plus a noise tick
      case 'wood': this.tone(d, t, 0.40, 'triangle', 190 * p, 130, 0.20, 0.004); this.noise(d, t, 0.26, 'bandpass', 1000 * p, 1.2, 0.11); break;
      case 'sand': this.noise(d, t, 0.40, 'lowpass', 1400 * p, 0.7, 0.10, 0.03); break;
      // gravel is grit: a bright crunchy band with a second scatter of small stones
      case 'gravel': this.noise(d, t, 0.46, 'bandpass', 2900 * p, 0.7, 0.15, 0.006); this.noise(d, t + 0.05, 0.24, 'highpass', 4200, 1, 0.08); break;
      case 'snow': this.noise(d, t, 0.40, 'lowpass', 900 * p, 0.8, 0.09, 0.03); break;
      case 'cloth': this.noise(d, t, 0.12, 'lowpass', 500 * p, 0.8, 0.18, 0.02); break;
      case 'glass': this.tone(d, t, 0.08, 'sine', 1800 * p, 1500, 0.12); this.noise(d, t, 0.06, 'highpass', 3000, 1, 0.1); break;
      case 'liquid': this.noise(d, t, 0.2, 'lowpass', 1000 * p, 0.7, 0.2, 0.03, 300); break;
      case 'metal': this.tone(d, t, 0.12, 'triangle', 1100 * p, 900, 0.14, 0.002); this.tone(d, t, 0.08, 'sine', 2600 * p, 2400, 0.05, 0.002); this.noise(d, t, 0.05, 'highpass', 2500, 1, 0.12); break;
      case 'leaves': this.noise(d, t, 0.14, 'bandpass', 1500 * p, 0.6, 0.2, 0.01); this.noise(d, t + 0.03, 0.1, 'highpass', 3500, 1, 0.08); break;
      default: this.noise(d, t, 0.1, 'bandpass', 1000 * p, 1, 0.25);
    }
  }

  /**
   * Mining hits, calibrated the same way as stepSound against the real vanilla dig sounds.
   *
   * Measured vanilla centres: grass 2552 Hz, stone 1320, wood 1834, sand 4910, gravel 1894.
   * The old synth played grass at 600 Hz (0.24x), sand at 1200 (0.24x), gravel at 900 (0.48x)
   * and wood at 1200 (0.65x) -- every one of them far too dark, which is why mining sounded
   * muffled next to vanilla. Stone was the only one close, and it was slightly too bright.
   *
   * Note the direction that surprised me: vanilla WOOD is brighter than vanilla STONE. Bark
   * scrapes; stone is dull. The old synth had that relationship backwards.
   */
  private digSound(d: AudioNode, t: number, mat: string, p: number, amp: number, durationScale = 1): void {
    const duration = (DIG_SOUND_SECONDS[mat] ?? 0.25) * durationScale;
    switch (mat) {
      case 'stone': this.noise(d, t, duration, 'bandpass', 1350 * p, 1.2, 0.34 * amp, 0.002); this.tone(d, t, duration * 0.55, 'square', 360 * p, 180, 0.07 * amp); break;
      case 'wood': this.tone(d, t, duration, 'triangle', 300 * p, 150, 0.34 * amp, 0.002); this.noise(d, t, duration * 0.8, 'bandpass', 1900 * p, 0.9, 0.30 * amp); break;
      case 'grass': case 'plant': this.noise(d, t, duration, 'bandpass', 2550 * p, 0.7, 0.34 * amp, 0.004); this.noise(d, t + 0.02, duration * 0.6, 'highpass', 5000, 1, 0.12 * amp); break;
      // sand is a bright hiss, barely low at all
      case 'sand': case 'snow': this.noise(d, t, duration, 'highpass', 4200 * p, 0.7, 0.32 * amp, 0.006); this.noise(d, t, duration * 0.85, 'bandpass', 4900 * p, 0.6, 0.18 * amp, 0.008); break;
      case 'gravel': this.noise(d, t, duration, 'bandpass', 1900 * p, 0.7, 0.38 * amp, 0.003); this.noise(d, t + 0.02, duration * 0.55, 'highpass', 3600, 1, 0.14 * amp); break;
      case 'glass': this.noise(d, t, duration, 'highpass', 2500 * p, 1, 0.4 * amp, 0.002); this.tone(d, t, duration * 0.5, 'sine', 2200 * p, 1800, 0.15 * amp); break;
      case 'cloth': this.noise(d, t, duration, 'lowpass', 500 * p, 0.8, 0.3 * amp, 0.01); break;
      case 'liquid': this.noise(d, t, duration, 'lowpass', 900, 0.7, 0.3 * amp, 0.03, 300); break;
      case 'metal': this.tone(d, t, duration * 0.75, 'triangle', 900 * p, 700, 0.25 * amp, 0.002); this.tone(d, t, duration, 'sine', 2200 * p, 2100, 0.08 * amp, 0.002); this.noise(d, t, duration * 0.35, 'highpass', 2000, 1, 0.2 * amp); break;
      case 'leaves': this.noise(d, t, duration, 'bandpass', 1300 * p, 0.6, 0.3 * amp, 0.01); this.noise(d, t + 0.04, duration * 0.6, 'highpass', 3000, 1, 0.1 * amp); break;
      default: this.noise(d, t, duration, 'bandpass', 1200 * p, 1, 0.3 * amp);
    }
  }

  private mobSound(d: AudioNode, t: number, mat: string, p: number): void {
    const ctx = this.ctx!;
    const vib = (o: OscillatorNode, rate: number, depth: number, dur: number) => {
      const l = ctx.createOscillator(); l.frequency.value = rate;
      const lg = ctx.createGain(); lg.gain.value = depth;
      l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur);
    };
    const voice = (type: OscillatorType, f0: number, f1: number, dur: number, gain: number, vRate = 0, vDepth = 0, filterF = 1200) => {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0 * p, t); o.frequency.exponentialRampToValueAtTime(f1 * p, t + dur);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterF;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.04); g.gain.setValueAtTime(gain, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      if (vRate) vib(o, vRate, vDepth, dur);
      o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + dur + 0.05);
      this.trackSource(o);
    };
    switch (mat) {
      case 'bovin': voice('sawtooth', 120, 90, 0.7, 0.35, 5, 6, 700); voice('sawtooth', 181, 135, 0.7, 0.15, 5, 6, 700); break;
      case 'bovin_hurt': voice('sawtooth', 170, 100, 0.35, 0.4, 0, 0, 900); break;
      case 'woolly': voice('sawtooth', 260, 220, 0.6, 0.3, 14, 25, 1500); break;
      case 'woolly_hurt': voice('sawtooth', 320, 200, 0.3, 0.35, 20, 30, 1500); break;
      case 'snouter': voice('sawtooth', 200, 140, 0.25, 0.35, 30, 40, 900); voice('square', 100, 80, 0.25, 0.1); break;
      case 'snouter_hurt': voice('sawtooth', 400, 200, 0.3, 0.4, 30, 50, 1200); break;
      case 'clucker': voice('square', 900, 700, 0.08, 0.15, 0, 0, 2500); voice('square', 1100, 800, 0.1, 0.12, 0, 0, 2500); break;
      case 'clucker_hurt': voice('square', 1400, 600, 0.25, 0.2, 40, 100, 3000); break;
      case 'night_stalker': voice('sawtooth', 110, 70, 1.1, 0.3, 3, 4, 500); this.noise(d, t, 1.0, 'lowpass', 400, 1, 0.15, 0.2); break;
      case 'night_stalker_hurt': voice('sawtooth', 160, 90, 0.4, 0.4, 0, 0, 700); break;
      case 'cave_crawler': this.noise(d, t, 0.5, 'bandpass', 2200, 3, 0.3, 0.05); voice('square', 60, 40, 0.4, 0.08); break;
      case 'cave_crawler_hurt': this.noise(d, t, 0.3, 'highpass', 3000, 1, 0.4, 0.01); break;
      case 'void_archer': voice('triangle', 300, 200, 0.5, 0.2, 8, 10, 900); voice('triangle', 450, 300, 0.5, 0.1, 8, 10, 900); break;
      case 'void_archer_hurt': voice('triangle', 400, 250, 0.3, 0.3, 0, 0, 1200); break;
      case 'shadow_flyer': voice('sine', 700, 1400, 0.4, 0.15, 30, 60, 3000); this.noise(d, t, 0.3, 'bandpass', 1500, 2, 0.1); break;
      case 'shadow_flyer_hurt': voice('sine', 1200, 500, 0.3, 0.25, 40, 100, 3000); break;
      case 'stone_guardian': voice('sawtooth', 55, 40, 1.2, 0.5, 2, 3, 300); this.noise(d, t, 0.8, 'lowpass', 200, 1, 0.4, 0.1); break;
      case 'stone_guardian_hurt': this.noise(d, t, 0.3, 'bandpass', 800, 1, 0.5); voice('sawtooth', 80, 50, 0.4, 0.4, 0, 0, 400); break;
      case 'keeper': voice('triangle', 240, 200, 0.35, 0.25, 6, 8, 1500); voice('triangle', 300, 280, 0.3, 0.15, 6, 8, 1500); break;
      case 'keeper_hurt': voice('triangle', 300, 180, 0.3, 0.3, 0, 0, 1500); break;
      // ---- classic hostiles ------------------------------------------------------------------
      // Each of these is built around the one feature that makes the real call identifiable: the
      // creeper's hiss is filtered noise and nothing else, the skeleton's rattle is short high
      // clicks, and the zombie is a low formant-heavy moan.
      case 'creeper': this.noise(d, t, 1.3, 'highpass', 2600, 0.6, 0.30, 0.25, 900); this.noise(d, t + 0.1, 1.1, 'bandpass', 4200, 1.5, 0.12, 0.3); break;
      case 'creeper_hurt': this.noise(d, t, 0.3, 'highpass', 3000, 1, 0.35, 0.01); break;
      case 'fuse': this.noise(d, t, 1.5, 'highpass', 3200, 0.8, 0.22, 0.35, 1400); this.noise(d, t, 1.5, 'bandpass', 6000, 2, 0.08, 0.5); break;
      case 'zombie': voice('sawtooth', 95, 68, 1.0, 0.34, 4, 5, 620); voice('square', 143, 96, 0.9, 0.13, 4, 5, 700); this.noise(d, t, 0.9, 'lowpass', 700, 1, 0.1, 0.2); break;
      case 'zombie_hurt': voice('sawtooth', 130, 78, 0.4, 0.38, 0, 0, 800); break;
      case 'skeleton': for (let i = 0; i < 4; i++) this.noise(d, t + i * 0.075, 0.05, 'bandpass', 2400 + Math.random() * 1400, 3, 0.22, 0.004); voice('square', 520, 380, 0.16, 0.05, 0, 0, 2200); break;
      case 'skeleton_hurt': this.noise(d, t, 0.22, 'bandpass', 3000, 3, 0.3, 0.005); break;
      case 'skeleton_shoot': voice('square', 700, 400, 0.12, 0.18, 0, 0, 3000); this.noise(d, t, 0.14, 'highpass', 3600, 1, 0.2, 0.004); break;
      case 'spider': this.noise(d, t, 0.45, 'bandpass', 2600, 4, 0.30, 0.03); voice('square', 68, 52, 0.4, 0.09, 18, 40, 500); break;
      case 'spider_hurt': this.noise(d, t, 0.3, 'bandpass', 3200, 4, 0.35, 0.01); break;
      // Enderman: a deep warped growl that slides *up* at the end, which is what makes the sound
      // unsettling rather than merely low. Slime: pitch-dropping wet blips.
      case 'enderman': voice('sine', 60, 130, 1.2, 0.32, 3, 12, 700); voice('triangle', 90, 190, 1.1, 0.12, 3, 12, 900); this.noise(d, t, 1.0, 'lowpass', 500, 1, 0.08, 0.3); break;
      case 'enderman_hurt': voice('sine', 180, 90, 0.35, 0.3, 20, 40, 900); break;
      case 'slime': voice('sine', 420, 180, 0.18, 0.22, 0, 0, 1200); voice('sine', 300, 140, 0.2, 0.14, 0, 0, 1000); break;
      case 'slime_hurt': voice('sine', 300, 110, 0.22, 0.26, 0, 0, 900); break;
      case 'boss': voice('sawtooth', 70, 45, 2, 0.6, 2, 5, 400); voice('sawtooth', 105, 68, 2, 0.3, 3, 5, 400); this.noise(d, t, 1.5, 'lowpass', 300, 1, 0.4, 0.3); break;
      default: voice('triangle', 300, 200, 0.3, 0.2);
    }
  }

  private envSound(d: AudioNode, t: number, mat: string): void {
    switch (mat) {
      case 'cave': this.tone(d, t, 3, 'sine', 80 + Math.random() * 60, 50, 0.25, 1.0); this.tone(d, t + 0.5, 2.5, 'sine', 400 + Math.random() * 300, 200, 0.05, 1.0); break;
      case 'wind': this.noise(d, t, 4, 'bandpass', 300 + Math.random() * 300, 0.5, 0.15, 1.5, 200); break;
      case 'bird': for (let i = 0; i < 3; i++) this.tone(d, t + i * 0.18 + Math.random() * 0.05, 0.12, 'sine', 2400 + Math.random() * 800, 3200, 0.06, 0.02); break;
      case 'cricket': for (let i = 0; i < 6; i++) this.tone(d, t + i * 0.09, 0.05, 'square', 4200, 4300, 0.02, 0.01); break;
      case 'owl': this.tone(d, t, 0.25, 'sine', 420, 380, 0.08, 0.05); this.tone(d, t + 0.35, 0.4, 'sine', 400, 340, 0.08, 0.05); break;
      case 'gust': this.noise(d, t, 2.5, 'bandpass', 500 + Math.random() * 300, 0.6, 0.3, 0.8, 250); break;
      case 'drip': this.tone(d, t, 0.12, 'sine', 1800 + Math.random() * 600, 900, 0.1, 0.002); this.tone(d, t + 0.02, 0.3, 'sine', 700, 500, 0.03, 0.01); break;
    }
  }

  /**
   * Per-frame ambience. `wind` 0..1 (storm strength / altitude), `underwater` puts the eye in water,
   * and `darkness` / `enclosed` (0..1) drive the cave-sound mood the way Minecraft's own does (see
   * caveMoodStep); both default from `underground` and `night`, so older callers keep working.
   *
   * The loops are created once. Their gains and filters are written only when the value has really
   * moved: this used to call setTargetAtTime on five AudioParams every fixed tick -- three hundred
   * automation events a second, every one of them kept by the audio thread -- for numbers that
   * change a few times a minute. That is real main-thread and audio-thread work on a slow machine
   * and none of it was ever audible.
   */
  update(dt: number, rainIntensity: number, underground: boolean, night: boolean, inVoid: boolean, wind = 0, underwater = false, darkness?: number, enclosed?: number): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    this.clock += dt;
    this.underwaterNow = underwater;
    const level = this.jukeboxPlaying && this.jukeboxPosition
      ? jukeboxAttenuation(Math.hypot(
        this.jukeboxPosition[0] - this.listenerPos[0],
        this.jukeboxPosition[1] - this.listenerPos[1],
        this.jukeboxPosition[2] - this.listenerPos[2],
      ))
      : 1;
    if (Math.abs(level - this.jukeboxLevel) > 0.01) {
      this.jukeboxLevel = level;
      if (this.fileEl) this.fileEl.volume = AudioEngine.FILE_VOLUME * settings.value.musicVolume * settings.value.masterVolume * level;
      if (this.generatedGain) this.generatedGain.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
    }
    // Under water the whole world is muffled by one low-pass and pulled down a little with it.
    // (Vanilla does this. Ducking the bus gains on their own only made the game go quiet, which
    // is a different thing to hear -- the interface and the music stay out of the filter.)
    if (this.worldFilter && this.worldFilterGain && this.appliedUnderwater !== underwater) {
      this.appliedUnderwater = underwater;
      this.worldFilter.frequency.setTargetAtTime(underwater ? UNDERWATER_CUTOFF : 20000, ctx.currentTime, 0.12);
      this.worldFilterGain.gain.setTargetAtTime(underwater ? UNDERWATER_GAIN : 1, ctx.currentTime, 0.12);
    }
    // Underground the world is sent a little way into the reverb built in init(): a placed block
    // or a footstep down a mineshaft gets a short stone tail, and the surface is left dry.
    if (this.caveSend) {
      const send = inVoid ? 0 : underground ? 0.22 : 0;
      if (Math.abs(send - this.appliedCaveSend) > 0.01) { this.appliedCaveSend = send; this.caveSend.gain.setTargetAtTime(send, ctx.currentTime, 0.8); }
    }
    // wind bed: filtered noise whose cutoff wanders slowly; silent underground, swells with storms
    if (!this.windGain) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.5;
      this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.Q.value = 0.7; this.windFilter.frequency.value = 350;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      src.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.buses.wind);
      src.start();
    }
    const windTarget = underground || inVoid || underwater ? 0 : 0.03 + wind * 0.22 + rainIntensity * 0.06;
    if (Math.abs(windTarget - this.appliedWind) > 0.004) {
      this.appliedWind = windTarget;
      this.windGain.gain.setTargetAtTime(windTarget, ctx.currentTime, 1.2);
    }
    this.windPhase += dt * (0.15 + wind * 0.6);
    const windFreq = 300 + Math.sin(this.windPhase) * 120 + wind * 250;
    if (Math.abs(windFreq - this.appliedWindFreq) > 4) {
      this.appliedWindFreq = windFreq;
      this.windFilter!.frequency.setTargetAtTime(windFreq, ctx.currentTime, 0.5);
    }
    // underwater: low rumble with a slow wobble, everything else ducks
    if (!this.waterGain) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.25;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
      this.waterGain = ctx.createGain(); this.waterGain.gain.value = 0;
      this.waterLfo = ctx.createOscillator(); this.waterLfo.frequency.value = 0.4;
      const lg = ctx.createGain(); lg.gain.value = 60; this.waterLfo.connect(lg); lg.connect(f.frequency); this.waterLfo.start();
      src.connect(f); f.connect(this.waterGain); this.waterGain.connect(this.buses.water);
      src.start();
    }
    const waterTarget = underwater ? 0.5 : 0;
    if (waterTarget !== this.appliedWater) { this.appliedWater = waterTarget; this.waterGain.gain.setTargetAtTime(waterTarget, ctx.currentTime, 0.3); }
    this.duck(underwater ? 0.35 : 1);
    // rain loop
    if (rainIntensity > 0.02) {
      if (!this.rainSrc) {
        this.rainSrc = ctx.createBufferSource(); this.rainSrc.buffer = this.noiseBuf; this.rainSrc.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500;
        this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
        this.rainSrc.connect(f); f.connect(this.rainGain); this.rainGain.connect(this.buses.weather);
        this.rainSrc.start();
        this.appliedRain = -1;
      }
      const rainTarget = rainIntensity * (underground ? 0.08 : 0.35);
      if (Math.abs(rainTarget - this.appliedRain) > 0.004) { this.appliedRain = rainTarget; this.rainGain!.gain.setTargetAtTime(rainTarget, ctx.currentTime, 0.5); }
    } else if (this.rainSrc) {
      this.rainGain!.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      this.appliedRain = -1;
      const src = this.rainSrc; this.rainSrc = null;
      setTimeout(() => { try { src.stop(); } catch { /* */ } }, 1500);
    }
    // ---- ambience one-shots
    // The cavern sound is Minecraft's own: a mood counter that only fills in dark, enclosed places
    // and plays when it is full (caveMoodStep). It used to fire on a flat random timer whether or
    // not the player was anywhere that ought to be spooky; tying it to darkness and enclosure is
    // what keeps it rare, which is the whole reason it is startling.
    const dark = darkness ?? (underground || inVoid ? 0.9 : night ? 0.6 : 0);
    const shut = enclosed ?? (underground || inVoid ? 1 : 0);
    const moodStep = caveMoodStep(this.moodLevel, dark, shut, dt);
    this.moodLevel = moodStep.mood;
    if (moodStep.play && !underwater) this.play('env.cave', { volume: 0.85, bus: 'cave' });
    // Birds, crickets, gusts and the plain wind bed are weather and time-of-day colour rather than
    // mood, so they keep a slower timer of their own.
    this.caveTimer -= dt;
    if (this.caveTimer <= 0) {
      this.caveTimer = 22 + Math.random() * 40;
      if (underwater) { /* muffled: no surface one-shots */ }
      else if (underground || inVoid) { if (Math.random() < 0.5) this.play('env.drip', { volume: 0.7, bus: 'cave' }); }
      else if (rainIntensity > 0.5 || wind > 0.5) this.play('env.gust', { volume: 0.7, bus: 'wind' });
      else if (night) this.play(Math.random() < 0.7 ? 'env.cricket' : 'env.owl', { volume: 0.6, bus: 'env' });
      else if (Math.random() < 0.6) this.play('env.bird', { volume: 0.5, bus: 'env' });
      else this.play('env.wind', { volume: 0.5, bus: 'wind' });
      if (underground) this.caveTimer *= 0.8;
    }
    this.mood = inVoid ? 'void' : underground ? 'cave' : night ? 'night' : 'day';
    // music
    // - file track: stalls >8s without 'canplay' mean files are unusable -> generative forever
    if (this.fileEl && !this.fileReady && !this.fileEl.error && ctx.currentTime - this.fileFailAt > 8) this.killFileMusic();
    // - a ready-but-paused file track usually means play() was blocked: retry each frame until allowed
    if (this.fileEl && this.fileReady && this.fileEl.paused && !this.fileEl.ended) { const p = this.fileEl.play(); if (p) p.catch(() => { /* keep retrying */ }); }
    // - generative pieces end on a schedule; file tracks end via their 'ended' event
    if (this.musicPlaying && !this.fileEl && ctx.currentTime >= this.musicEndsAt) {
      this.musicPlaying = false;
      this.generatedGain = null;
      if (!this.jukeboxPlaying) this.nextMusic = this.musicDelay();
    }
    this.musicTimer += dt;
    if (!this.musicPlaying && (this.jukeboxPlaying || this.musicTimer > this.nextMusic)) {
      this.musicTimer = 0;
      this.startMusic();
    }
  }

  /** Abandon the file soundtrack for this session (pause + drop the element). */
  private killFileMusic(): void {
    this.fileDead = true;
    if (this.fileEl) { try { this.fileEl.pause(); } catch { /* ignore */ } this.fileEl = null; }
    this.fileReady = false;
    this.musicPlaying = false;
    this.musicTimer = 999999; // the next update() tick starts the generative fallback right away
  }

  /** Stop whatever is playing (called when leaving a world / quitting to the title). */
  stopMusic(): void {
    if (this.fileEl) { try { this.fileEl.pause(); } catch { /* ignore */ } this.fileEl = null; }
    this.fadeGeneratedMusic();
    this.limiter.reset();
    this.moodLevel = 0;
    this.fileReady = false;
    this.musicPlaying = false;
    this.jukeboxPlaying = false;
    this.jukeboxPosition = null;
    this.jukeboxLevel = 1;
    this.playlistTracks = [];
    this.musicTimer = 0;
    this.nextMusic = this.musicDelay();
    this.trackI = -1;
  }

  startJukeboxPlaylist(playlist: readonly string[] = [], position?: [number, number, number]): void {
    const allowed = new Set<string>(JUKEBOX_TRACKS);
    const requested = Array.isArray(playlist) ? playlist : [];
    this.playlistTracks = requested.filter((track): track is string => typeof track === 'string' && allowed.has(track));
    if (this.playlistTracks.length === 0) this.playlistTracks = [...AudioEngine.TRACKS];
    this.jukeboxPlaying = true;
    this.jukeboxPosition = position ?? null;
    this.musicTimer = this.nextMusic;
    this.nextMusic = 0;
  }

  stopJukeboxPlaylist(): void {
    this.jukeboxPlaying = false;
    this.jukeboxPosition = null;
    this.jukeboxLevel = 1;
    if (this.fileEl) { try { this.fileEl.pause(); } catch { /* ignore */ } this.fileEl = null; }
    this.fadeGeneratedMusic();
    this.fileReady = false;
    this.musicPlaying = false;
    this.playlistTracks = [];
    this.musicTimer = 0;
    this.nextMusic = this.musicDelay();
  }

  private fadeGeneratedMusic(): void {
    if (!this.generatedGain || !this.ctx) return;
    this.generatedGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    this.generatedGain = null;
  }

  /** Start the next piece: repository track when files work, otherwise a generative piece. */
  private startMusic(): void {
    if (!this.fileDead && this.prepareFileTrack()) return; // the file starts itself once playable
    this.playMusicPiece();
  }

  /** Create an <audio> element for the next repository track (returns false when unsupported). */
  private prepareFileTrack(): boolean {
    const ctx = this.ctx!;
    let url: string;
    try {
      const tracks = this.jukeboxPlaying && this.playlistTracks.length ? this.playlistTracks : AudioEngine.TRACKS;
      this.trackI = (this.trackI + 1) % tracks.length;
      // Relative to the page, so it works wherever the game is deployed next to its music/ folder.
      url = new URL('music/' + encodeURIComponent(tracks[this.trackI]) + '.mp3', document.baseURI).href;
    } catch { this.fileDead = true; return false; }
    let el: HTMLAudioElement;
    try { el = new Audio(url); } catch { this.fileDead = true; return false; }
    el.preload = 'auto';
    const s = settings.value;
    el.volume = AudioEngine.FILE_VOLUME * s.musicVolume * s.masterVolume * this.jukeboxLevel;
    el.addEventListener('canplay', () => {
      if (this.fileEl !== el) return; // abandoned (failed/stalled while loading)
      this.fileReady = true;
      this.musicPlaying = true;
      const p = el.play();
      if (p) p.catch(() => { this.musicPlaying = false; });
    });
    el.addEventListener('ended', () => {
      if (this.fileEl !== el) return;
      this.fileEl = null; this.fileReady = false; this.musicPlaying = false;
      if (this.jukeboxPlaying) { this.musicTimer = 0; this.nextMusic = 0; return; }
      // Silence between tracks. This was 20-80 s, which meant music was playing for most of a
      // session -- the opposite of how the reference game uses it. Vanilla's music is a rare event:
      // roughly 10-20 minutes between pieces, so the world is usually just its own ambience and a
      // track lands as punctuation. Constant music also fights the environment sounds (wind, water,
      // mobs) for attention, which is a large part of "the music feels wrong".
      this.musicTimer = 0; this.nextMusic = this.musicDelay();
    });
    el.addEventListener('error', () => {
      if (this.fileEl !== el) return;
      this.killFileMusic();
    });
    this.fileEl = el;
    this.fileReady = false;
    this.fileFailAt = ctx.currentTime;
    return true;
  }

  private playMusicPiece(): void {
    const ctx = this.ctx!;
    this.musicPlaying = true;
    const mood = this.mood;
    const scales: Record<string, number[]> = {
      day: [0, 2, 4, 7, 9, 12, 14, 16], night: [0, 3, 5, 7, 10, 12, 15, 17], cave: [0, 2, 3, 7, 8, 12, 14, 15], void: [0, 1, 5, 6, 10, 12, 13, 17],
    };
    const scale = scales[mood];
    const root = mood === 'cave' || mood === 'void' ? 110 : mood === 'night' ? 146.83 : 196;
    const length = 55 + Math.random() * 40;
    const start = ctx.currentTime + 0.5;
    this.fadeGeneratedMusic();
    const output = ctx.createGain();
    output.gain.value = this.jukeboxPlaying ? this.jukeboxLevel : 1;
    output.connect(this.buses.music);
    output.connect(this.reverb);
    this.generatedGain = output;
    const freq = (deg: number, oct = 0) => root * Math.pow(2, (scale[((deg % scale.length) + scale.length) % scale.length] + 12 * (oct + Math.floor(deg / scale.length))) / 12);
    // pads: chords every ~8s
    let tt = start;
    while (tt < start + length) {
      const dur = 7 + Math.random() * 4;
      const deg = Math.floor(Math.random() * 4);
      [0, 2, 4].forEach((iv, i) => {
        const o = ctx.createOscillator(); o.type = i === 0 ? 'triangle' : 'sine';
        o.frequency.value = freq(deg + iv, -1) * (1 + (Math.random() - 0.5) * 0.004);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(0.045, tt + dur * 0.4); g.gain.linearRampToValueAtTime(0, tt + dur);
        o.connect(f); f.connect(g); g.connect(output);
        o.start(tt); o.stop(tt + dur + 0.1);
      });
      tt += dur * 0.85;
    }
    // melody
    tt = start + 4;
    let deg = 4;
    while (tt < start + length - 6) {
      const step = Math.floor(Math.random() * 5) - 2;
      deg = Math.max(0, Math.min(10, deg + step));
      const dur = [0.8, 1.2, 1.6, 2.4][Math.floor(Math.random() * 4)];
      if (Math.random() < 0.78) {
        const o = ctx.createOscillator(); o.type = mood === 'day' ? 'sine' : 'triangle';
        o.frequency.value = freq(deg, mood === 'cave' ? 0 : 1);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(0.08, tt + 0.08); g.gain.exponentialRampToValueAtTime(0.001, tt + dur * 1.4);
        o.connect(g); g.connect(output);
        o.start(tt); o.stop(tt + dur * 1.5);
      }
      tt += dur;
    }
    this.musicEndsAt = start + length + 2; // checked against ctx.currentTime in update()
  }
}

export const audio = new AudioEngine();
