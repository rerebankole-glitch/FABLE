import {
  SOUND_RANGE, UNDERWATER_CUTOFF, UNDERWATER_GAIN, VoiceLimiter,
  caveMoodStep, linearAttenuation, occlusion, soundRangeFor, vanillaPitch,
} from '../src/game/audio/Soundscape';

let passed = 0;
const ok = (condition: boolean, message: string): void => {
  if (!condition) throw new Error('FAIL: ' + message);
  passed++;
  console.log('PASS ' + message);
};

// ---- range: vanilla's default is 16 blocks, and it is per family -----------------------------
ok(SOUND_RANGE === 16, 'a plain world sound carries 16 blocks, as vanilla attenuation distance does');
ok(soundRangeFor('step.grass') === 16, 'a footstep carries the default 16 blocks');
ok(soundRangeFor('ui.click') === 0, 'interface sound has no world range at all');
ok(soundRangeFor('thunder') > 100, 'thunder is heard from much further away than a footstep');
ok(soundRangeFor('explosion') > soundRangeFor('place.stone'), 'an explosion carries further than a block being placed');
ok(soundRangeFor('mob.boss') > soundRangeFor('mob.cow'), 'a boss is heard further off than a cow');
ok(soundRangeFor('something.unknown') === 16, 'an unlisted sound falls back to the default range');

// ---- linear falloff: 1 at the source, 0 at the edge, straight line between --------------------
ok(Math.abs(linearAttenuation(0) - 1) < 1e-9, 'a sound at your own feet is at full volume');
ok(Math.abs(linearAttenuation(8) - 0.5) < 1e-9, 'halfway to its range a sound is at half volume');
ok(Math.abs(linearAttenuation(16)) < 1e-9, 'at the edge of its range a sound is silent');
ok(linearAttenuation(20) === 0, 'beyond its range a sound is not heard at all');
ok(Math.abs(linearAttenuation(5, 10) - 0.5) < 1e-9, 'the range given is the range used');
let straight = true;
for (let d = 1; d < 16; d++) {
  const a = linearAttenuation(d), b = linearAttenuation(d + 1);
  if (Math.abs((a - b) - (1 / 16)) > 1e-9) straight = false;
}
ok(straight, 'the falloff is a straight line, not a curve (vanilla attenuation is linear)');

// ---- wall occlusion: subtle, saturating, and nothing at all in the open ----------------------
ok(occlusion(0).gain === 1 && occlusion(0).cutoff === 20000, 'nothing between you and the sound changes nothing');
ok(occlusion(1).gain < 1 && occlusion(1).cutoff < 20000, 'one block in the way dulls the sound slightly');
ok(occlusion(3).gain < occlusion(1).gain, 'more stone in the way dulls it more');
ok(occlusion(99).gain === occlusion(4).gain, 'the effect saturates instead of silencing a sound behind a wall');
ok(occlusion(3).gain > 0.4, 'a muffled sound is still audible (this is a subtle effect on purpose)');

// ---- underwater ---------------------------------------------------------------------------------
ok(UNDERWATER_CUTOFF < 1200, 'under water the world is low-passed well down');
ok(UNDERWATER_GAIN < 1 && UNDERWATER_GAIN > 0.4, 'under water the world is quieter but still there');

// ---- voice limiting -----------------------------------------------------------------------------
{
  const limiter = new VoiceLimiter({ perName: 3, window: 0.05, maxVoices: 28 });
  let started = 0;
  for (let i = 0; i < 20; i++) if (limiter.request('dig.stone', 100, 0.5)) started++;
  ok(started === 3, 'twenty copies of one mining sound in one frame start only three voices');
  limiter.reset();
  let spread = 0;
  for (let i = 0; i < 20; i++) if (limiter.request('dig.stone', 100 + i * 0.1, 0.5)) spread++;
  ok(spread === 20, 'the same sound spread over time is never refused');
}
{
  const limiter = new VoiceLimiter({ perName: 8, window: 0.05, maxVoices: 4 });
  let started = 0;
  for (let i = 0; i < 10; i++) if (limiter.request('mob.' + i, 1 + i, 0.1)) started++;
  ok(started <= 4, 'there is a ceiling on how many sounds are in the air at once');
  limiter.reset();
  ok(limiter.inFlight === 0, 'resetting forgets the voices in the air');
}
{
  const limiter = new VoiceLimiter({ perName: 8, window: 0.05, maxVoices: 2 });
  ok(limiter.request('a', 1, 0.9), 'a loud sound is let in');
  ok(limiter.request('b', 2, 0.9), 'a second loud sound is let in');
  ok(!limiter.request('c', 3, 0.05), 'a quiet sound is refused when the air is full');
  limiter.release(); limiter.release();
  ok(limiter.request('c', 4, 0.05), 'once voices finish there is room again');
  ok(!limiter.request('d', 5, 0), 'a silent sound is never started');
}

// ---- cave mood ----------------------------------------------------------------------------------
{
  // standing in daylight in the open: the counter never fills, so no cave sound ever plays
  let mood = 0, played = false;
  for (let i = 0; i < 20000; i++) { const s = caveMoodStep(mood, 0, 0, 0.05); mood = s.mood; if (s.play) played = true; }
  ok(!played && mood === 0, 'daylight in the open never fills the cave mood');

  // a lit mine: enclosed but bright, so it barely moves
  mood = 0; played = false;
  for (let i = 0; i < 20000; i++) { const s = caveMoodStep(mood, 0.1, 1, 0.05); mood = s.mood; if (s.play) played = true; }
  ok(!played, 'a well-lit mine does not fill the cave mood');

  // deep and dark: it fills, and it takes a while -- a cavern noise every few seconds would be maddening
  mood = 0; let firstAt = -1;
  for (let i = 0; i < 200000; i++) { const s = caveMoodStep(mood, 1, 1, 0.05); mood = s.mood; if (s.play && firstAt < 0) firstAt = i * 0.05; }
  ok(firstAt > 30, `a dark cave takes ${firstAt.toFixed(0)}s of darkness before the first cavern noise`);
  ok(firstAt < 600, 'but it does arrive inside a normal mining session');

  // each cavern noise empties the counter, so the next one is a long way off again
  const played2 = caveMoodStep(0.999, 1, 1, 10);
  ok(played2.play && played2.mood === 0, 'a cavern noise empties the mood counter, as vanilla does');

  // nonsense in, sanity out
  const bad = caveMoodStep(NaN, NaN, NaN, NaN);
  ok(bad.mood === 0 && !bad.play, 'bad numbers leave the mood untouched instead of poisoning it');
}

// ---- pitch variation ------------------------------------------------------------------------------
{
  let lo = 9, hi = 0, sum = 0;
  const n = 4000;
  let seed = 12345;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < n; i++) { const p = vanillaPitch(rand); lo = Math.min(lo, p); hi = Math.max(hi, p); sum += p; }
  ok(lo >= 0.599 && hi <= 1.401, 'the pitch stays inside vanilla\'s +-0.4 band');
  ok(Math.abs(sum / n - 1) < 0.02, 'the pitch variation is centred on 1, so nothing drifts sharp or flat');
}

console.log(`\n${passed} passed, 0 failed`);
