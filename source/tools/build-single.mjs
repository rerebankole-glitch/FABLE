#!/usr/bin/env node
/**
 * Package the built game as ONE self-contained .html file.
 *
 * `npm run build` emits index.html + assets/index-<hash>.js + assets/style-<hash>.css. That is the
 * right shape for a website -- the browser caches each hash between releases -- but it cannot be
 * emailed, dropped into a chat, or opened from `file://` without the folder travelling with it.
 *
 * This writes a single file with the CSS in a <style> and the JS in a <script type="module">. Two
 * things make that non-trivial:
 *
 *   1. The bundle is a module, and inlining it as a plain <script> would lose module semantics
 *      (top-level `import`/`export`, strict mode by default, deferred execution). It has to keep
 *      `type="module"`. Inline module scripts are fine from http(s) and from file://, because
 *      nothing is *fetched* -- the classic file:// module restriction only applies to external
 *      module files.
 *   2. A literal `</script>` anywhere inside the JS would close the tag early. The bundle is
 *      scanned for it and the sequence is escaped; the same is done for `</style>` in the CSS.
 *
 * The generator worker is already inlined by Vite (`?worker&inline`), so there is no fourth file.
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');

/** Find the one JS and one CSS the build emitted, and check nothing else is referenced. */
function refs(kind) {
  const re = new RegExp(`(?:src|href)="\\.?/?(assets/[A-Za-z0-9_.-]+\\.${kind})"`, 'g');
  return [...html.matchAll(re)].map((m) => m[1]);
}
const jsRefs = refs('js');
const cssRefs = refs('css');
if (jsRefs.length !== 1) throw new Error(`expected exactly one JS chunk in dist/index.html, found ${jsRefs.length}: ${jsRefs.join(', ')}`);
if (cssRefs.length > 1) throw new Error(`expected at most one CSS file, found ${cssRefs.length}`);

const js = readFileSync(join(dist, jsRefs[0]), 'utf8');
const css = cssRefs.length ? readFileSync(join(dist, cssRefs[0]), 'utf8') : '';

// Escape sequences that would terminate the containing tag early.
const safeJs = js.replace(/<\/script/gi, '<\\/script');
const safeCss = css.replace(/<\/style/gi, '<\\/style');

let out = html
  // drop the external tags entirely; they are replaced below
  .replace(/<script[^>]*src="\.?\/?assets\/[^"]*\.js"[^>]*><\/script>\s*/g, '')
  .replace(/<link[^>]*href="\.?\/?assets\/[^"]*\.css"[^>]*>\s*/g, '');

// NOTE: the replacement is a FUNCTION, not a string. `String.replace` interprets `$$`, `$&` and
// friends inside a string replacement, so passing the bundle as a string silently rewrites every
// `$$typeof` in React into `$typeof` and the whole page fails to parse. It cost a build cycle to
// find, and it is invisible in a diff because the damage is in generated output.
if (safeCss) out = out.replace('</head>', () => `<style>${safeCss}</style>\n</head>`);
// The baked block atlas is fetched at boot (`assets/atlas.png`). A single file has no sibling
// assets, so embed it as a data URI; main.tsx prefers `window.__FABLE_ATLAS__` over the fetch.
const atlasPath = join(dist, 'assets', 'atlas.png');
let atlasTag = '';
if (existsSync(atlasPath)) {
  const data = `data:image/png;base64,${readFileSync(atlasPath).toString('base64')}`;
  atlasTag = `<script>window.__FABLE_ATLAS__=${JSON.stringify(data)};</script>\n`;
}
out = out.replace('</head>', () => `${atlasTag}</head>`);
// module scripts are deferred, so the tag can sit in <head> and still run after the DOM exists
out = out.replace('</head>', () => `<script type="module">${safeJs}</script>\n</head>`);

// anything still pointing at ./assets/ would be a file this build did not include
const leftover = [...out.matchAll(/(?:src|href)="\.\/assets\/[^"]*"/g)].map((m) => m[0]);
if (leftover.length) throw new Error(`single file still references external assets: ${leftover.join(', ')}`);

mkdirSync(join(dist), { recursive: true });
const outPath = join(dist, 'fable.html');
writeFileSync(outPath, out);
const bytes = Buffer.byteLength(out);
const gz = gzipSync(Buffer.from(out), { level: 9 }).length;

console.log(`dist/fable.html  ${(bytes / 1024).toFixed(0)} KB  (${(gz / 1024).toFixed(0)} KB gzipped)`);
console.log(`  js ${(Buffer.byteLength(js) / 1024).toFixed(0)} KB inlined, css ${(Buffer.byteLength(css) / 1024).toFixed(0)} KB inlined${atlasTag ? ', atlas embedded' : ''}`);
