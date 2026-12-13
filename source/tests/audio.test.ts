import { AudioEngine, DIG_SOUND_SECONDS } from '../src/game/audio/Audio';

class Param {
  value = 0;
  setValueAtTime(value: number): void { this.value = value; }
  linearRampToValueAtTime(value: number): void { this.value = value; }
  exponentialRampToValueAtTime(value: number): void { this.value = value; }
}

class Node {
  connect(): void {}
}

class FakeContext {
  currentTime = 10;
  state = 'running';
  stops: number[] = [];

  createGain() { return Object.assign(new Node(), { gain: new Param() }); }
  createBufferSource() {
    const ctx = this;
    return Object.assign(new Node(), {
      playbackRate: new Param(),
      buffer: null as AudioBuffer | null,
      loop: false,
      start(time: number) { this.startedAt = time; },
      stop(time: number) { ctx.stops.push(time - (this.startedAt ?? time)); },
      startedAt: undefined as number | undefined,
    });
  }
  createBiquadFilter() { return Object.assign(new Node(), { type: 'lowpass', frequency: new Param(), Q: new Param() }); }
  createOscillator() {
    return Object.assign(new Node(), {
      type: 'sine',
      frequency: new Param(),
      start() {},
      stop: (time: number) => { this.stops.push(time - this.currentTime); },
    });
  }
}

const ok = (condition: boolean, message: string): void => {
  if (!condition) throw new Error('FAIL: ' + message);
  console.log('PASS ' + message);
};

const context = new FakeContext();
const engine = new AudioEngine();
Object.assign(engine, {
  ctx: context as unknown as AudioContext,
  enabled: true,
  noiseBuf: {} as AudioBuffer,
  buses: Object.fromEntries(['music', 'env', 'weather', 'mobs', 'blocks', 'ui', 'player'].map((name) => [name, new Node()])),
});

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

console.log('\n7 passed, 0 failed');
