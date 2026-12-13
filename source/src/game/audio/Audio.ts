import { settings } from '../core/Settings';

type Bus = 'music' | 'env' | 'weather' | 'mobs' | 'blocks' | 'ui' | 'player';
/** Sound kinds that belong to the player's own actions (routed to the 'player' mixer bus). */
const PLAYER_CUES = new Set(['hurt', 'death', 'eat', 'levelup', 'orb', 'pickup', 'drop', 'select', 'inv', 'jump', 'land', 'swing', 'splash', 'swim', 'shield', 'bow']);

interface PlayOpts { pos?: [number, number, number]; volume?: number; pitch?: number; bus?: Bus }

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
  private musicEndsAt = 0;
  private nextMusic = 420 + Math.random() * 480; // first track lands 7-15 min in, like the reference
  // File-backed soundtrack: `music/manifest.json` lists the mp3s shipped next to the page (the
  // deployed game has five in game/music). The old hard-coded list lived in code, so a build without
  // the folder spent eight seconds requesting five 404s before falling back; a manifest makes
  // "soundtrack installed / not installed" a readable state instead of a guess.
  private static FILE_VOLUME = 0.5; // mastered tracks are louder than the generative pads
  private tracks: string[] = [];
  private fileEl: HTMLAudioElement | null = null;
  private fileReady = false;
  private fileFailAt = 0;
  private fileDead = false; // a file attempt failed: use generative pieces for the rest of this session
  private trackI = -1;
  // Title-screen music. Vanilla starts a random menu track 1-30 s after the menu appears, keeps it
  // playing across the other menu screens, and stops it when a world starts loading.
  private menuMode = false;
  // Every oscillator belonging to the current generative piece. Without this, stopping the music
  // only flipped a flag: the already-scheduled notes kept sounding for another minute, so a menu
  // theme bled into the world or a cave drone followed you back to the title screen.
  private pieceNodes: OscillatorNode[] = [];
  private caveTimer = 10;
  private windPhase = 0;
  private duckLevel = 1;

  /** Duck the block/mob buses (used underwater); UI and music are unaffected. */
  private duck(level: number): void {
    if (level === this.duckLevel || !this.ctx) return;
    this.duckLevel = level;
    const s = settings.value;
    this.buses.blocks.gain.setTargetAtTime(s.blockVolume * level, this.ctx.currentTime, 0.25);
    this.buses.mobs.gain.setTargetAtTime(s.mobVolume * level, this.ctx.currentTime, 0.25);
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
    this.buses = { music: ctx.createGain(), env: ctx.createGain(), weather: ctx.createGain(), mobs: ctx.createGain(), blocks: ctx.createGain(), ui: ctx.createGain(), player: ctx.createGain() };
    for (const b of Object.values(this.buses)) b.connect(this.master);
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
    this.applyVolumes();
    this.enabled = true;
    void this.loadTrackManifest();
    // The first gesture may be the very click that starts the menu timer: reset the wait so the
    // piece lands a second or two later instead of after the pre-gesture countdown.
    if (this.menuMode && !this.musicPlaying) {
      this.musicTimer = 0;
      this.nextMusic = 0.8 + Math.random() * 2.2;
    }
  }

  /** Read `music/manifest.json`; missing/empty is a valid answer, not an error. */
  private async loadTrackManifest(): Promise<void> {
    try {
      const url = new URL('music/manifest.json', document.baseURI).href;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const list: unknown = await res.json();
      if (!Array.isArray(list)) return;
      this.tracks = list.filter((n): n is string => typeof n === 'string' && !!n.trim());
    } catch { /* no soundtrack installed */ }
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    const s = settings.value;
    this.master.gain.value = s.masterVolume;
    this.buses.music.gain.value = s.musicVolume;
    this.buses.env.gain.value = s.envVolume;
    this.buses.weather.gain.value = s.weatherVolume * s.envVolume;
    this.buses.mobs.gain.value = s.mobVolume * this.duckLevel;
    this.buses.blocks.gain.value = s.blockVolume * this.duckLevel;
    this.buses.ui.gain.value = s.uiVolume;
    this.buses.player.gain.value = s.playerVolume * this.duckLevel;
    if (this.fileEl) this.fileEl.volume = AudioEngine.FILE_VOLUME * s.musicVolume * s.masterVolume;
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

  private out(opts: PlayOpts, bus: Bus): AudioNode | null {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    if (opts.pos) {
      const dx = opts.pos[0] - this.listenerPos[0], dy = opts.pos[1] - this.listenerPos[1], dz = opts.pos[2] - this.listenerPos[2];
      if (dx * dx + dy * dy + dz * dz > 40 * 40) return null; // out of earshot: caller skips synthesis
      const p = ctx.createPanner();
      p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 3; p.maxDistance = 40; p.rolloffFactor = 1.2;
      if (p.positionX) { p.positionX.value = opts.pos[0]; p.positionY.value = opts.pos[1]; p.positionZ.value = opts.pos[2]; }
      else (p as any).setPosition(opts.pos[0], opts.pos[1], opts.pos[2]);
      g.connect(p); p.connect(this.buses[opts.bus ?? bus]);
    } else g.connect(this.buses[opts.bus ?? bus]);
    return g;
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
  }

  private tone(dest: AudioNode, t: number, dur: number, type: OscillatorType, f0: number, f1: number, gain: number, attack = 0.005): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  play(name: string, opts: PlayOpts = {}): void {
    if (!this.ctx || !this.enabled) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;
    const p = opts.pitch ?? 1;
    const [kind, mat] = name.split('.');
    // player action cues get their own mixer channel; weather loops (rain/wind) hang off the weather bus
    const bus: Bus = kind === 'ui' || kind === 'click' ? 'ui' : kind === 'mob' ? 'mobs' : kind === 'env' ? 'env'
      : PLAYER_CUES.has(kind) ? 'player' : 'blocks';
    const d = this.out(opts, bus);
    if (!d) return;
    const r = () => 0.9 + Math.random() * 0.2;
    switch (kind) {
      case 'step': this.stepSound(d, t, mat, p * r()); break;
      case 'dig': this.digSound(d, t, mat, p * r(), 0.5); break;
      case 'break': this.digSound(d, t, mat, p * r() * 0.8, 1.2); this.noise(d, t, 0.25, 'lowpass', 900 * p, 0.7, 0.5); break;
      case 'place': this.digSound(d, t, mat, p * r() * 0.9, 0.9); break;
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
  private digSound(d: AudioNode, t: number, mat: string, p: number, amp: number): void {
    switch (mat) {
      case 'stone': this.noise(d, t, 0.11, 'bandpass', 1350 * p, 1.2, 0.34 * amp, 0.002); this.tone(d, t, 0.06, 'square', 360 * p, 180, 0.07 * amp); break;
      case 'wood': this.tone(d, t, 0.12, 'triangle', 300 * p, 150, 0.34 * amp, 0.002); this.noise(d, t, 0.10, 'bandpass', 1900 * p, 0.9, 0.30 * amp); break;
      case 'grass': case 'plant': this.noise(d, t, 0.16, 'bandpass', 2550 * p, 0.7, 0.34 * amp, 0.004); this.noise(d, t + 0.02, 0.10, 'highpass', 5000, 1, 0.12 * amp); break;
      // sand is a bright hiss, barely low at all
      case 'sand': case 'snow': this.noise(d, t, 0.17, 'highpass', 4200 * p, 0.7, 0.32 * amp, 0.006); this.noise(d, t, 0.15, 'bandpass', 4900 * p, 0.6, 0.18 * amp, 0.008); break;
      case 'gravel': this.noise(d, t, 0.16, 'bandpass', 1900 * p, 0.7, 0.38 * amp, 0.003); this.noise(d, t + 0.02, 0.09, 'highpass', 3600, 1, 0.14 * amp); break;
      case 'glass': this.noise(d, t, 0.2, 'highpass', 2500 * p, 1, 0.4 * amp, 0.002); this.tone(d, t, 0.1, 'sine', 2200 * p, 1800, 0.15 * amp); break;
      case 'cloth': this.noise(d, t, 0.12, 'lowpass', 500 * p, 0.8, 0.3 * amp, 0.01); break;
      case 'liquid': this.noise(d, t, 0.25, 'lowpass', 900, 0.7, 0.3 * amp, 0.03, 300); break;
      case 'metal': this.tone(d, t, 0.18, 'triangle', 900 * p, 700, 0.25 * amp, 0.002); this.tone(d, t, 0.25, 'sine', 2200 * p, 2100, 0.08 * amp, 0.002); this.noise(d, t, 0.06, 'highpass', 2000, 1, 0.2 * amp); break;
      case 'leaves': this.noise(d, t, 0.16, 'bandpass', 1300 * p, 0.6, 0.3 * amp, 0.01); this.noise(d, t + 0.04, 0.12, 'highpass', 3000, 1, 0.1 * amp); break;
      default: this.noise(d, t, 0.1, 'bandpass', 1200 * p, 1, 0.3 * amp);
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

  /** Per-frame update: ambience loops & music scheduling */
  /**
   * Per-frame ambience. `wind` 0..1 (storm strength / altitude), `underwater` toggles the muffled water loop.
   * All loops are created once and only their gains are automated, so this is allocation-free after warm-up.
   */
  update(dt: number, rainIntensity: number, underground: boolean, night: boolean, inVoid: boolean, wind = 0, underwater = false): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    // wind bed: filtered noise whose cutoff wanders slowly; silent underground, swells with storms
    if (!this.windGain) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.5;
      this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.Q.value = 0.7; this.windFilter.frequency.value = 350;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      src.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.buses.weather);
      src.start();
    }
    const windTarget = underground || inVoid || underwater ? 0 : 0.03 + wind * 0.22 + rainIntensity * 0.06;
    this.windGain.gain.setTargetAtTime(windTarget, ctx.currentTime, 1.2);
    this.windPhase += dt * (0.15 + wind * 0.6);
    this.windFilter!.frequency.setTargetAtTime(300 + Math.sin(this.windPhase) * 120 + wind * 250, ctx.currentTime, 0.5);
    // underwater: low rumble with a slow wobble, everything else ducks
    if (!this.waterGain) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.25;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
      this.waterGain = ctx.createGain(); this.waterGain.gain.value = 0;
      this.waterLfo = ctx.createOscillator(); this.waterLfo.frequency.value = 0.4;
      const lg = ctx.createGain(); lg.gain.value = 60; this.waterLfo.connect(lg); lg.connect(f.frequency); this.waterLfo.start();
      src.connect(f); f.connect(this.waterGain); this.waterGain.connect(this.buses.env);
      src.start();
    }
    this.waterGain.gain.setTargetAtTime(underwater ? 0.5 : 0, ctx.currentTime, 0.3);
    this.duck(underwater ? 0.35 : 1);
    // rain loop
    if (rainIntensity > 0.02) {
      if (!this.rainSrc) {
        this.rainSrc = ctx.createBufferSource(); this.rainSrc.buffer = this.noiseBuf; this.rainSrc.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500;
        this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
        this.rainSrc.connect(f); f.connect(this.rainGain); this.rainGain.connect(this.buses.weather);
        this.rainSrc.start();
      }
      this.rainGain!.gain.setTargetAtTime(rainIntensity * (underground ? 0.08 : 0.35), ctx.currentTime, 0.5);
    } else if (this.rainSrc) {
      this.rainGain!.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      const src = this.rainSrc; this.rainSrc = null;
      setTimeout(() => { try { src.stop(); } catch { /* */ } }, 1500);
    }
    // cave / ambient one-shots
    this.caveTimer -= dt;
    if (this.caveTimer <= 0) {
      this.caveTimer = 12 + Math.random() * 25;
      if (underwater) { /* muffled: no surface one-shots */ }
      else if (underground || inVoid) this.play(Math.random() < 0.6 ? 'env.cave' : 'env.drip', { volume: 0.8, bus: 'env' });
      else if (rainIntensity > 0.5 || wind > 0.5) this.play('env.gust', { volume: 0.7, bus: 'env' });
      else if (night) this.play(Math.random() < 0.7 ? 'env.cricket' : 'env.owl', { volume: 0.6, bus: 'env' });
      else if (Math.random() < 0.6) this.play('env.bird', { volume: 0.5, bus: 'env' });
      else this.play('env.wind', { volume: 0.5, bus: 'env' });
      if (underground) this.caveTimer *= 0.7; // caves are busier
    }
    this.mood = inVoid ? 'void' : underground ? 'cave' : night ? 'night' : 'day';
    // music
    // - file track: stalls >8s without 'canplay' mean files are unusable -> generative forever
    if (this.fileEl && !this.fileReady && !this.fileEl.error && ctx.currentTime - this.fileFailAt > 8) this.killFileMusic();
    // - a ready-but-paused file track usually means play() was blocked: retry each frame until allowed
    if (this.fileEl && this.fileReady && this.fileEl.paused && !this.fileEl.ended) { const p = this.fileEl.play(); if (p) p.catch(() => { /* keep retrying */ }); }
    // - generative pieces end on a schedule; file tracks end via their 'ended' event
    if (this.musicPlaying && !this.fileEl && ctx.currentTime >= this.musicEndsAt) { this.musicPlaying = false; this.nextMusic = 420 + Math.random() * 480; }
    this.musicTimer += dt;
    if (!this.musicPlaying && this.musicTimer > this.nextMusic) {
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
    this.stopPieceNodes();
    this.fileReady = false;
    this.musicPlaying = false;
    this.musicTimer = 0;
    this.nextMusic = 420 + Math.random() * 480;
    this.trackI = -1;
  }

  // ------------------------------------------------------------------ title-screen music

  /**
   * Enter menu mode and schedule the first menu piece 1-3 s from now (vanilla waits 1-30 s).
   * Safe to call on every menu transition: it never restarts a piece that is already playing.
   */
  startMenuMusic(): void {
    this.menuMode = true;
    if (this.musicPlaying) return;
    if (!this.ctx) {
      // No gesture yet: the App-level unlock listener creates the context, and init() resets the wait.
      this.musicTimer = 0;
      this.nextMusic = 1 + Math.random() * 3;
      return;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.musicTimer = 0;
    this.nextMusic = 1 + Math.random() * 3;
  }

  /** Leave menu mode (a world is starting). Never touches an in-game track if no menu was active. */
  stopMenuMusic(): void {
    if (!this.menuMode) return;
    this.menuMode = false;
    if (this.fileEl) { try { this.fileEl.pause(); } catch { /* ignore */ } this.fileEl = null; }
    this.stopPieceNodes();
    this.fileReady = false;
    this.musicPlaying = false;
    this.musicTimer = 0;
    // Hand the scheduler back to the in-game cadence: a world must never start its first track on
    // the menu's 1-3 s timer.
    this.nextMusic = 420 + Math.random() * 480;
  }

  /**
   * Menu clock. The menu has no Game.update() loop, so App drives this on a coarse interval.
   * Only the generative soundtrack runs here: menu pieces are long and unhurried, and a gap of
   * 35-85 s keeps the title screen quiet enough that the panorama still feels like a place.
   */
  menuTick(dt: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || !this.menuMode || ctx.state === 'suspended') return;
    if (this.musicPlaying) {
      if (!this.fileEl && ctx.currentTime >= this.musicEndsAt) {
        this.musicPlaying = false;
        this.musicTimer = 0;
        this.nextMusic = 35 + Math.random() * 50;
      }
      return;
    }
    this.musicTimer += dt;
    if (this.musicTimer > this.nextMusic) {
      this.musicTimer = 0;
      this.playMusicPiece(true);
    }
  }

  /** Silence and release every oscillator scheduled by the current generative piece. */
  private stopPieceNodes(): void {
    for (const o of this.pieceNodes) { try { o.stop(); } catch { /* already stopped */ } }
    this.pieceNodes.length = 0;
  }

  /** Start the next piece: repository track when files work, otherwise a generative piece. */
  private startMusic(): void {
    if (!this.fileDead && this.prepareFileTrack()) return; // the file starts itself once playable
    this.playMusicPiece();
  }

  /** Create an <audio> element for the next repository track (returns false when unsupported). */
  private prepareFileTrack(): boolean {
    const ctx = this.ctx!;
    if (!this.tracks.length) return false;
    let url: string;
    try {
      this.trackI = (this.trackI + 1) % this.tracks.length;
      // Relative to the page, so it works wherever the game is deployed next to its music/ folder.
      url = new URL('music/' + encodeURIComponent(this.tracks[this.trackI]) + '.mp3', document.baseURI).href;
    } catch { this.fileDead = true; return false; }
    let el: HTMLAudioElement;
    try { el = new Audio(url); } catch { this.fileDead = true; return false; }
    el.preload = 'auto';
    const s = settings.value;
    el.volume = AudioEngine.FILE_VOLUME * s.musicVolume * s.masterVolume;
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
      // Silence between tracks. This was 20-80 s, which meant music was playing for most of a
      // session -- the opposite of how the reference game uses it. Vanilla's music is a rare event:
      // roughly 10-20 minutes between pieces, so the world is usually just its own ambience and a
      // track lands as punctuation. Constant music also fights the environment sounds (wind, water,
      // mobs) for attention, which is a large part of "the music feels wrong".
      this.musicTimer = 0; this.nextMusic = 420 + Math.random() * 480; // ~7-15 min of quiet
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

  /**
   * A piano-ish voice: a fast-struck fundamental with a few quiet harmonics and a long exponential
   * tail, sent mostly to the reverb. C418's pieces are built from exactly this kind of soft, roomy
   * key sound rather than from sustained sines, which is why the old "melody" read as a pad with a
   * tune hummed over it.
   */
  private piano(t: number, f: number, dur: number, gain: number): void {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    const dry = ctx.createGain(); dry.gain.value = 0.45;
    const wet = ctx.createGain(); wet.gain.value = 1.1;
    out.connect(dry); dry.connect(this.buses.music);
    out.connect(wet); wet.connect(this.reverb);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.4;
    lp.connect(out);
    for (const [mult, amp] of [[1, 1], [2, 0.34], [3, 0.13], [4, 0.055]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      o.detune.value = (Math.random() - 0.5) * 5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain * amp, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
      o.connect(g); g.connect(lp);
      o.start(t); o.stop(t + dur + 0.05);
      this.pieceNodes.push(o);
    }
  }

  /** Soft sub-octave root under a chord; felt more than heard. */
  private bass(t: number, f: number, dur: number, gain: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
    o.connect(g); g.connect(lp); lp.connect(this.buses.music);
    o.start(t); o.stop(t + dur + 0.1);
    this.pieceNodes.push(o);
  }

  /**
   * Generative piece. `menu` selects the title-screen variant: slower, longer, major-key and with
   * more air between notes. Vanilla menu writing (Beginning 2, Moog City 2) is unhurried piano over
   * a warm pad, so the menu variant leans on those two voices and keeps percussion out entirely.
   */
  private playMusicPiece(menu = false): void {
    const ctx = this.ctx!;
    this.stopPieceNodes();
    this.musicPlaying = true;
    const mood = menu ? 'menu' : this.mood;
    const scales: Record<string, number[]> = {
      menu: [0, 2, 4, 7, 9, 11, 14, 16],
      day: [0, 2, 4, 7, 9, 12, 14, 16],
      night: [0, 3, 5, 7, 10, 12, 15, 17],
      cave: [0, 2, 3, 7, 8, 12, 14, 15],
      void: [0, 1, 5, 6, 10, 12, 13, 17],
    };
    const scale = scales[mood];
    const root = menu ? 174.61 : mood === 'cave' || mood === 'void' ? 110 : mood === 'night' ? 146.83 : 196;
    const length = menu ? 100 + Math.random() * 45 : 55 + Math.random() * 40;
    const start = ctx.currentTime + 0.5;
    const bus = this.buses.music;
    const freq = (deg: number, oct = 0) => root * Math.pow(2, (scale[((deg % scale.length) + scale.length) % scale.length] + 12 * (oct + Math.floor(deg / scale.length))) / 12);
    const prog = menu ? [0, 3, 4, 2, 3, 0] : mood === 'night' ? [0, 2, 3, 2] : mood === 'cave' || mood === 'void' ? [0, 0, 2, 0] : [0, 3, 4, 2];
    // ---- pads: one slow chord per bar, deliberately quieter than the piano
    let tt = start;
    let bar = 0;
    while (tt < start + length) {
      const dur = menu ? 9 + Math.random() * 4 : 7 + Math.random() * 4;
      const deg = prog[bar % prog.length];
      const gain = menu ? 0.030 : mood === 'cave' || mood === 'void' ? 0.040 : 0.034;
      [0, 2, 4, menu ? 6 : 7].forEach((iv, i) => {
        const o = ctx.createOscillator(); o.type = i === 0 ? 'triangle' : 'sine';
        o.frequency.value = freq(deg + iv, -1) * (1 + (Math.random() - 0.5) * 0.004);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = menu ? 760 : 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, tt);
        g.gain.linearRampToValueAtTime(gain, tt + dur * 0.42);
        g.gain.linearRampToValueAtTime(0, tt + dur);
        o.connect(f); f.connect(g); g.connect(bus); g.connect(this.reverb);
        o.start(tt); o.stop(tt + dur + 0.1);
        this.pieceNodes.push(o);
      });
      // root under the chord, two octaves down
      if (bar % 2 === 0) this.bass(tt, freq(deg, -2), dur * 0.9, menu ? 0.030 : 0.026);
      tt += dur * 0.88;
      bar++;
    }
    // ---- melody: a walk, never a run. Rests are part of the phrase, not accidents.
    tt = start + (menu ? 6 : 4);
    let deg = menu ? 4 : 5;
    while (tt < start + length - 6) {
      const step = Math.floor(Math.random() * 5) - 2;
      deg = Math.max(2, Math.min(10, deg + step));
      const gap = menu ? [2.6, 3.4, 4.2, 5.2] : [1.3, 1.8, 2.4, 3.1];
      const dur = gap[Math.floor(Math.random() * gap.length)];
      if (Math.random() < (menu ? 0.72 : 0.78)) {
        const oct = mood === 'cave' || mood === 'void' ? 0 : 1;
        this.piano(tt, freq(deg, oct), dur * (menu ? 1.8 : 1.4), menu ? 0.062 : 0.055);
      }
      tt += dur;
    }
    // ---- an occasional high bell, far back in the reverb, to open up the top end
    for (let b = start + 14; b < start + length - 10; b += 22 + Math.random() * 20) {
      this.piano(b, freq(deg + 4, 2), 4.5, 0.014);
    }
    this.musicEndsAt = start + length + 2; // checked against ctx.currentTime in update()
  }
}

export const audio = new AudioEngine();
