import { BLOCKS } from '../blocks/Blocks';
import { getAtlas } from '../blocks/TextureAtlas';
import { ITEMS } from './Items';
import { BIOMES, leafTint } from '../world/Biomes';

/**
 * Item icons, 16x16 pixel art rendered at 2x. Every sprite is drawn from a palette-keyed bitmap:
 *   .  transparent
 *   o  outline (dark version of the sprite's main colour, or near-black for tools)
 *   M/m/L  tool head: main / dark / light          H/h  handle: main / dark
 *   A/B/C/D  the item's own colours (A main, B dark, C light, D accent)
 * Sprites that include 'o' are painted exactly as authored (a 1px dark rim, Minecraft-style).
 * Sprites without an authored rim get one added so they still read at inventory size.
 */
const ART: Record<string, string[]> = {
  // ---- tools: head at the top right, handle running to the bottom left
  // 1px authored rims. Handle sits bottom-left so the fist closes on it; head points up-right.
  pickaxe: [
    '................',
    '................',
    '......oooooo....',
    '.....oGLLMMmoHh.',
    '......ommmMMHho.',
    '..........HhMmo.',
    '.........HhoMLMo',
    '........Hho.mMmo',
    '.......Hho..mMmo',
    '......Hho...mMo.',
    '.....Hho....mMo.',
    '....Hho......mo.',
    '...Hho..........',
    '..Hho...........',
    '..oo............',
    '................',

  ],
  axe: [
    '................',
    '.........oooo...',
    '........oGLLMo..',
    '.......oGLMMMo..',
    '......oGLMMMHh..',
    '......omLMMHho..',
    '.......omMHoMo..',
    '........hHo.mMo.',
    '.......hHo......',
    '......hHo.......',
    '.....hHo........',
    '....hHo.........',
    '...hHo..........',
    '..hHo...........',
    '..oo............',
    '................',

  ],
  shovel: [
    '................',
    '................',
    '...........ooNo.',
    '..........oLLMNo',
    '.........oLMLMNo',
    '........oLMLMLNo',
    '.........hMMMLNo',
    '........hHhLNo..',
    '.......hHh.N....',
    '......hHh.......',
    '.....hHh........',
    '....hHh.........',
    '..hhh...........',
    '..hh............',
    '...oo...........',
    '................',

  ],
  hoe: [
    '................',
    '.......oooo.....',
    '......oGLLMo....',
    '.......omMMMoHh.',
    '.........oMMHh..',
    '..........hHMm..',
    '.........hHMm...',
    '........hHh.....',
    '.......hHh......',
    '......hHh.......',
    '.....hHh........',
    '....hHh.........',
    '...hHh..........',
    '..hHh...........',
    '..oo............',
    '................',

  ],
  sword: [
    '.............oGN',
    '............oGLN',
    '...........oGLMN',
    '..........oGLMN.',
    '.........oGLMN..',
    '........oGLMN...',
    '..oo...oGLMN....',
    '..omo.oGLMN.....',
    '...oGmMLMN......',
    '...oGGmMN.......',
    '....oGGN........',
    '...Hho..oGN.....',
    '..Hho.oGGN......',
    '.Hho....oGN.....',
    'oHho............',
    'ooo.............',

  ],
  bow: [
    '................',
    '...........oooo.',
    '........ooAAhhBo',
    '......oAAhhhBBB.',
    '.....oAhh....B..',
    '....oAhh....B...',
    '...oAhh....B....',
    '...oAhh...B.....',
    '..oAhh...B......',
    '..oAhh..B.......',
    '..oAhh.B........',
    '.oAhh.B.........',
    '.oAhhB..........',
    '.oAhhB..........',
    '..ohB...........',
    '..oo............',

  ],
  // ---- armour
  helmet: [
    '................',
    '................',
    '................',
    '.....oooooo.....',
    '....oBAAAADN....',
    '...oBCCCAABDN...',
    '...oACCAABBBN...',
    '...oAAoooNDBN...',
    '...oAoNNNNNBN...',
    '...oAoNNNNNDN...',
    '...oBNNNNNNDN...',
    '....oN....NN....',
    '................',
    '................',
    '................',
    '................',

  ],
  chestplate: [
    '................',
    '................',
    '.ooooo....ooooo.',
    '.oCCAo....oCCAo.',
    '.oCAABo..oBCAAo.',
    '.oAAACBooBAAAAo.',
    '.oDBACCCCAAABDo.',
    '.NNDCCCAAAAADNN.',
    '...NCCAAAAAAN...',
    '...NACAAAAABN...',
    '...NAAAAAAABN...',
    '...NBAAAAABBN...',
    '...NDBBBBBBDN...',
    '....NDBBBBDN....',
    '.....NNNNNN.....',
    '................',

  ],
  leggings: [
    '................',
    '................',
    '....oooooooN....',
    '...oCCCCCAADN...',
    '...oCCAAAAABN...',
    '...oCAABBAABN...',
    '...oCABNNDABN...',
    '...oAAN..NABN...',
    '...oABN..oABN...',
    '...oABN..oABN...',
    '...oBBN..NBBN...',
    '...oBDN..NBDN...',
    '...NDDN..NDDN...',
    '...NNNN..NNNN...',
    '................',
    '................',

  ],
  boots: [
    '................',
    '................',
    '................',
    '....ooo..ooo....',
    '...oCCN..oCCN...',
    '...oCCN..oCAN...',
    '...oCAN..oAAN...',
    '...oAAN..oAAN...',
    '...oABN..oAAN...',
    '..oAABN..oBABN..',
    '.oAABDN..oDBABN.',
    '.oBBDNN..NNBBDN.',
    '.oNNN......NNNN.',
    '................',
    '................',
    '................',

  ],
  // ---- materials
  stick: [
    '.............oo.',
    '............oAo.',
    '...........oABo.',
    '..........oABo..',
    '.........oABo...',
    '........oABo....',
    '.......oABo.....',
    '......oABo......',
    '.....oABo.......',
    '....oABo........',
    '...oABo.........',
    '..oABo..........',
    '.oABo...........',
    '.oBo............',
    '.oo.............',
    '................',
  ],
  arrow: [
    '.............ooo',
    '............oCCo',
    '...........oBCo.',
    '..........oBBo..',
    '.........oBoo...',
    '........oAo.....',
    '.......oAo......',
    '......oAo.......',
    '.....oAo........',
    '....oAo.........',
    '.oooAo..........',
    'oBBBo...........',
    'oBBoo...........',
    'oBoBo...........',
    'oooo............',
    '................',
  ],
  feather: [
    '.............oo.',
    '............oCCo',
    '...........oCACo',
    '..........oCAABo',
    '.........oCAABo.',
    '........oCAABo..',
    '.......oCAABo...',
    '......oCAABo....',
    '.....oCAABo.....',
    '....oCABBo......',
    '...oABBo........',
    '..oBBo..........',
    '.oBo............',
    'oBo.............',
    'oo..............',
    '................',
  ],
  string: [
    '................',
    '..........A.....',
    '.........CoC....',
    '.........A.o....',
    '.........oCA....',
    '....C.....ooC...',
    '...Ao.......oA..',
    '..Co..ACAC...oC.',
    '..A..CooooAC..A.',
    '..oC.oA...ooA.C.',
    '...oACoo...Co.A.',
    '....ooACACAo.Co.',
    '......ooooo.Ao..',
    '........oCACo...',
    '.........ooo....',
    '................',

  ],
  leather: [
    '................',
    '................',
    '....oooooooo....',
    '...oCCCCCCCCo...',
    '..oAAAAAAAAAAo..',
    '.oAAAAAAAAAAAAo.',
    'oAAAAAAAAAAAAAAo',
    '.oAAAAAAAAAAAAo.',
    '..oAAAAAAAAAABo.',
    '..oAAAAAAAABBo..',
    '...oBBBBBBBBo...',
    '.....oooooo.....',
    '................',
    '................',
    '................',
    '................',
  ],
  bone: [
    '................',
    '...........oCCo.',
    '..........oCAAB.',
    '..........oCAoB.',
    '..........oCAAo.',
    '.........oCABo..',
    '........oCAAo...',
    '.......oCAAo....',
    '......oCAAo.....',
    '....ooCAAo......',
    '..ooCCAAo.......',
    '.oCCCCAAo.......',
    '.oCAoAAo........',
    '..oAAo..........',
    '....oo..........',
    '................',

  ],
  wheat: [
    '................',
    '.o..o...o..o..o.',
    '.ACACA.ACAACACA.',
    '..A..A..A.A..A..',
    '...A.A..A.A.A...',
    '...B..BB.B..B...',
    '....BABABABA....',
    '....ABABABAB....',
    '.....ABABAB.....',
    '.....BABABA.....',
    '......oABo......',
    '......oBAo......',
    '.......AA.......',
    '.......AA.......',
    '.......oo.......',
    '................',
  ],
  seeds: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '....oo....oo....',
    '...oCAo..oCAo...',
    '...oABo..oABo...',
    '....oo....oo....',
    '..oo....oo......',
    '.oCAo..oo.oCAo..',
    '.oABo.oAAo.oABo.',
    '..oo...oo...oo..',
    '................',
  ],
  // ---- food
  // A tapered metal pail with a swing handle. A/B are the pail body (main/shadow), C the rim
  // highlight and D whatever it is carrying, so empty/water/lava share one silhouette.
  // A short run of trackway seen from the side: two rails on sleepers.
  track: [
    '................',
    '................',
    '............A...',
    '.........BBAA...',
    '..........AA.AA.',
    '.......B.AABAA..',
    '.......BAA.AAB..',
    '.......AA.AA.B..',
    '....BAA..AA.....',
    '....AA..AAB.....',
    '...AABBAA.......',
    '.BAA..AA........',
    '.AAB.AAB........',
    '...AAA..........',
    '...AB...........',
    '....B...........',
  ],
  // An ore cart seen from the side: an open iron tub on two wheels.
  cart: [
    '................',
    '................',
    '..o..........o..',
    '..oAo......oAo..',
    '..oAAooooooAAAo.',
    '..oAAAAAAAAAABo.',
    '..oAAAAAAAAAABo.',
    '..oAAAAAAAAAABo.',
    '..oABAAAAAAABBo.',
    '..oABBBBBBBBBBo.',
    '...oBBBBBBBBBo..',
    '...oooooooooo...',
    '...oCCo..oCCo...',
    '..oCDDCooCDDCo..',
    '..oCDDCooCDDCo..',
    '...oCCo..oCCo...',
  ],
  // A small skiff, prow to the right, with a visible gunwale and a bench.
  skiff: [
    '................',
    '................',
    '................',
    '................',
    '.oo..........oo.',
    'oAAoooooooooAAAo',
    'oAAAAAAAAAAAAAAo',
    'oABBBBBBBBBBBBAo',
    'oAB........BBBAo',
    'oAB.CCCC...BBAo.',
    'oABBBBBBBBBBAo..',
    '.oAAAAAAAAAAo...',
    '..oBBBBBBBBo....',
    '...oooooooo.....',
    '................',
    '................',
  ],
  pail: [
    '................',
    '...o........o...',
    '..oCo......oCo..',
    '..oCoooooooCo...',
    '..oCCCCCCCCCo...',
    '...ooooooooo....',
    '..oCCCCCCCCCo...',
    '..oADDDDDDDABo..',
    '..oADDDDDDDABo..',
    '..oADDDDDDDABo..',
    '...oADDDDDABo...',
    '...oADDDDDABo...',
    '....oAAAAABo....',
    '....oABBBBBo....',
    '.....oooooo.....',
    '................',
  ],
  // A round-bellied flask with a corked neck. A/B are the liquid inside (main/shadow), C is the
  // glass rim highlight and D the cork, so every draught can retint the same silhouette.
  flask: [
    '................',
    '................',
    '.......DDD......',
    '......CDDDA.....',
    '......ADDDA.....',
    '.......A.o......',
    '.......A.o......',
    '......C...o.....',
    '.....C.A...o....',
    '....C.A.....o...',
    '....C.A.....o...',
    '....A.....A.o...',
    '....o.....A.o...',
    '.....o...A.o....',
    '......ooooo.....',
    '................',

  ],
  apple: [
    '.......oo.......',
    '......oCo.......',
    '.....oCo........',
    '...oooAooo......',
    '..oADAAAAAo.....',
    '.oADAAAAAAAo....',
    '.oDAAAAAAAABo...',
    '.oAAAAAAAAABo...',
    '.oAAAAAAAAABo...',
    '.oAAAAAAAABBo...',
    '..oAAAAAABBo....',
    '..oAAAAABBo.....',
    '...oBBoBBo......',
    '....oo.oo.......',
    '................',
    '................',
  ],
  bread: [
    '................',
    '.........oooo...',
    '.......ooCCCAo..',
    '......oCAAAABAo.',
    '.....oCAABAAABAo',
    '....oCAAACBABAo.',
    '...oCAAAAACABAo.',
    '..oBCABAAAABBo..',
    '..oCAAABABBo....',
    '.oCAAAABAABo....',
    '.oCAAAABBBo.....',
    '.oCCAAAABBo.....',
    '.oBCCBBBBo......',
    '.oABBBBBo.......',
    '..oAAABo........',
    '...oooo.........',

  ],
  carrot: [
    '...........oo...',
    '..........oCCo..',
    '.........oCCo...',
    '.........oCo....',
    '........oACoo...',
    '.......oCAAo....',
    '......oCABAo....',
    '.....oCAAAo.....',
    '....oCABAo......',
    '...oCAAAo.......',
    '..oCABAo........',
    '.oCAAAo.........',
    '.oABBo..........',
    '.oBoo...........',
    '.oo.............',
    '................',
  ],
  potato: [
    '................',
    '................',
    '.....oooooo.....',
    '....oCCCAAAo....',
    '...oCAAAAAAAo...',
    '..oAABAAAAAAAo..',
    '..oAAAAAAAAAAo..',
    '..oAAAAAAABAAo..',
    '..oAAABAAAAAAo..',
    '...oAAAAAAAAo...',
    '....oAAAABBo....',
    '.....oooooo.....',
    '................',
    '................',
    '................',
    '................',
  ],
  melon: [
    '..............o.',
    '............ooCo',
    '..........ooCCAo',
    '........ooCCAAAo',
    '......ooCCAAAAo.',
    '....ooCCAAAAAAo.',
    '..ooCCAAAAAAABo.',
    '.oCCAAAAAAAABBo.',
    '.oCAAAAAAAABBo..',
    '.oAAoAAAoAABBo..',
    '.oAAAAAAAABBo...',
    '.oABBBBBBBBo....',
    '.oBBBBBBBBo.....',
    '..oooooooo......',
    '................',
    '................',
  ],
  meat: [
    '................',
    '.....oooooo.....',
    '...ooAAAAAAoo...',
    '..oAAAAAAAAAAo..',
    '.oAACCAAAAAAABo.',
    '.oAACBAAAAAAABo.',
    '.oAAAAAAAAAAAAo.',
    '.oAAAAAAAAAABBo.',
    '..oAAoAAAAABBo..',
    '..oBBBBBBBBBBo..',
    '...ooBBBBBBBoo..',
    '.....oooooo.....',
    '................',
    '................',
    '................',
    '................',
  ],
  bowl: [
    '................',
    '................',
    '................',
    '.....oooooo.....',
    '...ooAAAAAAoo...',
    '..oBBCBBBBBCBBo.',
    '..oCBBBBBBBBBCo.',
    '..oAAAAAAAAAAAo.',
    '...oAAAAAAAAAo..',
    '....oAAAAAAAo...',
    '.....oAAAAAo....',
    '......ooooo.....',
    '................',
    '................',
    '................',
    '................',
  ],
  door: [
    '....oooooooo....',
    '...oACCCCCCAo...',
    '...oABBBBBBAo...',
    '...oABCBCBAo....',
    '...oABCCCCBAo...',
    '...oABBBBBBAo...',
    '...oAAAAAAAAo...',
    '...oABBBBBBAo...',
    '...oABABBBBAo...',
    '...oABBBBBDAo...',
    '...oABABABBAo...',
    '...oABBBBBBAo...',
    '...oABBBBBBAo...',
    '...oAAAAAAAAo...',
    '....oooooooo....',
    '................',
  ],
  shield: [
    '................',
    '................',
    '...oCCCCCCCCo...',
    '..oCwABAABAACo..',
    '..oCwABCCBAACo..',
    '..oCwACCCCAACo..',
    '..oCwACBoCAACo..',
    '..oCwACCCCAACo..',
    '...oCABAABACo...',
    '...oCABAABACo...',
    '....oCAAAACo....',
    '.....oCAACo.....',
    '......oCCo......',
    '.......oo.......',
    '................',
    '................',
  ],
  baked: [
    '................',
    '................',
    '................',
    '......ooooo.....',
    '...oAACCACAAo...',
    '..oAABACCAABAo..',
    '..oAACCAAAABAo..',
    '..oABAAACBAAo...',
    '...oAABAAACAAo..',
    '...oAAAAABBBo...',
    '....oAAABBBo....',
    '......oooo......',
    '................',
    '................',
    '................',
    '................',
  ],
  stew: [
    '................',
    '................',
    '................',
    '....oooooooo....',
    '..oCDCCCDCCCDo..',
    '..oCCDCCCCDCCo..',
    '...oCCCDCCCCo...',
    '..oBBBBBBBBBBo..',
    '...oBAAAAAAAo...',
    '...oBAAAAAAAo...',
    '....oAAAAAAo....',
    '.....oAAAAo.....',
    '......oAAo......',
    '......oooo......',
    '................',
    '................',
  ],
  mace: [
    '................',
    '........oLLmom..',
    '.......oLGLLmo..',
    '......oMLLLMmo..',
    '.....oMMMMMMmoo.',
    '.....oMMMMMMMmo.',
    '......oMMMMMMmoo',
    '.......oMMMMMmo.',
    '......oMMMMMmom.',
    '....HommmMMmo...',
    '....hhmmo..mo...',
    '...Hh...........',
    '..hh............',
    'oHmo............',
    'omo.............',
    'ooo.............',
  ],
  spear: [
    '.............oLo',
    '...........oLLmo',
    '..........oLGLmo',
    '..........oLLmo.',
    '..........oLmo..',
    '..........omo...',
    '.........hmhm...',
    '........hHh.....',
    '.......hHh......',
    '......hHh.......',
    '.....hHh........',
    '....hHh.........',
    '...hHh..........',
    '..hHh...........',
    '.MHh............',
    'GMh.............',
  ],
  totem: [
    '....oAAAAAAo....',
    '...oAAAAAAAAo...',
    '...oAAAAAAAAo...',
    '...oDDDBBDDDo...',
    '...oDDDBBDDDo...',
    '...oBBAAAABBo...',
    '....oBAooABo....',
    'oBBo.oBAABo.oBBo',
    'oCBBooBAABooBBCo',
    'oCBBooBAABooBBCo',
    '.oBBooBAABooBBo.',
    '.....oBAABo.....',
    '.....oCCCCo.....',
    '......oBBo......',
    '......oBBo......',
    '.......oo.......',
  ],
  disk: [
    '................',
    '.....oooooo.....',
    '....oCCCCCCo....',
    '...oCBBBBBBCo...',
    '..oCBBAAAABBCo..',
    '.oCBBAAAAAABBCo.',
    '.oCBAAAAAAAABCo.',
    '.oCBAAADDAAABCo.',
    '.oCBAAADDAAABCo.',
    '.oCBAAAAAAAABCo.',
    '.oCBBAAAAAABBCo.',
    '..oCBBAAAABBCo..',
    '...oCBBBBBBCo...',
    '....oCCCCCCo....',
    '.....oooooo.....',
    '................',
  ],
  trident: [
    '...........oMo..',
    '..........moLom.',
    '.........m.oLo.m',
    '.........ooMLMo.',
    '..........oMMo..',
    '.........oMMo...',
    '........ommo....',
    '.......Hh.......',
    '......Hh........',
    '......Hh........',
    '.....Hh.........',
    '....Hh..........',
    '...Hh...........',
    '..Hh............',
    '..Hh............',
    '.Hh.............',
  ],
  crossbow: [
    '................',
    '....oA....Ao....',
    '...oAAAAAAAAo...',
    '..oAA..AA..AAo..',
    '..CDDDDAADDDDC..',
    '......AAAB......',
    '......AAB.......',
    '......AAA.......',
    '......AB........',
    '......AB........',
    '......AB........',
    '.....AAA........',
    '.....AAA........',
    '.....oo.........',
    '................',
    '................',
  ],
  fishing_rod: [
    '................',
    '.............AB.',
    '............ABC.',
    '...........AB.C.',
    '..........AB.C..',
    '.........AB..C..',
    '........AB..C...',
    '.......AB...C...',
    '......AB..oCC...',
    '.....AB.........',
    '....AC..........',
    '...AC...........',
    '..AB............',
    '.AB.............',
    '.BB.............',
    '.BBB............',
  ],
  shears: [
    '................',
    '................',
    '........hACCA...',
    '.......hBCCA.A..',
    '......hHACA.AC..',
    '.....hHACA.ACC..',
    '....hHoBA.ACCA..',
    '....hHo..ACABo..',
    '...hHo...BAho...',
    '...hHo..hhho....',
    '...AAhhhHHo.....',
    '..A..BHHoo......',
    '..B..Boo........',
    '...BB...........',
    '................',
    '................',

  ],
  flintsteel: [
    '................',
    '....BB..........',
    '...BCCB.........',
    '..BCABAB........',
    '..BCB.BB........',
    '..BAB...........',
    '..BAB...........',
    '..BAB.BB...o....',
    '..BAABAB..oBo...',
    '...BAAB..oBBo...',
    '....BB..oBBABo..',
    '.......oBBABoo..',
    '.......oBABooBo.',
    '.......oBBoBBBo.',
    '........oBoooo..',
    '.........oo.....',

  ],
  brush: [
    '................',
    '...........BBB..',
    '..........oAAo..',
    '.........oAAAo..',
    '.........oAAo...',
    '........CCCCC...',
    '........CCCC....',
    '.........oBo....',
    '.......BA.......',
    '......BA........',
    '.....BA.........',
    '....BA..........',
    '...BA...........',
    '..BA............',
    '..BA............',
    '.BA.............',
  ],
  spyglass: [
    '................',
    '..........CAA...',
    '.........CmMLA..',
    '........BCMLCLA.',
    '.......BCCmMLLC.',
    '......BCCCCmMmC.',
    '......HCCCCCCC..',
    '.....HHCCCAAh...',
    '....HHHHCAAh....',
    '....hHHhhoh.....',
    '...hBohho.......',
    '..hAABoo........',
    '.hHABh..........',
    '.oHHo...........',
    '..oo............',
    '................',

  ],
  goat_horn: [
    '................',
    '................',
    '................',
    '..BBBBB.........',
    '.BABooAB........',
    '.BACAAAB........',
    '.BAAAAAB........',
    '.BAAAAAB........',
    '.BACAAAB.....BB.',
    '..BAAAAAB...BBo.',
    '..BACAAABBBBBBo.',
    '...BAABBABBBBBo.',
    '....BBAABBABBo..',
    '.....ooBBABoo...',
    '.......oooo.....',
    '................',

  ],
  elytra: [
    '................',
    '................',
    '......oooo......',
    '....CCCooCCC....',
    '..oAAAAooAAAAo..',
    '.oAAAAAooAAAAAo.',
    '.oAAAAoABoAAAAo.',
    '.oAAAo.AB.oAAAo.',
    '.oBBo..AB..oBBo.',
    '..oo...AB...oo..',
    '...o...AB...o...',
    '.......oo.......',
    '................',
    '................',
    '................',
    '................',
  ],
  saddle: [
    '................',
    '................',
    '................',
    '...........Ao...',
    '..........AAo...',
    '...oAAAAAAAAo...',
    '..oAAAAAAAAAAo..',
    '...oBBBBBBBBo...',
    '...oAA....AAo...',
    '...AAA....AAA...',
    '...BBB....BBB...',
    '....C......C....',
    '....C......C....',
    '...CCC....CCC...',
    '................',
    '................',
  ],
  compass: [
    '................',
    '................',
    '................',
    '.....CCCCCC.....',
    '....CAAAAABC....',
    '...CAAAAABAAC...',
    '...CAAAABAAAC...',
    '...CAAACAAAAC...',
    '...CAAAACAAAC...',
    '...CAADDAAAAC...',
    '...CADAAAAAAC...',
    '....CAAAAAAC....',
    '.....CCCCCC.....',
    '................',
    '................',
    '................',
  ],
  clock: [
    '................',
    '................',
    '................',
    '.....BBCCBB.....',
    '....BAACAAAB....',
    '...BACACAAAAB...',
    '...BAACCAAAAB...',
    '...CAAACAAAAB...',
    '...BAAAAAAACB...',
    '...BAAAAAAAAB...',
    '...BAAAAAAAAB...',
    '....BAACCAAB....',
    '.....BBBBBB.....',
    '................',
    '................',
    '................',
  ],
  map: [
    '................',
    '................',
    '................',
    '...oooooooooo...',
    '...oAAAAAAAAo...',
    '...oACCCAAAAo...',
    '...oACCCAAADo...',
    '...oACCCAAAAo...',
    '...oAAABADDDo...',
    '...oAABAADDDo...',
    '...oACAAADDDo...',
    '...oBAAAAAAAo...',
    '...oooooooooo...',
    '................',
    '................',
    '................',
  ],
  book: [
    '................',
    '........ooo.....',
    '......ooAAo.....',
    '....ooAAAAAo....',
    '..ooAAAAAAo.....',
    '.oAAAAAAAAAo....',
    'oAAAAAAAAAAoBo..',
    'oAAAAAAAAAoBBo..',
    'oAAAAAAAoBBBBo..',
    '.oAAAAAoBBBBBBo.',
    '.oBBBBBBBBBBBBo.',
    '..oBBBBBBBBBBo..',
    '...oBBBBBBBo....',
    '....oBBBBBo.....',
    '.....ooooo......',
    '................',

  ],
  lead: [
    '................',
    '................',
    '................',
    '.....oAAo.......',
    '....oAAAAo......',
    '...oAA..AAo.....',
    '...oAA..AAo.....',
    '...oAA..AAo.....',
    '....oBBBBA......',
    '.....oBBo.A.....',
    '..........A.....',
    '...........A....',
    '............A...',
    '............C...',
    '............Co..',
    '................',
  ],
  breeze_rod: [
    '................',
    '............AB..',
    '...........ACAo.',
    '..........ACAB..',
    '.........ACAB...',
    '........ACAB....',
    '.......ACAB.....',
    '......ACAB......',
    '.....ACAo.......',
    '....ACAo........',
    '...ACAo.........',
    '..ACAo..........',
    '.BCAB...........',
    '.AAB............',
    '.oB.............',
    '................',

  ],
  blaze_rod: [
    '................',
    '...........oCCAo',
    '..........oCAABo',
    '.........oCAABo.',
    '........oCABo...',
    '.......oCABo....',
    '......oCABo.....',
    '.....oCABo......',
    '....oCABo.......',
    '...oCABo........',
    '..oCABo.........',
    '.oCABo..........',
    'oCABo...........',
    'oCBo............',
    'oo..............',
    '................',

  ],
  heavy_core: [
    'CCACCAACBBBBBBBB',
    'CBBBBBBABABBAABB',
    'CBCCCABABBBBBBBB',
    'CBCAAABABABooBBB',
    'ABCAABBABABoBBBB',
    'CBABBBBABBBBBBBB',
    'ABBBBBBABBBBBBBB',
    'AAAAAAAABBBBBBoo',
    'CCCACACA........',
    'CABBBBAA........',
    'CABooBAB........',
    'CABooAAB........',
    'AABoBCAB........',
    'AABoBCAB........',
    'ABAACCBB........',
    'BBBBBBBB........',

  ],
  trial_key: [
    '................',
    '...........AAA..',
    '..........AAAAA.',
    '..........AA.AA.',
    '..........AAAAA.',
    '..........ABAA..',
    '.........AB.....',
    '........AB......',
    '.......AB.......',
    '......AB........',
    '.....AB.........',
    '....AB..........',
    '...AB...........',
    '...A.A..........',
    '...A.A..........',
    '................',
  ],
  echo_shard: [
    '................',
    '..oo............',
    '.oABBo..........',
    '.oACCDBo........',
    '.oADCDCBBo......',
    '..oADDCBBBBo....',
    '..oADDBBCBBo....',
    '...oADCBBCBBo...',
    '....oADBBBBo....',
    '.....oADBBBo....',
    '......oADBo.....',
    '.......oCBo.....',
    '........oo......',
    '................',
    '................',
    '................',

  ],

  nautilus_armor: [
    '................',
    '........BB......',
    '......BBCCBB....',
    '....BBCCCCCCBB..',
    '..BBCCCCCCCCCCoo',
    '..BACCCCCCCCCABo',
    '..oCAACCCCCABBBo',
    '..oCBBAACABBBBBo',
    '.ooAoCBACBBBBBBo',
    'oBooAAoACBBBBBBo',
    'ooBBoooACBBBBBBo',
    '..ooBBBACBBBBBo.',
    '....ooBBCBBBoo..',
    '......ooABoo....',
    '........oo......',
    '................',

  ],

  ghast_tear: [
    '................',
    '................',
    '................',
    '................',
    '.......oB.......',
    '......oABB......',
    '......oCAB......',
    '.....oACCBB.....',
    '.....oCCCBB.....',
    '.....oACABB.....',
    '......BABB......',
    '.......BB.......',
    '................',
    '................',
    '................',
    '................',

  ],

  glow_ink_sac: [
    '................',
    '................',
    '................',
    '..........ooo...',
    '.........oBBBo..',
    '..........oBoo..',
    '.........oBooo..',
    '......oooAABoo..',
    '....ooCAAABBo...',
    '...oAAAAABCoo...',
    '...oBAACCBoo....',
    '....oooCAoo.....',
    '......ooo.......',
    '................',
    '................',
    '................',

  ],

  rabbit_foot: [
    '................',
    '................',
    '..........BB....',
    '.........BAAo...',
    '.........BACCo..',
    '.........BCCAo..',
    '.......BBAACAo..',
    '....BBBCAAAAAo..',
    '...BACCCCAAAo...',
    '..BACCACAAAAo...',
    '..BoACCAAAAo....',
    '..ooABAAAoo.....',
    '...oABAoo.......',
    '....ooo.........',
    '................',
    '................',

  ],

  mushroom: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '......BAAA......',
    '.....AAAAAA.....',
    '....AAAAAABA....',
    '....BBAABBoo....',
    '.......CC.......',
    '.......CC.......',
    '.......CC.......',

  ],

  chunk: [
    '................',
    '................',
    '......BBBBBBB...',
    '....BBAAACAAAB..',
    '...BAAAAAAAAAAB.',
    '..BCCAAAAAAAAAo.',
    '.BCCCCCCCCAAAAo.',
    '.BCCCCCCAAAAABo.',
    '.BACAAAAAAAABBo.',
    '.oAAAAAAAAAAACAo',
    '.oAAAAAABAACCAAo',
    '..oAAAABBAAAAABo',
    '..oAAABBoAAAABBo',
    '...oAABo.oABBBo.',
    '....ooo...oooo..',
    '................',

  ],

  honeycomb: [
    '......AA........',
    '.....ACCA.......',
    '....ACAACAAA....',
    '...AACACCoCCo...',
    '..ACCACCACAACo..',
    '.ACoACAAoCACCo..',
    '.ACAACoAAACCAo..',
    '.AACCAAooCAAo...',
    '..oAAoAooCoCCo..',
    '...oCCoCCACAAo..',
    '..oCoACAAACAAo..',
    '..oCAACoCCACo...',
    '...oCCACAACo....',
    '....oooCAoo.....',
    '.......oo.......',
    '................',

  ],

  dried_kelp: [
    '................',
    '.......Ao.......',
    '......ABAoo..B..',
    '.....ABBoBBBBBo.',
    '....BBABBBBBBBoo',
    '...BBABBBBBBABBB',
    '..BBABBBBBBAAABB',
    '.BBABBAABBBAABBo',
    'BBoBBAABBBBABBo.',
    'BoBBABBBBBABBo..',
    'oBBoBBBBBBBBo...',
    'o.oBBBBoBBBo....',
    '.oBBooBBBBo.....',
    '..oooBoBBo......',
    '....ooooo.......',
    '......oo........',

  ],

  puffer: [
    '................',
    '........A.......',
    '......ABABA..D..',
    '.....BACCABBADD.',
    '...ABACCAAAADDD.',
    '...BAAAAACoADD..',
    '..ABoCAAAAAAADBA',
    'DDBAAAACCAABBAB.',
    'DDDBAACooABACCB.',
    '.DDBABAAACCCCAB.',
    '...BCCCCCCCACBA.',
    '..BBACCCCCCCAB..',
    '....BCCACCCABA..',
    '....CBACCABB....',
    '......BBBBA.....',
    '................',

  ],

  xp_bottle: [
    '................',
    '.......CAA......',
    '......CDoDA.....',
    '.....CDDDooA....',
    '.....ADDDooA....',
    '......AoBDA.....',
    '......CDADA.....',
    '.....CDABADA....',
    '....CDACBBADA...',
    '...CoACBBBBADA..',
    '...CDACBBBBCoA..',
    '...ADABBBBCCoA..',
    '...ADABBBBCCoA..',
    '....ADABBCAoA...',
    '.....ADDoooC....',
    '......AACCC.....',

  ],

  dragon_breath: [
    '................',
    '................',
    '.......DDD......',
    '......CDDDC.....',
    '......CDDDC.....',
    '.......CBo......',
    '.......CBo......',
    '......CBBBo.....',
    '.....CACABBo....',
    '....CACBAACAo...',
    '....CACACCCCo...',
    '....CAACCCCCo...',
    '....oACCCCCAo...',
    '.....oACCCAo....',
    '......ooooo.....',
    '................',

  ],

  honey_bottle: [
    '................',
    '................',
    '.......DDD......',
    '......CDDDC.....',
    '......CDDDC.....',
    '.......C.o......',
    '.......CAo......',
    '......CCCAo.....',
    '.....CCCBBBo....',
    '....CCCBBAABo...',
    '....CCCBBCCBo...',
    '....CABBACBBo...',
    '....oABBAABBo...',
    '.....oAABBBo....',
    '......ooooo.....',
    '................',

  ],

  ink_sac: [
    '................',
    '................',
    '................',
    '..........ooo...',
    '.........oBBBo..',
    '..........oBBo..',
    '.........oBAAo..',
    '......oooAABAo..',
    '....ooAAAAABo...',
    '...oAAAAAABBo...',
    '...oAAAAABBo....',
    '....ooAAAoo.....',
    '......ooo.......',
    '................',
    '................',
    '................',

  ],

  nautilus_shell: [
    '................',
    '.....oooooo.....',
    '...ooAAAAAAoo...',
    '..oAABBBBBBAAo..',
    '.oABCCCCCBABBBo.',
    '.oBCCCBCBBCCBBo.',
    'oBCCCBooBBBBBBo.',
    'oBCBCoCCCBBBBoo.',
    '.oBCBooBBoBBBo..',
    '.oBBooBBoBBBBo..',
    '..oBBooBBBBBo...',
    '..oBBBBBBBBo....',
    '...oooooooo.....',
    '................',
    '................',
    '................',

  ],
  heart_sea: [
    '................',
    '......oooo......',
    '....ooAAAAoo....',
    '...oAACCCCAAo...',
    '..oACDDCCCCAAo..',
    '..oACCCCCCCCBo..',
    '.oAACCCCCCCCBBo.',
    '.oABBBBBBBBBBo..',
    '..oBBBBBBBBBo...',
    '..oBBBBBBBo.....',
    '...oBBBBBo......',
    '....oBBBo.......',
    '.....oBo........',
    '......o.........',
    '................',
    '................',

  ],
  shulker_shell: [
    '................',
    '........ooo.....',
    '.....oooCCCo....',
    '...ooCCCAAABo...',
    '..oCCAAAAAAABD..',
    '..oBCAAAAAAAABD.',
    '..oBBCAAAAABBBD.',
    '..oABBCAABBBBBD.',
    '..oBABBoBBBAABD.',
    '..ooDABoBAADoBD.',
    '..oD.oADBoD.oBD.',
    '...D.oADBD..oBD.',
    '.....oBDBD..DD..',
    '.....oBDBD......',
    '......oDD.......',
    '................',

  ],
  membrane: [
    '................',
    '................',
    '.........BBB....',
    '.....BB.BACCBBB.',
    '....BAABACCBACBo',
    '...BACCBBABACCBo',
    '...BCCBBAABBBooo',
    '..BAABAACCAACBo.',
    '..BBBAACCBACBBo.',
    '.BACAACCABBBooo.',
    '.BCBAAAABAACBo..',
    '.BBBACABACCCBo..',
    '.oBACBBACCBBoo..',
    '..oBBoooBBBoo...',
    '...ooo..oooo....',
    '................',

  ],
  fish: [
    '................',
    '................',
    '................',
    '................',
    '......oACAAo.BB.',
    '...oAABAACAAoBB.',
    '..oAoABAAAAAoB..',
    '..oAAABAAAAAoB..',
    '...oAABAAAAAoBB.',
    '....oABAAAAo.BB.',
    '......oAAAo.....',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  beetroot: [
    '................',
    '.....C.CC.......',
    '....CCC.CC......',
    '.....CC..C......',
    '................',
    '................',
    '.....oAAAAo.....',
    '....oAAAAABo....',
    '....oAAAAABo....',
    '.....oAAAAB.....',
    '.....oAAAo......',
    '......oAo.......',
    '.......A........',
    '.......B........',
    '.......B........',
    '................',
  ],
  pumpkin_pie: [
    '................',
    '................',
    '................',
    '................',
    '.....oooooo.....',
    '...ooCCCCCCoo...',
    '..oCCAAAAAACCo..',
    '.oCAAABAAAACCo..',
    '.oAAABBBBAACCo..',
    '.oABBBCBAAACBo..',
    '.oBBBCBBAAABBo..',
    '..oBBBBBBBBo....',
    '...ooooooo......',
    '................',
    '................',
    '................',

  ],
  cookie: [
    '................',
    '................',
    '.....AAAAAA.....',
    '...AABDAAAAAA...',
    '..AACCCCCACCAB..',
    '.ACCDCCBDCBCACB.',
    '.ADACAADDCDACCA.',
    '.ACCCBCACCACCBA.',
    '.ACACDCCCAACACA.',
    '.BACACABDCCDCAo.',
    '.oBADCCCCCCCABo.',
    '..oBAAAAADAABo..',
    '...ooBAAAABoo...',
    '.....oooooo.....',
    '................',
    '................',

  ],
  chorus_fruit: [
    '................',
    '................',
    '................',
    '......oAAo......',
    '....oAAAAAAo....',
    '...oACBAABAAo...',
    '...oCABAABAAo...',
    '....oABAABAo....',
    '.....oBAABo.....',
    '.....oBAABo.....',
    '......oAAo......',
    '.......oo.......',
    '................',
    '................',
    '................',
    '................',
  ],
  spider_eye: [
    '................',
    '................',
    '................',
    '................',
    '......oooo......',
    '.....oABBABCo...',
    '.....oABCCBCo...',
    '.....oABBBCBo...',
    '.....oABBBBC....',
    '.....oBBBBBo....',
    '......oooo......',
    '........oCo.....',
    '.......oBCBo....',
    '........oCo.....',
    '.........o......',
    '................',

  ],
  paper: [
    '................',
    '................',
    '.........oo.....',
    '........oCCAo...',
    '......ooCDDAAo..',
    '.....oCDDDDDAAo.',
    '...ooCDDDDDDDCo.',
    '..oDDDDDDDDDDCo.',
    '.oCDDDDDDDDDDCo.',
    '..oBDDDDDDDDDCo.',
    '...oBDDDDDDDBo..',
    '....oBDDDDBBo...',
    '.....oBDBBo.....',
    '......ooBo......',
    '................',
    '................',

  ],
  end_crystal: [
    '................',
    '..oCCCCCCCCCCCC.',
    '..C.....D.....C.',
    '..C....DCD....C.',
    '..C.EEDACADEE.C.',
    '..C.EDAAAAADE.C.',
    '..C.DAAABAAAD.C.',
    '..CDAAABBAAAAEC.',
    '..CACCBBABBAADE.',
    '..CDAAAAAAAADEC.',
    '..C.DAAABBADD.C.',
    '..C.EDDAAADDE.C.',
    '..C.EEDDADDEE.C.',
    '..C....EDE....C.',
    '..CCCCCCCCCCCCC.',
    '................',

  ],
  horse_armor: [
    '................',
    '........o.......',
    '........A.......',
    '.......oAAo.....',
    '......oAAABB....',
    '.....oAoAABB....',
    '....oCCCCCBB....',
    '...oAAAAAABB....',
    '...ooAAAAABB....',
    '....oAAAAABB....',
    '....oAAAABBB....',
    '........oAAo....',
    '........oAAo....',
    '.........oo.....',
    '................',
    '................',
  ],
  wolf_armor: [
    '................',
    '......o....o....',
    '......A....A....',
    '......oAAAAo....',
    '.....oAAAAAAo...',
    '....oAoAAAoAo...',
    '...oAAAAAAAAo...',
    '...oACCCCCCAo...',
    '....oAAAAAAB....',
    '.....oAAAAAB....',
    '......oAAAoB....',
    '.......ooo......',
    '................',
    '................',
    '................',
    '................',
  ],
  turtle_shell: [
    '................',
    '................',
    '................',
    '......oAAo......',
    '....oAACAAAo....',
    '...oAABCABAAo...',
    '...oAABAABAAo...',
    '...oAABAABAAo...',
    '...oAABAABAAo...',
    '....oABAABAo....',
    '...oBBBBBBBBo...',
    '...A........A...',
    '................',
    '................',
    '................',
    '................',
  ],
  firework: [
    '................',
    '................',
    '.......oo.......',
    '......oCCo......',
    '......oAAo......',
    '......oAAo......',
    '......oAAo......',
    '......oAAo......',
    '......BBBB......',
    '......oAAo......',
    '......BBBB......',
    '......oAAo......',
    '......oAAo......',
    '.......BB.......',
    '.......B........',
    '........C.......',
  ],
  striker: [
    '................',
    '....oooo........',
    '...oBBBBo.......',
    '..oBBooBBo......',
    '..oBo..oBBo.....',
    '..oBo...oBBo....',
    '...oo....oBBoo..',
    '..........oAAo..',
    '.........oAAACo.',
    '........oAAACCo.',
    '........oAACCo..',
    '.........oCCo...',
    '..........oo....',
    '................',
    '................',
    '................',
  ],
  powder: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '.......oo.......',
    '......oCCo......',
    '.....oCAAo......',
    '....oCAAAAo.....',
    '...oAAAAAAAAo...',
    '..oAAoAAAAAAo...',
    '.oAAAAAAAAAABo..',
    '.oAAAAAAAAAAAAo.',
    '..oooooooooooo..',
    '................',
    '................',
  ],
  tag: [
    '................',
    '................',
    '...oo...........',
    '..oDDo..........',
    '..oD.ooooooo....',
    '.oD.oAAAAAAAo...',
    '.oDoAACAAAAABo..',
    '..oAAAAAAAAABo..',
    '..oAABAAAAAABo..',
    '..oAAAAAAAAAAo..',
    '...oooooooo.....',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  // Spawn egg: the plain egg silhouette with a scatter of spot pixels (S) — colours per mob.
  spawn_egg: [
    '................',
    '................',
    '.......oo.......',
    '......oAAo......',
    '.....oAAAAo.....',
    '....oAASAAAo....',
    '...oCAAAAAAAo...',
    '...oAAASAAAAo...',
    '...oAAAAAAAAo...',
    '...oAASSAAABo...',
    '....oAAAAASBo...',
    '....oBBBBSBBo...',
    '.....oooooo.....',
    '................',
    '................',
    '................',
  ],
  egg: [
    '................',
    '................',
    '.......oo.......',
    '......oAAo......',
    '.....oAAAAo.....',
    '....oAAAAAAo....',
    '...oCAAAAAAAo...',
    '...oAAAAAAAAo...',
    '...oAAAAAAAAo...',
    '...oAAAAAAAABo..',
    '....oAAAAAABo...',
    '....oBBBBBBBo...',
    '.....oooooo.....',
    '................',
    '................',
    '................',
  ],
  berry: [
    '................',
    '........oAAo....',
    '.......oACCAo...',
    '......oCAABBo...',
    '.....oCBBBBo....',
    '...oooBBBBoBo...',
    '..oCCABBBBo.....',
    '.oCABBBBAACo....',
    '.oABBBBAABBBo...',
    'oABBBBAAAABBo...',
    'oAABBAACBBAAo...',
    '.oAAABBAABBo....',
    '..ooooooBoo.....',
    '......ooo.......',
    '................',
    '................',

  ],
  drumstick: [
    '................',
    '....oooooo......',
    '..ooAAAAAAoo....',
    '.oCAAAAAAAAAo...',
    '.oCAAAAAAAAABo..',
    '.oAAAAAAAAAABo..',
    '..oAAAAAAAABo...',
    '..oAAAAAAAABo...',
    '...oAAAAAABBo...',
    '...oAAAAAABo....',
    '....oAAAABo.....',
    '.....oAABCCCo...',
    '......oBBCCCCo..',
    '.......oBCCCCo..',
    '........oCCCCo..',
    '.........oooo...',
  ],
  bed: [
    '................',
    '.oooo...........',
    '.oDDDo..........',
    '.oDDDDo.........',
    '.oDCCCo.........',
    '.oDCCCoAAAAo....',
    '.oDCCCoAAAAAAo..',
    '.oooooAAAAAAAAo.',
    '.....oBBBBBBBBo.',
    '.....oooooooooo.',
    '.oo...........oo',
    '.oDo..........oo',
    '.oDo............',
    '..oo............',
    '................',
    '................',
  ],
  lantern: [
    '................',
    '........o.......',
    '.......oB.......',
    '.......Bo.......',
    '.......o........',
    '......oBBo......',
    '......BBBB......',
    '.....oBBBBo.....',
    '.....BAAAAB.....',
    '.....BACCAB.....',
    '.....BCCCCB.....',
    '.....BCCCCB.....',
    '.....BACCAB.....',
    '.....oBBBBo.....',
    '................',
    '................',

  ],
  torch: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '.......DC.......',
    '.......DD.......',
    '.......AB.......',
    '.......AB.......',
    '.......Ao.......',
    '.......AB.......',
    '.......AB.......',
    '.......Bo.......',
    '.......Ao.......',
    '.......Bo.......',

  ],
  cushion: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '.....oooooo.....',
    '...ooCCCCCCoo...',
    '..oCAAAAAAAAo...',
    '.oAAAAAooAAAAAo.',
    '.oAAAAABBoAAAAo.',
    '..oAAAAAAAAAo...',
    '...ooBBBBBBBoo..',
    '.....oooooo.....',
    '................',
    '................',
    '................',
  ],
  // ---- procedural fallbacks below (lump / ingot / dust / gem / ball) are drawn in code
};

/** darken / lighten a css hex colour */
function tone(hexCol: string, f: number): string {
  const n = parseInt(hexCol.replace('#', ''), 16);
  const r0 = (n >> 16) & 255, g0 = (n >> 8) & 255, b0 = n & 255;
  let r: number, g: number, b: number;
  if (f <= 1) {
    // Darken with a slight gamma so shadows separate instead of crowding together.
    const d = Math.pow(f, 1.22);
    r = Math.round(r0 * d); g = Math.round(g0 * d); b = Math.round(b0 * d);
  } else {
    // Brightening by plain multiplication clips: an already-light material (iron at #d8d8d8)
    // drove both the highlight and the rim to pure white, so the lit face, the core and the bevel
    // all collapsed into one flat blob and the tools read as featureless silhouettes.
    // Lightening toward white by a *fraction of the remaining headroom* keeps every step of the
    // ramp distinct no matter how bright the base colour already is.
    const t = Math.min(1, (f - 1) * 0.95);
    r = Math.round(r0 + (255 - r0) * t);
    g = Math.round(g0 + (255 - g0) * t);
    b = Math.round(b0 + (255 - b0) * t);
  }
  return `rgb(${r},${g},${b})`;
}

/**
 * Bitmap sprite renderer. Palette letters map to colours; 'o' resolves to the outline colour which
 * defaults to a strongly darkened main colour so it never looks like a flat black stroke.
 */
function drawArt(ctx: CanvasRenderingContext2D, art: string[], colors: Record<string, string>): void {
  const main = colors.A || colors.M || '#c0c0c0';
  const pal: Record<string, string> = {
    A: colors.A || '#c0c0c0', B: colors.B || tone(main, 0.7), C: colors.C || tone(main, 1.3), D: colors.D || colors.C || tone(main, 1.3), E: colors.E || tone(main, 0.85),
    M: colors.M || '#c0c0c0', m: colors.m || tone(colors.M || '#c0c0c0', 0.72), L: colors.L || tone(colors.M || '#c0c0c0', 1.35),
    N: colors.N || tone(colors.M || '#c0c0c0', 0.5), G: colors.G || tone(colors.M || '#c0c0c0', 1.8), w: colors.w || tone(colors.H || '#8a6a3a', 1.35),
    H: colors.H || '#8a6a3a', h: colors.h || '#5a4020',
    o: colors.o || tone(colors.M || main, 0.30), // vanilla sprite edges sit near half brightness, not near-black
    S: colors.S || tone(main, 0.45), // spot colour (spawn eggs)
  };
  const off = Math.floor((16 - art.length) / 2);
  // An authored 'o' is the rim. Auto-expanding around it turned every 1px handle into a 3px
  // blob, which is what made tools look painted instead of like 16x16 item art.
  const authored = art.some((row) => row.includes('o'));
  const g: string[][] = Array.from({ length: 16 }, () => Array(16).fill(''));
  art.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      if (!authored && ch === 'o') continue;
      g[y + off][x] = ch;
    }
  });
  if (!authored) {
    // The auto-rim tests the EIGHT neighbours, not four.
    //
    // A round shape only touches the neighbouring row diagonally. With a 4-neighbour test the
    // corner pixels of a circle are not adjacent to anything filled in the row above, so they get
    // no rim and the silhouette's outline breaks at every 45 degrees. Eight-connected closes those
    // corners, so the rim is a continuous 1px line. This only affects sprites that have no
    // authored 'o'; the authored ones are painted exactly as drawn.
    const snap = g.map((r) => r.slice());
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (snap[y][x]) continue;
      let touch = false;
      for (let dy = -1; dy <= 1 && !touch; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (snap[y + dy]?.[x + dx]) { touch = true; break; }
      }
      if (touch) g[y][x] = 'o';
    }
  }
  // Paint each pixel, merging horizontal runs of the same colour into one fillRect.
  //
  // This is a small win (fewer draw calls) and, at integer scales, produces byte-identical output
  // to one rect per pixel. It does NOT fix speckling -- an earlier comment here claimed the icons
  // were stippled because 1px rects were being antialiased against each other, and that was wrong:
  // simultaneous 1px fills in integer-coordinate mode do not leave gaps. The stipple was in a
  // preview tool that rounded sub-pixel coordinates, not in the game. See reference/mc-video.
  for (let y = 0; y < 16; y++) {
    let x = 0;
    while (x < 16) {
      const ch = g[y][x];
      if (!ch) { x++; continue; }
      let run = 1;
      while (x + run < 16 && g[y][x + run] === ch) run++;
      ctx.fillStyle = pal[ch] || '#f0f';
      ctx.fillRect(x, y, run, 1);
      x += run;
    }
  }
}

function drawProcedural(ctx: CanvasRenderingContext2D, art: string, colors: Record<string, string>): void {
  const A = colors.A || '#fff', B = colors.B || tone(A, 0.7), C = colors.C || tone(A, 1.3);
  const O = tone(A, 0.45);
  const g: string[][] = Array.from({ length: 16 }, () => Array(16).fill(''));
  const put = (x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < 16 && y < 16) g[y][x] = c; };
  if (art === 'nugget') {
    // A nugget is two pixels of metal, not a lump: vanilla nuggets occupy a ~5x4 patch. (They
    // previously borrowed the ingot bar and read as full ingots.)
    const blobs = [[8, 9, 2.4, 1.8], [6, 7, 1.5, 1.2]];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      let inside = false, edgeT = false, edgeB = false;
      for (const [cx, cy, rx, ry] of blobs) {
        const d = ((x - cx) ** 2) / (rx * rx) + ((y - cy) ** 2) / (ry * ry);
        if (d <= 1) { inside = true; if (((x - cx + 1) ** 2) / (rx * rx) + ((y - cy + 1) ** 2) / (ry * ry) > 1) edgeT = true; if (((x - cx - 1) ** 2) / (rx * rx) + ((y - cy - 1) ** 2) / (ry * ry) > 1) edgeB = true; }
      }
      if (inside) put(x, y, edgeT ? C : edgeB ? B : A);
    }
    put(6, 6, '#ffffff');
  } else if (art === 'lump') {
    // three overlapping rounded nuggets
    const blobs = [[7, 8, 4.2, 3.6], [5, 6, 2.6, 2.2], [10, 6, 2.4, 2.0]];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      let inside = false, edgeT = false, edgeB = false;
      for (const [cx, cy, rx, ry] of blobs) {
        const d = ((x - cx) ** 2) / (rx * rx) + ((y - cy) ** 2) / (ry * ry);
        if (d <= 1) { inside = true; if (((x - cx + 1) ** 2) / (rx * rx) + ((y - cy + 1) ** 2) / (ry * ry) > 1) edgeT = true; if (((x - cx - 1) ** 2) / (rx * rx) + ((y - cy - 1) ** 2) / (ry * ry) > 1) edgeB = true; }
      }
      if (inside) put(x, y, edgeT ? C : edgeB ? B : (x * 7 + y * 3) % 5 === 0 || (x * 3 + y * 11) % 13 === 0 ? B : (x * 5 + y * 7) % 17 === 0 ? C : A);
    }
    put(5, 5, '#ffffff'); put(6, 5, C);
  } else if (art === 'ingot') {
    // Tapered bar traced from vanilla iron_ingot.png: the silhouette narrows to the top-right and
    // the bottom-left corner is cut away. Shading: near-white top face (C), main front (A), dark
    // lower-right (B), white sparkle flecks on the front. (The old solid rectangle read as a
    // white bar at inventory size, especially with the front colour set to vanilla's lightest face.)
    const spans: [number, number][] = [
      [10, 11], [7, 13], [4, 14], [1, 14], [0, 15], [0, 15], [0, 14], [0, 14], [1, 14], [1, 13], [2, 9], [3, 6],
    ];
    spans.forEach(([x0, x1], y) => {
      for (let x = x0; x <= x1; x++) {
        const yy = y + 2;
        let col: string = A;
        if (yy <= 4) col = C;
        else if (yy >= 10 || x >= x1 - 2) col = B;
        else if (x >= x1 - 5) col = (x + yy) % 2 === 0 ? A : B;
        else if (x <= x0 + 1) col = C;
        put(x, yy, col);
      }
    });
    put(3, 7, '#ffffff'); put(4, 8, '#ffffff'); put(11, 6, '#ffffff'); put(2, 6, C);
  } else if (art === 'dust') {
    const pts = [[4, 10], [6, 8], [8, 11], [10, 7], [11, 10], [7, 5], [5, 6], [9, 4], [12, 5], [3, 7], [8, 8], [6, 11]];
    pts.forEach(([x, y], i) => { put(x, y, i % 3 === 0 ? C : A); put(x + 1, y, B); put(x, y + 1, A); put(x + 1, y + 1, B); });
  } else if (art === 'gem') {
    // Gem silhouette traced from vanilla diamond.png: flat crown, widest at the girdle (rows7-10),
    // pavilion tapering to a soft point. Facets: light crown table, mid body, dark pavilion with a
    // bright sparkle pair in the crown. (The old manhattan-distance diamond read as a flat rhombus
    // token no matter the colour.)
    const spans: [number, number][] = [
      [7, 9], [6, 10], [5, 11], [4, 12], [4, 12], [3, 13], [3, 13], [3, 13], [3, 13], [4, 12], [4, 12], [5, 11], [6, 10],
    ];
    spans.forEach(([x0, x1], y) => {
      for (let x = x0; x <= x1; x++) {
        const yy = y + 2;
        let col: string;
        if (yy <= 4) col = x >= 5 && x <= 8 ? C : A;
        else if (yy <= 6) col = x <= 4 ? C : x >= 11 ? B : A;
        else if (yy <= 10) col = x <= 3 ? C : x >= 12 ? B : (x + yy) % 5 === 0 ? C : A;
        else col = x <= x0 + 1 ? A : x >= x1 - 1 ? B : (x - yy) % 3 === 0 ? A : B;
        put(x, yy, col);
      }
    });
    put(6, 3, '#ffffff'); put(7, 3, '#ffffff'); put(5, 4, C); put(8, 5, C);
  } else if (art === 'disc') {
    // vinyl disc: dark body, coloured ring and centre label (each music disc tints its label)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.sqrt(((x - 7.5) ** 2) / 30 + ((y - 7.5) ** 2) / 30);
      if (d > 1) continue;
      put(x, y, d > 0.88 ? O : d > 0.62 ? B : d > 0.3 ? A : d > 0.12 ? C : O);
    }
    put(5, 5, '#ffffff'); put(6, 5, C);
  } else if (art === 'ball') {
    for (let y = 2; y <= 13; y++) for (let x = 2; x <= 13; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d > 5.6) continue;
      const hl = Math.hypot(x - 5.5, y - 5.5);
      put(x, y, hl < 1.6 ? '#ffffff' : hl < 3 ? C : d > 4.6 && (x > 7 || y > 7) ? B : A);
    }
  } else if (art === 'orb') {
    // a swirled sphere (ender pearl / slimeball): ball shading plus two spiral shade arms
    for (let y = 2; y <= 13; y++) for (let x = 2; x <= 13; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d > 5.6) continue;
      const hl = Math.hypot(x - 5.2, y - 5.2);
      const ang = Math.atan2(y - 7.5, x - 7.5);
      const swirl = Math.sin(ang * 2 + d * 1.35) > 0.45 && d > 2.2 && d < 5.2;
      put(x, y, hl < 1.6 ? '#ffffff' : swirl ? B : hl < 3 ? C : d > 4.6 && (x > 7 || y > 7) ? B : A);
    }
  }
  // 1px outline around the silhouette (computed from a snapshot so the outline does not grow into itself)
  const snap = g.map((row) => row.slice());
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (snap[y][x]) continue;
    const n = (snap[y - 1]?.[x]) || (snap[y + 1]?.[x]) || snap[y][x - 1] || snap[y][x + 1];
    if (n) g[y][x] = O;
  }
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (g[y][x]) { ctx.fillStyle = g[y][x]; ctx.fillRect(x, y, 1, 1); }
}

const cache = new Map<string, string>();
const pixelCache = new Map<string, ImageData>();
const glintCache = new Map<string, string>();
export const ICON_PX = 64;

// Resource-pack hook: when a pack supplies an item texture it replaces the generated icon.
let packIconLookup: ((id: string) => HTMLCanvasElement | undefined) | null = null;
export function setPackIconLookup(fn: (id: string) => HTMLCanvasElement | undefined): void { packIconLookup = fn; }
/** Drop every cached icon (call after loading/clearing a resource pack). */
export function invalidateIcons(): void { cache.clear(); pixelCache.clear(); glintCache.clear(); }

/** Vanilla's enchantment glint: diagonal violet bands swept across the sprite, clipped to its
 * own pixels (source-atop) so the sheen never draws on the slot background behind it. */
function applyGlint(ctx: CanvasRenderingContext2D): void {
  const s = ICON_PX;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.translate(s / 2, s / 2);
  ctx.rotate(-Math.PI / 4);
  const R = s * 1.5;
  for (let x = -R; x < R; x += 18) {
    ctx.fillStyle = 'rgba(146, 84, 255, 0.30)';
    ctx.fillRect(x, -R, 9, R * 2);
    ctx.fillStyle = 'rgba(214, 172, 255, 0.42)';
    ctx.fillRect(x + 3, -R, 3, R * 2);
  }
  ctx.restore();
}

function renderIcon(id: string): HTMLCanvasElement {
  const def = ITEMS.get(id);
  const canvas = document.createElement('canvas');
  canvas.width = ICON_PX; canvas.height = ICON_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const packIcon = packIconLookup?.(id);
  if (packIcon) { ctx.drawImage(packIcon, 0, 0, ICON_PX, ICON_PX); return canvas; }
  if (!def) {
    ctx.fillStyle = '#f0f';
    ctx.fillRect(4, 4, 24, 24);
  } else if ('block' in def.icon) {
    drawBlockIcon(ctx, def.icon.block, ICON_PX);
  } else {
    const art = ART[def.icon.art];
    const colors = def.icon.colors || {};
    ctx.save();
    ctx.scale(ICON_PX / 16, ICON_PX / 16);
    if (art) drawArt(ctx, art, colors);
    else drawProcedural(ctx, def.icon.art, colors);
    ctx.restore();
  }
  if (id === 'enchanted_book') applyGlint(ctx);
  return canvas;
}

/** 32x32 icon as a PNG data URL (cached per item id). */
export function itemIcon(id: string): string {
  const cached = cache.get(id);
  if (cached) return cached;
  const url = renderIcon(id).toDataURL();
  cache.set(id, url);
  return url;
}

/** Icon with the enchantment glint baked in (cached per item id) — for enchanted stacks. */
export function itemIconGlint(id: string): string {
  const cached = glintCache.get(id);
  if (cached) return cached;
  const src = renderIcon(id);
  const canvas = document.createElement('canvas');
  canvas.width = ICON_PX; canvas.height = ICON_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  applyGlint(ctx);
  const url = canvas.toDataURL();
  glintCache.set(id, url);
  return url;
}

/** Raw 32x32 RGBA pixels of the icon (cached) — used to extrude the held item in first person. */
export function itemPixels(id: string): ImageData {
  const cached = pixelCache.get(id);
  if (cached) return cached;
  const img = renderIcon(id).getContext('2d')!.getImageData(0, 0, ICON_PX, ICON_PX);
  pixelCache.set(id, img);
  return img;
}

/**
 * Native art resolution of an item icon: the hand-drawn sprites are 16x16 painted at 2x into the
 * 32x32 icon, so the 3D item model must be extruded at 16 — otherwise every art pixel becomes a
 * 2x2 clump of voxels, which is what made held items look chunky and soft-edged. A resource pack
 * can supply a higher-resolution icon, in which case the model follows the icon.
 */
export function itemArtSize(id: string): number {
  // Hand-drawn art is authored on a 16x16 grid, so its native size is 16 whatever the icon
  // canvas resolution is; the model then samples one voxel per painted pixel (step = ICON_PX/16).
  return packIconLookup?.(id) ? ICON_PX : 16;
}

/** True for arts whose handle sits in the bottom-left corner of the icon (tools / weapons). */
export function isHandledArt(art: string): boolean {
  return art === 'pickaxe' || art === 'axe' || art === 'shovel' || art === 'hoe' || art === 'sword' || art === 'mace' || art === 'spear' || art === 'trident' || art === 'bow' || art === 'striker';
}

/**
 * Isometric block icon: top face full brightness, left face 0.8, right face 0.62, plus a one-pixel dark
 * outline around the silhouette and a light edge along the top rim so the cube reads on any background.
 */
export function drawBlockIcon(ctx: CanvasRenderingContext2D, blockId: number, size: number): void {
  const atlas = getAtlas();
  const b = BLOCKS[blockId];
  if (!b) return;
  const tint: [number, number, number] | undefined = b.tint && !b.name.endsWith('leaves') ? BIOMES[3].grass : undefined; // leaves: vanilla's item icon is the untinted grey texture
  // Vanilla block-item icons are the flat face texture filling the slot -- oak_log is its bark,
  // grass_block is grass_block_side, furnace is its front (tile index 2 in both layouts). FABLE
  // used to draw an isometric cube here (top face + two shaded sides), which the audit measured
  // at 0.59 silhouette fill against vanilla's 1.00 across ~180 items, with every mean colour
  // dragged dark by the side shading. Flat face now. (Held and dropped block items are ItemModel's
  // 3D job and are unchanged -- vanilla holds a cube in hand too.)
  atlas.drawTile(ctx, b.tiles[2], 0, 0, size, tint);
}
