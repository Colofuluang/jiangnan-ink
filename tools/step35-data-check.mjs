import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const server = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

const report = {
  checks: [],
  failures: [],
  waterways: {},
  divergence: {},
  performance: {},
};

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

function summarizeWorld(world) {
  const counts = {};
  let landTotal = 0;
  let landOccupied = 0;
  let waterTotal = 0;
  let waterOccupied = 0;
  for (const cell of world.cells) {
    const st = cell.structure.type;
    if (cell.terrain === 'water') {
      waterTotal += 1;
      if (st !== 'none') waterOccupied += 1;
    } else {
      landTotal += 1;
      if (st !== 'none') landOccupied += 1;
    }
    if (st !== 'none') {
      counts[st] = (counts[st] ?? 0) + 1;
      if (st === 'house' && cell.structure.houseVariant) {
        const vk = `house:${cell.structure.houseVariant}`;
        counts[vk] = (counts[vk] ?? 0) + 1;
      }
    }
  }
  return {
    counts,
    landTotal,
    landOccupied,
    landOpenRatio: 1 - landOccupied / Math.max(1, landTotal),
    waterOpenRatio: 1 - waterOccupied / Math.max(1, waterTotal),
    bridges: (counts.archBridge ?? 0) + (counts.zigzagBridge ?? 0) + (counts.flatBridge ?? 0),
    docks: counts.dock ?? 0,
    marketOperaTotal:
      (counts.teahouse ?? 0) +
      (counts.operaStage ?? 0) +
      (counts.paifang ?? 0) +
      (counts['house:shopResidence'] ?? 0),
    gardenTotal:
      (counts.bamboo ?? 0) +
      (counts.taihuRock ?? 0) +
      (counts.pavilion ?? 0) +
      (counts.willow ?? 0) +
      (counts.peach ?? 0) +
      (counts.lotus ?? 0) +
      (counts.courtyardWall ?? 0),
  };
}

try {
  // 1. Static zero-DOM, zero-Three.js, zero-scenery-cheating audit
  check('src/autonomy/* has zero DOM, zero Three.js, and zero scenery-cheating dependencies', () => {
    const dir = path.resolve('src/autonomy');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.startsWith('._'));
    assert.ok(files.length >= 5, `expected >= 5 files in src/autonomy, found ${files.length}`);
    for (const file of files) {
      const content = readFileSync(path.join(dir, file), 'utf8');
      assert.ok(!/from\s+['"]three/.test(content), `${file} must not import three`);
      assert.ok(!/from\s+['"][^'"]*scenery/.test(content), `${file} must not import scenery`);
      assert.ok(!/\b(window|document|HTMLElement|HTMLCanvasElement)\b/.test(content), `${file} must not reference DOM globals`);
    }
  });

  const autonomy = await server.ssrLoadModule('/src/autonomy/index.ts');
  const grid = await server.ssrLoadModule('/src/world/grid.ts');
  const worldStorage = await server.ssrLoadModule('/src/world/storage.ts');
  const sceneryStorage = await server.ssrLoadModule('/src/scenery/storage.ts');

  // 2. All 4 waterway archetypes across multiple seeds
  check('all 4 waterway archetypes generate coherent peninsulas, narrow alleys, and distant islets', () => {
    const seeds = [101, 202, 303, 404];
    for (const info of autonomy.WATERWAY_ARCHETYPES) {
      const statsList = [];
      for (const seed of seeds) {
        const w = autonomy.generateWaterwayWorld(info.id, seed);
        assert.ok(worldStorage.validateWorldPayload(w), `${info.id}:${seed} invalid world`);
        const geom = autonomy.analyzeWaterwayGeometry(w);
        assert.ok(geom.landComponents.length >= 1 && geom.landComponents.length <= 2, `${info.id}:${seed} landComponents=${geom.landComponents.length}`);
        assert.ok(geom.landComponents[0] >= 100, `${info.id}:${seed} main peninsula too small (${geom.landComponents[0]})`);
        assert.ok(geom.singleCellWaterPassages >= 6, `${info.id}:${seed} singleCellWaterPassages=${geom.singleCellWaterPassages}`);
        assert.ok(geom.isletCells >= 4, `${info.id}:${seed} missing distant islet`);
        assert.ok(geom.waterRatio >= 0.35 && geom.waterRatio <= 0.72, `${info.id}:${seed} waterRatio=${geom.waterRatio}`);
        statsList.push(geom);
      }
      report.waterways[info.id] = {
        avgPassages: Number((statsList.reduce((a, b) => a + b.singleCellWaterPassages, 0) / statsList.length).toFixed(1)),
        avgWaterRatio: Number((statsList.reduce((a, b) => a + b.waterRatio, 0) / statsList.length).toFixed(3)),
        maxLandComponents: Math.max(...statsList.map((s) => s.landComponents.length)),
      };
    }
  });

  // 3. Multi-seed 320-step offline simulation: legality, replay, anti-long-box, breathing room, latency < 3ms
  check('multi-seed 320-step offline evolution is 100% canApply-legal, deterministic, staggered, and < 3ms/step', () => {
    // Warmup JIT
    autonomy.runAutonomySteps(autonomy.createAutonomyState({ seed: 999, waterway: 'windingCanal' }), 40);

    const stepDurations = [];
    const runs = [
      { seed: 'suzhou-01', waterway: 'windingCanal', preset: 'marketOpera' },
      { seed: 'wuzhen-02', waterway: 'twinStreams', preset: 'bridgeWaterway' },
      { seed: 'xihu-03', waterway: 'clearLakeIslet', preset: 'secludedGarden' },
      { seed: 'zhouzhuang-04', waterway: 'canalNetwork', preset: 'balanced' },
    ];

    let totalRenovations = 0;
    let totalRetirements = 0;

    for (const run of runs) {
      const initial = autonomy.createAutonomyState({
        seed: run.seed,
        waterway: run.waterway,
        personalityPreset: run.preset,
      });

      let state = initial;
      const decisions = [];
      for (let i = 0; i < 320; i += 1) {
        const t0 = performance.now();
        const res = autonomy.stepAutonomy(state);
        const dt = performance.now() - t0;
        stepDurations.push(dt);
        state = res.nextState;
        if (res.decision) {
          decisions.push(res.decision);
        }
      }

      assert.ok(decisions.length >= 160, `${run.seed} stalled too early (${decisions.length} decisions)`);

      // Independently replay every decision via real canApply + applyEdit
      let replayWorld = initial.world;
      const lastTouchedStep = new Map();
      for (const d of decisions) {
        if (d.kind === 'build') {
          const checkRes = grid.canApply(replayWorld, {
            kind: 'placeStructure',
            col: d.col,
            row: d.row,
            structure: d.structure,
          });
          assert.equal(checkRes.ok, true, `${run.seed} step ${d.step} illegal build: ${checkRes.reason}`);
          replayWorld = grid.applyEdit(replayWorld, {
            kind: 'placeStructure',
            col: d.col,
            row: d.row,
            structure: d.structure,
          });
        } else {
          const key = `${d.col},${d.row}`;
          const prevTouch = lastTouchedStep.get(key);
          if (prevTouch !== undefined) {
            assert.ok(d.step - prevTouch >= 60, `${run.seed} local thrashing at ${key}: ${prevTouch} -> ${d.step}`);
          }
          lastTouchedStep.set(key, d.step);
          const clearRes = grid.canApply(replayWorld, { kind: 'clearStructure', col: d.col, row: d.row });
          assert.equal(clearRes.ok, true, `${run.seed} step ${d.step} illegal clear: ${clearRes.reason}`);
          const cleared = grid.applyEdit(replayWorld, { kind: 'clearStructure', col: d.col, row: d.row });
          const placeRes = grid.canApply(cleared, {
            kind: 'placeStructure',
            col: d.col,
            row: d.row,
            structure: d.structure,
          });
          assert.equal(placeRes.ok, true, `${run.seed} step ${d.step} illegal ${d.kind}: ${placeRes.reason}`);
          replayWorld = grid.applyEdit(cleared, {
            kind: 'placeStructure',
            col: d.col,
            row: d.row,
            structure: d.structure,
          });
        }
      }
      assert.deepEqual(replayWorld, state.world, `${run.seed} replay world mismatch`);

      // Determinism check
      const again = autonomy.runAutonomySteps(initial, 320);
      assert.deepEqual(again.finalState.world, state.world, `${run.seed} non-deterministic`);

      // Anti-long-box constraint: max contiguous same-facing house run <= 3
      const maxRun = autonomy.computeMaxSameFacingHouseRun(state.world);
      assert.ok(maxRun <= 3, `${run.seed} exceeded max same-facing house run: ${maxRun}`);

      // Breathing room & heavy-decoration caps
      const sum = summarizeWorld(state.world);
      assert.ok(sum.landOpenRatio >= 0.38, `${run.seed} landOpenRatio=${sum.landOpenRatio.toFixed(3)}`);
      assert.ok(sum.waterOpenRatio >= 0.80, `${run.seed} waterOpenRatio=${sum.waterOpenRatio.toFixed(3)}`);
      assert.ok(sum.bridges >= 3, `${run.seed} expected >= 3 bridges, got ${sum.bridges}`);
      assert.ok(sum.docks >= 1, `${run.seed} expected >= 1 dock, got ${sum.docks}`);
      assert.ok((sum.counts.bamboo ?? 0) <= 16, `${run.seed} bamboo cap exceeded`);
      assert.ok((sum.counts.stoneLantern ?? 0) <= 26, `${run.seed} lantern cap exceeded`);

      totalRenovations += state.renovationCount;
      totalRetirements += state.retireToGardenCount;
    }

    assert.ok(totalRenovations > 0, 'expected in-place renovations across 320-step runs');
    assert.ok(totalRetirements > 0, 'expected retire-to-garden bifurcations across 320-step runs');

    const sorted = [...stepDurations].sort((a, b) => a - b);
    const meanMs = stepDurations.reduce((a, b) => a + b, 0) / stepDurations.length;
    const medianMs = sorted[Math.floor(sorted.length / 2)];
    const p95Ms = sorted[Math.floor(sorted.length * 0.95)];
    const maxMs = sorted[sorted.length - 1];
    report.performance = {
      samples: stepDurations.length,
      meanMs: Number(meanMs.toFixed(3)),
      medianMs: Number(medianMs.toFixed(3)),
      p95Ms: Number(p95Ms.toFixed(3)),
      maxMs: Number(maxMs.toFixed(3)),
      totalRenovations,
      totalRetirements,
    };
    assert.ok(meanMs < 3.0, `mean step latency ${meanMs.toFixed(3)}ms >= 3ms`);
    assert.ok(p95Ms < 3.0, `p95 step latency ${p95Ms.toFixed(3)}ms >= 3ms`);
  });

  // 4. Significant personality differentiation across 4 seeds x 3 presets
  check('personality genes significantly differentiate marketOpera, secludedGarden, and bridgeWaterway towns', () => {
    const seeds = ['div-a', 'div-b', 'div-c', 'div-d'];
    const presets = ['marketOpera', 'secludedGarden', 'bridgeWaterway'];
    const totals = {};

    for (const preset of presets) {
      let marketSum = 0;
      let gardenSum = 0;
      let bridgeDockSum = 0;
      let retireSum = 0;
      let renoSum = 0;
      for (const seed of seeds) {
        const init = autonomy.createAutonomyState({
          seed,
          waterway: 'windingCanal',
          personalityPreset: preset,
        });
        const { finalState } = autonomy.runAutonomySteps(init, 220);
        const s = summarizeWorld(finalState.world);
        marketSum += s.marketOperaTotal;
        gardenSum += s.gardenTotal;
        bridgeDockSum += s.bridges + s.docks;
        retireSum += finalState.retireToGardenCount;
        renoSum += finalState.renovationCount;
      }
      totals[preset] = {
        avgMarketOpera: Number((marketSum / seeds.length).toFixed(2)),
        avgGarden: Number((gardenSum / seeds.length).toFixed(2)),
        avgBridgeDock: Number((bridgeDockSum / seeds.length).toFixed(2)),
        avgRenovations: Number((renoSum / seeds.length).toFixed(2)),
        avgRetirements: Number((retireSum / seeds.length).toFixed(2)),
      };
    }

    report.divergence = totals;
    assert.ok(
      totals.marketOpera.avgMarketOpera > totals.secludedGarden.avgMarketOpera &&
        totals.marketOpera.avgMarketOpera > totals.bridgeWaterway.avgMarketOpera,
      `marketOpera did not lead in market structures: ${JSON.stringify(totals)}`,
    );
    assert.ok(
      totals.secludedGarden.avgGarden > totals.marketOpera.avgGarden &&
        totals.secludedGarden.avgGarden > totals.bridgeWaterway.avgGarden,
      `secludedGarden did not lead in garden structures: ${JSON.stringify(totals)}`,
    );
    assert.ok(
      totals.bridgeWaterway.avgBridgeDock > totals.marketOpera.avgBridgeDock &&
        totals.bridgeWaterway.avgBridgeDock > totals.secludedGarden.avgBridgeDock,
      `bridgeWaterway did not lead in bridges+docks: ${JSON.stringify(totals)}`,
    );
  });

  // 5. Preview param clamping & zero-write gate
  check('preview URL params clamp steps to 0..300, whitelist enums, and block world persistence', () => {
    const pHigh = autonomy.parseAutonomyPreviewParams('?mode=autonomy&autonomyPreviewSteps=999999&waterway=bad&personality=hack');
    assert.ok(pHigh);
    assert.equal(pHigh.steps, 300);
    assert.ok(autonomy.VALID_WATERWAY_ARCHETYPES.has(pHigh.waterway));
    assert.equal(pHigh.personalityPreset, null);

    const pNeg = autonomy.parseAutonomyPreviewParams('?mode=autonomy&autonomyPreviewSteps=-42');
    assert.equal(pNeg.steps, 0);

    const pNone = autonomy.parseAutonomyPreviewParams('?cam=overview');
    assert.equal(pNone, null);

    for (const q of [
      '?mode=autonomy',
      '?mode=autonomy&autonomyPreviewSteps=150',
      '?waterway=windingCanal',
      '?personality=marketOpera',
      '?autonomySeed=123',
    ]) {
      assert.equal(worldStorage.isWorldPersistAllowed(q, ''), false, `${q} must block persistence`);
    }
    assert.equal(worldStorage.isWorldPersistAllowed('', ''), true, 'empty query must allow persistence');
  });

  // 6. Independent autonomy:v1 storage, bad saves, prototype pollution, and 3-save isolation
  check('autonomy:v1 storage roundtrips cleanly, rejects bad/polluted payloads, and isolates from world:v3 and scenery', () => {
    const mem = createMemoryStorage({
      [worldStorage.WORLD_STORAGE_KEY]: '{"sentinel":"world-v3-untouched"}',
      [sceneryStorage.SCENERY_STORAGE_KEY]: '{"sentinel":"scenery-untouched"}',
    });

    const initial = autonomy.createAutonomyState({
      seed: 'storage-test-1',
      waterway: 'clearLakeIslet',
      personalityPreset: 'secludedGarden',
    });
    const evolved = autonomy.runAutonomySteps(initial, 45).finalState;
    assert.equal(autonomy.saveAutonomyState(evolved, mem), true);

    const loaded = autonomy.loadAutonomyState(mem);
    assert.equal(loaded.source, 'storage');
    assert.equal(loaded.recoveredFromError, false);
    assert.deepEqual(loaded.state, evolved);

    // Ensure world:v3 and scenery are untouched
    assert.equal(mem.getItem(worldStorage.WORLD_STORAGE_KEY), '{"sentinel":"world-v3-untouched"}');
    assert.equal(mem.getItem(sceneryStorage.SCENERY_STORAGE_KEY), '{"sentinel":"scenery-untouched"}');

    // Bad JSON, wrong version, invalid enum, out-of-bounds cooldown, prototype pollution
    const badPayloads = [
      '{not-json',
      JSON.stringify({ ...evolved, version: 2 }),
      JSON.stringify({ ...evolved, waterway: 'ocean' }),
      JSON.stringify({ ...evolved, cellCooldownUntil: { '40,10': 50 } }),
      '{"__proto__":{"pollutedStep35":true},"version":1}',
      JSON.stringify({ ...evolved, cellCooldownUntil: JSON.parse('{"__proto__":123}') }),
      JSON.stringify({ ...evolved, personality: { marketOpera: 2, secludedGarden: -1, bridgeWaterway: 0 } }),
    ];

    for (const bad of badPayloads) {
      mem.setItem(autonomy.AUTONOMY_STORAGE_KEY, bad);
      const res = autonomy.loadAutonomyState(mem, 'fallback-seed');
      assert.equal(res.source, 'fallback');
      assert.equal(res.recoveredFromError, true);
      assert.equal(({}).pollutedStep35, undefined);
    }

    autonomy.clearAutonomyState(mem);
    assert.equal(mem.getItem(autonomy.AUTONOMY_STORAGE_KEY), null);
    assert.equal(mem.getItem(worldStorage.WORLD_STORAGE_KEY), '{"sentinel":"world-v3-untouched"}');
    assert.equal(mem.getItem(sceneryStorage.SCENERY_STORAGE_KEY), '{"sentinel":"scenery-untouched"}');
  });

  mkdirSync('.context/step35-shots', { recursive: true });
  writeFileSync('.context/step35-shots/data-checks.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ performance: report.performance, divergence: report.divergence }, null, 2));
  assert.equal(report.failures.length, 0, JSON.stringify(report.failures));
} finally {
  await server.close();
}
