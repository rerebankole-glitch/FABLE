# Third-party notices

FABLE's code, world generator, mobs, items, UI, sound and soundtrack are original work made for this
project. The block atlas also contains terrain and plant art from the public-domain packs below.

## Block and plant textures — CC0 1.0

| Pack | Author | Source | Licence |
| --- | --- | --- | --- |
| 16x16 Block Texture Set | ARoachIFoundOnMyPillow | https://opengameart.org/content/16x16-block-texture-set | CC0 1.0 |
| 16*16 Block Textures | ARoachIFoundOnMyPillow | https://opengameart.org/content/1616-block-textures | CC0 1.0 |

The source PNGs are vendored under `source/assets/textures/cc0/`. `npm run art:atlas` scales them ×2
with nearest-neighbour, neutralises the tintable grass/leaf/plant tiles (the renderer's alpha byte is
a biome-tint flag), and composes ores over the stone tile. The resulting atlas is
`source/public/assets/atlas.png`. CC0 requires no attribution; the author is credited in the in-game
credits screen and in this file with thanks.

CC0 1.0 Universal deed: https://creativecommons.org/publicdomain/zero/1.0/

## Fonts

Fable Pixel is an original 8-px pixel font made for this project and released under the SIL Open Font
License 1.1.

## Reference material (not shipped as game assets)

`source/reference/` contain measurements and comparison frames
used while tuning the game. They are evidence, not runtime assets. Minecraft is a trademark of Mojang
Synergies AB; FABLE is not affiliated with or endorsed by Mojang or Microsoft.
