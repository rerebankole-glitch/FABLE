/**
 * Run every test suite, and keep going when one fails.
 *
 * The old `npm test` was one long `a && b && c` chain, which stops at the first non-zero exit. Three
 * long-standing sun-shadow assertions fail on main, so every suite registered *after* them never ran
 * at all -- new tests could be added and silently not execute. This runner executes them all and
 * reports a single honest total.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const suites = JSON.parse(readFileSync(new URL('./test-suites.json', import.meta.url), 'utf8'));
const results = [];
for (const s of suites) {
  const r = spawnSync('npm', ['run', '-s', s], { encoding: 'utf8' });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const m = /^(\d+) passed, (\d+) failed$/m.exec(out);
  const passed = m ? Number(m[1]) : 0;
  const failed = m ? Number(m[2]) : (r.status === 0 ? 0 : 1);
  results.push({ name: s, passed, failed, crashed: !m && r.status !== 0 });
  if (!m && r.status !== 0) console.log(`\n!! ${s} crashed (exit ${r.status})\n${out.slice(-800)}`);
}

const tp = results.reduce((a, r) => a + r.passed, 0);
const tf = results.reduce((a, r) => a + r.failed, 0);
const crashed = results.filter((r) => r.crashed);
console.log(`\n=== ${results.length} suites, ${tp} passed, ${tf} failed`);
for (const r of results) if (r.failed || r.crashed) console.log(`   ${r.name}: ${r.passed} passed, ${r.failed} failed${r.crashed ? ' (crashed)' : ''}`);
process.exit(tf > 0 || crashed.length > 0 ? 1 : 0);
