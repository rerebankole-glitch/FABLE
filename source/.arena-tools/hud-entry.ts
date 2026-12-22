import { createCanvas, ImageData } from '@napi-rs/canvas';
const captured: Record<string, string> = {};
(globalThis as any).document = {
  documentElement: { style: { setProperty: (k: string, v: string) => { captured[k] = v; } } },
  createElement: (t: string) => (t === 'canvas' ? createCanvas(64, 64) : {}),
};
(globalThis as any).window = globalThis;
import { installSprites } from '../src/ui/sprites';
import { MOBS } from '../src/game/entities/Entities'; // importing registers spawn eggs in this bundle's registry
import { itemPixels } from '../src/game/items/Icons';
try { installSprites(); } catch (e) { console.error('installSprites failed:', e); }
export function spriteData(name: string): string | undefined { return captured[name]; }
export function eggCanvas(id: string): unknown {
  try {
    const img = itemPixels(id) as unknown as { data: Uint8ClampedArray; width: number; height: number };
    const cv = createCanvas(img.width, img.height);
    const ctx = cv.getContext('2d');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    return cv;
  } catch { return null; }
}
export { MOBS };
