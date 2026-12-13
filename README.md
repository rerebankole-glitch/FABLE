# FABLE 5.3

An original voxel sandbox adventure that runs entirely in the browser — procedurally generated
world, a block atlas baked from public-domain pixel art and FABLE's own painters, procedural audio.

**Play it:** https://rerebankole-glitch.github.io/FABLE/

FABLE is its own game with its own world and art direction, but it is deliberately shaped like the classic voxel
sandbox it grew out of: the same 16-block textures, the same survival loop, the same feel. Where
this file mentions Minecraft it is as a **reference to measure against**, not a claim of
relationship. FABLE is not affiliated with Mojang or Microsoft.

---

## What's here

| | |
|---|---|
| **Engine** | TypeScript + three.js + React, bundled with Vite |
| **World** | Infinite procedural terrain, 20 biomes, caves, ravines, rivers, structures |
| **Content** | 187 blocks, 265 items, 168 recipes |
| **Art** | Terrain/plant tiles baked from CC0 pixel art into one atlas; furniture, items and effects painted or drawn for the project |
| **Audio** | Synthesised effects plus a bundled original soundtrack |
| **Saves** | IndexedDB, with migration and recovery |
| **Offline** | Installable PWA with a service-worker cache |

---

## Run it

```bash
cd source
npm install
npm run dev        # http://localhost:5173
npm run build      # → source/dist/  (keep the split build together when hosting)
npm run build:single  # → source/dist/fable.html, one self-contained file
npm test           # 4760 assertions
```

The source lives under `source/`. From the repository root, `src/...` paths do not resolve.

### One-file build

`npm run build:single` writes **`dist/fable.html`** — the whole game in a single file: CSS in a
`<style>`, the bundle in an inline `<script type="module">`, and the world-generation worker already
inlined by Vite as a blob. No `./assets/` folder, no network requests, opens straight from
`file://`. 1.6 MB on disk, about 474 KB over the wire once the server gzips it.

The deployed copy is served at `game/fable.html`, so it can be downloaded from the live site rather
than rebuilt. Two things in the packaging are easy to get wrong and are handled in
`tools/build-single.mjs`: the bundle must keep `type="module"` (inlining it as a classic script loses
module semantics), and any `</script>` inside the JS has to be escaped or it closes the tag early.
The inlined script is verified to parse as an ES module unchanged.

## Controls

| Action | Key |
| --- | --- |
| Move / jump / sprint / sneak | WASD / Space / Shift / Ctrl |
| Mine / attack · use / place | Left mouse · Right mouse |
| Inventory · drop · chat & commands | E · Q · T (or `/`) |
| Fly (creative) | F or double-tap Space |
| Screenshot | F2 |
| Debug overlay · pause | F3 · Esc |

Touch devices get a joystick, a look-pad (tap = use, hold = mine) and on-screen buttons. Every key
is rebindable in *Settings → Controls*.

## Commands

`/help /seed /time set <day|night|noon|n> /gamemode <mode> /give <item> [n] /tp x y z`
`/weather <clear|rain|storm> /kill /heal /xp n /summon <mob> /difficulty <d> /spawn /setblock …`

---

## Layout

```
source/src/game/
  core/       types, settings + i18n, Game (loop, input, interaction, saving)
  blocks/     block registry; the procedural texture atlas (the built-in art)
  items/      item registry and icons
  crafting/   recipes, smelting
  world/      terrain generation, biomes, mesher, lighting, structures
  renderer/   shaders, sky and weather, post-processing
  audio/      synthesised effects and the music player
  entities/   mobs, physics, vehicles
  player/     movement, collision, camera
  redstone/   the Spark signal system
  save/       persistence
source/src/ui/          React screens (menu, inventory, settings, HUD)
source/tools/           offline tools: world renderer, tile dump, video auditor
source/reference/       measurements and art references (see below)
```

## The art pipeline

Terrain and plant tiles are real 16×16 pixel art from two **CC0 1.0** packs by
ARoachIFoundOnMyPillow (`source/assets/textures/cc0/`). `npm run art:atlas` bakes them into the
single 512×512 atlas the renderer samples (`source/public/assets/atlas.png`): nearest-neighbour ×2
upscale, neutral greyscale + alpha-128 tint flags for grass/leaves/plants, ores composed over the
stone tile, missing tiles filled from the procedural painters.

The rest of the atlas — furniture, wool, mobs, sprites and the 16-colour families — is still painted
by `blocks/painters.ts` and `blocks/TextureAtlas.ts`. At runtime the baked PNG replaces the painted
pixels; if it cannot be fetched, the painted atlas is complete and the game falls back to it.

Tiles are **32×32** (`TILE_PX`) because the atlas cells stayed 32px when the 16px art was scaled ×2.
Anything that samples a tile must use `TILE_PX` for both the coordinate scale and the row stride —
hardcoding 16 silently shows the top-left quarter.

Provenance and licence details are in `THIRD_PARTY_NOTICES.md`.

`docs/minecraft-feel.md` collects the design research behind the look: 16×16 palette and tiling
rules, shader-pack lighting order, sprint/attack feel, menu-music timing, and the title-screen
panorama/splash conventions — with the source for each and the FABLE change it informed.

## Measuring instead of guessing

`source/reference/mc-video/` records every comparison made against real Minecraft — audio spectral
centres, colour measurements under a fixed light, tile statistics, and the update timeline. Read it
before "fixing" a colour or a sound by eye; the file exists because eyeballing got it wrong
repeatedly.

Tools worth knowing:

```bash
cd source
npx esbuild tools/tile-sheet.ts --bundle --platform=node --format=esm --outfile=dist/t.mjs --external:three
npm run art:atlas                    # rebake the CC0 image atlas after changing the tile map
node dist/t.mjs                      # magnified contact sheet of the real generated tiles
npx esbuild tools/render-world.ts --bundle --platform=node --format=esm --outfile=dist/rw.mjs
node dist/rw.mjs out.png 1337 day    # software raycast of the real world, no GPU
```

Both exist because there is no way to screenshot the live game from a headless environment. They
render the **real** generator, atlas and lighting, so they are valid evidence — unlike a preview
renderer with its own data model.

## Deploying

The site is static and serves from `main`. One command rebuilds the split bundle, the single-file
download, the deployable site and the service worker, then synchronizes every generated root file
(`game/`, `assets/`, `index.html`, `play.html`, `sw.js`):

```bash
cd source
npm run typecheck && npm test     # includes test:site, which verifies every precached file exists
npm run publish:pages
```

`publish:pages` is the only supported deploy path: hand-copying individual files is what left a
service worker pointing at the previous release's asset hashes. Superseded `game/assets/index-*.js`
files are removed automatically because the whole directory is replaced.

---

## Credits

Original code, remaining art and soundtrack. Terrain/plant tiles include CC0 art by
ARoachIFoundOnMyPillow (see `THIRD_PARTY_NOTICES.md`). Minecraft is a trademark of Mojang
Synergies AB; FABLE is an independent work that references it only as a measuring stick.
