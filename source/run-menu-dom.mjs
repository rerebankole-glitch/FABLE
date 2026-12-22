import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost:8123/',
  pretendToBeVisual: true,
});
const w = dom.window;
for (const key of [
  'window', 'document', 'navigator', 'Node', 'Text', 'Comment', 'DocumentFragment', 'Element', 'HTMLElement',
  'HTMLButtonElement', 'HTMLInputElement', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle',
  'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'SVGElement', 'Blob', 'URL',
  'localStorage', 'history', 'location',
]) {
  if (w[key] === undefined) continue;
  try { globalThis[key] = w[key]; }
  catch { Object.defineProperty(globalThis, key, { value: w[key], configurable: true, writable: true }); }
}
w.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } });
// Menu imports do not draw canvases, but some game modules initialize an icon on demand.
w.HTMLCanvasElement.prototype.getContext = function () {
  const noop = () => undefined;
  return new Proxy({}, { get(_target, prop) {
    if (prop === 'createImageData') return (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height });
    if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
    if (prop === 'measureText') return () => ({ width: 10 });
    if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({ addColorStop: noop });
    return noop;
  }, set() { return true; } });
};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { run } = await import('./dist/menu.dom.test.mjs');
try {
  await run(w.document);
} finally {
  dom.window.close();
  // React's scheduler leaves its Node MessageChannel referenced after the root is unmounted.
  // It has no more work in this standalone DOM smoke test; unref it so node can exit naturally.
  for (const handle of process._getActiveHandles()) {
    if (handle.constructor?.name === 'MessagePort') handle.unref?.();
  }
}
