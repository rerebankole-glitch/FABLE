// Sync the built site into the repository's legacy branch-root Pages output.
// When Pages is switched to Actions, the deploy workflow publishes source/site-dist directly instead.
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const sourceRoot = new URL('..', import.meta.url).pathname;
const repoRoot = join(sourceRoot, '..');
const builtSite = join(sourceRoot, 'site-dist');

if (!existsSync(join(builtSite, 'index.html')) || !existsSync(join(builtSite, 'game', 'index.html'))) {
  throw new Error('site-dist is missing the built landing page or game; run `npm run build:site` first');
}
const builtWorker = join(builtSite, 'sw.js');
if (!existsSync(builtWorker)) throw new Error('site-dist/sw.js is missing');

// Keep a copy of the complete deployment directory for manual hosting/downloads too.
const archivedSite = join(repoRoot, 'site-dist');
rmSync(archivedSite, { recursive: true, force: true });
cpSync(builtSite, archivedSite, { recursive: true });

// Replace only the legacy branch-root public output; preserve source/, music/, packages, reports and
// other repository files. The Actions deployment publishes site-dist/ directly, not this root copy.
for (const name of ['assets', 'game']) rmSync(join(repoRoot, name), { recursive: true, force: true });
for (const name of readdirSync(builtSite)) {
  cpSync(join(builtSite, name), join(repoRoot, name), { recursive: true, force: true });
}

console.log(`Copied ${readdirSync(builtSite).length} site entries into the legacy branch-root output.`);
console.log('Include these generated root files in the publishing PR while Pages uses its branch-root source.');
console.log('When Pages uses GitHub Actions, .github/workflows/deploy-pages.yml publishes source/site-dist on main pushes.');
