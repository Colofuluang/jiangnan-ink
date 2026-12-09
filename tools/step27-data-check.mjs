import assert from 'node:assert/strict';
import * as THREE from 'three';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

assert.ok(existsSync('src/world/move.ts'), 'Step 27 needs pure pickup/move transitions');
const server = await createServer({ logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom' });
let passed = 0;
try {
  const { createPickup, previewMove, applyMove } = await server.ssrLoadModule('/src/world/move.ts');
  const { createBaseWorld, applyEdit, getCell, getStructureFootprint, canApply } = await server.ssrLoadModule('/src/world/grid.ts');
  const { createHistory, pushHistory, undoHistory, redoHistory } = await server.ssrLoadModule('/src/world/history.ts');
  const { resolveJiangnanTown, buildWalkGraph } = await server.ssrLoadModule('/src/world/resolver.ts');
  const { detectScenes } = await server.ssrLoadModule('/src/scenery/detect.ts');
  const check = (name, fn) => { fn(); passed++; console.log(`PASS ${name}`); };
  const place = (w, col, row, structure) => {
    const a = { kind: 'placeStructure', col, row, structure };
    assert.equal(canApply(w, a).ok, true, JSON.stringify(a));
    return applyEdit(w, a);
  };
  const base = createBaseWorld(() => 'stoneBank');
  const tea = place(base, 8, 8, { type: 'teahouse', facing: 'S', offsetX: -0.3, offsetZ: 0.2 });
  const pickup = createPickup(tea, 9, 8);
  check('tea implicit secondary cell resolves anchor and complete footprint', () => {
    assert.ok(pickup); assert.equal(pickup.anchor.col, 8); assert.equal(pickup.anchor.row, 8);
    assert.equal(getCell(pickup.clearedWorld, 8, 8).structure.type, 'none');
    assert.deepEqual(pickup.cells, [{ col: 8, row: 8 }]);
    assert.equal(getCell(tea, 8, 8).structure.type, 'teahouse');
  });
  check('translate tea one cell into its own old footprint', () => {
    const p = previewMove(pickup, 9, 8, 0); assert.equal(p.ok, true);
    const next = applyMove(pickup, 9, 8, 0);
    assert.equal(getCell(next, 8, 8).structure.type, 'none');
    assert.deepEqual(getCell(next, 9, 8).structure, getCell(tea, 8, 8).structure);
  });
  check('all four rotations normalize tea offsets and do not self-collide', () => {
    for (let turn = 1; turn <= 4; turn++) {
      const p = previewMove(pickup, 8, 8, turn); assert.equal(p.ok, true);
      const moved = applyMove(pickup, 8, 8, turn);
      const t = moved.cells.find(c => c.structure.type === 'teahouse');
      assert.ok(Math.abs(t.structure.offsetX ?? 0) <= 3);
      assert.ok(Math.abs(t.structure.offsetZ ?? 0) <= 3);
      assert.equal(getStructureFootprint(t.col, t.row, t.structure).length, 2);
    }
    assert.equal(applyMove(pickup, 8, 8, 4), tea);
  });
  check('cancel/no-op keeps world and History references identical', () => {
    assert.equal(applyMove(pickup, 8, 8, 0), tea);
    const h = createHistory(tea); assert.equal(pushHistory(h, applyMove(pickup, 8, 8, 0)), h);
  });
  check('one undo/redo restores the full multi-cell building', () => {
    const moved = applyMove(pickup, 9, 8, 1);
    const h = pushHistory(createHistory(tea), moved);
    assert.equal(h.past.length, 1); assert.equal(undoHistory(h).present, tea);
    assert.equal(redoHistory(undoHistory(h)).present, moved);
  });
  check('occupied/edge/incompatible destinations retain original world', () => {
    const occupied = place(tea, 12, 8, { type: 'bamboo' });
    const p = createPickup(occupied, 9, 8);
    for (const [c, r] of [[12,8], [39,8], [-1,8], [8,40]]) {
      assert.equal(previewMove(p, c, r, 0).ok, false); assert.equal(applyMove(p, c, r, 0), occupied);
    }
    const coast = createBaseWorld((c) => c < 15 ? 'stoneBank' : 'water');
    const w = place(coast, 8, 8, { type: 'teahouse', facing: 'S' });
    assert.equal(previewMove(createPickup(w, 8, 8), 15, 8, 0).ok, false);
  });
  check('pagoda reposition on the same islet ignores its original tower', () => {
    const b = createBaseWorld(() => 'islet'); const w = place(b, 8, 8, { type: 'pagoda', facing: 'S' });
    const p = createPickup(w, 8, 8); assert.equal(previewMove(p, 9, 8, 1).ok, true);
    assert.equal(getCell(applyMove(p, 9, 8, 1), 9, 8).structure.type, 'pagoda');
  });
  check('merged longhouse moves and rotates all source cells atomically', () => {
    let w = base;
    for (const c of [8,9,10]) w = place(w,c,8,{type:'house',facing:'S',houseVariant:'cottage1F',spanCells:1});
    const p = createPickup(w,9,8); assert.equal(p.cells.length,3);
    const next = applyMove(p,16,16,1);
    assert.equal(next.cells.filter(c=>c.structure.type==='house').length,3);
    assert.equal(undoHistory(pushHistory(createHistory(w),next)).present,w);
  });
  check('merged zigzag bridge moves all segments', () => {
    let w = createBaseWorld(()=>'water');
    for(const col of [8,9,10]) w=place(w,col,8,{type:'zigzagBridge',facing:'S'});
    const p=createPickup(w,9,8); assert.equal(p.cells.length,3);
    const moved=applyMove(p,12,12,1); assert.notEqual(moved,w);
    assert.equal(moved.cells.filter(c=>c.structure.type==='zigzagBridge').length,3);
  });
  check('empty/outside pickups are rejected without edits', () => {
    assert.equal(createPickup(base,8,8),null); assert.equal(createPickup(tea,-1,8),null);
  });
  check('committed move supplies updated resident graph and scenery anchors', () => {
    let w=place(base,8,8,{type:'pavilion',facing:'S'});
    w=place(w,9,8,{type:'bamboo'}); w=place(w,8,9,{type:'taihuRock'});
    const before=detectScenes(w,{timeOfDay:'day',weather:'clear'});
    assert.ok(before.some(h=>h.sceneId==='bamboo-rock-pavilion'));
    const moved=applyMove(createPickup(w,8,8),20,20,0);
    const graph=buildWalkGraph(moved,resolveJiangnanTown(moved));
    assert.ok(graph); assert.notDeepEqual(buildWalkGraph(w,resolveJiangnanTown(w)),graph);
    assert.ok(!detectScenes(moved,{timeOfDay:'day',weather:'clear'}).some(h=>h.sceneId==='bamboo-rock-pavilion'));
  });
  check('preset two-cell house can be picked through its implicit half and cannot cross the map edge', () => {
    const w=place(base,8,8,{type:'house',houseVariant:'cottage1F',facing:'S',spanCells:2,offsetX:2.5});
    const p=createPickup(w,9,8);assert.ok(p);assert.equal(p.anchor.col,8);
    assert.equal(previewMove(p,39,8,0).ok,false);
    assert.equal(previewMove(p,12,8,1).ok,true);
  });
  check('bridge ownership excludes independently placed lotus in its covered cell', () => {
    let w=createBaseWorld(c=>c===8||c===9?'water':'stoneBank');
    w=place(w,8,8,{type:'archBridge',facing:'S',spanCells:2});
    w=place(w,9,8,{type:'lotus'});
    const bridge=createPickup(w,8,8);assert.deepEqual(bridge.sources.map(c=>c.structure.type),['archBridge']);
    const lotus=createPickup(w,9,8);assert.deepEqual(lotus.sources.map(c=>c.structure.type),['lotus']);
    const moved=applyMove(bridge,8,10,0);assert.notEqual(moved,w);
    assert.equal(getCell(moved,9,8).structure.type,'lotus');
  });
  const grounding = await server.ssrLoadModule('/src/scene/grounding.ts');
  check('pickup masks do not invalidate the static grounding signature', () => {
    assert.equal(typeof grounding.getTownTransformSignature, 'function', 'need a preview-stable signature');
    const town = new THREE.Group(), dynamic = new THREE.Group(), layer = new THREE.Group();
    const source = new THREE.Group(), other = new THREE.Group(), mask = new THREE.Group();
    town.add(dynamic); dynamic.add(layer); layer.add(source, other);
    const baseline = grounding.getTownTransformSignature(town);
    mask.userData.movePickupMask = true; mask.visible = false; layer.add(mask); mask.add(source);
    assert.equal(grounding.getTownTransformSignature(town), baseline);
    layer.add(source); mask.removeFromParent();
    assert.equal(grounding.getTownTransformSignature(town), baseline);
    source.scale.y = 0.5;
    assert.notEqual(grounding.getTownTransformSignature(town), baseline, 'real growth still invalidates');
  });
  console.log(`Step 27: ${passed} data tests passed.`);
} finally { await server.close(); }
