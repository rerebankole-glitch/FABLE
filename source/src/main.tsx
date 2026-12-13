import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { installSprites } from './ui/sprites';
import { restoreResourcePack } from './game/core/ResourcePacks';
import { runValidation } from './game/core/Validate';
import { getAtlas } from './game/blocks/TextureAtlas';

/**
 * The block atlas is baked from CC0 pixel art by `npm run art:atlas` and shipped as a static PNG.
 * Load it before the first render so the menu backdrop and the first world frame use the same tiles;
 * if it is missing (a stripped deploy, a failed fetch) the procedurally painted atlas built in the
 * constructor is already complete, so the game still runs.
 */
async function boot(): Promise<void> {
  installSprites();
  const atlas = getAtlas();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const embedded = (globalThis as { __FABLE_ATLAS__?: string }).__FABLE_ATLAS__;
    const url = embedded ?? new URL('assets/atlas.png', document.baseURI).href;
    await atlas.loadImageAtlas(url, ctrl.signal);
  } catch (error) {
    console.warn('Baked texture atlas unavailable; using painted fallback', error);
  } finally {
    clearTimeout(timer);
  }
  // Resource packs are applied after the baked atlas so a pack still overrides the built-in art.
  void restoreResourcePack().catch((error) => console.warn('Resource pack could not be restored', error));
  // Registry sanity check. In dev it runs on boot so a bad block/item/recipe shows up immediately;
  // in production it stays available on demand as `fableValidate()` in the console.
  if (import.meta.env.DEV) { try { runValidation(); } catch (error) { console.error('Registry validation failed', error); } }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary><App /></ErrorBoundary>
    </StrictMode>,
  );
}

void boot();
