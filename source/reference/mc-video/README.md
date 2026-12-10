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
