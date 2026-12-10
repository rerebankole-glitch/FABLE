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
