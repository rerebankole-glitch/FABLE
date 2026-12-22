import { build } from 'esbuild';

await build({
  entryPoints: ['tests/menu.dom.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  outfile: 'dist/menu.dom.test.mjs',
  logLevel: 'error',
  plugins: [{
    name: 'stub-vite-worker',
    setup(b) {
      b.onResolve({ filter: /\?(worker|inline|url)/ }, (args) => ({ path: args.path, namespace: 'stub-vite' }));
      b.onLoad({ filter: /.*/, namespace: 'stub-vite' }, () => ({ contents: 'export default class StubWorker {};', loader: 'js' }));
    },
  }],
});
console.log('built dist/menu.dom.test.mjs');
