// Five headless progression runs against the real game systems (recipes, items, generation,
// boss combat seam). Run 5 (typecheck/tests/build/HUD render) is driven by the shell wrapper.
// Usage: node .arena-tools/progression-runs.mjs [1|2|3|4|all]
import {
  RECIPES, SMELTING, matchRecipe, recipeResult, itemDef, makeStack,
  Generator, voidRegionIndex, Simplex, MOBS, Mob, B,
} from './progression-entry.mjs';

let pass = 0, fail = 0;
function check(label, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${label}${detail ? ' — ' + detail : ''}`); }
  else { fail++; console.log(`  ✗ ${label}${detail ? ' — ' + detail : ''}`); }
}
const which = process.argv[2] ?? 'all';
const run = (n) => which === 'all' || which === String(n);

// ---------- shared crafting sim ----------
function grid3(cells) { // cells: [[index, itemId], ...] on a 3x3 grid of count-1 stacks
  const g = Array(9).fill(null);
  for (const [i, id] of cells) g[i] = makeStack(id, 1);
  return g;
}
function craft(counts, label, size, cells) {
  for (const [, id] of cells) {
    if ((counts[id] ?? 0) < 1) { check(label, false, `missing ingredient ${id}`); return null; }
  }
  const g = size === 3 ? grid3(cells) : cells.map(([, id]) => makeStack(id, 1));
  const r = matchRecipe(g, size);
  if (!r) { check(label, false, 'no recipe matched'); return null; }
  for (const [, id] of cells) counts[id]--;
  const out = recipeResult(r);
  counts[out.id] = (counts[out.id] ?? 0) + out.count;
  check(label, true, `→ ${out.id} ×${out.count}`);
  return out.id;
}
const give = (counts, id, n) => { counts[id] = (counts[id] ?? 0) + n; };

// ---------- RUN 1: early game -> iron ----------
function run1() {
  console.log('RUN 1 — early game: wood → stone → iron');
  const c = {};
  give(c, 'oak_log', 6); // chopped
  for (let i = 0; i < 6; i++) craft(c, `planks ${i + 1}`, 3, [[4, 'oak_log']]);
  for (let i = 0; i < 3; i++) craft(c, `sticks ${i + 1}`, 3, [[1, 'oak_planks'], [4, 'oak_planks']]);
  craft(c, 'crafting table', 3, [[0, 'oak_planks'], [1, 'oak_planks'], [3, 'oak_planks'], [4, 'oak_planks']]);
  craft(c, 'wooden pickaxe', 3, [[0, 'oak_planks'], [1, 'oak_planks'], [2, 'oak_planks'], [4, 'stick'], [7, 'stick']]);
  give(c, 'cobblestone', 11); // mined with the wooden pickaxe
  craft(c, 'stone pickaxe', 3, [[0, 'cobblestone'], [1, 'cobblestone'], [2, 'cobblestone'], [4, 'stick'], [7, 'stick']]);
  craft(c, 'furnace', 3, [[0, 'cobblestone'], [1, 'cobblestone'], [2, 'cobblestone'], [3, 'cobblestone'], [5, 'cobblestone'], [6, 'cobblestone'], [7, 'cobblestone'], [8, 'cobblestone']]);
  check('smelting: iron_ore → iron_ingot', SMELTING['iron_ore']?.result === 'iron_ingot');
  give(c, 'iron_ingot', 8); // smelted from iron ore (pickaxe + pail/bucket + shield)
  craft(c, 'iron pickaxe', 3, [[0, 'iron_ingot'], [1, 'iron_ingot'], [2, 'iron_ingot'], [4, 'stick'], [7, 'stick']]);
  craft(c, 'bucket', 3, [[0, 'iron_ingot'], [2, 'iron_ingot'], [4, 'iron_ingot']]);
  craft(c, 'shield', 3, [[0, 'oak_planks'], [1, 'iron_ingot'], [2, 'oak_planks'], [3, 'oak_planks'], [4, 'oak_planks'], [5, 'oak_planks'], [7, 'oak_planks']]);
  give(c, 'coal', 1);
  craft(c, 'torch ×4', 3, [[4, 'coal'], [7, 'stick']]);
  give(c, 'wool', 3);
  craft(c, 'bed', 3, [[0, 'wool'], [1, 'wool'], [2, 'wool'], [3, 'oak_planks'], [4, 'oak_planks'], [5, 'oak_planks']]);
  console.log('  remaining:', Object.entries(c).filter(([, n]) => n > 0).map(([k, n]) => `${k}×${n}`).join(' '));
}

// ---------- RUN 2: survival data ----------
function run2() {
  console.log('RUN 2 — survival systems & gear ordering');
  for (const [id, min] of [['cooked_beef', 8], ['cooked_chicken', 6], ['bread', 5], ['berry', 2]]) {
    const f = itemDef(id)?.food;
    check(`food ${id} restores ≥${min}`, !!f && f.hunger >= min, f ? `hunger+${f.hunger}` : 'no food def');
  }
  check('smelting gold', SMELTING['gold_ore']?.result === 'gold_ingot', `keys: ${Object.keys(SMELTING).length}`);
  const dmg = (id) => itemDef(id)?.tool?.damage ?? -1;
  const swordChain = ['wood_sword', 'stone_sword', 'iron_sword', 'crystal_sword', 'diamond_sword', 'netherite_sword', 'voidsteel_sword'];
  const dmgs = swordChain.map(dmg);
  check('sword damage ascends with tier', dmgs.every((v, i) => v > 0 && (i === 0 || v >= dmgs[i - 1])), dmgs.join(' < '));
  const def = (id) => itemDef(id)?.armor?.defense ?? -1;
  const armChain = ['leather_chestplate', 'iron_chestplate', 'crystal_chestplate', 'diamond_chestplate', 'voidsteel_chestplate'];
  const defs = armChain.map(def);
  check('armour defence ascends with tier', defs.every((v, i) => v > 0 && (i === 0 || v >= defs[i - 1])), defs.join(' ≤ '));
  check('portal frame block voidstone craftable', RECIPES.some((r) => r.result.id === 'voidstone'));
  check('portal block exists', !!B.PORTAL && itemDef('voidstone') !== undefined);
  check('all 19 spawn eggs registered to mobs', Object.keys(MOBS).every((t) => itemDef(`${t}_spawn_egg`)?.spawnMob === t), `${Object.keys(MOBS).length} mobs`);
  check('bed recipe exists', RECIPES.some((r) => r.result.id === 'bed'));
}

// ---------- RUN 3: Emberdeep generation ----------
function run3() {
  console.log('RUN 3 — Emberdeep generation (regions, ores, fortress)');
  const rn = new Simplex(1337 + 16);
  const seen = new Set();
  for (let x = -2400; x <= 2400; x += 40) seen.add(voidRegionIndex(rn.fbm2(x / 230, 0, 2)));
  check('all 3 regions occur along a transect', seen.size === 3, `regions: ${[...seen].sort().join(',')}`);
  const gen = new Generator({ seed: 1337, structures: true, worldType: 'normal', dimension: 'void' });
  const S = 16, H = 128;
  let basalt = 0, emberOre = 0, lumen = 0, voidChests = 0, fortress = null;
  outer:
  for (let r = 0; r < 30; r++) {
    for (let cx = -r; cx <= r; cx++) for (let cz = -r; cz <= r; cz++) {
      const ch = gen.generateChunk(cx, cz);
      for (const h of ch.data) {
        if (h === B.BASALT) basalt++;
        else if (h === B.EMBER_ORE) emberOre++;
        else if (h === B.LUMEN) lumen++;
      }
      voidChests += ch.loot.filter((l) => l.table === 'void').length;
      if (!fortress && ch.spawns.some((s) => s.type === 'void_wyrm')) fortress = { cx, cz, ch };
      if (fortress && basalt > 0 && emberOre > 0) break outer;
    }
  }
  check('basalt generates (spires)', basalt > 0, `${basalt} blocks scanned`);
  check('ember ore generates', emberOre > 0, `${emberOre} blocks scanned`);
  check('lumen crystal generates', lumen > 0, `${lumen} blocks scanned`);
  check('surface void chests generate', voidChests > 0, `${voidChests} hints`);
  check('fortress found', !!fortress, fortress ? `chunk (${fortress.cx},${fortress.cz})` : 'none in radius 30');
  if (fortress) {
    const fLoot = fortress.ch.loot.filter((l) => l.table === 'fortress').length;
    const guards = fortress.ch.spawns.filter((s) => s.type === 'stone_guardian' || s.type === 'void_archer').length;
    check('fortress has 2 treasury chests', fLoot === 2, `${fLoot} hints`);
    check('fortress has a garrison (≥4 guards)', guards >= 4, `${guards} guards`);
    const top = fortress.ch.heights[8 * S + 8];
    check('fortress platform below ceiling', top < 110, `centre height ${top}`);
  }
}

// ---------- RUN 4: boss kill seam ----------
function run4() {
  console.log('RUN 4 — Void Wyrm kill: damage, drops, XP, win hook');
  const drops = {}, msgs = [];
  let xp = 0, bossDown = null;
  const ctx = {
    player: { inventory: { held: null }, body: { x: 0, y: 80, z: 0 } },
    particles: new Proxy({}, { get: () => () => {} }), // no-op particle sink (every emitter)
    dropItem(x, y, z, stack) { drops[stack.id] = (drops[stack.id] ?? 0) + stack.count; },
    spawnXp(x, y, z, n) { xp += n; },
    message(t) { msgs.push(t); },
    discover() {},
    onBossUpdate() {},
    onBossDefeated(b) { bossDown = b; },
  };
  const wyrm = new Mob(MOBS.void_wyrm, 0, 80, 0);
  check('wyrm health 300', wyrm.health === 300, `hp=${wyrm.health}`);
  const vs = itemDef('voidsteel_sword')?.tool?.damage ?? 0;
  const cs = itemDef('crystal_sword')?.tool?.damage ?? 0;
  check('voidsteel sword out-damages crystal', vs > cs, `voidsteel ${vs} vs crystal ${cs} → ${vs ? Math.ceil(300 / vs) : '?'} hits`);
  check('guardian drops sky_crystal (progression key)', (MOBS.stone_guardian.drops ?? []).some((d) => d.item === 'sky_crystal'));
  check('wyrm drops void_essence', (MOBS.void_wyrm.drops ?? []).some((d) => d.item === 'void_essence'));
  try {
    wyrm.damage(100000, 0, 0, true, ctx);
  } catch (e) {
    check('lethal damage handled', false, String(e).slice(0, 120));
    return;
  }
  check('wyrm dies to lethal hit', wyrm.dead === true);
  check('void_essence drops 8–12', (drops.void_essence ?? 0) >= 8 && (drops.void_essence ?? 0) <= 12, `got ${drops.void_essence}`);
  check('sky_crystal drops 10–16', (drops.sky_crystal ?? 0) >= 10 && (drops.sky_crystal ?? 0) <= 16, `got ${drops.sky_crystal}`);
  check('XP awarded ≥250', xp >= 250, `xp=${xp}`);
  check('onBossDefeated fired (win seam)', bossDown?.def?.type === 'void_wyrm');
  check('defeat message shown', msgs.some((m) => m.includes('defeated')));
  // voidsteel craft from the essence a kill yields
  const c = { void_essence: drops.void_essence ?? 0, iron_ingot: 3 };
  const before = c.void_essence;
  craft(c, 'voidsteel_ingot from wyrm essence', 3, [[0, 'void_essence'], [1, 'void_essence'], [2, 'iron_ingot']]);
  check('one kill funds voidsteel (≥1 ingot)', (c.voidsteel_ingot ?? 0) >= 1 && before >= 8);
}

if (run(1)) run1();
if (run(2)) run2();
if (run(3)) run3();
if (run(4)) run4();
console.log(`\nTOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
