import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

// 1. Static XSS hygiene check on Step 24 touched UI modules
const uiFiles = [
  'src/ui/focusBar.ts',
  'src/ui/sceneryAlbumModal.ts',
  'src/ui/sceneryCeremony.ts',
];
for (const rel of uiFiles) {
  const src = await readFile(path.resolve(process.cwd(), rel), 'utf8');
  assert.ok(
    !/\.(innerHTML|outerHTML|insertAdjacentHTML)\b/.test(src),
    `${rel} must render text via textContent only (no innerHTML)`,
  );
}

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const { createDefaultTown } = await server.ssrLoadModule('/src/world/blueprints.ts');
  const { resolveJiangnanTown } = await server.ssrLoadModule('/src/world/resolver.ts');
  const { WORLD_STORAGE_KEY } = await server.ssrLoadModule('/src/world/storage.ts');
  const {
    appendDeferredCeremonies,
    createAllFoundScenerySave,
    createEmptyScenerySave,
    detectScenes,
    diffSceneryTransitions,
    formatFocusHintBanner,
    getSceneHintVisibility,
    isSceneryPersistAllowed,
    loadScenerySave,
    loadSessionScenery,
    MAX_ACTIVE_SCENERY_HOTSPOTS,
    pruneExpiredSceneryHotspots,
    registerSceneryHotspots,
    revealNextSceneryHint,
    saveScenerySave,
    SCENERY_CATALOG,
    SCENERY_HOTSPOT_TTL_SECONDS,
    SCENERY_STORAGE_KEY,
    shouldDeferSceneryCeremony,
    toWalkHotspotTargets,
  } = await server.ssrLoadModule('/src/scenery/index.ts');
  const { createResidentSystem } = await server.ssrLoadModule('/src/life/residents.ts');

  // 2. Focus hint reveal: deduplication, skips found scenes, graceful fallback on all-hints & all-found
  const defaultWorld = createDefaultTown();
  const dayHits = detectScenes(defaultWorld, { timeOfDay: 'day', weather: 'clear' });
  const baseDiff = diffSceneryTransitions(
    new Set(),
    dayHits,
    createEmptyScenerySave(),
    '2026-12-08T12:00:00.000Z',
    { isInitialBaseline: true, seedFoundOnBaseline: true },
  );
  let save = baseDiff.nextSave;
  const foundCount = Object.keys(save.found).length;
  const expectedUnfound = SCENERY_CATALOG.length - foundCount;
  assert.ok(expectedUnfound >= 6, `expected >=6 unfound scenes on day default town, got ${expectedUnfound}`);

  const revealedIds = [];
  for (let i = 0; i < expectedUnfound; i += 1) {
    const res = revealNextSceneryHint(save, i);
    assert.equal(res.status, 'revealed', `reveal #${i + 1} should succeed`);
    assert.ok(res.revealedSceneId && res.hintText, 'revealed hint must have sceneId & text');
    assert.equal(
      Object.prototype.hasOwnProperty.call(save.found, res.revealedSceneId),
      false,
      'must never reveal a hint for an already-found scene',
    );
    assert.equal(
      save.hints.includes(res.revealedSceneId),
      false,
      'must never duplicate an already-revealed hint',
    );
    save = res.nextSave;
    revealedIds.push(res.revealedSceneId);
    const banner = formatFocusHintBanner(res);
    assert.equal(banner.badge, '新得景谱线索');
    assert.equal(banner.text, res.hintText);
    assert.equal(getSceneHintVisibility(save, res.revealedSceneId), 'hinted');
  }
  assert.equal(new Set(revealedIds).size, expectedUnfound, 'all unfound scenes revealed uniquely');

  // Next reveal after all unfound hints are already revealed -> graceful fallback
  const exhausted = revealNextSceneryHint(save, 99);
  assert.equal(exhausted.status, 'all-hints-revealed');
  assert.equal(exhausted.nextSave, save, 'exhausted reveal must not mutate save');
  assert.equal(formatFocusHintBanner(exhausted).badge, '线索已全');

  // All 12 scenes found -> graceful fallback
  const allFoundSave = createAllFoundScenerySave('2026-12-08T12:00:00.000Z');
  const allFoundRes = revealNextSceneryHint(allFoundSave, 0);
  assert.equal(allFoundRes.status, 'all-found');
  assert.equal(allFoundRes.nextSave, allFoundSave);
  assert.equal(formatFocusHintBanner(allFoundRes).badge, '景谱圆满');

  // 3. Deferred ceremony gating & FIFO deduplication during focus
  assert.equal(shouldDeferSceneryCeremony(true, false), true, 'defer while focus running/paused');
  assert.equal(shouldDeferSceneryCeremony(true, true), true, 'defer while focus completed + overlay open');
  assert.equal(shouldDeferSceneryCeremony(false, true), true, 'defer while completion overlay still open');
  assert.equal(shouldDeferSceneryCeremony(false, false), false, 'flush once focus inactive & overlay closed');

  const evA = {
    sceneId: 'islet-pagoda-dusk',
    name: '孤洲夕塔',
    poem: ['孤洲浮晚照', '七级塔铃轻'],
    anchor: [15, 6],
    kind: 'revisit',
  };
  const evB = {
    sceneId: 'rainy-waterside-stage',
    name: '烟雨戏楼',
    poem: ['细雨丝竹起', '水台灯影深'],
    anchor: [20, 15],
    kind: 'unlock',
  };
  const evAUpgrade = { ...evA, kind: 'unlock' };

  let deferred = appendDeferredCeremonies([], [evA, evB]);
  assert.equal(deferred.length, 2);
  assert.deepEqual(
    deferred.map((e) => e.sceneId),
    ['islet-pagoda-dusk', 'rainy-waterside-stage'],
    'FIFO order preserved',
  );
  deferred = appendDeferredCeremonies(deferred, [evAUpgrade, evB]);
  assert.equal(deferred.length, 2, 'deduplicates by sceneId');
  assert.equal(deferred[0]?.kind, 'unlock', 'revisit upgrades in-place to unlock');

  // 4. Timed scenery hotspots: registration, TTL expiry, cap, and resident gathering connectivity guard
  let hotspots = registerSceneryHotspots([], [evA, evB], 10, SCENERY_HOTSPOT_TTL_SECONDS);
  assert.equal(hotspots.length, 2);
  assert.equal(hotspots[0]?.expiresAtSec, 10 + SCENERY_HOTSPOT_TTL_SECONDS);

  // Before expiry
  const stillActive = pruneExpiredSceneryHotspots(hotspots, 10 + SCENERY_HOTSPOT_TTL_SECONDS - 1);
  assert.equal(stillActive.changed, false);
  assert.equal(stillActive.next.length, 2);

  // After expiry
  const expired = pruneExpiredSceneryHotspots(hotspots, 10 + SCENERY_HOTSPOT_TTL_SECONDS + 0.1);
  assert.equal(expired.changed, true);
  assert.equal(expired.next.length, 0, 'all expired hotspots must be pruned');

  // Cap check
  const manyEvents = SCENERY_CATALOG.slice(0, 9).map((def, idx) => ({
    sceneId: def.id,
    name: def.name,
    poem: def.poem,
    anchor: [10 + idx, 14],
    kind: 'unlock',
  }));
  hotspots = registerSceneryHotspots([], manyEvents, 20, 35);
  assert.equal(
    hotspots.length,
    MAX_ACTIVE_SCENERY_HOTSPOTS,
    `active hotspots capped at ${MAX_ACTIVE_SCENERY_HOTSPOTS}`,
  );

  // Resident gathering connectivity guard (mainland hotspot gathers 1..6 walkers; isolated islet gathers 0)
  const resolved = resolveJiangnanTown(defaultWorld);
  const residents = createResidentSystem(defaultWorld, resolved, 'day', 'clear');
  try {
    const bridgeHit = dayHits.find((h) => h.sceneId === 'bridge-willow-stream');
    assert.ok(bridgeHit, 'default town has bridge-willow-stream hit');
    const mainlandHs = registerSceneryHotspots(
      [],
      [
        {
          sceneId: bridgeHit.sceneId,
          name: '小桥柳影',
          poem: ['石拱横青水', '柳丝拂晚舟'],
          anchor: bridgeHit.anchor,
          kind: 'unlock',
        },
      ],
      0,
      35,
    );
    residents.setExternalHotspots(toWalkHotspotTargets(mainlandHs));
    const statsWithMainland = residents.getStats();
    assert.equal(statsWithMainland.externalHotspotCount, 1);
    assert.ok(
      statsWithMainland.gatheringResidentCount >= 1 &&
        statsWithMainland.gatheringResidentCount <= 6,
      `mainland hotspot should attract 1..6 same-component walkers, got ${statsWithMainland.gatheringResidentCount}`,
    );

    // Clearing hotspots (demolition / switch town / expiry) resets gatherers to 0
    residents.setExternalHotspots([]);
    const statsCleared = residents.getStats();
    assert.equal(statsCleared.externalHotspotCount, 0);
    assert.equal(statsCleared.gatheringResidentCount, 0);

    // Isolated far water/islet corner with no walkable neighbor within 12m must attract 0 walkers (no water crossing)
    residents.setExternalHotspots([
      {
        id: 'scenery:isolated-test:1,1',
        col: 1,
        row: 1,
        weight: 2.2,
        label: '孤洲远景',
      },
    ]);
    const statsIsolated = residents.getStats();
    assert.equal(
      statsIsolated.gatheringResidentCount,
      0,
      'isolated water/islet hotspot with no connected street must summon 0 walkers',
    );
  } finally {
    residents.dispose();
    assert.equal(residents.getStats().isDisposed, true);
  }

  // 5. Dual-save isolation & debug URL zero-write check
  const store = new Map();
  let setCount = 0;
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      setCount += 1;
      store.set(k, v);
    },
  };
  const sentinelWorld = JSON.stringify({ version: 2, sentinel: 'untouched' });
  store.set(WORLD_STORAGE_KEY, sentinelWorld);
  setCount = 0;

  // Persist hints to jiangnan-ink:scenery -> must NOT touch jiangnan-ink:world
  assert.equal(saveScenerySave(save, mockStorage), true);
  assert.equal(setCount, 1);
  assert.equal(
    store.get(WORLD_STORAGE_KEY),
    sentinelWorld,
    'scenery hints save must never pollute jiangnan-ink:world',
  );
  const reloaded = loadScenerySave(mockStorage);
  assert.equal(reloaded.recoveredFromError, false);
  assert.deepEqual(reloaded.data.hints, save.hints, 'revealed hints round-trip cleanly');

  // Debug URL params must disallow persistence (zero storage writes)
  for (const query of ['?scenery=reset', '?scenery=all']) {
    const sess = loadSessionScenery(query, mockStorage);
    assert.equal(isSceneryPersistAllowed(sess.persistAllowed, null, null), false);
  }
  assert.equal(isSceneryPersistAllowed(true, 'showcase', null), false);
  assert.equal(isSceneryPersistAllowed(true, null, 'static'), false);
  assert.equal(SCENERY_STORAGE_KEY, 'jiangnan-ink:scenery');
  assert.notEqual(SCENERY_STORAGE_KEY, WORLD_STORAGE_KEY);

  console.log(
    `[step24-data-check] PASS: hint reveal (${revealedIds.length} unique + all-hints/all-found fallback), deferred ceremony FIFO, 35s hotspot TTL & same-component resident gathering, dual-save isolation & debug zero-write verified.`,
  );
} finally {
  await server.close();
}
