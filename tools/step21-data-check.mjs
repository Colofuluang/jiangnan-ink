import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const { createDefaultTown } = await server.ssrLoadModule('/src/world/blueprints.ts');
  const { applyEdit } = await server.ssrLoadModule('/src/world/grid.ts');
  const { buildWalkGraph, resolveJiangnanTown } = await server.ssrLoadModule(
    '/src/world/resolver.ts',
  );
  const { createResidentSystem, RESIDENT_LOGIC_HZ } = await server.ssrLoadModule(
    '/src/life/residents.ts',
  );
  const { MAX_RESIDENT_COUNT, RESIDENT_ROLES } = await server.ssrLoadModule(
    '/src/models/people.ts',
  );
  const { pickResidentChatter, RESIDENT_CHATTER_LINES } = await server.ssrLoadModule(
    '/src/ui/residentBubble.ts',
  );

  // 1. Pure buildWalkGraph(world) determinism & coverage
  const defaultWorld = createDefaultTown();
  const worldSnapshotBefore = JSON.stringify(defaultWorld.cells.map((c) => [c.terrain, c.structure.type]));
  const graphA = buildWalkGraph(defaultWorld);
  const graphB = buildWalkGraph(defaultWorld);
  const worldSnapshotAfter = JSON.stringify(defaultWorld.cells.map((c) => [c.terrain, c.structure.type]));

  assert.equal(worldSnapshotBefore, worldSnapshotAfter, 'buildWalkGraph must not mutate world');
  assert.equal(graphA.nodes.length, graphB.nodes.length, 'buildWalkGraph must be deterministic');
  assert.equal(graphA.edges.length, graphB.edges.length, 'buildWalkGraph edges must be deterministic');
  assert.ok(graphA.nodes.length > 80, `expected rich walk graph on default town, got ${graphA.nodes.length}`);
  assert.ok(graphA.edges.length > 100, `expected connected walk edges, got ${graphA.edges.length}`);

  const archNodes = graphA.nodes.filter((n) => n.kind === 'archBridge');
  assert.ok(archNodes.length >= 7, 'walk graph must include archBridge elevation samples');
  const maxArchY = Math.max(...archNodes.map((n) => n.y));
  assert.ok(maxArchY > 3.5, `archBridge crown Y must follow real arch deck, got ${maxArchY.toFixed(2)}`);

  const zigzagNodes = graphA.nodes.filter((n) => n.kind === 'zigzagBridge');
  assert.ok(zigzagNodes.length >= 7, 'walk graph must include multi-bend zigzagBridge polyline');
  // Verify zigzag polyline actually zig-zags laterally (not a straight line!)
  const zigzagXSet = new Set(zigzagNodes.map((n) => Math.round(n.x * 10)));
  const zigzagZSet = new Set(zigzagNodes.map((n) => Math.round(n.z * 10)));
  assert.ok(
    zigzagXSet.size >= 3 && zigzagZSet.size >= 3,
    'zigzagBridge waypoints must follow true alternating bends instead of a straight line',
  );

  const spotKinds = new Set(graphA.activitySpots.map((s) => s.kind));
  for (const required of ['teahouse', 'operaStage', 'washerwoman', 'fisherman', 'dock']) {
    assert.ok(spotKinds.has(required), `walkGraph must include activitySpot kind=${required}`);
  }

  // External hotspot lightweight mount point (reserved for Step 24)
  const graphWithHotspot = buildWalkGraph(defaultWorld, undefined, [
    { id: 'test-scenery-1', col: 15, row: 16, weight: 3.0 },
  ]);
  assert.equal(graphWithHotspot.hotspotNodeIndices.length, 1, 'externalHotspots must mount cleanly');
  const hsIdx = graphWithHotspot.hotspotNodeIndices[0];
  assert.equal(graphWithHotspot.nodes[hsIdx].kind, 'sceneryHotspot');

  // 2. ResidentSystem: <= 120 cap, 10Hz logic throttling, single InstancedMesh lantern halo
  const resolved = resolveJiangnanTown(defaultWorld);
  const sim = createResidentSystem(defaultWorld, resolved, 'day', 'clear');
  assert.ok(
    sim.lanternHaloMesh instanceof THREE.InstancedMesh,
    'night lantern halos must use a single InstancedMesh batch',
  );
  const initialStats = sim.getStats();
  assert.ok(initialStats.residentCount > 20, `expected lively town residents, got ${initialStats.residentCount}`);
  assert.ok(initialStats.residentCount <= MAX_RESIDENT_COUNT, 'must never exceed 120 residents');
  assert.equal(initialStats.lanternHaloCount, 0, 'daytime must have strictly 0 lantern halos');
  assert.equal(RESIDENT_LOGIC_HZ, 10, 'logic update rate must be 10Hz');

  // Run 60 render frames at 60fps (= 1.0s) and verify logic ticks are throttled to ~10Hz & walkers actually move
  const walkerSamplesBefore = [];
  for (let k = 1; k <= 120; k += 1) {
    const p = sim.getResidentWorldPosition(`res-walk-${k}`);
    if (p) walkerSamplesBefore.push({ id: `res-walk-${k}`, x: p.x, z: p.z });
  }
  const ticksBefore = sim.getStats().logicTicks;
  for (let f = 0; f < 60; f += 1) {
    sim.update(1 / 60, (f + 1) / 60);
  }
  const ticksDelta = sim.getStats().logicTicks - ticksBefore;
  assert.ok(
    ticksDelta >= 9 && ticksDelta <= 11,
    `1.0s at 60fps must run ~10 logic ticks (10Hz throttle), got ${ticksDelta}`,
  );
  let movedCount = 0;
  for (const s of walkerSamplesBefore) {
    const after = sim.getResidentWorldPosition(s.id);
    if (after && Math.hypot(after.x - s.x, after.z - s.z) > 0.35) {
      movedCount += 1;
    }
  }
  assert.ok(
    movedCount >= 5,
    `expected multiple walkers to visibly walk over 1.0s, only ${movedCount} moved`,
  );

  // 3. Rain umbrella & night lantern halo linkage
  const umbrellaBatch = sim.rootGroup.children.find((c) => c.name === 'people-batch-umbrella');
  assert.ok(umbrellaBatch instanceof THREE.InstancedMesh);
  const dayUmbrellas = umbrellaBatch.count;
  sim.setEnvironment('day', 'rain');
  sim.update(0.016, 1.1);
  const rainUmbrellas = umbrellaBatch.count;
  assert.ok(
    rainUmbrellas > dayUmbrellas + 10,
    `rain must dramatically increase oil-paper umbrellas (${dayUmbrellas} -> ${rainUmbrellas})`,
  );

  const dayVisible = sim.getStats().activeVisibleCount;
  sim.setEnvironment('night', 'clear');
  sim.update(0.016, 1.2);
  const nightStats = sim.getStats();
  assert.ok(
    nightStats.activeVisibleCount < dayVisible,
    `night must reduce active pedestrians (${dayVisible} -> ${nightStats.activeVisibleCount})`,
  );
  assert.ok(
    nightStats.lanternHaloCount > 0,
    `night must emit batched lantern halos, got ${nightStats.lanternHaloCount}`,
  );

  // 4. FocusGrowth linkage: tranquil focus (0.05) has <= 3 residents & strictly 0 lantern halos even at night!
  sim.setFocusState(true, 0.05);
  sim.update(0.016, 1.3);
  const tranquilStats = sim.getStats();
  assert.ok(
    tranquilStats.activeVisibleCount <= 3,
    `tranquil focus (0.05) must show <= 3 quiet residents, got ${tranquilStats.activeVisibleCount}`,
  );
  assert.equal(
    tranquilStats.lanternHaloCount,
    0,
    'tranquil focus (0.05) must have strictly 0 lantern halos even at night',
  );

  sim.setFocusState(true, 1.0);
  sim.update(0.016, 1.4);
  assert.ok(
    sim.getStats().activeVisibleCount > tranquilStats.activeVisibleCount,
    'full focus (1.0) must grow resident crowd beyond tranquil start',
  );
  sim.setFocusState(false, 1.0);
  sim.setEnvironment('day', 'clear');
  sim.update(0.016, 1.5);

  // 5. Demolition / terrain edit safety: demolish a teahouse & flood a bank cell -> affected residents fade out cleanly
  const teahouseCell = defaultWorld.cells.find((c) => c.structure.type === 'teahouse');
  assert.ok(teahouseCell, 'default town must have a teahouse');
  const countBeforeDemolish = sim.getStats().residentCount;
  let editedWorld = applyEdit(defaultWorld, {
    kind: 'clearStructure',
    col: teahouseCell.col,
    row: teahouseCell.row,
  });
  const bankCell = editedWorld.cells.find(
    (c) => c.terrain === 'stoneBank' && c.structure.type === 'none',
  );
  if (bankCell) {
    editedWorld = applyEdit(editedWorld, {
      kind: 'setTerrain',
      col: bankCell.col,
      row: bankCell.row,
      terrain: 'water',
    });
  }
  const editedResolved = resolveJiangnanTown(editedWorld);
  sim.setWorld(editedWorld, editedResolved);
  // Advance 1.0s so fadingOut residents cleanly finish fading and get pruned
  for (let i = 0; i < 60; i += 1) {
    sim.update(1 / 60, 2.0 + i / 60);
  }
  const postDemolishGraph = sim.getWalkGraph();
  const removedTeahouseSpot = postDemolishGraph.activitySpots.find(
    (s) => s.kind === 'teahouse' && s.col === teahouseCell.col && s.row === teahouseCell.row,
  );
  assert.equal(removedTeahouseSpot, undefined, 'demolished teahouse spot must be removed from walkGraph');
  assert.ok(sim.getStats().residentCount <= MAX_RESIDENT_COUNT, 'post-demolish count stays <= 120');
  assert.ok(countBeforeDemolish > 0);

  // 6. Local original chatter bank coverage (all 7 roles, plain text)
  for (const role of RESIDENT_ROLES) {
    assert.ok(RESIDENT_CHATTER_LINES[role].length >= 3, `role ${role} must have >= 3 original lines`);
    const line = pickResidentChatter(role, 1234, { timeOfDay: 'day', weather: 'clear' }, 1);
    assert.ok(line.length >= 6 && !line.includes('<') && !line.includes('>'), 'chatter must be plain text');
  }

  // 7. Complete dispose() cleanup
  sim.dispose();
  const disposedStats = sim.getStats();
  assert.equal(disposedStats.isDisposed, true);
  assert.equal(disposedStats.residentCount, 0);
  assert.equal(sim.rootGroup.children.length, 0);
  sim.update(0.016, 5.0); // safe no-op after dispose

  console.log(
    `step21-data-check: ALL PASS (nodes=${graphA.nodes.length}, edges=${graphA.edges.length}, residents=${initialStats.residentCount}, ticks1s=${ticksDelta}, rainUmbrellas=${dayUmbrellas}->${rainUmbrellas}, nightHalos=${nightStats.lanternHaloCount}, tranquil=${tranquilStats.activeVisibleCount})`,
  );
} finally {
  await server.close();
}
