import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { test } from 'node:test';

await mkdir('.context/step14-tests', { recursive: true });
const bundled = await build({ stdin: { contents: `export * from './src/world/grid'; export * from './src/world/storage'; export * from './src/world/blueprints'; export * from './src/world/resolver';`, resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'esm', write: false, external: ['three'] });
const file = resolve('.context/step14-tests/data.mjs');
await writeFile(file, bundled.outputFiles[0].text);
const api = await import(pathToFileURL(file).href);
const variants = ['cottage1F', 'balcony2F', 'shopResidence'];
const units = ['teahouse', 'operaStage', 'watersideCorridor', 'pavilion'];

test('all Step 14 units validate on land, reject water, and pave only their front garden path', () => {
  for (const type of units) {
    let w = api.createBaseWorld(() => 'stoneBank');
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'stoneBank'), true, type);
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'islet'), true, type);
    assert.equal(api.isStructureCompatibleWithTerrain(type, 'water'), false, type);
    w = api.applyEdit(w, { kind: 'placeStructure', col: 12, row: 12, structure: { type, facing: 'S', ...(type === 'pavilion' ? { pavilionVariant: 'hexagon' } : {}) } });
    assert.ok(api.validateWorldPayload(w), type);
    const r = api.resolveJiangnanTown(w);
    assert.equal(r.buildings.length, 1, type);
    assert.equal(r.banks.find(b => b.col === 12 && b.row === 13).surface, 'stone', type);
    assert.equal(r.banks.find(b => b.col === 12 && b.row === 11).surface, 'grass', type);
  }
});

test('each new house variant survives storage, merges by facing and variant, and keeps distinctive specs', () => {
  for (const houseVariant of variants) {
    let w = api.createBaseWorld(() => 'stoneBank');
    for (const col of [10, 11, 12]) w = api.applyEdit(w, { kind: 'placeStructure', col, row: 12, structure: { type: 'house', facing: 'S', houseVariant } });
    w = api.applyEdit(w, { kind: 'placeStructure', col: 13, row: 12, structure: { type: 'house', facing: 'S', houseVariant: 'front2F' } });
    assert.ok(api.validateWorldPayload(w), houseVariant);
    const r = api.resolveJiangnanTown(w);
    assert.equal(r.houses.length, 2);
    assert.equal(r.houses[0].mergedCount, 3);
    assert.equal(r.houses[0].spec.variant, houseVariant);
    assert.equal(r.houses[0].spec.stories, houseVariant === 'cottage1F' ? 1 : 2);
    assert.equal(r.houses[0].spec.span, 3 * api.CELL_SIZE - 0.55);
    assert.equal(r.houses[0].spec.horseHead, true);
    assert.deepEqual(r.houses[0].cells[0], { col: 10, row: 12 });
    assert.deepEqual(api.resolveJiangnanTown(api.validateWorldPayload(w)).houses, r.houses);
  }
});

test('all old house variants and every old field survive v1 migration and v2 round-trip unchanged', async () => {
  const raw = JSON.parse(await readFile('tools/fixtures/v1-default.json', 'utf8'));
  const migrated = api.validateWorldPayload(raw);
  assert.ok(migrated);
  const found = new Set();
  for (const old of raw.cells) {
    const moved = migrated.cells[(old.row + 11) * 40 + old.col + 11];
    assert.deepEqual(moved.structure, old.structure);
    if (old.structure.houseVariant) found.add(old.structure.houseVariant);
  }
  assert.deepEqual([...found].sort(), ['back2F', 'front2F', 'teahouse1F']);
  assert.deepEqual(api.validateWorldPayload(migrated), migrated);
  assert.equal(api.resolveJiangnanTown(migrated).houses.length, 16);
  assert.ok(api.resolveJiangnanTown(api.createDefaultTown()).houses.length >= 16);
});

test('invalid new variants fail closed and square/hexagonal pavilion variants round-trip', () => {
  for (const pavilionVariant of ['square', 'hexagon', 'octagon']) {
    const w = api.createBaseWorld(() => 'stoneBank');
    const raw = JSON.parse(JSON.stringify(w));
    raw.cells[0].structure = { type: 'pavilion', facing: 'S', pavilionVariant };
    const clean = api.validateWorldPayload(raw);
    assert.equal(!!clean, pavilionVariant !== 'octagon');
    if (clean) assert.equal(clean.cells[0].structure.pavilionVariant, pavilionVariant);
  }
});

test('showcase is a deterministic legal blueprint with all variants, waterfront units, and garden pavilions', () => {
  assert.equal(typeof api.createShowcaseTown, 'function');
  const w = api.createShowcaseTown();
  assert.ok(api.validateWorldPayload(w));
  assert.deepEqual(api.createShowcaseTown(), w);
  for (const v of variants) assert.ok(w.cells.some(c => c.structure.houseVariant === v), v);
  for (const type of units) assert.ok(w.cells.some(c => c.structure.type === type), type);
  for (const pavilionVariant of ['square', 'hexagon']) assert.ok(w.cells.some(c => c.structure.pavilionVariant === pavilionVariant));
  for (const cell of w.cells.filter(c => ['teahouse', 'operaStage', 'watersideCorridor'].includes(c.structure.type))) {
    assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => api.getCell(w, cell.col + dc, cell.row + dr)?.terrain === 'water'));
  }
});

test('omitted new-building facing matches south facade paving and actual waterfront/interior support height', () => {
  for (const type of units) {
    let w = api.createBaseWorld(() => 'stoneBank');
    w = api.applyEdit(w, { kind: 'placeStructure', col: 12, row: 12, structure: { type } });
    let r = api.resolveJiangnanTown(w);
    assert.equal(r.buildings[0].rotY, 0);
    assert.equal(r.banks.find(b => b.col === 12 && b.row === 13).surface, 'stone', type);
    assert.equal(r.banks.find(b => b.col === 12 && b.row === 11).surface, 'grass', type);
    assert.equal(r.buildings[0].y, 1.42);
    w = api.applyEdit(w, { kind: 'setTerrain', col: 12, row: 13, terrain: 'water' });
    r = api.resolveJiangnanTown(w); assert.equal(r.buildings[0].y, 1.35, type);
  }
});

test('two-cell teahouse reserves its solid footprint on placement and load without changing legacy house handling', () => {
  let w = api.createBaseWorld(() => 'stoneBank');
  w = api.applyEdit(w, { kind: 'placeStructure', col: 12, row: 12, structure: { type: 'teahouse', facing: 'S' } });
  assert.equal(api.canApply(w, { kind: 'placeStructure', col: 13, row: 12, structure: { type: 'operaStage', facing: 'S' } }).ok, false);
  assert.equal(api.canApply(w, { kind: 'setTerrain', col: 13, row: 12, terrain: 'water' }).ok, false);
  assert.equal(api.canApply(w, { kind: 'placeStructure', col: 39, row: 22, structure: { type: 'teahouse', facing: 'S' } }).ok, false);
  const raw = JSON.parse(JSON.stringify(w)); raw.cells[12 * 40 + 13].structure = { type: 'teahouse', facing: 'S' };
  assert.equal(api.validateWorldPayload(raw), null, 'overlapping persisted footprints must fail closed');
});

test('new units on a long islet retain a local bed-rooted foundation at the chosen cell', () => {
  let w = api.createBaseWorld((c, r) => r === 12 && c >= 10 && c <= 15 ? 'islet' : 'water');
  w = api.applyEdit(w, { kind: 'placeStructure', col: 10, row: 12, structure: { type: 'pagoda' } });
  w = api.applyEdit(w, { kind: 'placeStructure', col: 15, row: 12, structure: { type: 'pavilion' } });
  const r = api.resolveJiangnanTown(w), pavilion = r.buildings[0];
  assert.equal(pavilion.x, api.gridToWorld(w, 15, 12).x);
  assert.equal(pavilion.isletFoundation, true);
  assert.ok(api.validateWorldPayload(w));
});
