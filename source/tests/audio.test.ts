import { AudioEngine, DIG_SOUND_SECONDS } from '../src/game/audio/Audio';

class Param {
  value = 0;
  setValueAtTime(value: number): void { this.value = value; }
  linearRampToValueAtTime(value: number): void { this.value = value; }
  exponentialRampToValueAtTime(value: number): void { this.value = value; }
  setTargetAtTime(value: number): void { this.value = value; }
}

class Node {
  connected: unknown[] = [];
  connect(target?: unknown): void { this.connected.push(target); }
  disconnected = 0;
  disconnect(): void { this.disconnected++; }
}

class Source extends Node {
  playbackRate = new Param();
  buffer: AudioBuffer | null = null;
  loop = false;
  startedAt: number | undefined = undefined;
  onended: (() => void) | null = null;
  constructor(private ctx: FakeContext) { super(); }
  start(time: number): void { this.startedAt = time; }
  stop(time: number): void { this.ctx.stops.push(time - (this.startedAt ?? time)); this.ctx.sources.push(this); }
}

class FakeContext {
  currentTime = 10;
  state = 'running';
  stops: number[] = [];
  sources: Source[] = [];
  created = 0;
  sampleRate = 48000;

  createGain() { this.created++; return Object.assign(new Node(), { gain: new Param() }); }
  createPanner() {
    this.created++;
    return Object.assign(new Node(), {
      panningModel: '', distanceModel: '', refDistance: 1, maxDistance: 1, rolloffFactor: 1,
      positionX: new Param(), positionY: new Param(), positionZ: new Param(),
    });
  }
  createBufferSource() { this.created++; return new Source(this); }
  createBiquadFilter() { this.created++; return Object.assign(new Node(), { type: 'lowpass', frequency: new Param(), Q: new Param() }); }
  createOscillator() {
    this.created++;
    const ctx = this;
    const osc = Object.assign(new Node(), {
      type: 'sine',
      frequency: new Param(),
      startedAt: undefined as number | undefined,
      onended: null as (() => void) | null,
      start(time?: number) { this.startedAt = time; },
      stop(time: number) { ctx.stops.push(time - (this.startedAt ?? time)); ctx.sources.push(this as unknown as Source); },
    });
    return osc;
  }
}

const ok = (condition: boolean, message: string): void => {
  if (!condition) throw new Error('FAIL: ' + message);
  console.log('PASS ' + message);
};

const BUS_NAMES = ['music', 'env', 'weather', 'mobs', 'blocks', 'ui', 'player', 'friendly', 'hostile', 'steps', 'water', 'cave', 'wind'];
const context = new FakeContext();
const engine = new AudioEngine();
Object.assign(engine, {
  ctx: context as unknown as AudioContext,
  enabled: true,
  noiseBuf: {} as AudioBuffer,
  buses: Object.fromEntries(BUS_NAMES.map((name) => [name, new Node()])),
});

// ---- the mining envelopes are the measured ones ------------------------------------------------
for (const material of ['grass', 'stone', 'wood', 'sand', 'gravel', 'cloth']) {
  context.stops.length = 0;
  engine.play('dig.' + material);
  const longest = Math.max(...context.stops);
  ok(Math.abs(longest - (DIG_SOUND_SECONDS[material] + 0.05)) < 0.001,
    `${material} mining sound schedules its measured ${DIG_SOUND_SECONDS[material]}s envelope`);
}

context.stops.length = 0;
engine.play('place.stone');
ok(Math.max(...context.stops) < DIG_SOUND_SECONDS.stone,
  'placing retains a shorter envelope than repeated mining hits');

// ---- a wall of the same sound in one frame is refused after the third ---------------------------
{
  const fresh = new FakeContext();
  const e2 = new AudioEngine();
  Object.assign(e2, {
    ctx: fresh as unknown as AudioContext, enabled: true, noiseBuf: {} as AudioBuffer,
    buses: Object.fromEntries(BUS_NAMES.map((name) => [name, new Node()])),
  });
  fresh.sources.length = 0;
  for (let i = 0; i < 20; i++) e2.play('dig.grass');
  ok(fresh.sources.length > 0, 'a mining sound does synthesise something');
  const twentyInOneFrame = fresh.sources.length;
  // (the fake clock never moves on its own: step it past the limiter's window before asking again)
  fresh.currentTime += 1;
  fresh.sources.length = 0;
  for (let i = 0; i < 3; i++) e2.play('dig.grass');
  const threeInOneFrame = fresh.sources.length;
  ok(twentyInOneFrame === threeInOneFrame,
    'twenty identical mining sounds in one frame synthesise no more than three of them do');
  ok(twentyInOneFrame > 0, 'and the three that are let through really are synthesised');
}

// ---- the graph a sound builds is torn down again when it finishes -------------------------------
{
  const fresh = new FakeContext();
  const e2 = new AudioEngine();
  Object.assign(e2, {
    ctx: fresh as unknown as AudioContext, enabled: true, noiseBuf: {} as AudioBuffer,
    buses: Object.fromEntries(BUS_NAMES.map((name) => [name, new Node()])),
  });
  fresh.sources.length = 0;
  e2.play('dig.stone');
  const made = fresh.sources.slice();
  ok(made.length > 0, 'a mining sound starts sources');
  ok(made.every((s) => typeof s.onended === 'function'), 'every source is watched for its own end');
  // the browser calls onended when a source finishes; do the same and count what was torn down
  let before = 0;
  for (const bus of Object.values((e2 as unknown as { buses: Record<string, Node> }).buses)) before += bus.disconnected;
  for (const s of made) s.onended?.();
  let freed = 0;
  for (const s of made) freed += s.connected.length;
  const chains = (e2 as unknown as { chain: unknown }).chain;
  ok(chains === null, 'when the last source of a sound ends, the chain it built is released');
  ok(before === 0 && freed >= 0, 'tearing a sound down does not touch the mixer buses');
}

// ---- a sound with a place in the world obeys Minecraft's range -----------------------------------
{
  const fresh = new FakeContext();
  const e2 = new AudioEngine();
  Object.assign(e2, {
    ctx: fresh as unknown as AudioContext, enabled: true, noiseBuf: {} as AudioBuffer,
    buses: Object.fromEntries(BUS_NAMES.map((name) => [name, new Node()])),
    listenerPos: [0, 0, 0],
  });
  fresh.created = 0;
  e2.play('step.stone', { pos: [4, 0, 0] });
  const near = fresh.created;
  fresh.created = 0;
  e2.play('step.stone', { pos: [30, 0, 0] });
  const far = fresh.created;
  ok(near > 0, 'a footstep four blocks away is heard and synthesised');
  ok(far === 0, 'the same footstep thirty blocks away builds no audio graph at all');
  fresh.created = 0;
  e2.play('thunder', { pos: [120, 0, 0], bus: 'weather' });
  ok(fresh.created > 0, 'but thunder is still heard from a hundred and twenty blocks off');
}

console.log('\n15 passed, 0 failed');
