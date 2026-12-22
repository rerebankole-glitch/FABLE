# Minecraft reference — video frames and real sound assets

Ground truth used to calibrate FABLE's look and audio. Everything here was **measured**, not
remembered. Keep this file updated when adding new references.

## Where the data came from

- **Video frames** — `PunchTrees-GetWood.gif` (856×480, 50 fps, 6.7 s), a real Minecraft Java
  clip of a tree being chopped. Extracted to PNG at 10 fps with ffmpeg; the frames used are saved
  in this folder.
- **Sound files** — the real vanilla `.ogg` assets, taken from the
  `Xefreh/minecraft-assets-react` repository (9,157 sound files under
  `packages/ui/assets/sounds/`). Six representative files are kept here; the rest are large and
  are not committed.

Note on fetching: `raw.githubusercontent.com` is blocked in this sandbox, but the GitHub
**contents API** works and returns the file as base64 — that is how the `.ogg` files were pulled.

## Codex / block detail

`oak-log-detail.png` is an oak log seen top-down at 2× nearest-neighbour.

What it shows: the bark is **vertical striations**, darker and lighter columns two to three
pixels wide running the full height of the tile, with a dark ring where the side meets the top
face. It is emphatically not random noise — that is the defect to avoid when reworking log tiles.

## Break sequence

`break-sequence.png` and `key-frames.png` show the full chop, nine frames across 3.6 s.

Notable details:

- The hotbar/crosshair layout is the classic one: hearts above, hunger at the right, nine slots,
  selected slot ringed in white.
- The crack overlay is a **cumulative** dark fissure network — each stage is a superset of the
  previous one, growing outward from the centre of the hit face.
- On break, an `Oak Log` label appears briefly at the crosshair and a small floating item icon
  rises toward the hotbar.
- The held item sits low-right and swings in an arc on each hit.

## Real sound measurements

Measured with a Python `wave` reader after converting to mono 44.1 kHz WAV. Brightness is
expressed as **spectral centre**, derived from zero-crossing rate against a calibrated bandpass
reference: `zcr ≈ 2.38 × centre Hz`.

### Mining hits (`dig/`)

| material | real centre | real dur | real RMS | our old centre | verdict |
|----------|-------------|----------|----------|----------------|---------|
| grass    | 2552 Hz     | 0.50 s   | 0.012    | 600 Hz  | 10.6× too dark |
| stone    | 1320 Hz     | 0.49 s   | 0.037    | 1800 Hz | 1.4× too bright |
| wood     | 1834 Hz     | 0.49 s   | 0.044    | 1200 Hz | 1.5× too dark |
| sand     | 4910 Hz     | 0.31 s   | 0.014    | 1200 Hz | 4.1× too dark |
| gravel   | 1894 Hz     | 0.49 s   | 0.024    | 900 Hz  | 2.1× too dark |
| cloth    | 2179 Hz     | 0.20 s   | 0.053    | 500 Hz  | 4.4× too dark |

**The counter-intuitive one: vanilla wood is brighter than vanilla stone.** Bark scrapes; stone
is dull. The old synth had that relationship backwards.

### Footsteps (`step/`)

| material | real centre | real dur | our old centre | verdict |
|----------|-------------|----------|----------------|---------|
| grass    | 7516 Hz     | 0.49 s   | ~700 Hz  | 10.7× too dark |
| stone    | 941 Hz      | 0.61 s   | 1500 Hz  | 1.6× too bright |
| wood     | 1000 Hz     | 0.49 s   | ~900 Hz  | close |
| gravel   | 2893 Hz     | 0.52 s   | 1000 Hz  | 2.9× too dark |

Vanilla footfalls are nearly all about 0.5 s long — noticeably longer than the 0.08–0.16 s the
old synth used. Real vanilla grass steps are extremely quiet (RMS 0.007).

### UI and feedback

| sound        | dur   | RMS   | centre |
|--------------|-------|-------|--------|
| `random_pop` (item pickup) | 0.17 s | 0.099 | 770 Hz |
| `random_click`             | 0.28 s | 0.044 | 1247 Hz |
| `random_orb` (XP)          | 0.77 s | 0.063 | 4454 Hz |
| `random_levelup`           | 1.75 s | 0.080 | 4408 Hz |
| `damage_hit1` (player hurt)| 0.49 s | 0.064 | 3421 Hz |

`random_pop` is the loudest, most in-your-face sound in the game at RMS 0.099 — it should sit
clearly above everything else. XP sounds live around 4.4 kHz, far higher than anything the old
synth produced for them.

## What changed as a result

`digSound` and `stepSound` in `src/game/audio/Audio.ts` were rewritten to these measured centres.
Both carry the numbers in comments so the reasoning survives.

The Round 2 follow-up below addressed these audio gaps: longer, material-specific steps; relative
surface loudness; and measured pickup, XP, and level-up envelopes.

## Colour grading: what was actually wrong

Measuring the shipped screenshot against a real frame narrowed this down carefully, and the
first two conclusions I drew were both wrong. Recording the reasoning so it is not re-litigated.

### The tiles are fine

Comparing our atlas tiles to the **real vanilla textures** (pulled from the same repo, under
`packages/ui/assets/block/`) showed our per-tile colour is already closely matched:

| tile | real mean RGB | ours | saturation ratio |
|---|---|---|---|
| dirt | (134, 96, 67) | (114, 83, 59) | 0.96× |
| oak_planks | (162, 130, 78) | (151, 118, 75) | 0.97× |
| oak_log | (109, 85, 50) | (126, 100, 62) | 0.94× |
| sand | (219, 207, 163) | (186, 170, 134) | 1.09× |
| gravel | (131, 127, 126) | (136, 131, 127) | 1.73× (of a very low base) |

Note most real tiles report saturation 0.000 — because **vanilla ships foliage textures
greyscale and tints them at runtime**. Ours does the same. So tile colour was never the problem.

### The biome tints are also fine

Our plains grass tint was `0x91BD59`; vanilla's plains grass tint is **also `0x91BD59`**. And
vanilla's own on-screen grass measures hue 101.7 while that tint is hue 86.4 — the +15 degrees
comes from vanilla's own sky ambient, which our engine shares (`uSkyTint` is `0xC0D8FF`, and
`grass tint × sky tint` lands at hue **103.0**, against vanilla's 101.7).

I briefly "corrected" these tints toward green before checking this. That was over-correction
and was reverted. **Do not rotate the tint table.**

### The actual defect: two redundant post-process lifts

1. `Shaders.ts` `GRADE`: `mix(vec3(l), col, 1.08)` — an 8% saturation lift applied *after* the
   tint, plus `col * (1.0 + 0.10 * l)` — a further brightness lift.
2. `PostFX.ts` filmic grade: `filmic(c * 1.06)` — a second, independent brightness lift.

Vanilla applies no such lift. It multiplies a greyscale tile by the biome tint and stops. The
GRADE pass now pulls saturation slightly **down** (0.94) and both brightness lifts are gone.

### Measured effect

| | hue | saturation | value |
|---|---|---|---|
| real Minecraft | 101.7 | 0.536 | 0.359 |
| FABLE before | 87.8 | 0.808 | 0.487 |
| FABLE after (predicted) | ~103 | ~0.44 | ~0.37 |

Saturation and value land close to vanilla. Hue is right. The gap is the sky's share of the
frame, not the ground colour.

### Still open

- `tools/render-world.ts` (the offline preview renderer) outputs a **washed-out grey-blue** image
  where foliage reads as stone. It has its own fog/light model that does not match the shader, so
  it is currently useless for judging colour. It is a debugging tool, not shipped code, but it
  cannot be trusted until fixed.
- The shipped screenshots on the site were taken with the old grade and still show the
  over-saturated look. They need regenerating.

---

# Round 2: audio durations, dyeing, ravines

Three separate defects, each measured before and after. All numbers below come from the code in
this repo at the commit that carries this note, not from listening.

## Step sounds were a tenth of a second long

Vanilla's footstep buffers are ~0.49 s. FABLE's synth was emitting 0.08–0.16 s bursts, so a step
read as a click with pitch rather than a footfall. Duration was raised to 0.40–0.46 s per material.

Relative loudness was also flat across materials, which is why every surface sounded alike.
Vanilla's steps are very uneven — grass is nearly inaudible (relative RMS 0.007) while wood is
about six times louder (0.041). The synth now matches that spread instead of firing every material
at the same gain.

| material | was (s) | now (s) | was rel. gain | now rel. gain |
|---|---|---|---|---|
| grass / plant | 0.16 | 0.42 | 0.22 | 0.07 |
| stone | 0.11 | 0.44 | 0.30 | 0.20 |
| wood | 0.10 | 0.40 | 0.30 | 0.20 |
| sand | 0.16 | 0.40 | 0.22 | 0.10 |
| gravel | 0.16 | 0.46 | 0.30 | 0.15 |
| snow | 0.15 | 0.40 | 0.20 | 0.09 |

## Pickup, XP and level-up were at the wrong pitch

| sound | vanilla duration | vanilla centre | FABLE before | FABLE now |
|---|---|---|---|---|
| pickup (`random_pop`) | 0.17 s | ~770 Hz | 0.08 s swept 700→1900 Hz | 0.17 s falling 900→620 Hz |
| XP orb (`random_orb`) | 0.77 s | ~4454 Hz | 0.10 s at 1200–2000 Hz | 0.70 s at 3400–5200 Hz |
| level-up (`random_levelup`) | 1.75 s | ~4408 Hz | 0.36 s arpeggio at 523–1047 Hz | 0.96 s arpeggio at 1047–3136 Hz |

The pickup sweep direction was the real error: vanilla pops *down*, FABLE swept *up*, and an
upward sweep reads as a UI confirmation rather than an item pickup.

## Dyeing (this was the largest cheap feature gap)

`grep -c dye src/game` returned **0** before this change. Vanilla's 16 wool colours were entirely
unreachable.

- 16 dye items (`dye_white` … `dye_black`), 16 dyed wool blocks (ids 139–154), 16 wool tiles.
- All 16 tiles are painted by one `woolWeave(ctx, base)` function, so they share a weave and differ
  only in hue — the way vanilla's set reads. Measured mean colours, sampled from the real atlas:

```
wool_white        rgb(208,211,211)   wool_orange  rgb(216,106,17)   wool_magenta rgb(170,61,161)
wool_light_blue   rgb( 53,160,199)   wool_yellow  rgb(223,178,35)   wool_lime    rgb(101,167,23)
wool_pink         rgb(213,127,155)   wool_gray    rgb( 56, 61, 64)  wool_light_gray rgb(129,129,122)
wool_cyan         rgb( 19,125,132)   wool_purple  rgb(109, 38,156)  wool_blue    rgb( 48, 52,143)
wool_brown        rgb(103, 64, 36)   wool_green   rgb( 76, 99, 24)  wool_red     rgb(145, 35, 30)
wool_black        rgb( 18, 19, 23)
```

17 distinct colours (plain wool plus 16), 0 duplicates, every hue within a few degrees of vanilla's
dye.

Recipes: `wool + dye_<colour>` → `wool_<colour>` (16 recipes), plus 9 one-ingredient dye sources
(three flowers, coal, flint, fern, clay ball, gravel, dead bush). Verified by driving the real
`matchRecipe` matcher: `dead_bush → dye_brown → wool_brown` works end to end.

**Two real bugs this surfaced:**

1. `dye_green` from `tall_grass` — that is a *tile* name, not an item. The registry validator
   caught it; swapped to `fern`.
2. `dye_brown` from `oak_log` — `oak_log` is already the 1-ingredient planks recipe, so a second
   1-ingredient recipe on the same grid cell would shadow one of them. Swapped to `dead_bush`.

Also added a validator rule that block ids must fit the `Uint8Array` chunk store (0–254). The tree
was at id 138 before this change and now reaches 154; nothing was checking the ceiling, and an
overflow would silently wrap to a different block when written into a chunk.

## Ravines were 2-block cracks with a 9-block drop

The old note in this file called this "19 open columns per 4096". That measurement was wrong: it
compared a column's carved surface against `heights[]`, and `heights[]` is written **after**
carving (`heights[i] = Math.max(top, SEA_LEVEL)` with `top` the post-carve surface). The two
numbers were the same number, so every depth read as zero and the carver looked fine.

Measured properly — against the surrounding terrain, over a 512×512 block area at seed 1337:

| | before | after |
|---|---|---|
| cross-sections measured | 6802 | 2009 |
| median width | 9 | 6 |
| **median drop** | **9** | **35** |
| surface coverage | 8.3% | 2.1% |

The real defect was the depth taper. `carve = y > h - 34 * wall` with `wall = 1 - ravineF/0.012`
reaches zero at the band edge, so even columns well inside the band carved almost nothing near its
rim and the canyon collapsed to its centreline — a slot. A floor of 76% depth keeps the walls
near-vertical and the whole band walkable.

The band also had to widen (0.012 → 0.12) to be walkable at all, which on its own would have
carpeted 8.3% of the surface in canyons. Rarity is now carried by a separate low-frequency gate
(`mush` noise, > 0.55) so width and rarity are independent knobs instead of the same one.

Guarded by `tests/ravine.test.ts` (5 assertions on width, depth, count and coverage).

---

# Round 3: the other two colour families

Dyeing landed in round 2 with wool only. Vanilla's 16-colour system actually covers three block
families, and two of them were still missing: **stained glass** (1.7, Changed the World, 2013) and
**carpets** (1.6, Horse Update, 2013).

Both are now generated from the same colour table as wool, so the three families cannot drift:

- **48 new tiles** (16 stained glass, 16 carpet). All three families measure 16/16 distinct colours
  sampled from the real atlas. Atlas is at 181 of 256 slots.
- **32 new blocks** — ids 155–170 (stained glass) and 171–186 (carpet). Blocks 187, items 261,
  recipes 168.
- Stained glass copies plain glass's flags exactly (`opaque: false`, `cullSame: true`, no drops) and
  its painter is deliberately flat — a tinted pane with a bevel and two specular streaks, not a
  grained texture, because vanilla's stained glass has no grain.
- Carpet uses the existing `box` shape at `[0, 0, 0, 1, 0.0625, 1]`, which the collider already
  honours, so it is a walkable 1/16 slab with no new physics code.

Recipes: `glass + dye_<colour>` → stained glass, and `wool_<colour> x2` → 3 carpets. Carpets yield
3 because vanilla does, so one dye covers a room's worth of floor.

## FABLE against the full 2009–2026 timeline

The reference doc's update table was rewritten from a full version history after the video only
had room for headline names; it now runs from Pre-Classic through 26.4 Deep Freeze.

Audited against that list, the gaps that remain — in the same priority order as before:

| | status |
|---|---|
| dyeing | **done** (wool, stained glass, carpet) |
| the Nether | missing — single dimension |
| minecarts | missing |
| pistons | **partial** — the Shunt block extends visually but does not move blocks |
| bundles / shulkers | missing |
| hoppers, comparators, droppers, observers | missing |
| beacons, anvils | missing |
| banners, armour stands | missing |
| concrete, glazed terracotta | missing |
| elytra, tridents, crossbows | missing |
| villager workstation blocks (smithing, loom, stonecutter, …) | missing |
| bees / honey | missing |

That list is long, but most of it is furniture: single blocks with one behaviour each. The three
items that change how the game *plays* rather than what it contains are the Nether, minecarts and a
working piston — and pistons are the cheapest of those, because the Shunt already exists as a block
and only the block-moving step is absent.

---

# Round 4: texture tonal structure, and a measurement error worth remembering

## The art direction, from Mojang rather than from guesswork

Minecraft's texture overhaul was led by Jasper Boerstra ("Jappa"). His stated rules, from the
2018 Minecraft.net interview and the 2025 Vibrant Visuals coverage:

- **Crisp, not blurred.** The main note on his Version 2 textures was that they looked *blurry*
  from over-use of anti-aliasing. Version 3 cut it back and made things "crisper and more flatter".
- **Consistency above all.** One set of rules, one palette, one level of detail across a pack.
- **Fewer cubes.** Voxel-y objects clash with 16px blocks.
- **Shadows stay pixelated.** In Vibrant Visuals, Mojang specifically rejected soft/realistic
  shadows and made them pixelated to match the blocks.

That last point is the key one for "why do their images look better": the modern screenshots are
about *light and depth* — sun shadows, water reflection — while keeping the pixel structure. It is
not higher-resolution textures.

## What was actually wrong with ours

Measured against a real Minecraft stone crop: **mean 0.40, std 0.103, ~53 distinct tones**.

Our stone, before this round: **mean 0.456, std 0.079, 6 distinct tones.**

Only six tones in a 16×16 tile is the whole story. It is why a stone wall read as loud grey
checkerboard rather than as rock: with six values, every neighbouring pixel is a visible step.
Vanilla's 53 tones means adjacent pixels differ by only ~4/255, so the surface reads smooth.

Three changes, in `blocks/painters.ts` (the **live** painter file — see below):

1. `STEPS` 7 → 40, so the scatter field can express more than a handful of values.
2. Stone ramps widened from 9 to 24 entries, so a fine quantisation has something to land on.
3. The scatter weights were inverted. Broad drift was 0.34 and per-pixel jitter 0.66, which draws
   a checkerboard; real stone varies *smoothly*. Rebalanced to 0.52 drift / 0.40 grain.

Result: **mean 0.456, std 0.094, 34 tones, neighbour-delta 0.020** against vanilla's 0.015.
A first attempt overshot into 0.9/0.10 — that made every material a soft fog blob, the exact
opposite failure, so the balance matters more than either extreme.

## Two bugs the tiles were hiding

**Sand had black fly specks.** The live painter stamped `toneAt(RAMPS.sand, 0.30)` — a tone from
the deep-shadow end — onto 6% of all pixels. Measured spread across the tile was 45%; now 34%, and
the grain is 3.5% darker than its neighbours instead of 45%.

**The world renderer was sampling the wrong texture.** `tools/render-world.ts` hardcoded `16` for
both the tile coordinate scale and the row stride while tiles are `TILE_PX` (32). Every surface in
every preview render showed only the top-left *quarter* of its tile, repeated. That made every
material look coarser and blockier than the real texture and made the preview useless for judging
art — which is exactly the "preview renderer is not valid evidence" note from an earlier round,
now explained. Fixed to use `TILE_PX`.

## Two files, one live

`paintTile()` in `blocks/painters.ts` claims **51** tiles — every terrain material. The other
**130** (furniture, plants, sprites, the 16-colour families) fall through to `TextureAtlas.ts`.

An edit to sand in `TextureAtlas.ts` produced *no change at all*, because that painter never runs.
There is now a note in the file. **Check which file owns a tile before tuning it.**

## The mistake that cost the most time here

Tone statistics were first collected with `N` hardcoded to 16 while tiles are 32px wide. Reading a
32-wide buffer 16 pixels at a time produces a **fake sawtooth** in any row statistic. That artefact
was then read as a real striping bug, and three separate changes were made chasing it before the
stride was found. The tile was fine.

The lesson is not "measure" — it was measured. It is that a suspiciously regular pattern in
pixel statistics is more likely a stride or aliasing error in the *measurement* than a real defect
in the art. Print the actual pixel grid before acting on a histogram.

## Also

- **Mipmaps.** The atlas used `NearestFilter` for minification with `generateMipmaps = false`.
  Distant blocks therefore aliased into crawling shimmer across every far surface — the biggest
  "looks cheap" tell in a wide shot. Now `NearestMipmapLinearFilter` (512×512 atlas is power of
  two, so mipmaps are valid) with 4× anisotropy. Magnification stays nearest, so blocks stay crisp
  up close, which is the part Jappa is right about.
- **Render distance.** Default was 6 chunks (96 blocks); now 8 (128). Vanilla defaults to 12 and
  the screenshots players share are usually 12–16. Depth is the largest single contributor to a
  vista reading as open rather than boxed in.
- **Music pacing.** Tracks were 20–80 s apart, so music played for most of a session. The
  reference game uses music as a rare event — roughly 10–20 minutes apart — leaving the world's own
  ambience in charge the rest of the time. Now 7–15 minutes.
- **The shader added blue to shadows.** The grade's shadow term was `- vec3(0.006, 0.003, -0.010)`,
  i.e. +0.010 blue, which turns neutral grey stone purple. Reduced to +0.002 and redistributed.

## Round 5 — baked sun shadows, and four ways a shadow can be wrong

Follow-up F asked why the item icons looked bad and to make the engine better. The icon answer was
that the art was fine — the preview tool was rounding coordinates — but the shadow work produced a
proper catalogue of subtle failure modes, all of which *look plausible* while being wrong. This is
worth recording because none of them threw an error and three of the four produced a picture.

### The feature

Reference Minecraft lights a face by `dot(normal, sun)` and nothing else. Vibrant Visuals adds real
cast shadows and deliberately made them **pixelated** to sit with the art. A shadow map is the
obvious implementation and the wrong one for a voxel engine: a second pass, a framebuffer, a matrix
per frame, and a filtered edge that then has to be quantised back into blocks. The terrain is
already in hand at mesh time, so the shadow is baked into the existing per-vertex shade channel
(AO × face shading × sun visibility). Free at draw time, blocky by construction, no new state.

### The four wrong versions

1. **Per-vertex voxel DDA.** Correct, and 1.06 s per chunk against an 87 ms mesh. A sun ray only
   cares about the tallest opaque block in each column, so the region collapses to one heightmap
   and a ray becomes a handful of comparisons: 5.5 ms.

2. **A point in its own shadow.** Every vertex inside a tall column is shadowed by the column it
   sits in, and every side face's ray starts inside its own cube. 95% of all ±X faces came back
   shadowed. Fixed with a half-block nudge along the face normal plus skipping the point's own
   column.

3. **Wrong coordinate frame.** `build()` takes the *world* coordinate of pad cell (0,0); querying
   with padded coordinates instead shears the map by the pad offset. The result is still a coherent
   shadow map in the right direction — just anchored 16 blocks away from the geometry casting it.
   Nothing about it looks like a bug. Fixed by making `visible()` take world coordinates and doing
   the conversion in exactly one place.

4. **Underground counted as shadow.** Caves and the undersides of overhangs are enclosed, so the
   ray test says "blocked" for all of them: 65% of the mesh surface area, which would have made the
   world read as permanent dusk. Caves are the sky/block light channels' problem. Guarded with the
   same heightmap: a point below its own column's surface is enclosed, answer "lit".

### And two ways the *measurement* was wrong

- A probe that classified any shade below `0.72` as "shadow" was counting **AO** (0.5 / 0.66 /
  0.83) and face shading (bottom faces = 0.5). It reported 43% darkening that did not exist.
  Shadows must be measured by comparing against the AO-only lattice, not by an absolute threshold.
- The software renderer tested the atlas alpha for `128` to decide whether a tile takes a biome
  tint. The engine decides that from `def.tint` in the block table. The tool therefore rendered
  **every grass block grey** and this was never noticed, because a grey tree-covered hill still
  looks like a hill. Fixing the tool changed the picture completely.

**The rule, for the third time in this project: when a measurement looks alarming, verify the
measuring instrument before touching the asset.** The tone-statistics bug (`N=16` on 32-px tiles),
the icon-stipple bug (a rounded preview canvas), and this tint bug were all the same mistake.

### What was kept

`SUN_DIR` is (0.55, 0.78, 0.30) normalised — 51° elevation. The baked field is a 9-sample cone
across the sun's disc, box-blurred by 2 blocks; the blur is what turns per-column sampling noise
into a gradient. The shadow is weighted by `dot(faceNormal, sun)` so a wall facing away takes none:
a flat multiplier darkened every face in the same patches, which reads as overcast rather than as
sun and shade. On real terrain it reaches 8.5% of top faces at up to 8% darker, and costs ~5 ms per
chunk on top of the mesh.

## Round 6 — real foliage cut-outs and mining hit duration

The foliage probe had two independent indexing/alpha mistakes. It sampled a 32x32 tile with a
16-pixel row stride, so each tree type was measured from only part of its texture. After fixing the
probe to use `TILE_PX`, it exposed the actual art bug: `PainterCtx.set()` returned for alpha zero,
making the leaf painters' explicit cut-outs no-ops. Alpha-zero writes now clear those pixels, and
the clumped leaf styles keep their darker texture structure while using small, irregular gaps.

The full-size probe now reports 5.7% transparent pixels in oak, 4.3% in birch, 3.1% in spruce, and
2.9% in dark leaves; connected gaps are 3-6 pixels at most. The playtest and art regression test
both use the actual `TILE_PX` stride.

Mining hit *brightness* had already been tuned to the measured spectral centres, but its envelope
was still much shorter than the reference samples. Procedural dig envelopes now follow the measured
durations: grass 0.50 s, stone/wood/gravel 0.49 s, sand 0.31 s, and cloth 0.20 s. The same sound
shapes remain original synthesis; placement uses a shorter envelope so repeated block placement
does not inherit the longer mining tail.

## 2026 timeline-inspired gameplay

FABLE now has original implementations for the 2026 features listed in the local
`feature-timeline.md`: baby-mob naming and growth control; dappled forests with poplars; sulfur and
cinnabar deposits, sulfur cubes, and frostbite zombies; generated camps with craftable furnishings;
brittle ice; and selectable jukebox playlists. These are additions to FABLE's own systems, not a
claim of exact parity with an official Minecraft release.

New blocks reuse existing atlas tiles for now, and jukeboxes use FABLE's shipped soundtrack. No
Minecraft game assets or audio were added.

## Minecraft plains pass — terrain, grass fringe, spruce, clouds

The side-by-side in `docs/shots/` was the giveaway: vanilla reads as gentle rolling plains
with dirt-sided grass steps, chunky oak canopies and flat rectangular clouds, while FABLE
spawned on grey conical ridges under stretched triangular clouds. Measured on seed 1337
before the pass: terrain height std 20.7 blocks, peaks to y144 in a 128-high world, 7.4% of
columns above y90, ~46% ocean. After: std 15.3, peaks capped at y118, 3.0% above y90, and
surface blocks around spawn are 39.5% grass block / 3.0% bare stone.

- **Terrain (`Generator.column`)**: hill amplitude 16 -> 7.5, land detail 3 -> 1.7, continent
  swell 12 -> 9, peak field wavelength 320 -> 470 blocks, mountain amplitude 58 -> 36,
  terrace term 10 -> 5. Per-seed personality ranges narrowed (`mtnPower` 0.72-1.67 ->
  0.7-1.25, `mtnFrom` 0.30-0.44 -> 0.42-0.58) and land is capped below the build limit
  (y118, y126 amplified) instead of silently truncating at y128. Sea bias 0.22 -> 0.38 mean
  so a typical world is explorable on foot rather than ~half ocean.
- **Stone exposure**: mountains biome filler is dirt again; bare stone tops appear only on
  steep faces (neighbour drop >= 4) or above y104. Gentle slopes keep grass/dirt like vanilla.
- **Grass block fringe (`painters.ts`)**: the turf skirt was 3-5px of a 32px tile; vanilla's
  fringe is 3-5px of 16. Now 6-10px of 32 (plus occasional drips), same for snow grass.
- **Spruce (`placeTree`)**: replaced the alternating blob layers (thin star-stack silhouette)
  with vanilla-style square tiers stepping 5x5 -> 3x3 -> plus-cap -> spike. Birch gained a
  lower canopy row. Plains trees 0.3% -> 0.6% and tall grass 26% -> 34% per column.
- **Clouds (`Environment.ts`, `tools/render-world.ts`)**: both now sample a smooth field once
  per grid cell and fill whole cells (16 blocks in-game, 12 in the renderer), so cloud edges
  are axis-aligned rectangles instead of fractal blobs that stretched into giant triangles
  at grazing angles. The renderer's camera picker now prefers open near-sea-level ground
  instead of the highest peak it could stand on.

Existing saved chunks keep their old heights; the new profile applies to newly generated
chunks, so travelling far enough reaches the new landscape.

## Texture-quarter bug + 120 FPS performance pass

**Fallback tiles were painted into the wrong space.** `TextureAtlas` ran its hand-drawn 16x16
painters (doors, chest, furnace, glass, torch, lantern, ladder, bed, ...) with `N = TILE_PX`
(32), so every feature drawn with literal 15-based coordinates — the door window, chest latch,
furnace mouth — was squeezed into the top-left quarter of the tile while the noise fills covered
the rest. The painters now run in their authored 16x16 space and the result is upscaled 2x
nearest into the 32px tile (`N = 16`, `PX = TILE_PX` in `TextureAtlas.ts`). Door tiles were
redrawn on top of the fix: window with 1px mullion cross, raised lower panel, iron handle and
hinges; the oak-door item icon's handle pixel used the window colour because its palette had
no `D`, now dark iron.

**Performance.** New `performance` quality preset (native resolution, render distance 5,
chunk speed 1, shader pack off, clouds/weather/smooth lighting on) is applied automatically,
once, on weak devices (<=4 cores, <=4 GB, mobile UA, or a weak/mobile GPU string) that are
still on the untouched medium default. The default fps cap moved 60 -> 120 (one-time migration
for untouched profiles). `Game` gained an auto-performance scaler: it measures the display
refresh rate from raw rAF deltas, targets `min(120, refresh, player cap)`, and walks a
7-notch ladder (render scale 0.85/0.7/0.6/0.5, slower chunk loading, PostFX off, render
distance caps 6/5/4, fewer particles/entities) down when fps falls below 92% of target and
back up after three full-rate windows. It never writes to saved settings; toggling
Settings -> Video -> "Auto Performance" off restores notch 0 immediately. The F3 overlay shows
`auto-perf n/7 @ Hz` while a notch is active. Before/after evidence:
`docs/shots/before-after-minecraft-pass.png`.
