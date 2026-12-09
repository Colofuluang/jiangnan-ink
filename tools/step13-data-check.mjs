import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { test } from 'node:test';

await mkdir('.context/step13-tests', { recursive: true });
const bundled = await build({ stdin: { contents: `export * from './src/world/grid'; export * from './src/world/storage'; export * from './src/world/blueprints'; export * from './src/world/resolver'; export * from './src/scene/grounding'; export * from './src/scene/illustratedWater';`, resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'esm', write: false, external: ['three'] });
const file = resolve('.context/step13-tests/data.mjs');
await writeFile(file, bundled.outputFiles[0].text);
const api = await import(pathToFileURL(file).href);
const legacy = () => ({ version: 1, cols: 18, rows: 18, cellSize: 6, originX: -54, originZ: -63,
  cells: Array.from({ length: 324 }, (_, i) => ({ col: i % 18, row: Math.floor(i / 18), terrain: 'water', structure: { type: 'none' } })) });

test('v1 survives centered migration with all structure fields and an open eleven-cell water ring', () => {
  const v1 = legacy();
  v1.cells[12 * 18 + 6] = { col: 6, row: 12, terrain: 'stoneBank', structure: { type: 'house', facing: 'E', houseVariant: 'front2F', spanCells: 2, offsetX: 0.5, offsetZ: 1.6 } };
  v1.cells[1 * 18 + 10] = { col: 10, row: 1, terrain: 'islet', structure: { type: 'pagoda', facing: 'S', offsetX: 2, offsetZ: 0 } };
  const v2 = api.validateWorldPayload(v1);
  assert.ok(v2, 'valid v1 must migrate');
  assert.equal(v2.version, 3);
  assert.equal(v2.cells.length, 1600);
  assert.equal(v2.originX, -120); assert.equal(v2.originZ, -129);
  for (const old of v1.cells) {
    const moved = v2.cells[(old.row + 11) * 40 + old.col + 11];
    assert.equal(moved.terrain, old.terrain); assert.deepEqual(moved.structure, old.structure);
    assert.equal(v2.originX + (moved.col + 0.5) * 6, -54 + (old.col + 0.5) * 6);
    assert.equal(v2.originZ + (moved.row + 0.5) * 6, -63 + (old.row + 0.5) * 6);
  }
  for (const c of v2.cells) if (c.col < 11 || c.col > 28 || c.row < 11 || c.row > 28) {
    assert.equal(c.terrain, 'water'); assert.equal(c.structure.type, 'none');
  }
  assert.equal(api.validateWorldPayload(v2).version, 3, 'migration is idempotent');
});

test('malformed legacy payloads fail closed before any migration', () => {
  for (const mutate of [v => { v.cols = 32; }, v => { v.cells.pop(); }, v => { v.cells[3].col = 0; }, v => { v.originZ = -54; }, v => { v.cells[0].structure = { type: 'house' }; }, v => { v.cells[0].terrain = 'unknown'; }]) {
    const v = legacy(); mutate(v); assert.equal(api.validateWorldPayload(v), null);
  }
});

test('storage migrates without changing the legacy backup and prefers an existing v3', () => {
  const items = new Map([['jiangnan-ink:world:v1', JSON.stringify(legacy())]]);
  globalThis.window = { localStorage: { getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: k => items.delete(k) } };
  const original = items.get('jiangnan-ink:world:v1');
  const loaded = api.loadSavedWorld(true);
  assert.equal(loaded.source, 'storage'); assert.equal(loaded.world.version, 3);
  assert.equal(items.get('jiangnan-ink:world:v1'), original);
  assert.equal(JSON.parse(items.get('jiangnan-ink:world:v3')).version, 3);
  items.set('jiangnan-ink:world:v3', '{bad');
  assert.equal(api.loadSavedWorld(true).recoveredFromError, true);
  assert.equal(items.get('jiangnan-ink:world:v1'), original);
  assert.equal(api.clearSavedWorld(), true);
  assert.equal(items.has('jiangnan-ink:world:v2'), false);
  assert.equal(items.has('jiangnan-ink:world:v1'), false, 'explicit reset must not resurrect the old backup');
});

test('default blueprint keeps the original bridge, house and tower world positions', () => {
  const w = api.createDefaultTown(); const r = api.resolveJiangnanTown(w);
  assert.equal(w.cols, 40); assert.equal(w.rows, 40);
  assert.ok(r.bridges.some(b => b.x === 0 && b.z === 0));
  assert.ok(r.houses.some(h => Math.abs(h.spec.x + 14.5) < 1e-8 && Math.abs(h.spec.z - 13.6) < 1e-8));
  assert.ok(r.pagodas.some(p => p.x === 11 && p.z === -54));
  assert.equal(r.waterRoutes.awningRoutes.length, 2);
  assert.ok(r.stairs.length >= 2, 'classic canal pier steps remain intact');
  assert.equal(r.waterRoutes.paintedBoatRoute.startX, 0.75);
  assert.equal(r.waterRoutes.paintedBoatRoute.startZ, 13.4);
});

test('bare interior stays grass, house fronts and bridgeheads resolve to stone', () => {
  let w = api.createBaseWorld(() => 'stoneBank');
  let r = api.resolveJiangnanTown(w);
  assert.equal(r.banks.find(b => b.col === 12 && b.row === 12).surface, 'grass');
  w = api.applyEdit(w, { kind: 'placeStructure', col: 12, row: 12, structure: { type: 'house', facing: 'E' } });
  r = api.resolveJiangnanTown(w);
  assert.equal(r.banks.find(b => b.col === 13 && b.row === 12).surface, 'stone');
  assert.equal(r.banks.find(b => b.col === 11 && b.row === 12).surface, 'grass');
  w = api.applyEdit(w, { kind: 'setTerrain', col: 20, row: 20, terrain: 'water' });
  w = api.applyEdit(w, { kind: 'placeStructure', col: 20, row: 20, structure: { type: 'archBridge', facing: 'E' } });
  r = api.resolveJiangnanTown(w);
  assert.equal(r.banks.find(b => b.col === 19 && b.row === 20).surface, 'stone');
});

test('painted boat routes reach new outer-grid canals in both orientations and flush the last run', () => {
  const ns = api.resolveJiangnanTown(api.createBaseWorld((c, r) => c >= 1 && c <= 2 && r >= 7 && r <= 22 ? 'water' : 'stoneBank'));
  assert.ok(ns.waterRoutes.paintedBoatRoute, 'western outer-grid canal needs a painted boat');
  assert.equal(ns.waterRoutes.paintedBoatRoute.startX, -107.25);
  const ew = api.resolveJiangnanTown(api.createBaseWorld((c, r) => r >= 12 && r <= 13 && c >= 14 ? 'water' : 'stoneBank'));
  assert.ok(ew.waterRoutes.paintedBoatRoute, 'east-west run ending at column 31 must be flushed');
  assert.equal(ew.waterRoutes.paintedBoatRoute.baseHeading, Math.PI / 2);
});

test('invalid known fields on empty structures and empty-string saves are treated as corrupt', () => {
  const invalid = legacy(); invalid.cells[0].structure = { type: 'none', facing: 'BAD', spanCells: 76, offsetX: 999 };
  assert.ok(api.validateWorldPayload(invalid) === null);
  globalThis.window = { localStorage: { getItem: k => k === 'jiangnan-ink:world:v2' ? '' : null } };
  assert.equal(api.loadSavedWorld(true).recoveredFromError, true);
});

test('grounding capture retains instance transforms/count away from the world origin', async () => {
  const THREE = await import('three');
  const source = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial(), 3);
  source.count = 2;
  source.setMatrixAt(0, new THREE.Matrix4().makeTranslation(85, 4, -80));
  source.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-85, 6, 70));
  source.position.set(1, 2, 3); source.updateMatrixWorld();
  const copy = api.cloneGroundingMesh(source, new THREE.MeshBasicMaterial());
  assert.ok(copy.isInstancedMesh); assert.equal(copy.count, 2);
  assert.deepEqual(Array.from(copy.instanceMatrix.array), Array.from(source.instanceMatrix.array));
  assert.deepEqual(copy.matrix.elements, source.matrixWorld.elements);
  assert.equal(copy.frustumCulled, false);
  copy.dispose(); source.dispose(); source.geometry.dispose(); source.material.dispose(); copy.material.dispose();
});

test('shore updates stay bounded on a 60-percent land mosaic and match analytic shore distance', () => {
  const w = api.createBaseWorld((c, r) => (c + r * 3) % 5 < 3 ? 'stoneBank' : 'water');
  const water = api.createIllustratedWater('day');
  water.setWorld(w, []);
  const stats = water.getShoreStats();
  assert.ok(stats.segmentChecks < 8_000_000, `candidate pruning: ${stats.segmentChecks}`);
  assert.ok(stats.lastUpdateMs < 180, `shore CPU time ${stats.lastUpdateMs}ms`);
  const warm = [];
  for (let i = 0; i < 8; i++) {
    water.setWorld({ ...w, cells: w.cells.map((c, idx) => idx === 300 ? { ...c, terrain: i % 2 ? 'water' : 'stoneBank' } : c) }, []);
    warm.push(water.getShoreStats().lastUpdateMs);
  }
  warm.sort((a, b) => a - b);
  assert.ok(warm[3] < 25, `warm shore median must stay within an interactive frame budget: ${warm[3]}ms`);
  const tex = water.material.uniforms.uShore.value;
  const pixels = tex.image.data;
  const bounds = api.GROUND_BOUNDS;
  // Pick exact midpoint of a vertical bank edge; nearest shore must be within half a texel.
  const x = -120 + 3 * 6; const z = -129 + 10.5 * 6;
  const px = Math.floor((x - bounds.minX) / bounds.width * 384);
  const py = Math.floor((z - bounds.minZ) / bounds.depth * 384);
  assert.ok(Math.abs((pixels[(py * 384 + px) * 4] / 255 - 0.5) * 36) < 0.5);
  water.setWorld(w, []);
  const count = water.getShoreStats().updates;
  water.setWorld(w, []); assert.equal(water.getShoreStats().updates, count);
  water.dispose(); water.material.dispose();
});
