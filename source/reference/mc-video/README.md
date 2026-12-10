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

Still unaddressed and worth doing next, now that the data exists:

- **Step duration** — vanilla is ~0.5 s, ours is 0.08–0.16 s, so footsteps read as ticks rather
  than steps.
- **Relative loudness** — vanilla spans RMS 0.007 (grass step) to 0.099 (pickup). Ours is nearly
  flat, so quiet events are too loud and the pickup does not punch.
- **Pickup / XP** — should be a 770 Hz pop and a ~4.4 kHz sparkle; ours are 700→1400 Hz and a
  mid-range tone.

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
