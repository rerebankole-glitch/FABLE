import { build } from 'esbuild';

await build({
  entryPoints: ['tests/mobile.dom.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  outfile: 'dist/mobile.dom.test.mjs',
  logLevel: 'error',
});
console.log('built dist/mobile.dom.test.mjs');
