import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const server = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

const report = { checks: [], failures: [], metrics: {} };
const check = (name, fn) => {
  try {
    fn();
    report.checks.push(name);
    console.log('PASS', name);
  } catch (err) {
    report.failures.push({ name, message: err instanceof Error ? err.message : String(err) });
    console.error('FAIL', name, err instanceof Error ? err.message : String(err));
  }
};

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

try {
  // 1. Strict layering & pure-data src/autonomy/* boundary check
  check('Step 40 file layering respects pure-data src/autonomy/ boundary', () => {
    assert.ok(existsSync(path.resolve('src/autonomy/sculpt.ts')));
    assert.ok(existsSync(path.resolve('src/autonomy/sculptHistory.ts')));
    assert.ok(existsSync(path.resolve('src/life/sculptInteraction.ts')));
    assert.ok(existsSync(path.resolve('src/ui/sculptToolbar.ts')));
    assert.ok(existsSync(path.resolve('src/ui/sculpt.css')));
    assert.ok(existsSync(path.resolve('src/audio/sculptAudio.ts')));

    const dir = path.resolve('src/autonomy');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.startsWith('._'));
    for (const file of files) {
      const content = readFileSync(path.join(dir, file), 'utf8');
      assert.ok(!/from\s+['"]three/.test(content), `${file} must not import three`);
      assert.ok(!/from\s+['"][^'"]*scenery/.test(content), `${file} must not import scenery`);
      assert.ok(!/\b(window|document|HTMLElement|HTMLCanvasElement)\b/.test(content), `${file} must not touch DOM`);
    }
  });

  const autonomy = await server.ssrLoadModule('/src/autonomy/index.ts');
  const grid = await server.ssrLoadModule('/src/world/grid.ts');
  const worldStorage = await server.ssrLoadModule('/src/world/storage.ts');
  const sceneryStorage = await server.ssrLoadModule('/src/scenery/storage.ts');

  // 2. Complete footprint eviction (teahouse 2-cell, operaStage overhang, spanCells=2 house)
  check('sculpting secondary footprint cell evicts teahouse, operaStage overhang, and 2-cell house cleanly', () => {
    let w = grid.createBaseWorld((c, r) =>
      c >= 6 && c <= 32 && r >= 6 && r <= 32 ? 'stoneBank' : 'water',
    );
    // Teahouse facing S at (12, 12) reserves (12, 12) and (13, 12)
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 12,
      row: 12,
      structure: { type: 'teahouse', facing: 'S' },
    });
    assert.equal(grid.getCell(w, 12, 12).structure.type, 'teahouse');
    const teaRes = autonomy.applySculptStroke(w, [{ col: 13, row: 12 }], 'water');
    assert.equal(teaRes.changed, true);
    assert.equal(grid.getCell(teaRes.world, 12, 12).structure.type, 'none', 'teahouse primary evicted via secondary hit');
    assert.equal(grid.getCell(teaRes.world, 13, 12).terrain, 'water');
    assert.deepEqual(autonomy.verifyWorldSculptLegality(teaRes.world), []);

    // OperaStage with offsetX crossing into (19, 14)
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 18,
      row: 14,
      structure: { type: 'operaStage', facing: 'S', offsetX: 1.5 },
    });
    const opRes = autonomy.applySculptStroke(w, [{ col: 19, row: 14 }], 'water');
    assert.equal(grid.getCell(opRes.world, 18, 14).structure.type, 'none', 'operaStage evicted via overhang hit');
    assert.deepEqual(autonomy.verifyWorldSculptLegality(opRes.world), []);

    // 2-cell span house at (22, 18) covering (22, 18) and (23, 18)
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 22,
      row: 18,
      structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F', spanCells: 2 },
    });
    const hRes = autonomy.applySculptStroke(w, [{ col: 23, row: 18 }], 'water');
    assert.equal(grid.getCell(hRes.world, 22, 18).structure.type, 'none', '2-cell house evicted via second cell');
    assert.deepEqual(autonomy.verifyWorldSculptLegality(hRes.world), []);
  });

  // 3. Bridge support & dock cascade eviction + merged islet pagoda rule
  check('digging bank abutment evicts 1-cell/2-cell archBridge, footbridge chain, and floating dock', () => {
    // 1-cell canal at col 15 with banks at 14 and 16
    let w = grid.createBaseWorld((c, r) => {
      if (c < 10 || c > 25 || r < 10 || r > 25) return 'water';
      if (c === 15) return 'water';
      if (c === 20 || c === 21) return 'water';
      return 'stoneBank';
    });
    // 1-cell archBridge at (15, 14)
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 15,
      row: 14,
      structure: { type: 'archBridge', facing: 'E', spanCells: 1 },
    });
    // 2-cell archBridge at (20, 14) spanning (20, 14)-(21, 14) between banks 19 & 22
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 20,
      row: 14,
      structure: { type: 'archBridge', facing: 'E', spanCells: 2 },
    });
    // FlatBridge chain at (20, 18) & (21, 18)
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 20,
      row: 18,
      structure: { type: 'flatBridge', facing: 'S' },
    });
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 21,
      row: 18,
      structure: { type: 'flatBridge', facing: 'S' },
    });
    // Dock at (9, 15) adjacent to bank (10, 15)
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 9,
      row: 15,
      structure: { type: 'dock', facing: 'W' },
    });

    // Dig bank (14, 14) -> 1-cell archBridge loses west abutment
    const r1 = autonomy.applySculptStroke(w, [{ col: 14, row: 14 }], 'water');
    assert.equal(grid.getCell(r1.world, 15, 14).structure.type, 'none', '1-cell archBridge evicted');

    // Fill second water cell (21, 14) with stoneBank -> 2-cell archBridge evicted
    const r2 = autonomy.applySculptStroke(w, [{ col: 21, row: 14 }], 'stoneBank');
    assert.equal(grid.getCell(r2.world, 20, 14).structure.type, 'none', '2-cell archBridge evicted when span filled');

    // Dig bank (22, 18) -> entire 2-cell flatBridge chain loses east bank and is evicted
    const r3 = autonomy.applySculptStroke(w, [{ col: 22, row: 18 }], 'water');
    assert.equal(grid.getCell(r3.world, 20, 18).structure.type, 'none', 'flatBridge cell 1 evicted');
    assert.equal(grid.getCell(r3.world, 21, 18).structure.type, 'none', 'flatBridge cell 2 evicted');

    // Dig bank (10, 15) -> dock floats without bank and is evicted
    const r4 = autonomy.applySculptStroke(w, [{ col: 10, row: 15 }], 'water');
    assert.equal(grid.getCell(r4.world, 9, 15).structure.type, 'none', 'floating dock evicted');

    for (const rw of [r1.world, r2.world, r3.world, r4.world]) {
      assert.deepEqual(autonomy.verifyWorldSculptLegality(rw), []);
    }
  });

  // 4. Bounded diff undo/redo atomicity & villager conflict re-validation
  check('sculpt diff undo/redo is atomic, preserves unrelated villager builds, and evicts conflicting bridges', () => {
    let w = grid.createBaseWorld((c, r) =>
      c >= 10 && c <= 28 && r >= 10 && r <= 28 ? 'stoneBank' : 'water',
    );
    // Existing house at (18, 18)
    w = grid.applyEdit(w, {
      kind: 'placeStructure',
      col: 18,
      row: 18,
      structure: { type: 'house', facing: 'S', houseVariant: 'cottage1F' },
    });

    let stack = autonomy.createSculptHistory();
    // Player digs a 1-cell canal through col 18 (rows 17..19), evicting house at (18, 18)
    const dig = autonomy.applySculptStroke(
      w,
      [{ col: 18, row: 17 }, { col: 18, row: 18 }, { col: 18, row: 19 }],
      'water',
    );
    assert.equal(dig.changed, true);
    assert.equal(grid.getCell(dig.world, 18, 18).structure.type, 'none');
    stack = autonomy.pushSculptHistory(stack, 'water', dig.diffs);

    // Villager later builds an archBridge over the dug canal at (18, 18) AND an unrelated house at (12, 12)
    let afterVillager = grid.applyEdit(dig.world, {
      kind: 'placeStructure',
      col: 18,
      row: 18,
      structure: { type: 'archBridge', facing: 'E', spanCells: 1 },
    });
    afterVillager = grid.applyEdit(afterVillager, {
      kind: 'placeStructure',
      col: 12,
      row: 12,
      structure: { type: 'house', facing: 'S', houseVariant: 'balcony2F' },
    });

    // Now UNDO the player's canal dig!
    const undone = autonomy.undoSculptHistory(afterVillager, stack);
    assert.equal(undone.applied, true);
    assert.equal(grid.getCell(undone.world, 18, 18).terrain, 'stoneBank', 'terrain restored');
    assert.equal(grid.getCell(undone.world, 18, 18).structure.type, 'house', 'original house restored, conflicting bridge evicted');
    assert.equal(grid.getCell(undone.world, 12, 12).structure.type, 'house', 'unrelated villager house preserved!');
    assert.deepEqual(autonomy.verifyWorldSculptLegality(undone.world), [], 'undone world 100% legal');

    // Now REDO the canal dig!
    const redone = autonomy.redoSculptHistory(undone.world, undone.stack);
    assert.equal(redone.applied, true);
    assert.equal(grid.getCell(redone.world, 18, 18).terrain, 'water');
    assert.equal(grid.getCell(redone.world, 18, 18).structure.type, 'none');
    assert.equal(grid.getCell(redone.world, 12, 12).structure.type, 'house', 'unrelated villager house still preserved on redo');
    assert.deepEqual(autonomy.verifyWorldSculptLegality(redone.world), []);

    // Verify bounded stack limit
    let capStack = autonomy.createSculptHistory();
    for (let i = 0; i < autonomy.SCULPT_HISTORY_LIMIT + 15; i += 1) {
      capStack = autonomy.pushSculptHistory(capStack, 'water', dig.diffs);
    }
    assert.equal(capStack.past.length, autonomy.SCULPT_HISTORY_LIMIT);
  });

  // 5. Dynamic topology: canal dug -> bridges & streets; settled town + new islet -> second pagoda
  check('artisans bridge player-dug canals and erect a pagoda on a newly sculpted islet in a settled chapter-5 town', () => {
    // Part A: blankBank + player-dug canal -> bridges & streets
    let blankState = autonomy.createAutonomyState({
      seed: 40001,
      waterway: 'blankBank',
      personalityPreset: 'bridgeWaterway',
    });
    const canalCells = [];
    for (let r = 4; r <= 35; r += 1) canalCells.push({ col: 20, row: r });
    const dug = autonomy.applySculptStroke(blankState.world, canalCells, 'water');
    blankState = autonomy.applySculptWorldToAutonomyState(blankState, dug.world, dug.diffs);
    const evolved = autonomy.runAutonomySteps(blankState, 90).finalState;
    const bridgesOnCanal = evolved.world.cells.filter(
      (c) =>
        c.col === 20 &&
        (c.structure.type === 'archBridge' ||
          c.structure.type === 'flatBridge' ||
          c.structure.type === 'zigzagBridge'),
    ).length;
    const housesNearCanal = evolved.world.cells.filter(
      (c) => (c.col === 19 || c.col === 21) && c.structure.type === 'house',
    ).length;
    assert.ok(bridgesOnCanal >= 1, `expected >= 1 bridge on player-dug canal, got ${bridgesOnCanal}`);
    assert.ok(housesNearCanal >= 2, `expected >= 2 houses lining player-dug canal, got ${housesNearCanal}`);
    assert.deepEqual(autonomy.findTownSpaceViolations(evolved.world), []);

    // Part B: Mature settled Chapter 5 town + player-sculpted second islet -> second pagoda!
    const baseMature = autonomy.createAutonomyState({
      seed: 40002,
      waterway: 'windingCanal',
      personalityPreset: 'balanced',
    });
    let mature = autonomy.runAutonomySteps(baseMature, 175).finalState;
    assert.equal(mature.chapter, 5, 'town reached chapter 5');
    const pagodasBefore = mature.world.cells.filter((c) => c.structure.type === 'pagoda').length;
    assert.equal(pagodasBefore, 1, 'initial town has 1 pagoda');

    // Sculpt a new 5-cell cross islet in open water (col 5, row 18)
    const newIsletCells = [
      { col: 5, row: 18 },
      { col: 4, row: 18 },
      { col: 6, row: 18 },
      { col: 5, row: 17 },
      { col: 5, row: 19 },
    ];
    const sculptedIslet = autonomy.applySculptStroke(mature.world, newIsletCells, 'islet');
    assert.equal(sculptedIslet.changed, true);
    mature = autonomy.applySculptWorldToAutonomyState(
      mature,
      sculptedIslet.world,
      sculptedIslet.diffs,
    );
    const afterIslet = autonomy.runAutonomySteps(mature, 24).finalState;
    const pagodasAfter = afterIslet.world.cells.filter((c) => c.structure.type === 'pagoda');
    assert.equal(pagodasAfter.length, 2, `expected 2 pagodas after sculpting new islet, got ${pagodasAfter.length}`);
    assert.ok(
      pagodasAfter.some((c) => Math.abs(c.col - 5) <= 1 && Math.abs(c.row - 18) <= 1),
      'new pagoda stands on the player-sculpted islet',
    );
    assert.ok(autonomy.getLandOpenRatio(afterIslet.world) >= 0.45, 'breathing-room floor preserved');
    assert.deepEqual(autonomy.verifyWorldSculptLegality(afterIslet.world), []);
    report.metrics = { bridgesOnCanal, housesNearCanal, pagodasBefore, pagodasAfter: pagodasAfter.length };
  });

  // 6. BlankWater zero-land safety & old-save compatibility
  check('blankWater starts with zero land, stays safe, then grows after bank sculpting; old saves still load', () => {
    let waterOnly = autonomy.createAutonomyState({ seed: 40003, waterway: 'blankWater' });
    assert.equal(autonomy.hasAnyLandCell(waterOnly.world), false);
    const idleRes = autonomy.stepAutonomy(waterOnly);
    assert.equal(idleRes.decision, null);

    // Sculpt a small 8x8 bank + canal
    const landCells = [];
    for (let r = 14; r <= 23; r += 1) {
      for (let c = 14; c <= 23; c += 1) {
        if (c !== 19) landCells.push({ col: c, row: r });
      }
    }
    const built = autonomy.applySculptStroke(waterOnly.world, landCells, 'stoneBank');
    waterOnly = autonomy.applySculptWorldToAutonomyState(waterOnly, built.world, built.diffs);
    assert.equal(autonomy.hasAnyLandCell(waterOnly.world), true);
    const grown = autonomy.runAutonomySteps(waterOnly, 60).finalState;
    assert.ok(grown.recentDecisions.length >= 10, 'artisans build town after player sculpts banks on blankWater');

    // Storage roundtrip for blankWater + isolation from world:v3 and scenery
    const mem = createMemoryStorage({
      [worldStorage.WORLD_STORAGE_KEY]: '{"sentinel":"world-v3-keep-40"}',
      [sceneryStorage.SCENERY_STORAGE_KEY]: '{"sentinel":"scenery-keep-40"}',
    });
    assert.equal(autonomy.saveAutonomyState(grown, mem), true);
    const loaded = autonomy.loadAutonomyState(mem);
    assert.equal(loaded.source, 'storage');
    assert.equal(loaded.state.waterway, 'blankWater');
    assert.deepEqual(loaded.state, grown);
    assert.equal(mem.getItem(worldStorage.WORLD_STORAGE_KEY), '{"sentinel":"world-v3-keep-40"}');
    assert.equal(mem.getItem(sceneryStorage.SCENERY_STORAGE_KEY), '{"sentinel":"scenery-keep-40"}');

    // Old save (v1 without chapter/settled/chapterEvents) still loads cleanly
    const legacy = autonomy.createAutonomyState({ seed: 40004, waterway: 'windingCanal' });
    const legacyRaw = JSON.parse(JSON.stringify(legacy));
    delete legacyRaw.chapter;
    delete legacyRaw.chapterStartedAt;
    delete legacyRaw.settled;
    delete legacyRaw.chapterEvents;
    mem.setItem(autonomy.AUTONOMY_STORAGE_KEY, JSON.stringify(legacyRaw));
    const legacyLoaded = autonomy.loadAutonomyState(mem);
    assert.equal(legacyLoaded.source, 'storage');
    assert.equal(legacyLoaded.recoveredFromError, false);
    assert.equal(legacyLoaded.state.waterway, 'windingCanal');
  });

  mkdirSync('.context/step40-shots', { recursive: true });
  writeFileSync('.context/step40-shots/data-checks.json', JSON.stringify(report, null, 2));
  assert.equal(report.failures.length, 0, JSON.stringify(report.failures));
} finally {
  await server.close();
}
