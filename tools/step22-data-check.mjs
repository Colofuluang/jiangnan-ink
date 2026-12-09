import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

function createMockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  let setCalls = 0;
  let removeCalls = 0;
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      setCalls += 1;
      map.set(key, String(value));
    },
    removeItem(key) {
      removeCalls += 1;
      map.delete(key);
    },
    getSetCalls: () => setCalls,
    getRemoveCalls: () => removeCalls,
    snapshot: () => Object.fromEntries(map.entries()),
  };
}

// 1. Static purity check: src/scenery/ must NEVER import Three.js or reference DOM APIs
const sceneryDir = path.resolve(process.cwd(), 'src/scenery');
const sceneryFiles = (await readdir(sceneryDir)).filter(
  (f) => f.endsWith('.ts') && !f.startsWith('._'),
);
assert.ok(sceneryFiles.length >= 4, 'expected src/scenery/*.ts modules');
for (const file of sceneryFiles) {
  const src = await readFile(path.join(sceneryDir, file), 'utf8');
  assert.ok(
    !/from\s+['"]three['"]/.test(src) && !/\bTHREE\b/.test(src),
    `src/scenery/${file} must not depend on Three.js`,
  );
  assert.ok(
    !/\bdocument\b/.test(src) && !/\bwindow\b/.test(src) && !/\bHTMLElement\b/.test(src),
    `src/scenery/${file} must not depend on DOM APIs`,
  );
}

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const { createBaseWorld, applyEdit } = await server.ssrLoadModule('/src/world/grid.ts');
  const { createDefaultTown } = await server.ssrLoadModule('/src/world/blueprints.ts');
  const { WORLD_STORAGE_KEY } = await server.ssrLoadModule('/src/world/storage.ts');
  const {
    SCENERY_CATALOG,
    SCENERY_STORAGE_KEY,
    SCENERY_SCHEMA_VERSION,
    detectScenes,
    loadScenerySave,
    loadSessionScenery,
    saveScenerySave,
    recordSceneHits,
    parseSceneryModeParam,
    parseSceneryDebugParam,
    validateScenerySave,
  } = await server.ssrLoadModule('/src/scenery/index.ts');

  // Helper to construct compact test worlds cleanly
  function makeWorld(terrainFn, structures = []) {
    let w = createBaseWorld(terrainFn);
    for (const item of structures) {
      w = applyEdit(w, {
        kind: 'placeStructure',
        col: item.col,
        row: item.row,
        structure: item.structure,
      });
    }
    return w;
  }

  // 2. Catalog completeness & originality sanity checks
  assert.equal(SCENERY_CATALOG.length, 12, 'must define exactly 12 initial scenes');
  const idSet = new Set();
  const nameSet = new Set();
  for (const def of SCENERY_CATALOG) {
    assert.ok(!idSet.has(def.id), `duplicate sceneId: ${def.id}`);
    assert.ok(!nameSet.has(def.name), `duplicate scene name: ${def.name}`);
    idSet.add(def.id);
    nameSet.add(def.name);
    assert.equal(def.poem.length, 2, `${def.id} must have 2 poem lines`);
    assert.ok(def.poem[0].length > 0 && def.poem[1].length > 0, `${def.id} poem lines non-empty`);
    assert.ok(def.hint.length > 0, `${def.id} hint non-empty`);
  }

  // 3. Default town gradient & determinism check
  const defaultWorld = createDefaultTown();
  const snapshotBefore = JSON.stringify(
    defaultWorld.cells.map((c) => [c.terrain, c.structure.type]),
  );
  const dayClearHitsA = detectScenes(defaultWorld, { timeOfDay: 'day', weather: 'clear' });
  const dayClearHitsB = detectScenes(defaultWorld, { timeOfDay: 'day', weather: 'clear' });
  const snapshotAfter = JSON.stringify(
    defaultWorld.cells.map((c) => [c.terrain, c.structure.type]),
  );
  assert.equal(snapshotBefore, snapshotAfter, 'detectScenes must not mutate world');
  assert.deepEqual(dayClearHitsA, dayClearHitsB, 'detectScenes must be deterministic');

  const dayClearUnique = new Set(dayClearHitsA.map((h) => h.sceneId));
  assert.ok(
    dayClearUnique.size >= 3 && dayClearUnique.size <= 5,
    `default town day+clear must hit 3~5 scenes, got ${dayClearUnique.size}: ${[...dayClearUnique].join(', ')}`,
  );

  // Check additional scenes unlocked by ambience on default town
  const extraAmbienceScenes = new Set();
  for (const amb of [
    { timeOfDay: 'dusk', weather: 'clear' },
    { timeOfDay: 'day', weather: 'rain' },
    { timeOfDay: 'night', weather: 'clear' },
  ]) {
    for (const hit of detectScenes(defaultWorld, amb)) {
      if (!dayClearUnique.has(hit.sceneId)) {
        extraAmbienceScenes.add(hit.sceneId);
      }
    }
  }
  assert.ok(
    extraAmbienceScenes.size >= 4 && extraAmbienceScenes.size <= 6,
    `default town ambience shifts should unlock 4~6 extra scenes, got ${extraAmbienceScenes.size}: ${[...extraAmbienceScenes].join(', ')}`,
  );

  // 4. >= 24 rule tests: at least 1 positive + 1 near-miss negative per scene (all 12 scenes)
  let ruleCaseCount = 0;
  function assertRuleCase(sceneId, world, ambience, shouldMatch, label, expectedCount = null) {
    ruleCaseCount += 1;
    const hits = detectScenes(world, ambience).filter((h) => h.sceneId === sceneId);
    if (shouldMatch) {
      assert.ok(hits.length >= 1, `[PASS EXPECTED] ${sceneId} (${label}) should match`);
      if (expectedCount !== null) {
        assert.equal(
          hits.length,
          expectedCount,
          `[COUNT] ${sceneId} (${label}) expected ${expectedCount} hit(s), got ${hits.length}`,
        );
      }
      for (const h of hits) {
        assert.equal(h.anchor.length, 2, `${sceneId} anchor must be [col, row]`);
        assert.ok(h.cells.length >= 1, `${sceneId} cells must be non-empty`);
      }
    } else {
      assert.equal(hits.length, 0, `[MISS EXPECTED] ${sceneId} (${label}) should NOT match`);
    }
  }

  // (1) bridge-willow-stream
  {
    const baseTerrain = (c, r) => (c === 10 && r >= 8 && r <= 12 ? 'water' : 'stoneBank');
    const pos = makeWorld(baseTerrain, [
      { col: 10, row: 10, structure: { type: 'archBridge', facing: 'E' } },
      { col: 9, row: 9, structure: { type: 'willow' } },
    ]);
    const negNoWillow = makeWorld(baseTerrain, [
      { col: 10, row: 10, structure: { type: 'archBridge', facing: 'E' } },
      { col: 6, row: 10, structure: { type: 'willow' } }, // too far (dist 4)
    ]);
    assertRuleCase('bridge-willow-stream', pos, { timeOfDay: 'day', weather: 'clear' }, true, 'archBridge + nearby willow + canal', 1);
    assertRuleCase('bridge-willow-stream', negNoWillow, { timeOfDay: 'day', weather: 'clear' }, false, 'archBridge with distant willow');
  }

  // (2) islet-pagoda-dusk
  {
    const isolatedTerrain = (c, r) => (c === 10 && r === 10 ? 'islet' : 'water');
    const connectedTerrain = (c, r) => {
      if (c === 10 && r === 10) return 'islet';
      if (c === 11 && r === 10) return 'stoneBank';
      return 'water';
    };
    const pos = makeWorld(isolatedTerrain, [
      { col: 10, row: 10, structure: { type: 'pagoda' } },
    ]);
    const negConnected = makeWorld(connectedTerrain, [
      { col: 10, row: 10, structure: { type: 'pagoda' } },
    ]);
    assertRuleCase('islet-pagoda-dusk', pos, { timeOfDay: 'dusk', weather: 'clear' }, true, 'isolated islet pagoda at dusk', 1);
    assertRuleCase('islet-pagoda-dusk', pos, { timeOfDay: 'day', weather: 'clear' }, false, 'isolated islet pagoda at day');
    assertRuleCase('islet-pagoda-dusk', negConnected, { timeOfDay: 'dusk', weather: 'clear' }, false, 'islet touching stoneBank is not isolated');
  }

  // (3) rainy-waterside-stage
  {
    const canalTerrain = (c) => (c === 10 ? 'water' : 'stoneBank');
    const pos = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'operaStage', facing: 'W' } },
    ]);
    const negInland = makeWorld(canalTerrain, [
      { col: 14, row: 10, structure: { type: 'operaStage', facing: 'W' } },
    ]);
    assertRuleCase('rainy-waterside-stage', pos, { timeOfDay: 'day', weather: 'rain' }, true, 'waterside operaStage in rain', 1);
    assertRuleCase('rainy-waterside-stage', pos, { timeOfDay: 'day', weather: 'clear' }, false, 'waterside operaStage in clear weather');
    assertRuleCase('rainy-waterside-stage', negInland, { timeOfDay: 'day', weather: 'rain' }, false, 'inland operaStage in rain');
  }

  // (4) zigzag-lotus-breeze (multi-cell zigzag must produce 1 deterministic anchor)
  {
    const pondTerrain = (c, r) => (c >= 9 && c <= 13 && r >= 9 && r <= 12 ? 'water' : 'stoneBank');
    const pos = makeWorld(pondTerrain, [
      { col: 10, row: 10, structure: { type: 'zigzagBridge', facing: 'S' } },
      { col: 11, row: 10, structure: { type: 'zigzagBridge', facing: 'S' } },
      { col: 12, row: 10, structure: { type: 'zigzagBridge', facing: 'S' } },
      { col: 11, row: 11, structure: { type: 'lotus' } },
    ]);
    const negNoLotus = makeWorld(pondTerrain, [
      { col: 10, row: 10, structure: { type: 'zigzagBridge', facing: 'S' } },
      { col: 11, row: 10, structure: { type: 'zigzagBridge', facing: 'S' } },
    ]);
    assertRuleCase('zigzag-lotus-breeze', pos, { timeOfDay: 'day', weather: 'clear' }, true, '3-cell zigzag + lotus deduplicated to 1 hit', 1);
    assertRuleCase('zigzag-lotus-breeze', negNoLotus, { timeOfDay: 'day', weather: 'clear' }, false, 'zigzag without lotus');
  }

  // (5) bamboo-rock-pavilion
  {
    const landTerrain = () => 'stoneBank';
    const pos = makeWorld(landTerrain, [
      { col: 10, row: 10, structure: { type: 'pavilion' } },
      { col: 11, row: 10, structure: { type: 'bamboo' } },
      { col: 9, row: 11, structure: { type: 'taihuRock' } },
    ]);
    const negMissingRock = makeWorld(landTerrain, [
      { col: 10, row: 10, structure: { type: 'pavilion' } },
      { col: 11, row: 10, structure: { type: 'bamboo' } },
    ]);
    assertRuleCase('bamboo-rock-pavilion', pos, { timeOfDay: 'day', weather: 'clear' }, true, 'pavilion + bamboo + taihuRock', 1);
    assertRuleCase('bamboo-rock-pavilion', negMissingRock, { timeOfDay: 'day', weather: 'clear' }, false, 'pavilion + bamboo without taihuRock');
  }

  // (6) night-dock-lantern
  {
    const canalTerrain = (c) => (c === 10 ? 'water' : 'stoneBank');
    const pos = makeWorld(canalTerrain, [
      { col: 10, row: 10, structure: { type: 'dock', facing: 'E' } },
      { col: 11, row: 10, structure: { type: 'stoneLantern' } },
    ]);
    const negNoLantern = makeWorld(canalTerrain, [
      { col: 10, row: 10, structure: { type: 'dock', facing: 'E' } },
    ]);
    assertRuleCase('night-dock-lantern', pos, { timeOfDay: 'night', weather: 'clear' }, true, 'dock + stoneLantern at night', 1);
    assertRuleCase('night-dock-lantern', pos, { timeOfDay: 'day', weather: 'clear' }, false, 'dock + stoneLantern during day');
    assertRuleCase('night-dock-lantern', negNoLantern, { timeOfDay: 'night', weather: 'clear' }, false, 'dock without stoneLantern at night');
  }

  // (7) corridor-listening-rain
  {
    const canalTerrain = (c) => (c === 10 ? 'water' : 'stoneBank');
    const pos = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'watersideCorridor', facing: 'W' } },
      { col: 11, row: 11, structure: { type: 'watersideCorridor', facing: 'W' } },
      { col: 11, row: 12, structure: { type: 'watersideCorridor', facing: 'W' } },
    ]);
    const negShort = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'watersideCorridor', facing: 'W' } },
      { col: 11, row: 11, structure: { type: 'watersideCorridor', facing: 'W' } },
    ]);
    assertRuleCase('corridor-listening-rain', pos, { timeOfDay: 'day', weather: 'rain' }, true, '3-cell waterside corridor in rain', 1);
    assertRuleCase('corridor-listening-rain', negShort, { timeOfDay: 'day', weather: 'rain' }, false, 'only 2-cell corridor in rain');
    assertRuleCase('corridor-listening-rain', pos, { timeOfDay: 'day', weather: 'clear' }, false, '3-cell corridor in clear weather');
  }

  // (8) paifang-tea-street
  {
    const landTerrain = () => 'stoneBank';
    const pos = makeWorld(landTerrain, [
      { col: 10, row: 10, structure: { type: 'paifang', facing: 'E' } },
      { col: 10, row: 9, structure: { type: 'teahouse', facing: 'S' } },
      { col: 11, row: 11, structure: { type: 'house', facing: 'W' } },
    ]);
    const negNoTeahouse = makeWorld(landTerrain, [
      { col: 10, row: 10, structure: { type: 'paifang', facing: 'E' } },
      { col: 10, row: 9, structure: { type: 'house', facing: 'S' } },
      { col: 11, row: 11, structure: { type: 'house', facing: 'W' } },
    ]);
    assertRuleCase('paifang-tea-street', pos, { timeOfDay: 'day', weather: 'clear' }, true, 'paifang + teahouse + house', 1);
    assertRuleCase('paifang-tea-street', negNoTeahouse, { timeOfDay: 'day', weather: 'clear' }, false, 'paifang + houses without teahouse');
  }

  // (9) peach-blossom-bank
  {
    const canalTerrain = (c) => (c === 10 ? 'water' : 'stoneBank');
    const pos = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'peach' } },
      { col: 11, row: 11, structure: { type: 'peach' } },
    ]);
    const negSeparated = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'peach' } },
      { col: 11, row: 12, structure: { type: 'peach' } },
    ]);
    assertRuleCase('peach-blossom-bank', pos, { timeOfDay: 'day', weather: 'clear' }, true, '2 adjacent waterside peaches in day', 1);
    assertRuleCase('peach-blossom-bank', negSeparated, { timeOfDay: 'day', weather: 'clear' }, false, 'non-adjacent waterside peaches');
    assertRuleCase('peach-blossom-bank', pos, { timeOfDay: 'night', weather: 'clear' }, false, 'waterside peaches at night');
  }

  // (10) moonlit-canal-houses
  {
    const canalTerrain = (c) => (c === 10 ? 'water' : 'stoneBank');
    const pos = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'house', facing: 'W' } },
      { col: 11, row: 11, structure: { type: 'house', facing: 'W' } },
      { col: 11, row: 12, structure: { type: 'house', facing: 'W' } },
    ]);
    const negTwoHouses = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'house', facing: 'W' } },
      { col: 11, row: 11, structure: { type: 'house', facing: 'W' } },
    ]);
    const negInland = makeWorld(canalTerrain, [
      { col: 14, row: 10, structure: { type: 'house', facing: 'W' } },
      { col: 14, row: 11, structure: { type: 'house', facing: 'W' } },
      { col: 14, row: 12, structure: { type: 'house', facing: 'W' } },
    ]);
    assertRuleCase('moonlit-canal-houses', pos, { timeOfDay: 'night', weather: 'clear' }, true, '3 waterside houses at night', 1);
    assertRuleCase('moonlit-canal-houses', negTwoHouses, { timeOfDay: 'night', weather: 'clear' }, false, 'only 2 waterside houses at night');
    assertRuleCase('moonlit-canal-houses', negInland, { timeOfDay: 'night', weather: 'clear' }, false, '3 inland houses at night');
  }

  // (11) waterside-opera-echo
  {
    const canalTerrain = (c) => (c === 10 ? 'water' : 'stoneBank');
    const pos = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'operaStage', facing: 'W' } },
      { col: 11, row: 13, structure: { type: 'watersideCorridor', facing: 'W' } },
    ]);
    const negNoCorridor = makeWorld(canalTerrain, [
      { col: 11, row: 10, structure: { type: 'operaStage', facing: 'W' } },
    ]);
    assertRuleCase('waterside-opera-echo', pos, { timeOfDay: 'day', weather: 'clear' }, true, 'waterside operaStage + corridor within 3', 1);
    assertRuleCase('waterside-opera-echo', negNoCorridor, { timeOfDay: 'day', weather: 'clear' }, false, 'waterside operaStage alone');
  }

  // (12) misty-flat-bridge
  {
    const canalTerrain = (c) => (c === 10 ? 'water' : 'stoneBank');
    const pos = makeWorld(canalTerrain, [
      { col: 10, row: 10, structure: { type: 'flatBridge', facing: 'S' } },
      { col: 11, row: 10, structure: { type: 'bamboo' } },
      { col: 10, row: 11, structure: { type: 'lotus' } },
    ]);
    const negNoBamboo = makeWorld(canalTerrain, [
      { col: 10, row: 10, structure: { type: 'flatBridge', facing: 'S' } },
      { col: 11, row: 10, structure: { type: 'willow' } },
      { col: 10, row: 11, structure: { type: 'lotus' } },
    ]);
    assertRuleCase('misty-flat-bridge', pos, { timeOfDay: 'day', weather: 'clear' }, true, 'flatBridge + bamboo + lotus', 1);
    assertRuleCase('misty-flat-bridge', negNoBamboo, { timeOfDay: 'day', weather: 'clear' }, false, 'flatBridge + willow + lotus without bamboo');
  }

  assert.ok(ruleCaseCount >= 24, `expected >= 24 rule test cases, ran ${ruleCaseCount}`);

  // 5. Multiple hits of same scene in one world -> detected separately, recorded once
  {
    const dualWorld = makeWorld(() => 'stoneBank', [
      { col: 5, row: 5, structure: { type: 'pavilion' } },
      { col: 6, row: 5, structure: { type: 'bamboo' } },
      { col: 5, row: 6, structure: { type: 'taihuRock' } },
      { col: 20, row: 20, structure: { type: 'pavilion' } },
      { col: 21, row: 20, structure: { type: 'bamboo' } },
      { col: 20, row: 21, structure: { type: 'taihuRock' } },
    ]);
    const dualHits = detectScenes(dualWorld, { timeOfDay: 'day', weather: 'clear' }).filter(
      (h) => h.sceneId === 'bamboo-rock-pavilion',
    );
    assert.equal(dualHits.length, 2, 'same scene at two locations should emit 2 hits');
    assert.deepEqual(dualHits[0].anchor, [5, 5]);
    assert.deepEqual(dualHits[1].anchor, [20, 20]);

    const empty = { version: SCENERY_SCHEMA_VERSION, found: {}, hints: [] };
    const firstMerge = recordSceneHits(empty, dualHits, '2026-12-08T10:00:00.000Z');
    assert.equal(Object.keys(firstMerge.next.found).length, 1, 'same sceneId recorded once');
    assert.deepEqual(firstMerge.next.found['bamboo-rock-pavilion'].anchor, [5, 5]);
    assert.equal(firstMerge.newlyFound.length, 1);

    const secondMerge = recordSceneHits(firstMerge.next, dualHits, '2026-12-08T12:00:00.000Z');
    assert.equal(secondMerge.newlyFound.length, 0, 'already-found scene must not re-record');
    assert.equal(
      secondMerge.next.found['bamboo-rock-pavilion'].at,
      '2026-12-08T10:00:00.000Z',
      'original discovery timestamp preserved',
    );
  }

  // 6. Independent storage contract, whitelist validation, corrupt fallback & zero world pollution
  {
    const worldSentinel = JSON.stringify({ sentinel: 'world-save-untouched' });
    const storage = createMockStorage({ [WORLD_STORAGE_KEY]: worldSentinel });

    const validSave = {
      version: 1,
      found: {
        'bridge-willow-stream': { at: '2026-12-08T10:00:00.000Z', anchor: [15, 17] },
      },
      hints: ['islet-pagoda-dusk', 'islet-pagoda-dusk'],
    };
    assert.equal(saveScenerySave(validSave, storage), true, 'valid scenery save must write');
    const loaded = loadScenerySave(storage);
    assert.equal(loaded.recoveredFromError, false);
    assert.equal(loaded.fromStorage, true);
    assert.deepEqual(loaded.data.hints, ['islet-pagoda-dusk'], 'hints deduplicated');
    assert.equal(
      storage.getItem(WORLD_STORAGE_KEY),
      worldSentinel,
      'world save key must never be modified by scenery storage',
    );

    // Corrupt payloads must all fall back cleanly to empty album
    const badPayloads = [
      '{not-json',
      JSON.stringify({ version: 2, found: {}, hints: [] }),
      JSON.stringify({ version: 1, found: [], hints: [] }),
      JSON.stringify({ version: 1, found: {}, hints: 'bad' }),
      JSON.stringify({
        version: 1,
        found: { 'unknown-scene-id': { at: '2026-12-08T10:00:00.000Z', anchor: [1, 1] } },
        hints: [],
      }),
      JSON.stringify({
        version: 1,
        found: { 'bridge-willow-stream': { at: '2026-12-08T10:00:00.000Z', anchor: [40, 0] } },
        hints: [],
      }),
      JSON.stringify({
        version: 1,
        found: { 'bridge-willow-stream': { at: '2026-12-08T10:00:00.000Z', anchor: [1.5, 2] } },
        hints: [],
      }),
      JSON.stringify({
        version: 1,
        found: { 'bridge-willow-stream': { at: 'not-a-timestamp', anchor: [1, 2] } },
        hints: [],
      }),
      JSON.stringify({
        version: 1,
        found: {},
        hints: ['fake-hint-id'],
      }),
    ];

    for (const raw of badPayloads) {
      const badStore = createMockStorage({
        [SCENERY_STORAGE_KEY]: raw,
        [WORLD_STORAGE_KEY]: worldSentinel,
      });
      const res = loadScenerySave(badStore);
      assert.equal(res.recoveredFromError, true, `bad payload must trigger recovery: ${raw}`);
      assert.deepEqual(res.data, { version: 1, gridSize: 40, found: {}, hints: [] });
      assert.equal(badStore.getItem(WORLD_STORAGE_KEY), worldSentinel);
    }

    assert.equal(validateScenerySave(null), null);
  }

  // 7. ?scenery=reset|all and ?sceneryDebug=1 URL params: strictly session-only, ZERO storage writes
  {
    assert.equal(parseSceneryModeParam('?scenery=reset'), 'reset');
    assert.equal(parseSceneryModeParam('?foo=1&scenery=all'), 'all');
    assert.equal(parseSceneryModeParam('?scenery=invalid'), null);
    assert.equal(parseSceneryDebugParam('?sceneryDebug=1'), true);
    assert.equal(parseSceneryDebugParam('?sceneryDebug=true'), true);
    assert.equal(parseSceneryDebugParam('?town=default'), false);

    const existingPayload = JSON.stringify({
      version: 1,
      found: {
        'bridge-willow-stream': { at: '2026-12-08T10:00:00.000Z', anchor: [15, 17] },
      },
      hints: [],
    });
    const store = createMockStorage({ [SCENERY_STORAGE_KEY]: existingPayload });

    const resetSession = loadSessionScenery('?scenery=reset', store);
    assert.equal(resetSession.source, 'url-reset');
    assert.equal(resetSession.persistAllowed, false);
    assert.equal(Object.keys(resetSession.data.found).length, 0);
    assert.equal(store.getSetCalls(), 0, '?scenery=reset must never write to storage');
    assert.equal(store.getItem(SCENERY_STORAGE_KEY), existingPayload);

    const allSession = loadSessionScenery('?scenery=all', store);
    assert.equal(allSession.source, 'url-all');
    assert.equal(allSession.persistAllowed, false);
    assert.equal(Object.keys(allSession.data.found).length, 12);
    assert.equal(store.getSetCalls(), 0, '?scenery=all must never write to storage');
    assert.equal(store.getItem(SCENERY_STORAGE_KEY), existingPayload);
  }

  // 8. 40x40 densely-packed full-grid performance benchmark (< 5ms per detectScenes)
  {
    const denseTerrain = (col, row) => {
      if (col % 4 === 0) return 'water';
      if (col === 2 && row === 2) return 'islet';
      return 'stoneBank';
    };
    const landCycle = [
      'house',
      'watersideCorridor',
      'pavilion',
      'bamboo',
      'taihuRock',
      'willow',
      'peach',
      'stoneLantern',
      'teahouse',
      'operaStage',
      'paifang',
    ];
    const waterCycle = ['archBridge', 'zigzagBridge', 'flatBridge', 'dock', 'lotus'];
    const denseStructures = [];
    for (let r = 0; r < 40; r += 1) {
      for (let c = 0; c < 40; c += 1) {
        if (c === 2 && r === 2) {
          denseStructures.push({ col: c, row: r, structure: { type: 'pagoda' } });
        } else if (c % 4 === 0) {
          const type = waterCycle[(r + c) % waterCycle.length];
          denseStructures.push({ col: c, row: r, structure: { type, facing: 'E' } });
        } else {
          const type = landCycle[(r * 3 + c) % landCycle.length];
          denseStructures.push({ col: c, row: r, structure: { type, facing: 'W' } });
        }
      }
    }
    const denseWorld = makeWorld(denseTerrain, denseStructures);
    const ambiences = [
      { timeOfDay: 'day', weather: 'clear' },
      { timeOfDay: 'dusk', weather: 'rain' },
      { timeOfDay: 'night', weather: 'rain' },
    ];
    // Warmup
    for (let i = 0; i < 6; i += 1) {
      detectScenes(denseWorld, ambiences[i % ambiences.length]);
    }
    const samples = [];
    let lastHitCount = 0;
    for (let i = 0; i < 30; i += 1) {
      const t0 = performance.now();
      const hits = detectScenes(denseWorld, ambiences[i % ambiences.length]);
      samples.push(performance.now() - t0);
      lastHitCount = hits.length;
    }
    samples.sort((a, b) => a - b);
    const medianMs = samples[Math.floor(samples.length / 2)];
    const avgMs = samples.reduce((acc, v) => acc + v, 0) / samples.length;
    const maxMs = samples[samples.length - 1];

    assert.ok(medianMs < 5, `40x40 dense detectScenes median must be < 5ms, got ${medianMs.toFixed(3)}ms`);
    assert.ok(avgMs < 5, `40x40 dense detectScenes avg must be < 5ms, got ${avgMs.toFixed(3)}ms`);

    console.log(
      `step22-data-check OK | scenes=12 ruleCases=${ruleCaseCount} defaultDayClear=${dayClearUnique.size} (${[...dayClearUnique].join(',')}) extraAmbience=${extraAmbienceScenes.size} (${[...extraAmbienceScenes].join(',')}) dense40x40Hits=${lastHitCount} median=${medianMs.toFixed(3)}ms avg=${avgMs.toFixed(3)}ms max=${maxMs.toFixed(3)}ms`,
    );
  }
} finally {
  await server.close();
}
