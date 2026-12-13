# Art evidence

Working renders kept out of the deployable site but useful when judging a change:

| File | What it is |
| --- | --- |
| `art-bench.png`, `art-bench-strip.png` | Tile/palette benchmark sheets from `tools/art-bench.ts`. |
| `atlas-image.png` | The baked 512×512 block atlas, upright for human reading (the shipped PNG is bottom-up). Regenerate with `npm run art:atlas`. |
| `block-faces.png` | Face audit: top / side / bottom / front tiles for the blocks that differ per face. Regenerate with `npm run art:faces`. |
| `postfx-preview.png` | Post-processing comparison render. |
| `render-day.png` | Software raycast of the real generator/atlas/lighting (`tools/render-world.ts`). |
| `weapons.png` | Weapon and tool icon sheet rendered from the 32x32 sprites: six sword tiers, the Ancient Blade, the Mace, axes, pickaxe/shovel/hoe, bow and shield. Regenerate with `OUT=../docs/art/weapons.png node dist/icon-sheet.mjs …` after `npm run art:atlas`. |
| `title-panorama.png` | The fixed seed-777 menu backdrop as the title screen sees it (camera at origin, 70° FOV, pitch -0.22). |
| `favicon.svg` | Original standalone favicon (the site uses `assets/icon.svg`). |
| `6CX…png`, `QjBo…png`, `cin…png`, `xkek…png` | Image-search/reference strips used while matching materials. |

Regenerate rather than hand-edit: `atlas-image.png` and the shipped `source/public/assets/atlas.png`
come from `npm run art:atlas`, `block-faces.png` from `npm run art:faces`; the bench sheets come from
the live painters. Source tiles are the
CC0 packs in `source/assets/textures/cc0/` (ARoachIFoundOnMyPillow; see `THIRD_PARTY_NOTICES.md`).
