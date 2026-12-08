import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { test } from 'node:test';

await mkdir('.context/step15-tests', { recursive: true });
const bundled = await build({
  stdin: {
    contents: `export * from './src/world/grid'; export * from './src/world/storage'; export * from './src/world/blueprints'; export * from './src/world/resolver';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  external: ['three'],
});
const file = resolve('.context/step15-tests/data.mjs');
await writeFile(file, bundled.outputFiles[0].text);
const api = await import(pathToFileURL(file).href);

const WATER_UNITS = ['zigzagBridge', 'flatBridge', 'dock'];
const LAND_UNITS = ['paifang', 'bamboo', 'taihuRock', 'stoneLantern'];

test('all 7 Step 15 bridge/garden types enforce water vs land compatibility and round-trip storage', () => {
  for (const type of WATER_UNITS) {
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'water'), true, type);
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'stoneBank'), false, type);
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'islet'), false, type);
    let w = api.createBaseWorld(() => 'water');
    w = api.applyEdit(w, { kind: 'placeStructure', col: 14, row: 14, structure: { type, facing: 'S' } });
    assert.ok(api.validateWorldPayload(w), type);
    const resolved = api.resolveJiangnanTown(w);
    assert.equal(resolved.bridgeGarden.length, 1, type);
    assert.equal(resolved.bridgeGarden[0].kind, type);
    assert.equal(resolved.bridgeGarden[0].y, 0, `${type} water origin stays at y=0`);
  }

  for (const type of LAND_UNITS) {
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'stoneBank'), true, type);
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'islet'), true, type);
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'water'), false, type);
    let w = api.createBaseWorld(() => 'stoneBank');
    w = api.applyEdit(w, { kind: 'placeStructure', col: 14, row: 14, structure: { type, facing: 'S' } });
    assert.ok(api.validateWorldPayload(w), type);
    const resolved = api.resolveJiangnanTown(w);
    assert.equal(resolved.bridgeGarden.length, 1, type);
    assert.equal(resolved.bridgeGarden[0].kind, type);
    assert.equal(resolved.bridgeGarden[0].y, 1.42, `${type} interior land height`);
  }
});

test('paifang automatically paves its occupied cell with bluestone while garden items keep grass', () => {
  let w = api.createBaseWorld(() => 'stoneBank');
  w = api.applyEdit(w, { kind: 'placeStructure', col: 12, row: 12, structure: { type: 'paifang', facing: 'S' } });
  w = api.applyEdit(w, { kind: 'placeStructure', col: 15, row: 12, structure: { type: 'bamboo' } });
  w = api.applyEdit(w, { kind: 'placeStructure', col: 17, row: 12, structure: { type: 'taihuRock' } });
  w = api.applyEdit(w, { kind: 'placeStructure', col: 19, row: 12, structure: { type: 'stoneLantern' } });
  const r = api.resolveJiangnanTown(w);
  assert.equal(r.banks.find((b) => b.col === 12 && b.row === 12).surface, 'stone', 'paifang cell paved');
  assert.equal(r.banks.find((b) => b.col === 15 && b.row === 12).surface, 'grass', 'bamboo stays grass');
  assert.equal(r.banks.find((b) => b.col === 17 && b.row === 12).surface, 'grass', 'taihuRock stays grass');
  assert.equal(r.banks.find((b) => b.col === 19 && b.row === 12).surface, 'grass', 'stoneLantern stays grass');
});

test('showcase blueprint contains all 21 Jiangnan styles cleanly and validates deterministically', () => {
  const w = api.createShowcaseTown();
  assert.ok(api.validateWorldPayload(w));
  assert.deepEqual(api.createShowcaseTown(), w);

  const terrains = new Set(w.cells.map((c) => c.terrain));
  for (const t of ['water', 'stoneBank', 'islet']) {
    assert.ok(terrains.has(t), `showcase missing terrain ${t}`);
  }

  const expectedTypes = [
    'house',
    'teahouse',
    'operaStage',
    'watersideCorridor',
    'pavilion',
    'pagoda',
    'courtyardWall',
    'archBridge',
    'zigzagBridge',
    'flatBridge',
    'paifang',
    'dock',
    'willow',
    'peach',
    'lotus',
    'bamboo',
    'taihuRock',
    'stoneLantern',
  ];
  for (const type of expectedTypes) {
    assert.ok(w.cells.some((c) => c.structure.type === type), `showcase missing type ${type}`);
  }
  for (const hv of ['cottage1F', 'balcony2F', 'shopResidence']) {
    assert.ok(w.cells.some((c) => c.structure.houseVariant === hv), `showcase missing houseVariant ${hv}`);
  }
  for (const pv of ['square', 'hexagon']) {
    assert.ok(w.cells.some((c) => c.structure.pavilionVariant === pv), `showcase missing pavilionVariant ${pv}`);
  }

  // Verify default town preserves golden core bridge & pagoda
  const def = api.resolveJiangnanTown(api.createDefaultTown());
  assert.ok(def.houses.length >= 16);
  assert.equal(def.bridges.length, 1);
  assert.equal(def.pagodas.length, 1);
});
