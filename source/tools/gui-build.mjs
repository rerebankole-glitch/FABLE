// Bundle the GUI texture generator. Kept separate from the art:* scripts because it needs the same
// @napi-rs/canvas path the other preview tools use.
import { build } from 'esbuild';
await build({
  entryPoints: ['tools/gui-textures.ts'],
  bundle: true, platform: 'node', format: 'esm',
  outfile: 'dist/gui.mjs', logLevel: 'warning',
  external: ['@napi-rs/canvas'],
});
