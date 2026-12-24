import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';

const stub = {
  name: 'stub-worker', setup(b) {
    b.onResolve({ filter: /worker\?worker&inline$/ }, (a) => ({ path: a.path, namespace: 'stubw' }));
    b.onLoad({ filter: /.*/, namespace: 'stubw' }, () => ({ contents: 'export default class {};', loader: 'js' }));
  },
};
const NODE_SHIM = `{
  const noop = () => undefined;
  const ctx = new Proxy({}, { get(_t, p) {
    if (p === 'createImageData') return (a, b) => ({ data: new Uint8ClampedArray(a * b * 4), width: a, height: b });
    if (p === 'getImageData') return (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
    if (p === 'measureText') return () => ({ width: 10 });
    if (p === 'canvas') return undefined;
    return noop;
  }, set() { return true; } });
  const canvas = () => ({ width: 0, height: 0, style: {}, className: '', getContext: () => ctx, toDataURL: () => 'data:,' });
  globalThis.document = { createElement: () => canvas(), createElementNS: () => ({ style: {} }), documentElement: { style: { setProperty: noop }, classList: { toggle: noop } }, addEventListener: noop, removeEventListener: noop };
  globalThis.window = { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }) };
  globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
}`;
await build({ stdin: { contents: NODE_SHIM + "\nawait import('./dist/firstperson.test.mjs');", resolveDir: process.cwd(), loader: 'js' }, bundle: true, platform: 'node', format: 'esm', outfile: 'dist/firstperson.run.mjs', logLevel: 'warning', target: 'node20' });
await build({ entryPoints: ['tests/firstperson.test.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'dist/firstperson.test.mjs', logLevel: 'warning', target: 'node20', plugins: [stub] });
execFileSync('node', ['dist/firstperson.run.mjs'], { stdio: 'inherit' });
