import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom' });
try {
  const a = await server.ssrLoadModule('/src/autonomy/index.ts');
  const initial = a.createAutonomyState({ seed: 39001, waterway: 'windingCanal', personalityPreset: 'balanced' });
  assert.equal(initial.chapter, 1, 'fresh waterway must begin in chapter 1');
  const g = await server.ssrLoadModule('/src/world/grid.ts');
  const spatial = await server.ssrLoadModule('/src/autonomy/spatial.ts');
  const chapters = await server.ssrLoadModule('/src/autonomy/chapters.ts');
  const chronicle = await server.ssrLoadModule('/src/autonomy/chronicle.ts');
  const reports = { runs: [], custom: [], performance: {} };
  const runtimeFixture = { ...initial, world: g.createBaseWorld(() => 'water'), step: 24 };
  mkdirSync('.context/step39-shots', { recursive: true });
  writeFileSync('.context/step39-shots/runtime-fixture.json', JSON.stringify(runtimeFixture));
  const passableTypes = new Set(['none', 'willow', 'peach', 'stoneLantern', 'paifang']);
  function auditDoors(world) {
    const occupied = new Set();
    const doors = [];
    const starts = [];
    for (const cell of world.cells) {
      if (!passableTypes.has(cell.structure.type)) for (const p of g.getStructureFootprint(cell.col, cell.row, cell.structure)) occupied.add(p.row * world.cols + p.col);
      if (['house', 'teahouse', 'operaStage', 'watersideCorridor'].includes(cell.structure.type)) {
        const f = cell.structure.facing, dc = f === 'E' ? 1 : f === 'W' ? -1 : 0, dr = f === 'S' ? 1 : f === 'N' ? -1 : 0;
        for (const p of g.getStructureFootprint(cell.col, cell.row, cell.structure)) {
          const front = g.getCell(world, p.col + dc, p.row + dr);
          assert.ok(front, 'every door is inside the map');
          if (front.terrain !== 'water') doors.push(front.row * world.cols + front.col);
        }
      }
      if (['archBridge', 'flatBridge', 'zigzagBridge', 'dock'].includes(cell.structure.type)) {
        for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1], [2, 0], [0, 2]]) {
          const neighbor = g.getCell(world, cell.col + dc, cell.row + dr);
          if (neighbor?.terrain === 'stoneBank') starts.push(neighbor.row * world.cols + neighbor.col);
        }
      }
    }
    const visited = new Set(starts.filter(i => !occupied.has(i)));
    const queue = [...visited];
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], c = i % world.cols, r = Math.floor(i / world.cols);
      for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const cell = g.getCell(world, c + dc, r + dr);
        if (!cell || cell.terrain !== 'stoneBank') continue;
        const j = cell.row * world.cols + cell.col;
        if (occupied.has(j) || visited.has(j)) continue;
        visited.add(j); queue.push(j);
      }
    }
    for (const i of doors) {
      assert.ok(!occupied.has(i), 'full footprints never block an existing front corridor');
      if (starts.length) assert.ok(visited.has(i), `door ${i % world.cols},${Math.floor(i / world.cols)} has a connected route to a ferry/bridge`);
    }
  }
  // Independent geometry checks use rows/cross-sections, not the generator's own summary.
  for (const waterway of a.WATERWAY_ARCHETYPES) {
    for (const geometrySeed of [39001, 39002, 39003]) {
    const world = a.generateWaterwayWorld(waterway.id, geometrySeed);
    const topology = spatial.analyzeTownSpace(world);
    const landCells = world.cells.filter(c => c.terrain === 'stoneBank').length;
    assert.ok(topology.street.reduce((sum, n, i) => sum + (n && !topology.gaps[i] ? 1 : 0), 0) / landCells < 0.5, 'one-cell streets must not consume the backyard band');
    const depth = topology.shoreDistance;
    assert.ok(Math.max(...world.cells.flatMap((c, i) => c.terrain === 'stoneBank' ? [depth[i]] : [])) <= 6, 'no thick inland grass pancake');
    for (let row = 7; row <= 32; row++) assert.ok(world.cells.some(c => c.row === row && c.col >= 16 && c.col <= 23 && c.terrain === 'water' && g.getCell(world, c.col + 1, row)?.terrain === 'water'), 'main river never pinches to a single cell');
  }
    }
  const durations = [];
  for (const waterway of a.WATERWAY_ARCHETYPES) {
    for (const seed of [39001, 39002, 39003]) {
      let state = a.createAutonomyState({ seed, waterway: waterway.id, personalityPreset: 'balanced' });
      const observed = new Set([state.chapter]);
      for (let step = 1; step <= 320; step++) {
        const start = performance.now();
        const res = a.stepAutonomy(state);
        durations.push(performance.now() - start);
        assert.ok(res.nextState.chapter >= state.chapter && res.nextState.chapter <= state.chapter + 1, 'chapters advance one at a time');
        if (res.decision) {
          assert.ok(spatial.isSpatiallyLegal(state.world, res.decision, spatial.analyzeTownSpace(state.world)), `${waterway.id}:${seed}:${step} spatial legality`);
          if (res.nextState.chapter === 2) {
            assert.ok(!['teahouse', 'operaStage', 'pagoda'].includes(res.decision.structure.type), 'chapter 2 forbids advanced architecture');
            if (res.decision.structure.type === 'house') assert.equal(res.decision.structure.houseVariant, 'cottage1F');
          }
        }
        state = res.nextState;
        if (step % 10 === 0) auditDoors(state.world);
        observed.add(state.chapter);
        const space = spatial.analyzeTownSpace(state.world);
        assert.deepEqual(spatial.findTownSpaceViolations(state.world, space), [], `${waterway.id}:${seed}:${step} no blocked door or inland building`);
        if ([25, 55, 95, 125, 160].includes(step)) {
          assert.equal(state.chapter, [25, 55, 95, 125, 160].indexOf(step) + 1, `chapter at ${step}`);
        }
      }
      assert.deepEqual([...observed], [1, 2, 3, 4, 5]);
      reports.runs.push({ waterway: waterway.id, seed, landOpenRatio: chapters.getLandOpenRatio(state.world), chapter: state.chapter });
      assert.ok(chapters.getLandOpenRatio(state.world) >= 0.45, 'stable land breathing room floor');
      assert.ok(a.validateAutonomyPayload(state), 'new v1 metadata roundtrips');
      const old = JSON.parse(JSON.stringify(state));
      delete old.chapter;
      delete old.chapterStartedAt;
      delete old.chapterEvents;
      const migrated = a.validateAutonomyPayload(old);
      assert.ok(migrated, 'old v1 without chapter metadata remains valid');
      assert.deepEqual(migrated.world, state.world, 'migration preserves every existing cell');
      assert.equal(migrated.rngState, state.rngState);
      assert.equal(a.validateAutonomyPayload({ ...state, chapter: 99 }), null);
      assert.ok(chronicle.buildChronicleHistory(state).some(e => e.kind === 'chapter'), 'chapter milestones survive recent decision cap');
    }
  }
  // A legal-looking two-cell expansion must still reject its secondary cell covering another door.
  let fixture = g.createBaseWorld(col => col < 10 ? 'water' : 'stoneBank');
  fixture = g.applyEdit(fixture, { kind: 'placeStructure', col: 10, row: 15, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } });
  fixture = g.applyEdit(fixture, { kind: 'placeStructure', col: 12, row: 16, structure: { type: 'house', facing: 'W', houseVariant: 'cottage1F' } });
  assert.ok(g.canApply(g.applyEdit(fixture, { kind: 'clearStructure', col: 10, row: 15 }), { kind: 'placeStructure', col: 10, row: 15, structure: { type: 'teahouse', facing: 'E' } }).ok);
  assert.equal(spatial.isSpatiallyLegal(fixture, { col: 10, row: 15, structure: { type: 'teahouse', facing: 'E' } }), false, 'secondary teahouse cell cannot occupy the neighboring doorway');

  for (const kind of ['water', 'land', 'customCanal', 'noIslet']) {
    let world = g.createBaseWorld((col, row) => kind === 'water' ? 'water' : kind === 'land' ? 'stoneBank' : col < 8 || col > 30 || row < 5 || row > 34 || col === 19 || col === 20 ? 'water' : 'stoneBank');
    let state = { ...initial, world };
    for (let i = 0; i < 180; i++) state = a.stepAutonomy(state).nextState;
    assert.equal(state.chapter, 5, `${kind} cannot deadlock the chapter clock`);
    assert.equal(state.world.cells.some(c => c.structure.type === 'pagoda'), false, 'no invented islet/tower on custom terrain');
    assert.deepEqual(state.world.cells.map(c => c.terrain), world.cells.map(c => c.terrain), 'planner never reshapes custom terrain');
    assert.deepEqual(spatial.findTownSpaceViolations(state.world), []);
    auditDoors(state.world);
    reports.custom.push({ kind, chapter: state.chapter, decisions: state.recentDecisions.length });
  }
  // A mature town at the protection line may respond, but cannot add land occupation.
  let stable = a.runAutonomySteps(initial, 200).finalState;
  const free = stable.world.cells.filter(c => c.terrain === 'stoneBank' && c.structure.type === 'none');
  let stableWorld = stable.world;
  for (const cell of free) {
    if (chapters.getLandOpenRatio(stableWorld) <= 0.5) break;
    const candidate = { col: cell.col, row: cell.row, structure: { type: 'willow' } };
    if (!spatial.analyzeTownSpace(stableWorld).doors[cell.row * stableWorld.cols + cell.col]) stableWorld = g.applyEdit(stableWorld, { kind: 'placeStructure', ...candidate });
  }
  stable = { ...stable, world: stableWorld };
  assert.ok(chapters.getLandOpenRatio(stable.world) >= 0.45);
  const before = chapters.getLandOpenRatio(stable.world);
  assert.ok(before <= 0.5, 'fixture reaches the steady-state budget');
  let responses = 0;
  for (let i = 0; i < 180; i++) {
    const res = a.stepAutonomy(stable, { inspirationActive: true, dropFocus: a.createArtisanDropFocus('carpenter', 15, 15), lure: a.createGroundLure('garden', 15, 15, stable.step) });
    stable = res.nextState;
    if (res.decision) {
      responses++;
      if (res.decision.kind === 'build') assert.equal(g.getCell(stable.world, res.decision.col, res.decision.row).terrain, 'water', 'settled town never restarts land infill');
    }
    assert.ok(chapters.getLandOpenRatio(stable.world) >= 0.45, 'stable micro-interventions cannot cross breathing-room floor');
  }
  assert.ok(responses > 0, 'stable town still responds with renovation/garden retirement');
  assert.ok(stable.settled, 'steady-state gate survives retirement and intervention');
  assert.ok(chapters.getLandOpenRatio(stable.world) >= Math.min(before, 0.45), 'stable renovations preserve the protection floor');
  const map = new Map([['jiangnan-ink:world:v3', 'keep-free'], ['jiangnan-ink:scenery', 'keep-scenes'], [a.AUTONOMY_STORAGE_KEY, JSON.stringify(initial)]]);
  const beforeMap = [...map]; let writes = 0;
  const store = { getItem: k => map.get(k) ?? null, setItem: () => { writes++; }, removeItem: () => { writes++; }, clear: () => { writes++; } };
  assert.equal(a.loadAutonomyState(store).source, 'storage');
  for (const bad of ['{bad', JSON.stringify({ ...initial, chapter: -1 }), JSON.stringify({ ...initial, chapterEvents: [{ chapter: 1, step: -1 }] }), JSON.stringify({ ...initial, chapterStartedAt: 999 })]) {
    a.loadAutonomyState({ ...store, getItem: k => k === a.AUTONOMY_STORAGE_KEY ? bad : store.getItem(k) });
  }
  assert.equal(writes, 0); assert.deepEqual([...map], beforeMap, 'load, migration and bad-save fallback never mutate any save');
  const d = { step: 1, col: 10, row: 10, artisan: 'carpenter', kind: 'build', structure: { type: 'house', houseVariant: 'cottage1F', facing: 'S' }, previousType: 'none', score: 1, reason: 'test' };
  let notes = [];
  for (let i = 1; i <= 12; i++) notes = chronicle.prependChronicleEntry(notes, chronicle.createChronicleEntryFromDecision({ ...d, step: i }, 39001));
  assert.equal(notes.length, 1); assert.equal(notes[0].count, 12, 'continuous same-kind notes merge without dropping their count');
  let varied = [];
  for (let i = 1; i <= 15; i++) varied = chronicle.prependChronicleEntry(varied, chronicle.createChronicleEntryFromDecision({ ...d, step: i, structure: { ...d.structure, type: i % 2 ? 'house' : 'bamboo' } }, 39001));
  assert.equal(new Set(varied.slice(0, 6).map(entry => entry.text)).size, 6, 'nearby non-contiguous notes use sentence variants without repeated filler prefixes');
  for (const file of ['spatial.ts', 'chapters.ts']) {
    const src = readFileSync(`src/autonomy/${file}`, 'utf8');
    assert.equal(/\b(window|document|HTMLElement|HTMLCanvasElement)\b|from\s+['"]three|from\s+['"][^'"]*scenery/.test(src), false, `${file} stays pure`);
  }
  assert.equal(/from\s+['"][^'"]*autonomy/.test(readFileSync('src/world/generator.ts', 'utf8')), false);
  assert.ok(g.GRID_SIZE === 40);
  const sorted = durations.slice(40).sort((x, y) => x - y);
  const timing = { samples: sorted.length, median: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted.at(-1) };
  assert.ok(timing.p95 < 3, `single-step p95 ${timing.p95}ms must stay below 3ms`);
  reports.performance = timing;
  mkdirSync('.context/step39-shots', { recursive: true });
  writeFileSync('.context/step39-shots/data-checks.json', JSON.stringify(reports, null, 2));
  console.log('Step 39 data checks passed', timing);
} finally {
  await server.close();
}
