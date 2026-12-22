// Pixel-art GUI sprites, generated at startup and exposed as CSS custom properties (data-URI PNGs).
// Everything is drawn from tiny palette-indexed bitmaps so the split web build stays compact and asset-light.

type Palette = Record<string, string>;

function bitmap(rows: string[], palette: Palette, scale = 1): string {
  const h = rows.length, w = rows[0].length;
  const c = document.createElement('canvas');
  c.width = w * scale; c.height = h * scale;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const col = palette[rows[y][x]];
    if (!col) continue;
    ctx.fillStyle = col;
    ctx.fillRect(x * scale, y * scale, scale, scale);
  }
  return `url("${c.toDataURL('image/png')}")`;
}

// HUD sprites traced pixel-exactly from vanilla 1.21.9 GUI textures (heart/food/armor/air/crosshair).
const HEART_FULL = [
  '.........',
  '..XX.XX..',
  '.XbXXXXX.',
  '.XXXXXXX.',
  '.aXXXXXa.',
  '..aXXXa..',
  '...aXa...',
  '....a....',
  '.........',
];
const HEART_FULL_PAL: Palette = {"X": "#ff1313", "a": "#bb1313", "b": "#ffc8c8"};
const HEART_HALF = [
  '.........',
  '..XX.....',
  '.XbXX....',
  '.XXXX....',
  '.aXXX....',
  '..aXX....',
  '...aX....',
  '....a....',
  '.........',
];
const HEART_HALF_PAL: Palette = {"X": "#ff1313", "a": "#bb1313", "b": "#ffc8c8"};
const HEART_BG = [
  '..aa.aa..',
  '.aXXaXXa.',
  'aXXXXXXXa',
  'aXXXXXXXa',
  'aXXXXXXXa',
  '.aXXXXXa.',
  '..aXXXa..',
  '...aXa...',
  '....a....',
];
const HEART_BG_PAL: Palette = {"X": "#282828", "a": "#000000"};
const HEART_FULL_BLINK = [
  '.........',
  '..XX.XX..',
  '.XbXXXXX.',
  '.XXXXXXX.',
  '.aXXXXXa.',
  '..aXXXa..',
  '...aXa...',
  '....a....',
  '.........',
];
const HEART_FULL_BLINK_PAL: Palette = {"X": "#ffa1a1", "a": "#dea1a1", "b": "#ffe3e3"};
const HEART_HALF_BLINK = [
  '.........',
  '..XX.....',
  '.XbXX....',
  '.XXXX....',
  '.aXXX....',
  '..aXX....',
  '...aX....',
  '....a....',
  '.........',
];
const HEART_HALF_BLINK_PAL: Palette = {"X": "#ffa1a1", "a": "#dea1a1", "b": "#ffe3e3"};
const HEART_BG_BLINK = [
  '..aa.aa..',
  '.aXXaXXa.',
  'aXXXXXXXa',
  'aXXXXXXXa',
  'aXXXXXXXa',
  '.aXXXXXa.',
  '..aXXXa..',
  '...aXa...',
  '....a....',
];
const HEART_BG_BLINK_PAL: Palette = {"X": "#282828", "a": "#ffffff"};
const HEART_FULL_HC = [
  '.........',
  '..XX.XX..',
  '.XaXXXaX.',
  '.XaaXaaX.',
  '.bXaXaXb.',
  '..bXXXb..',
  '...bXb...',
  '....b....',
  '.........',
];
const HEART_FULL_HC_PAL: Palette = {"X": "#ff1313", "a": "#600707", "b": "#bb1313"};
const HEART_HALF_HC = [
  '.........',
  '..XX.....',
  '.XaXX....',
  '.XaaX....',
  '.bXaX....',
  '..bXX....',
  '...bX....',
  '....b....',
  '.........',
];
const HEART_HALF_HC_PAL: Palette = {"X": "#ff1313", "a": "#600707", "b": "#bb1313"};
const HEART_BG_HC = [
  '..aa.aa..',
  '.aXXaXXa.',
  'aXXXXXXXa',
  'aXXXXXXXa',
  'aXXXXXXXa',
  '.aXXXXXa.',
  '..aXXXa..',
  '...aXa...',
  '....a....',
];
const HEART_BG_HC_PAL: Palette = {"X": "#282828", "a": "#000000"};
const HEART_FULL_HC_BLINK = [
  '.........',
  '..XX.XX..',
  '.XaXXXaX.',
  '.XaaXaaX.',
  '.bXaXaXb.',
  '..bXXXb..',
  '...bXb...',
  '....b....',
  '.........',
];
const HEART_FULL_HC_BLINK_PAL: Palette = {"X": "#ffa1a1", "a": "#b78f8f", "b": "#dea1a1"};
const HEART_HALF_HC_BLINK = [
  '.........',
  '..XX.....',
  '.XaXX....',
  '.XaaX....',
  '.bXaX....',
  '..bXX....',
  '...bX....',
  '....b....',
  '.........',
];
const HEART_HALF_HC_BLINK_PAL: Palette = {"X": "#ffa1a1", "a": "#b78f8f", "b": "#dea1a1"};
const DRUM_FULL = [
  '.........',
  '..Xd.....',
  '.XfXa....',
  '.dXaba...',
  '..ecbb...',
  '...ecc...',
  '......g..',
  '.......h.',
  '.........',
];
const DRUM_FULL_PAL: Palette = {"X": "#d42a2a", "a": "#b88458", "b": "#9d6d43", "c": "#7b512d", "d": "#b21818", "e": "#613c1b", "f": "#dfb18f", "g": "#e2d5aa", "h": "#fff7dc"};
const DRUM_HALF = [
  '.........',
  '...X.....',
  '..baX....',
  '...cad...',
  '...XXe...',
  '....fg...',
  '......h..',
  '.......i.',
  '.........',
];
const DRUM_HALF_PAL: Palette = {"X": "#b21818", "a": "#d42a2a", "b": "#e8c4a4", "c": "#d7977a", "d": "#b88458", "e": "#9d6d43", "f": "#613c1b", "g": "#7b512d", "h": "#e2d5aa", "i": "#fff7dc"};
const DRUM_BG = [
  '..XX.....',
  '.XaaX....',
  'XaaaaX...',
  'XaaaaaX..',
  '.XaaaaX..',
  '..XaaaX..',
  '...XXXaXX',
  '......XaX',
  '......XX.',
];
const DRUM_BG_PAL: Palette = {"X": "#000000", "a": "#282828"};
const DRUM_FULL_HUNGER = [
  '.........',
  '..Xb.....',
  '.XeXc....',
  '.bXfdc...',
  '..gahd...',
  '...iaa...',
  '......j..',
  '.......k.',
  '.........',
];
const DRUM_FULL_HUNGER_PAL: Palette = {"X": "#5f0d0d", "a": "#946e32", "b": "#2d0202", "c": "#748458", "d": "#5f6d43", "e": "#dfb67d", "f": "#928458", "g": "#805e25", "h": "#ad8343", "i": "#403c1b", "j": "#e2c945", "k": "#ffeb7e"};
const DRUM_HALF_HUNGER = [
  '.........',
  '...X.....',
  '..caX....',
  '...bad...',
  '...XXe...',
  '....fg...',
  '......b..',
  '.......h.',
  '.........',
];
const DRUM_HALF_HUNGER_PAL: Palette = {"X": "#2d0202", "a": "#5f0d0d", "b": "#e2c945", "c": "#dfb67d", "d": "#748458", "e": "#5f6d43", "f": "#403c1b", "g": "#7b512d", "h": "#ffeb7e"};
const DRUM_BG_HUNGER = [
  '..XX.....',
  '.XaaX....',
  'XaaaaX...',
  'XaaaaaX..',
  '.XaaaaX..',
  '..XaaaX..',
  '...XXXaXX',
  '......XaX',
  '......XX.',
];
const DRUM_BG_HUNGER_PAL: Palette = {"X": "#12410b", "a": "#282828"};
const ARMOR_FULL = [
  '.aa...aa.',
  'acXa.acXa',
  'aXXXaXXXa',
  'abXXXXXba',
  '.aXXXXXa.',
  '.aXXXXXa.',
  '.aXXXXXa.',
  '.abbbbba.',
  '..aaaaa..',
];
const ARMOR_FULL_PAL: Palette = {"X": "#b8b9c4", "a": "#000000", "b": "#696a70", "c": "#e6e7f2"};
const ARMOR_HALF = [
  '.XX...XX.',
  'XdbX.XaaX',
  'XbbbXaaaX',
  'XcbbXaaaX',
  '.XbbXaaX.',
  '.XbbXaaX.',
  '.XbbXaaX.',
  '.XccXaaX.',
  '..XXXXX..',
];
const ARMOR_HALF_PAL: Palette = {"X": "#000000", "a": "#3d3d3d", "b": "#b8b9c4", "c": "#696a70", "d": "#e6e7f2"};
const ARMOR_BG = [
  '.aa...aa.',
  'aXXa.aXXa',
  'aXXXaXXXa',
  'aXXXXXXXa',
  '.aXXXXXa.',
  '.aXXXXXa.',
  '.aXXXXXa.',
  '.aXXXXXa.',
  '..aaaaa..',
];
const ARMOR_BG_PAL: Palette = {"X": "#3d3d3d", "a": "#000000"};
const BUBBLE = [
  '...XXX...',
  '..XaaaX..',
  '.Xa...aX.',
  'Xa.cc..bX',
  'Xa.c...bX',
  'Xa.....bX',
  '.Xa...bX.',
  '..XbbbX..',
  '...XXX...',
];
const BUBBLE_PAL: Palette = {"X": "#000000", "a": "#0094ff", "b": "#56b8ff", "c": "#d1ebff"};
const BUBBLE_BURST = [
  '....X....',
  'X...X..X.',
  'aX..a.Xa.',
  '.a....a..',
  '.........',
  'X......XX',
  'a.X....aa',
  '.Xa...X..',
  '.a....a..',
];
const BUBBLE_BURST_PAL: Palette = {"X": "#0094ff", "a": "#000000"};
const BUBBLE_POP = [
  '.........',
  '.........',
  '...XXX...',
  '..XbbaX..',
  '..XbaaX..',
  '..XaaaX..',
  '...XXX...',
  '.........',
  '.........',
];
const BUBBLE_POP_PAL: Palette = {"X": "#000000", "a": "#282828", "b": "#406580"};
const CROSSHAIR = [
  '...............',
  '...............',
  '...............',
  '.......X.......',
  '.......X.......',
  '.......X.......',
  '.......X.......',
  '...XXXXXXXXX...',
  '.......X.......',
  '.......X.......',
  '.......X.......',
  '.......X.......',
  '...............',
  '...............',
  '...............',
];
const CROSSHAIR_PAL: Palette = {"X": "#ffffff"};

// 22x15 crafting arrow
const ARROW = [
  '..............XX......',
  '..............XaX.....',
  '..............XaaX....',
  '..............XaaaX...',
  'XXXXXXXXXXXXXXXaaaaX..',
  'XaaaaaaaaaaaaaaaaaaaX.',
  'XaaaaaaaaaaaaaaaaaaaaX',
  'XaaaaaaaaaaaaaaaaaaaX.',
  'XXXXXXXXXXXXXXXaaaaX..',
  '..............XaaaX...',
  '..............XaaX....',
  '..............XaX.....',
  '..............XX......',
  '......................',
  '......................',
];
// 14x14 furnace flame
const FIRE = [
  '......X.......',
  '.....XfX......',
  '.....XfX..X...',
  '....XffX.XfX..',
  '....XffXXffX..',
  '...XfffXfffX..',
  '..XfffffffffX.',
  '..XffyyyfffX..',
  '.XffyyyyyffX..',
  '.XfyyywyyyfX..',
  '.XfyywwwyyfX..',
  '..XfyywwyyfX..',
  '..XffyyyyffX..',
  '...XXXXXXXX...',
];
// 16x16 dirt tile for menu backgrounds (vanilla dirt tones, deterministic noise): #79553a base
// with the lighter/darker flecks vanilla's dirt.png carries, instead of the old muddy browns.
function dirtTile(): string {
  const shades = ['#79553a', '#866043', '#5d4129', '#95755b', '#6e4c34'];
  const rows: string[] = [];
  let s = 1337;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let y = 0; y < 16; y++) {
    let r = '';
    for (let x = 0; x < 16; x++) { const v = rnd(); r += v < 0.42 ? 'a' : v < 0.68 ? 'b' : v < 0.86 ? 'c' : v < 0.95 ? 'd' : 'e'; }
    rows.push(r);
  }
  return bitmap(rows, { a: shades[0], b: shades[1], c: shades[2], d: shades[3], e: shades[4] }, 4);
}
// 16x16 grass-block side used as the default world icon
function worldIconTile(): string {
  const rows: string[] = [];
  let s = 4242;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let y = 0; y < 16; y++) {
    let r = '';
    for (let x = 0; x < 16; x++) {
      const v = rnd();
      if (y < 3 || (y === 3 && v < 0.6) || (y === 4 && v < 0.25)) r += v < 0.5 ? 'g' : 'G';
      else r += v < 0.42 ? 'a' : v < 0.68 ? 'b' : v < 0.86 ? 'c' : 'd';
    }
    rows.push(r);
  }
  return bitmap(rows, { g: '#91bd59', G: '#7fae4c', a: '#79553a', b: '#866043', c: '#5d4129', d: '#95755b' }, 4);
}

// 16x16 empty-slot silhouettes (armour pieces, shield, off-hand) drawn as a slightly darker grey on the slot
const SIL_HELMET = [
  '................',
  '................',
  '.....XXXXXX.....',
  '....XXXXXXXX....',
  '...XXXXXXXXXX...',
  '...XXXXXXXXXX...',
  '...XXXXXXXXXX...',
  '...XXXXXXXXXX...',
  '...XXX....XXX...',
  '...XXX....XXX...',
  '...XXX....XXX...',
  '...XXXX..XXXX...',
  '................',
  '................',
  '................',
  '................',
];
const SIL_CHEST = [
  '................',
  '..XXXX....XXXX..',
  '..XXXXX..XXXXX..',
  '..XXXXXXXXXXXX..',
  '..XX.XXXXXX.XX..',
  '..XX.XXXXXX.XX..',
  '.....XXXXXX.....',
  '.....XXXXXX.....',
  '.....XXXXXX.....',
  '.....XXXXXX.....',
  '.....XXXXXX.....',
  '.....XXXXXX.....',
  '.....XXXXXX.....',
  '................',
  '................',
  '................',
];
const SIL_LEGS = [
  '................',
  '...XXXXXXXXXX...',
  '...XXXXXXXXXX...',
  '...XXXXXXXXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '...XXXX..XXXX...',
  '................',
  '................',
];
const SIL_BOOTS = [
  '................',
  '................',
  '................',
  '................',
  '...XXX....XXX...',
  '...XXX....XXX...',
  '...XXX....XXX...',
  '...XXX....XXX...',
  '...XXX....XXX...',
  '..XXXX....XXXX..',
  '.XXXXX....XXXXX.',
  '.XXXXX....XXXXX.',
  '.XXXXX....XXXXX.',
  '................',
  '................',
  '................',
];
const SIL_SHIELD = [
  '................',
  '...XXXXXXXXXX...',
  '...X........X...',
  '...X........X...',
  '...X........X...',
  '...X........X...',
  '...X........X...',
  '...X........X...',
  '...X........X...',
  '....X......X....',
  '.....X....X.....',
  '......X..X......',
  '.......XX.......',
  '................',
  '................',
  '................',
];

// 16x16 recipe book (red cover, pale pages, dark spine, gold ribbon)
const BOOK = [
  '................',
  '.oooooooooooooo.',
  '.oGgggPooPgggGo.',
  '.ogpppPooPpppGo.',
  '.ogPPPPooPPPPGo.',
  '.ogpppPooPpppGo.',
  '.ogPPPPooPPPPGo.',
  '.ogpppPooPpppGo.',
  '.ogPPPPooPPPPGo.',
  '.ogpppPooPpppGo.',
  '.ogPPPPooPPPPGo.',
  '.oGGGGPooPGGGGo.',
  '.oooooorroooooo.',
  '..ooooorrooooo..',
  '.......rr.......',
  '................',
];

let installed = false;
/** Generate all sprites once and install them as CSS variables on :root. */
export function installSprites(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const root = document.documentElement.style;
  // Hearts/hunger/armour/bubbles: pixel-exact vanilla 1.21.9 sprites (9x9), incl. the blinking
  // variants vanilla swaps in at low health and the hunger variants it uses while starving.
  const set = (k: string, v: string) => root.setProperty(k, v);
  const dpr = Math.max(1, Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 3));
  const hud = Math.max(1, Math.round(dpr));
  set('--spr-heart-bg', bitmap(HEART_BG, HEART_BG_PAL, hud));
  set('--spr-heart-full', bitmap(HEART_FULL, HEART_FULL_PAL, hud));
  set('--spr-heart-half', bitmap(HEART_HALF, HEART_HALF_PAL, hud));
  set('--spr-heart-full-blink', bitmap(HEART_FULL_BLINK, HEART_FULL_BLINK_PAL, hud));
  set('--spr-heart-half-blink', bitmap(HEART_HALF_BLINK, HEART_HALF_BLINK_PAL, hud));
  set('--spr-heart-bg-blink', bitmap(HEART_BG_BLINK, HEART_BG_BLINK_PAL, hud));
  set('--spr-heart-hc-bg', bitmap(HEART_BG_HC, HEART_BG_HC_PAL, hud));
  set('--spr-heart-hc-full', bitmap(HEART_FULL_HC, HEART_FULL_HC_PAL, hud));
  set('--spr-heart-hc-half', bitmap(HEART_HALF_HC, HEART_HALF_HC_PAL, hud));
  set('--spr-heart-hc-full-blink', bitmap(HEART_FULL_HC_BLINK, HEART_FULL_HC_BLINK_PAL, hud));
  set('--spr-heart-hc-half-blink', bitmap(HEART_HALF_HC_BLINK, HEART_HALF_HC_BLINK_PAL, hud));
  set('--spr-drum-bg', bitmap(DRUM_BG, DRUM_BG_PAL, hud));
  set('--spr-drum-full', bitmap(DRUM_FULL, DRUM_FULL_PAL, hud));
  set('--spr-drum-half', bitmap(DRUM_HALF, DRUM_HALF_PAL, hud));
  set('--spr-drum-bg-hunger', bitmap(DRUM_BG_HUNGER, DRUM_BG_HUNGER_PAL, hud));
  set('--spr-drum-full-hunger', bitmap(DRUM_FULL_HUNGER, DRUM_FULL_HUNGER_PAL, hud));
  set('--spr-drum-half-hunger', bitmap(DRUM_HALF_HUNGER, DRUM_HALF_HUNGER_PAL, hud));
  set('--spr-armor-bg', bitmap(ARMOR_BG, ARMOR_BG_PAL, hud));
  set('--spr-armor-full', bitmap(ARMOR_FULL, ARMOR_FULL_PAL, hud));
  set('--spr-armor-half', bitmap(ARMOR_HALF, ARMOR_HALF_PAL, hud));
  set('--spr-bubble', bitmap(BUBBLE, BUBBLE_PAL, hud));
  set('--spr-bubble-burst', bitmap(BUBBLE_BURST, BUBBLE_BURST_PAL, hud));
  set('--spr-bubble-pop', bitmap(BUBBLE_POP, BUBBLE_POP_PAL, hud));
  set('--spr-crosshair', bitmap(CROSSHAIR, CROSSHAIR_PAL, hud));
  set('--spr-arrow', bitmap(ARROW, { X: '#4c4c4c', a: '#8b8b8b' }, 1));
  set('--spr-arrow-big-off', bitmap(ARROW, { X: '#3f3f3f', a: '#8b8b8b' }, 2));
  set('--spr-arrow-big-on', bitmap(ARROW, { X: '#3f3f3f', a: '#ffffff' }, 2));
  set('--spr-fire-off', bitmap(FIRE, { X: '#3f3f3f', f: '#6f6f6f', y: '#8b8b8b', w: '#a0a0a0' }, 2));
  set('--spr-fire-on', bitmap(FIRE, { X: '#3f3f3f', f: '#ff6a00', y: '#ffb300', w: '#ffee80' }, 2));
  set('--spr-book', bitmap(BOOK, { o: '#330b0b', G: '#a02020', g: '#c93939', p: '#f5e9cf', P: '#d9c49c', r: '#e8b23a' }, 2));
  const silPal = { X: '#5f5f5f' };
  set('--sil-helmet', bitmap(SIL_HELMET, silPal, 2));
  set('--sil-chest', bitmap(SIL_CHEST, silPal, 2));
  set('--sil-legs', bitmap(SIL_LEGS, silPal, 2));
  set('--sil-boots', bitmap(SIL_BOOTS, silPal, 2));
  set('--sil-shield', bitmap(SIL_SHIELD, silPal, 2));
  set('--dirt-tile', dirtTile());
  set('--world-icon-tile', worldIconTile());
}
