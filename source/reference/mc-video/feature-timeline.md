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

## The timeline as shown

| year | version | headline | what the frame shows |
|---|---|---|---|
| 2009 | — | — | a single grass block, then a strip of block families; "ALEXA REAL"/skin textures |
| 2009 | CLASSIC | — | the full block palette, wool and lava/water tiles, a tree, a spider, a sheep, squid |
| 2010 | INDEV | — | the player model with a full inventory grid of early items |
| 2010 | INDEV | — | crafting table, furnace, chest, boat/cart shapes, early tools |
| 2010 | — | — | creeper, skeleton, zombie, sheep, tree |
| 2010 | — | ADVENTURE UPDATE (PART 1) | sheep colours, spawn eggs, compass, clocks, armour |
| 2011 | — | ADVENTURE UPDATE (PART 2) | beds, cake, paintings, note block, jukebox, brewing stand, Ender Dragon head |
| 2012 | 1.0 | — | potions, brewing ingredients, ender pearls | 
| 2012 | 1.1 | — | spawn eggs in every colour |
| 2012 | 1.2 | — | jungle wood, ocelot/cat, iron golem, cocoa |
| 2012 | 1.3 | — | emerald, villager trading hint |
| 2013 | 1.5 | REDSTONE UPDATE | hoppers, droppers, dispensers, comparators, redstone lamp, minecart with chest, daylight sensor |
| 2013 | 1.6 | HORSE UPDATE | horses (several coats), horse armour, leads, nametags, hay bales |
| 2014 | 1.8 | — | prismarine family, sea lanterns, slime blocks, armour stands, banners |
| 2016 | 1.10 | FROSTBURN UPDATE | husk, stray, polar bear, magma block, bone block, structure block |
| 2016 | 1.11 | EXPLORATION UPDATE | llamas, shulker boxes, totem of undying, observers |
| 2016 | 1.12 | — | parrots, concrete in 16 colours, glazed terracotta, terracotta |
| 2019 | 1.13 | VILLAGE & PILLAGE | the aquatic palette of coral blocks, turtles, pandas, foxes, scaffolding, barrels |
| 2019 | 1.15 | BUZZY BEES | beehive, bee nest, honeycomb block, honey block, honey bottles, bee |
| 2021 | 1.17 | — | amethyst clusters, copper blocks, axolotls, glow squid, deepslate |
| 2022 | 1.18 | CAVES & CLIFFS PART 2 | the new cave/dripstone blocks, lush cave foliage |
| 2023 | 1.19 | THE WILD UPDATE | mangrove wood, mud, froglight, mangrove propagules |
| 2023 | 1.20 | — | cherry wood, bamboo wood, chiseled bookshelf, decorated pots, camels, sniffer |
| 2024 | 1.21 | — | trial chambers palette, copper doors/trapdoors, the mace, breeze, bogged |
| 2024 | 1.21.2 | BUNDLES OF BRAVERY | **16 dyed bundles** (one per dye colour) |
| 2024 | 1.21.4 | THE GARDEN AWAKENS | pale oak wood, the creaking, resin blocks, resin clumps |
| 2025 | 1.21.9 | THE COPPER AGE | copper golem, copper chests/tools, waxed copper palette, several new potions |
| 2025 | 1.21.11 | MOUNTS OF MAYHEM | **rideable mounts** (several new mob types with saddles), new weapon variants, new ores/ingots |
| 2026 | — | — | 2026 teaser: a new stone family and a full colour palette |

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
dyed wool blocks, 16 wool tiles drawn by one shared weave function, 16 dyeing recipes and 9 dye
sources, all reachable in the creative catalogue and the recipe book. Also fixed in the same pass:
step-sound duration and relative loudness, pickup/XP/level-up pitch, and the ravine carver (which
was producing 2-block cracks with a 9-block drop; now 6-wide, 35-deep canyons at 2% coverage).
Measurements for all of it are in `README.md` beside this file.

Still open, in the ranked order above: the Nether, minecarts, pistons, bundles. The remaining
lists in this document are an inventory of what the reference shows versus what the codebase
contains, written so the next decision is made against facts rather than memory.
