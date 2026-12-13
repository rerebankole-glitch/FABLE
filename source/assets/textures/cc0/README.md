# CC0 block texture sources

These are the public-domain source tiles used by `npm run art:atlas` (see
`tools/bake-atlas.ts`). They are **not** served directly; the baker writes the single image atlas to
`public/assets/atlas.png`, and the game loads that.

| Folder | Pack | Author | Source | Licence |
| --- | --- | --- | --- | --- |
| `blocks-a/` | 16x16 Block Texture Set (blocks + plants) | ARoachIFoundOnMyPillow | https://opengameart.org/content/16x16-block-texture-set | CC0 1.0 |
| `blocks-b/` | 16*16 Block Textures | ARoachIFoundOnMyPillow | https://opengameart.org/content/1616-block-textures | CC0 1.0 |

All files are 16×16 PNGs, unmodified copies from the packs. Some tiles are slightly recoloured at bake
time (red sand, ore blobs) or neutralised to greyscale for biome tinting; the atlas and the in-game
credits record the provenance. CC0 requires no attribution, but credit is given with thanks.

CC0 1.0 deed: https://creativecommons.org/publicdomain/zero/1.0/
