# Minecraft feature timeline — what the game contains, update by update

Derived from `YTSave.to_..._every-major-minecraft-update-in-154-sec_003_480p.mp4` (2:34, 480p,
uploaded to the repo root). The video is a chronologically ordered studio tour: each beat shows one
update's year, its headline name, and its new blocks/items/mobs laid out on a flat white backdrop.

## Important limitation

**This footage contains no gameplay.** It is objects on a white background, not a survival session.
It answers "what features exist and in what order they arrived" — it cannot answer "why does our
render look worse than the game", and it contains no ground textures, no sky, no lighting.

The look-and-feel data came from the *other* reference, `PunchTrees-GetWood.gif`. Keep the two
separate: this file is a **feature inventory**, that one is an **art reference**.

The auditor misclassified 99.4% of frames as `snow-or-bright` because the studio backdrop is flat
white. That is a known weakness of the classifier's `bright` threshold on non-gameplay footage, not
a finding.

## The timeline (2009–2026)

This table replaces a reading taken off the 154-second video, which only had room for headline
names. The version history below is the full shape of the game, including the 2026 "game drop"
era that the video could only tease.

| era | version | headline | what arrived |
|---|---|---|---|
| 2009 | Pre-Classic / Classic | — | block placing and breaking, multiplayer servers, Survival Test |
| 2009–10 | Indev / Infdev | — | crafting, dynamic lighting, tools, finite worlds then infinite terrain |
| 2010 | Alpha | — | health, hostile mobs at night, biomes, redstone, **Nether** (Halloween Update) |
| 2010–11 | Beta | — | weather, beds, tameable wolves, pistons, sprinting, hunger, villages, strongholds, mineshafts |
| 2011 | 1.0 | Adventure Update | launch, the End, Ender Dragon, potion brewing, enchanting |
| 2012 | 1.1–1.3 | — | jungles, ocelots, ender chests, emeralds, villager trading |
| 2012 | 1.4.2 | Pretty Scary | Wither boss, beacons, anvils, witches, command blocks |
| 2013 | 1.5 | Redstone Update | wiring overhaul, hoppers, comparators, droppers, daylight sensors |
| 2013 | 1.6 | Horse Update | rideable horses and donkeys, leads, carpets, resource packs |
| 2013 | 1.7 | Changed the World | terrain regeneration, dozens of biomes, stained glass, new flowers |
| 2014 | 1.8 | Bountiful Update | ocean monuments, guardians, slime blocks, armour stands, Spectator |
| 2016 | 1.9 | Combat Update | shields, attack cooldowns, End cities, shulkers, elytra |
| 2016–17 | 1.10–1.12 | Frostburn / Exploration / World of Color | polar bears, woodland mansions, shulker boxes, concrete, parrots |
| 2018 | 1.13 | Update Aquatic | coral reefs, shipwrecks, kelp, dolphins, turtles, drowned, tridents |
| 2019 | 1.14 | Village & Pillage | village overhaul, pillager raids, refreshed textures |
| 2019 | 1.15 | Buzzy Bees | bees, beehives, honey bottles, honey blocks |
| 2020 | 1.16 | Nether Update | four Nether biomes, piglins, bastions, netherite |
| 2021–22 | 1.17 & 1.18 | Caves & Cliffs | vertical build limits, underground overhaul, tall mountains |
| 2022 | 1.19 | The Wild Update | Deep Dark, Ancient Cities, Warden, mangroves, frogs |
| 2023 | 1.20 | Trails & Tales | cherry groves, archaeology, sniffers, camels, bamboo, armour trims |
| 2024 | 1.21 | Tricky Trials | trial chambers, breeze, bogged, the mace, crafters |
| 2024 | 1.21.2 | Bundles of Bravery | bundles, Bedrock Hardcore |
| 2024 | 1.21.4 | The Garden Awakens | pale garden, the creaking |
| 2025 | 1.21.5 | Spring to Life | farm animal variants, wildflowers |
| 2025 | 1.21.6 | Chase the Skies | rideable happy ghasts, Locator Bar |
| 2025 | 1.21.9 | The Copper Age | copper golems, copper chests, tools, armour |
| 2025 | 1.21.11 | Mounts of Mayhem | spears, nautiluses, undead mounts |
| 2026 | 26.1 | Tiny Takeover | redesigned baby mobs, golden dandelions, craftable name tags |
| 2026 | 26.2 | Chaos Cubed | sulfur caves, cinnabar blocks, physics-driven sulfur cube mobs |
| 2026 | 26.3 | Wilderness Bound | dappled forests, poplar wood, abandoned camps, cushions, straw beds |
| 2026 | 26.4 | Deep Freeze | ice caves, brittle ice, frostbite zombies, jukebox playlists |

Two structural notes worth keeping: Mojang moved from one annual patch to smaller frequent "game
drops" during 2023–24, and switched to year-based version numbers in 2026.

## What FABLE already has (audited, not assumed)

Every one of these is implemented: beds, doors, fences and gates, stairs and slabs, trapdoors,
ladders, torches and lanterns, chests and barrels, furnaces, crafting tables, brewing, boats,
shields, bows, armour, the four tool kinds, buckets, wheat/carrot/potato farming, saplings,
flowers, wool, glass, bricks, a rail system, and a redstone-style signal system.

Also present: **enchanting** (the Rune Altar, which already charges XP levels and ember), **villager
trading** (a Keeper mob with `trader: true`), **mounts** (rideable mobs exist), a void dimension,
particles, physics with auto-step, and a working save format.

## Real gaps, in priority order

Ordered by how much a player of modern Minecraft would notice their absence, and by how cheap they
are to add given what is already built.

### 1. Dyeing — cheap, highly visible
FABLE has wool but **no dye at all** (`grep dye` returns nothing), and no way to colour wool, beds,
banners or glass. Vanilla's dyed bundles (1.21.2, shown clearly in the video) are just one example;
the whole 16-colour family is a hallmark of the game.

The atlas already has a full palette and `scatter()` supports tinting, so 16 dye items plus a
recolour path on wool is a small, self-contained change with a large visible payoff.

### 2. The Nether — expensive, but the biggest missing chunk
There is exactly one dimension (`'overworld' | 'void'`). No Nether, no portals, no netherite
progression. This is the single largest structural gap versus vanilla, and it is genuinely a lot of
work: a second generator, a portal mechanic, new block families, mobs, and loot.

Worth doing eventually, but not a quick win.

### 3. Minecarts
`grep minecart` returns nothing. FABLE has rails and boats but no cart entities. Cheaper than the
Nether by far, and it completes the transport story that rails already imply.

### 4. Piston-style block movement
Present only in passing. Vanilla's piston is one of the most-used building tools and a common
source of "why can't I do this" friction.

### 5. Bundles and shulker-style storage
No bundle (mixed-item storage) and no shulker box. Both are inventory-quality additions rather than
world content — cheap, and they fix a real annoyance in a 36-slot main inventory.

## Status

**#1, dyeing, is done** (and was indeed the cheap one — no world-generation impact). 16 dyes, 16
dyed wool blocks, 16 stained glass blocks and 16 carpets, 48 tiles drawn by three shared painters
off one colour table, 41 dyeing recipes and 9 dye sources, all reachable in the creative catalogue
and the recipe book. Also fixed in the same pass:
step-sound duration and relative loudness, pickup/XP/level-up pitch, and the ravine carver (which
was producing 2-block cracks with a 9-block drop; now 6-wide, 35-deep canyons at 2% coverage).
Measurements for all of it are in `README.md` beside this file.

Still open, in the ranked order above: the Nether, minecarts, pistons, bundles. The remaining
lists in this document are an inventory of what the reference shows versus what the codebase
contains, written so the next decision is made against facts rather than memory.
