# Matching the reference game: research notes

These notes are the "why" behind the Minecraft-feel pass. They cover the five areas the request
named — block textures, shaders, gameplay, music, and the title screen — with the source that
informed each decision and what changed in FABLE as a result.

FABLE does not copy Minecraft art, audio, or code. The goal is the same *design language*: a small
palette, one light direction, sparse music, and a menu that feels like a place rather than a web page.

## 1. Block textures

**What the reference does**

- Block and item textures are 16×16 pixels by default. A pack should pick one resolution and keep
  every texture in it, because blocks are compared side by side by the thousand.
- A coherent pack is built from a small palette (often 16–32 colours) split into material ramps
  (stone, earth, wood, foliage, metal). Each ramp gets 4–5 steps from shadow to highlight, with the
  same lightness spacing across ramps.
- One light direction is used on every texture (top-left is the convention in the vanilla-style
  packs). Noise density is kept similar between materials that touch, such as dirt, gravel and stone.
- Block faces must tile on all four sides. A border or a bright pixel near an edge repeats as a grid
  across a wall. The practical check is a 3×3 preview; the fix is to offset the tile by half its
  size, repaint the seam, and offset it back.
- Ores read as small faceted clusters with a dark rim against stone, not as flat coloured blobs:
  the rim is what separates a nugget from the background at 16 px.

Sources: [Minecraft texture pack workflow (16×16, palette, 3×3 seam check)](https://sprixen.com/blog/minecraft-bedrock-resource-pack-textures-ai),
[texture generator guidance (8–16 colours, nearest-neighbour, no border)](https://kenerateai.com/minecraft-texture-generator),
[block palette guidance](https://mcimagetool.com/blog/minecraft-pixel-art-color-palette/).

**What changed**

- `tools/bake-atlas.ts` now gives every ore its own wrapping shift/mirror of the shared CC0 nugget
  mask. Six ores used to be the same stamp in six colours; a mixed cave wall read as a recolour.
- Ore veins get a one-pixel dark rim on the surrounding stone and a top-left bevel, so each nugget
  has an edge and the light direction matches every other painter. Glowing ores (ember, crystal) get
  one extra brightness step.
- Existing art was left alone: the CC0 terrain tiles are already 16×16 source art nearest-upscaled
  ×2 into the 32 px atlas, and the exact-pixel checks in `tests/atlas.test.ts` pin them.

## 2. Shaders and lighting

**What the reference shader packs do**

BSL Shaders is a useful checklist because its feature set is the de-facto "Minecraft shader" look:
real-time sun/moon shadows, volumetric light shafts, ambient occlusion, bloom, reshaped clouds,
animated/reflective water, built-in anti-aliasing, and optional depth of field, motion blur,
specular/normal maps, cel shading and world curvature. The important part is not the number of
effects; it is that the light is *directional* and the air is *visible*.

Sources: [BSL Shaders on Modrinth](https://modrinth.com/shader/bsl-shaders),
[BSL feature breakdown](https://bravith.com/shaders/bsl-shaders/).

**What FABLE already had**

`renderer/Shaders.ts` + `renderer/PostFX.ts` already implement the expensive half: sun-directional
face shading, warm/cool split grading, bloom with a soft knee, anamorphic ghosts, volumetric
in-scattering, sun glitter on water, fresnel, foliage sway, and a single sRGB encode after the
composite. This pass did not rebuild those.

**What changed**

- A drifting **cloud-shadow field** in the chunk shader (`uCloudShade`). It is a two-octave value
  noise projected on world XZ and masked to sky-lit faces, so caves and torchlight are untouched.
  `Game` feeds it cloud cover from the weather system, so a clear day has a light moving layer and a
  storm visibly darkens the ground. This is the cheapest half of a shader pack's cloud layer and it
  adds the one thing the old lighting lacked: large-scale movement across the terrain.
- `MenuBackground` uses the same field at a fixed gentle strength, so the panorama has moving light
  rather than a frozen screenshot.

Real-time shadow maps and TAA/FXAA remain out of scope for this pass; both change the render pipeline
and the pixel-art crispness, and neither is worth destabilising the shipping look for a first step.

## 3. Gameplay feel

**What the reference does**

- Sprinting is about 5.6 m/s versus 4.3 m/s walking, and the FOV expands while sprinting. The game
  uses a **1.15×** sprint FOV multiplier (1.1× more while flying), eased in and out rather than
  snapped.
- Sprinting kicks up block-textured particles at the player's feet, which is the main visual read
  that someone is sprinting.
- A sprint attack is a **sprint-knockback**: extra knockback, and the sprint ends. It takes priority
  over a critical hit.
- Sprinting stops at hunger 6 or below. View bobbing, FOV effects and damage tilt are separate
  accessibility sliders.
- Vanilla mining and combat are built on timing: a 1.8-style arm swing, a short re-hit delay while
  the mouse is held, and a crack overlay that advances in stages.

Sources: [Sprinting (wiki)](https://minecraft.wiki/w/Sprinting),
[camera effects / FOV multiplier implementation notes](https://github.com/SleepiDreamer/Kyra/pull/2),
[Options / accessibility sliders](https://minecraft.wiki/w/Options).

**What changed**

- Sprint FOV is now **1.15×** (was 1.12×), matching the reference multiplier.
- Every sprinting footstep spawns two block-textured chips behind the player (`ParticleSystem.sprintDust`).
  They sample the block's own atlas tile, so sand, gravel, grass and stone all read correctly.
- A sprint attack adds **+0.55 knockback** and clears the double-tap sprint latch. Critical-hit logic
  is unchanged (a grounded sprint hit was never a crit), so sprint-knockback and crits stay mutually
  exclusive as they are in the reference.
- The existing hunger gate (`hunger > 6` to sprint), double-tap-W / Ctrl sprint, 1.8 swing chains,
  mining crack stages and view bobbing were left intact.

## 4. Music

**What the reference does**

- Menu tracks are a small pool — "Beginning 2", "Floating Trees", "Moog City 2", "Mutation" — and a
  random one starts **1–30 seconds** after the menu appears. Menu music stops when the loading-world
  screen appears.
- Gameplay music is sparse punctuation, not a continuous soundtrack: long silences between pieces,
  and the ambience (wind, water, mobs) carries the world in between.
- The pieces are slow, warm, piano/synth-led, with long reverb tails and simple modal harmony.
  They are not looped EDM beds.

Sources: [Music (wiki)](https://minecraft.wiki/w/Music), [Beginning 2](https://minecraft.wiki/w/Beginning_2).

**What changed**

- The title screen now has its own music scheduler (`startMenuMusic` / `menuTick` / `stopMenuMusic`),
  driven from `App` while any menu screen is showing. The first piece lands 1–3 seconds after the
  menu appears, keeps playing across Singleplayer/Options/etc., and stops on the loading screen.
  This is the single biggest missing piece of the reference title-screen experience.
- The generative composer was rewritten around a **piano-ish voice** (fast-struck fundamental plus
  quiet harmonics and a long exponential tail) with a sub-octave bass and a slow pad. The old
  composer was sustained sines with a tune over them, which is why it read as a pad rather than as
  music.
- Pieces now follow a short chord progression and leave real rests between phrases. Menu pieces are
  100–145 s with a 35–85 s gap; the generative in-world pieces are 55–95 s with the existing 7–15
  minute gap. The installed file tracks remain the primary in-world soundtrack when present.
- The hard-coded `music/*.mp3` list moved into `music/manifest.json`. The five world tracks that were
  already in `game/music` are listed there and still play; a build without them is now a silent,
  instant "use the generative score" instead of five 404s and an eight-second stall. Dropping new
  mp3s beside the page and adding their names to the manifest is the whole install procedure.
- Stopping music now stops the scheduled oscillators too. Previously "stop" only flipped a flag, so
  a menu theme could bleed into the world (or a cave drone into the title screen) for a minute.

## 5. Title screen

![The seed-777 panorama](art/title-panorama.png)

**What the reference does**

- A panorama: six square cube faces of one curated location, with the camera slowly rotating inside
  the cube. It is not a random world; the location is chosen for a readable silhouette.
- The logo is static and prominent; a random splash sits beside it in yellow (`#FEFE3F`), rotated
  about 0.4 rad (~23°), with a black drop shadow, pulsing at **2 Hz**.
- The version is bottom-left and the copyright bottom-right.
- Menu music and the panorama are part of the title screen, not of the main-menu component, so they
  survive navigation into the world list and options.

Sources: [Title Screen (wiki)](https://minecraft.wiki/w/Title_Screen),
[Panorama (wiki)](https://minecraft.wiki/w/Panorama),
[splash rendering reference (30 px, 0.4 rad, #FEFE3F, black shadow)](https://crafty.gg/tools/splash-text).

**What changed**

- The live backdrop is now a **fixed, curated seed (777)** instead of a random spawn: a snowy village
  valley with a mountain behind it. The camera starts framing the village and pans at ~0.35°/s
  (was ~2°/s), and the time of day drifts slowly instead of racing through a full day every 400 s.
- The splash now matches the reference: `-23°`, `#FEFE3F`, black shadow, 0.25 s alternate pulse
  (2 Hz). It was `-20°`, pure yellow, olive shadow and a 1 Hz pulse.
- A faint vignette sits behind the menu, and the footer now has the version on the left and a
  copyright line on the right. The fullscreen hint moved to the fullscreen button's tooltip.
- Eight more original splashes were added, in the reference's pop-culture-adjacent voice but written
  for FABLE.
- The animated logo (bloom, sweep, motes) was deliberately kept: it is FABLE's own mark, not a copy
  of the static vanilla logo, and removing it would be a regression rather than a closer match.

## 6. Weapons and the mace

![FABLE weapon icons](art/weapons.png)

**What the reference does**

- Tools and weapons are 32x32 sprites with a bold dark rim, a flat palette of two or three
  tones per material, and a silhouette that is instantly readable at inventory size: the sword is a
  diagonal blade with a prominent crossguard and pommel, the axe is a haft with an asymmetric head
  and a beard, the pickaxe is a wide arched head, the bow is a wooden arc with a taut string, and
  the shield is a wooden kite with a metal rim and boss.
- The mace (1.21) is the exception: it is a **3D item model** rather than a flat sprite, because a
  heavy head does not survive being extruded edge-on.

Sources: [Axe (wiki)](https://minecraft.wiki/w/Axe), [Sword (wiki)](https://minecraft.wiki/w/Sword),
[Mace (wiki)](https://minecraft.wiki/w/Mace).

**What changed**

- Sword, axe, pickaxe, shovel, hoe, bow and shield sprites were re-authored at **32x32** with the
  same palette keys and a two-pixel rim drawn by the icon pass. They are drawn 1:1 into the icon
  canvas and extruded into the held model at **4/16 block** thickness. The hold poses now show the
  **face** of the sprite rather than its edge, so the icon's detail is what the player sees, with
  real side walls giving it weight.
  The old sword was a one-pixel diagonal line; it now has a five-pixel tapered blade, a stepped
  crossguard and a pommel. The axe is a broad asymmetric head with a beard and a forged collar
  instead of a round blob. The pickaxe is a wide arched head with pointed tips, the shovel a
  squared spade, the hoe a true L. The bow's string now meets both tips, and the shield gained a
  metal rim around the wood face and a proper boss.
- The Mace is a new item: seven damage, one-second swing, 600 durability, crafted from five iron
  ingots around a voidstone core and a stick, and found rarely in dungeon and tower loot. It uses a
  dedicated `MaceModel.ts` — a real box-built head with a gold band and four studs — instead of the
  icon extruder, and has its own held pose and overhead swing. Landing a hit while falling adds up
  to nine damage and cancels the landing damage, so a tower dive is a real tactic.
- All of the above are original pixels/boxes. Nothing is sampled from Minecraft's item textures;
  the wiki links are references for proportions and part order only.

## Deliberately not done

- No Minecraft-derived textures, audio, logo, panorama images or splash lines were imported. The CC0
  pack and FABLE's own generative art/audio remain the only shipped assets.
- No shadow-map or TAA pass. Both are large renderer changes; cloud shadows and the existing
  post-processing chain give most of the visible benefit at a fraction of the risk.
- No attempt to copy C418's melodies. The composer follows the *shape* of the reference (slow piano,
  modal harmony, long reverb, sparse notes), not its tunes.
