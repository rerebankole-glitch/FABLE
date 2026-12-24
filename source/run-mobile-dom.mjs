import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:8123/',
  pretendToBeVisual: true,
});
const w = dom.window;
for (const key of [
  'window', 'document', 'navigator', 'Node', 'Text', 'Comment', 'DocumentFragment', 'Element', 'HTMLElement',
  'HTMLButtonElement', 'Event', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame',
  'MutationObserver', 'SVGElement', 'Blob', 'URL', 'localStorage', 'history', 'location',
]) {
  if (w[key] === undefined) continue;
  try { globalThis[key] = w[key]; }
  catch { Object.defineProperty(globalThis, key, { value: w[key], configurable: true, writable: true }); }
}
w.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { run } = await import('./dist/mobile.dom.test.mjs');
try {
  await run(w.document);
} finally {
  dom.window.close();
  for (const handle of process._getActiveHandles()) {
    if (handle.constructor?.name === 'MessagePort') handle.unref?.();
  }
}
