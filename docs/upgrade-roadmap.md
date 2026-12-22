# FABLE Upgrade Roadmap — mega-prompt audit, staged

Audit method: every item below was verified by reading the code in this repo
(not assumed). Status key: ✅ done · 🟡 partial · ❌ missing.
Ship order follows the requested staging: Visuals → World → Gameplay → Audio → Polish.
Companion plan: `docs/improvement-prompt.md` (P1–P6); this doc maps the big
"ultimate upgrade" prompt onto reality so no stage is rebuilt from scratch.

## Stage 1 — Visuals (§2, §12) — largely done in earlier batches

> **Vanilla-exact HUD pass (latest):** hearts/hunger/armour/bubbles are now pixel-exact vanilla
> 1.21.9 sprites (incl. low-health blink swaps, starving drumstick variants + shake, bursting air
> bubble); hotbar is vanilla's own 182×22 strip + selection sprite at 2×; XP bar uses vanilla's
> background/progress sprites; crosshair is the vanilla sprite (difference-blended); container
> panels are CSS bevels sampled from `inventory.png` (flat #c6c6c6, black keyline, white/#555
> bevel) so they stay crisp at any size. All tool/weapon item sprites (axe, pickaxe, shovel, hoe,
> sword per tier, mace, trident, bow, crossbow) are pixel-exact vanilla textures — icons AND the
> voxel-extruded held models. Enchantment glint is the real vanilla glint texture, scrolling
> diagonally over inventory icons (CSS mask) and held/dropped items (UV overlay mesh). Bow and
> crossbow swap their pulling-frame sprites while drawing; the fishing rod uses its cast sprite
> and fishing is wired for real (cast → wait → bite window → fish/junk catch, rod takes damage).

| Item | Status | Where |
|---|---|---|
| 64×64 procedural textures + icons, audited vs vanilla | ✅ | `blocks/painters.ts`, `reference/vanilla-tex/` |
| Water: animated ripples, fresnel, sky-reflection tint, transparency | ✅ | `renderer/Shaders.ts` (`WATER_FX`) |
| Sun / moon / stars, sunrise–sunset colour, moving clouds | ✅ | `renderer/Environment.ts` |
| Per-corner baked ambient occlusion | ✅ | `world/Mesher.ts` |
| Smooth fog; underwater fog + audio ducking | ✅ | `Environment.ts`, `audio/Audio.ts` |
| Rain, storms, lightning strikes; snow in cold biomes (temp < 0.2) | ✅ | `Game.weatherTick`, `Environment` precip |
| Leaves/plants sway in wind (shader `uWind`) | ✅ | `Shaders.ts` |
| Block-break particles tinted per block; crack-stage overlay; selection preview | ✅ | `Particles.blockBreakFx`, `Game` crack mesh |
| Snow/ice *accumulation* over time | ❌ | weather-depth item (P6) |
| True planar water reflections | 🟡 | fresnel tint by design (perf) |

## Stage 2 — World (§3) — solid base, contents next

- ✅ 19 overworld biomes (forest→ocean), rivers/lakes, caves, ravines, underground lakes.
- ✅ Structures: villages, desert temple, ruined tower, surface ruins, underground dungeons + chests.
- ✅ The Emberdeep: 3 noise-chosen regions (Ashen Wastes / Basalt Spires / Lumen Caverns), region ores + resident spawns.
- ✅ Emberdeep fortress (walled stronghold, beacon towers, arena, garrison) with the Void Wyrm holding court; fortress treasury loot table; conquered Wyrm never respawns (P1.2/P1.3).
- ❌ Ocean monument; lush/dripstone-style cave flavours; mineshafts; ruined portals (P3).

## Stage 3 — Gameplay (§5–7, §9) — core done, depth next

- ✅ Survival loop: health/hunger/fall damage/regen/death/respawn/armour, day–night pressure.
- ✅ Player: sprint (Ctrl + double-tap W), sneak/crouch with edge safety, swimming, jumping, view bobbing, hand/tool viewmodel animation.
- ✅ **Third-person camera** — F5 cycles first → behind → front, collision-clamped; avatar walks with a leg-swing cycle driven by your movement and its head follows your aim.
- ✅ ~20 mobs (passive/hostile/boss) with AI, models, drops, spawn rules.
- 🟡 Void Wyrm payoff done: drops, discovery, and a YOU WIN screen on the kill (persisted via the journal). Advancements tree still missing (P2).
- ❌ Taming, breeding, mounts; ambient critters; Emberdeep trader (P4).

## Stage 4 — Audio (§8) — done to a high bar

- ✅ Music: file-backed soundtrack + synth fallback, scheduled sparsely (7–15 min in, like the reference).
- ✅ Context ambience: wind/rain/underwater/cave/night/void layers cross-faded per frame.
- ✅ Per-material footsteps + dig sounds calibrated against vanilla recordings; block/place/combat/UI sounds; positional playback for world events.
- 🟡 Ambient birds/crickets per-biome layering — candidate polish.

## Stage 5 — Polish (§10–15) — foundations in, QoL next

- ✅ Inventory: vanilla-layout survival + creative catalogue/search, recipe book, tooltips, durability bars, container UIs. Smelting/furnaces/chests/crafting tables, 232 recipes.
- ✅ HUD in the vanilla style: flat two-tone hearts/drumsticks/armour/bubbles (no candy gloss), recessed hotbar slot wells + hugging selector, banded XP bar with offset-shadow level, gapped crosshair; creative spawn eggs for every mob (spotted eggs, hatch on use).
- ✅ Settings actually wired: quality presets + dynamic resolution, render distance, FOV, clouds, bobbing/shake toggles, keybinds.
- ✅ Saving: IndexedDB — per-dimension edits, player, inventory, chests/block entities, time/weather, settings.
- ✅ Multiplayer foundation: names, movement/block sync, chat, join/leave; connection errors surfaced honestly.
- ❌ Portal travel while multiplayer-connected (currently disabled; P6 decision).
- ❌ Redstone consumers: pistons/hoppers end-to-end (P5); colour-blind palettes; deeper keyboard-only inventory nav (P6).

## QA (§17)

Every batch: `typecheck` + `npm test` (5,481) + `npm run test:hand` (1,878) + production build,
plus a viewed proof sheet where the sandbox allows. The sandbox has no browser/WebGL, so 3D
features (e.g. third-person) get an in-browser feel pass by the user after each push.

## Next batches, in order

1. Ocean monument + two cave flavours (Stage 2) — **next**
2. Advancements tree; taming/breeding (Stage 3)
3. Piston/hopper consumers; multiplayer dimension travel decision (Stage 5)
