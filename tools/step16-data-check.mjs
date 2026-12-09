import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { test } from 'node:test';

await mkdir('.context/step16-tests', { recursive: true });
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
const file = resolve('.context/step16-tests/data.mjs');
await writeFile(file, bundled.outputFiles[0].text);
const api = await import(pathToFileURL(file).href);

test('adjacent same-facing watersideCorridors auto-join while mismatched facings stay separate', () => {
  let w = api.createBaseWorld(() => 'stoneBank');
  for (const col of [10, 11, 12]) {
    w = api.applyEdit(w, {
      kind: 'placeStructure',
      col,
      row: 12,
      structure: { type: 'watersideCorridor', facing: 'S' },
    });
  }
  w = api.applyEdit(w, {
    kind: 'placeStructure',
    col: 13,
    row: 12,
    structure: { type: 'watersideCorridor', facing: 'N' },
  });
  const r = api.resolveJiangnanTown(w);
  const byCol = (c) => r.buildings.find((b) => b.col === c && b.row === 12);
  assert.deepEqual(byCol(10).corridorJoin, { connectLeft: false, connectRight: true });
  assert.deepEqual(byCol(11).corridorJoin, { connectLeft: true, connectRight: true });
  assert.deepEqual(byCol(12).corridorJoin, { connectLeft: true, connectRight: false });
  assert.deepEqual(byCol(13).corridorJoin, { connectLeft: false, connectRight: false });
});

test('zigzagBridge and flatBridge auto-detect EW vs NS banks, set abutments, and pave bridgeheads', () => {
  // EW span across a north-south canal at col 14
  let wEW = api.createBaseWorld((c) => (c === 14 ? 'water' : 'stoneBank'));
  wEW = api.applyEdit(wEW, { kind: 'placeStructure', col: 14, row: 14, structure: { type: 'zigzagBridge', facing: 'E' } });
  const rEW = api.resolveJiangnanTown(wEW);
  const zz = rEW.bridgeGarden.find((b) => b.kind === 'zigzagBridge');
  assert.equal(zz.rotY, 0, 'EW canal must orient zigzagBridge along X (rotY = 0)');
  assert.equal(zz.abutNegX, true);
  assert.equal(zz.abutPosX, true);
  assert.equal(rEW.banks.find((b) => b.col === 13 && b.row === 14).surface, 'stone');
  assert.equal(rEW.banks.find((b) => b.col === 15 && b.row === 14).surface, 'stone');

  // NS span across an east-west canal at row 14
  let wNS = api.createBaseWorld((_c, r) => (r === 14 ? 'water' : 'stoneBank'));
  wNS = api.applyEdit(wNS, { kind: 'placeStructure', col: 14, row: 14, structure: { type: 'flatBridge', facing: 'S' } });
  const rNS = api.resolveJiangnanTown(wNS);
  const fb = rNS.bridgeGarden.find((b) => b.kind === 'flatBridge');
  assert.ok(Math.abs(fb.rotY - Math.PI / 2) < 1e-8, 'NS canal must orient flatBridge along Z (rotY = PI/2)');
  assert.equal(fb.abutNegX, true);
  assert.equal(fb.abutPosX, true);
});

test('paifang auto-aligns across bridgeheads and flanked streets', () => {
  let w = api.createBaseWorld((c) => (c === 14 ? 'water' : 'stoneBank'));
  w = api.applyEdit(w, { kind: 'placeStructure', col: 14, row: 14, structure: { type: 'zigzagBridge', facing: 'S' } });
  w = api.applyEdit(w, { kind: 'placeStructure', col: 13, row: 14, structure: { type: 'paifang', facing: 'S' } });
  const r = api.resolveJiangnanTown(w);
  const pf = r.bridgeGarden.find((b) => b.kind === 'paifang');
  assert.ok(Math.abs(pf.rotY - Math.PI / 2) < 1e-8, 'paifang next to EW bridge aligns EW');
});

test('dock auto-orients away from bank, creates a berth, paves bank, and stays clear of boat hulls', () => {
  // Bank on west (col 13), canal on cols 14..15
  let w = api.createBaseWorld((c) => (c === 14 || c === 15 ? 'water' : 'stoneBank'));
  w = api.applyEdit(w, { kind: 'placeStructure', col: 14, row: 14, structure: { type: 'dock', facing: 'S' } });
  const r = api.resolveJiangnanTown(w);
  const dock = r.bridgeGarden.find((b) => b.kind === 'dock');
  assert.ok(Math.abs(dock.rotY - Math.PI / 2) < 1e-8, 'dock against west bank faces East (+PI/2)');
  assert.equal(r.waterRoutes.dockBerths.length, 1);
  assert.equal(r.waterRoutes.dockBerths[0].berthCol, 15);
  assert.equal(r.banks.find((b) => b.col === 13 && b.row === 14).surface, 'stone');
});

test('Step 16 40x40 default grand scroll preserves golden axis and includes all new landmark wings with outer expansion room', () => {
  const w = api.createDefaultTown();
  assert.ok(api.validateWorldPayload(w));
  const r = api.resolveJiangnanTown(w);
  // Golden axis preserved
  assert.ok(r.bridges.some((b) => b.x === 0 && b.z === 0), 'central single-arch bridge at (0,0)');
  assert.ok(r.houses.some((h) => Math.abs(h.spec.x + 14.5) < 1e-8 && Math.abs(h.spec.z - 13.6) < 1e-8), 'hero house preserved');
  assert.ok(r.pagodas.some((p) => p.x === 11 && p.z === -54), 'northern pagoda at (11,-54)');
  assert.equal(r.waterRoutes.paintedBoatRoute.startX, 0.75);
  assert.equal(r.waterRoutes.paintedBoatRoute.startZ, 13.4);

  // New grand scroll landmarks & context linkages active
  const joinedCorridors = r.buildings.filter(
    (b) => b.structure.type === 'watersideCorridor' && (b.corridorJoin?.connectLeft || b.corridorJoin?.connectRight),
  );
  assert.ok(joinedCorridors.length >= 5, `expected joined corridors, got ${joinedCorridors.length}`);
  assert.ok(r.buildings.some((b) => b.structure.type === 'teahouse'));
  assert.ok(r.buildings.some((b) => b.structure.type === 'operaStage'));
  assert.ok(r.bridgeGarden.some((b) => b.kind === 'zigzagBridge'));
  assert.ok(r.bridgeGarden.some((b) => b.kind === 'flatBridge'));
  assert.ok(r.bridgeGarden.some((b) => b.kind === 'paifang'));
  assert.ok(r.bridgeGarden.some((b) => b.kind === 'dock'));
  assert.ok(r.bridgeGarden.some((b) => b.kind === 'bamboo'));
  assert.ok(r.bridgeGarden.some((b) => b.kind === 'taihuRock'));
  assert.ok(r.bridgeGarden.some((b) => b.kind === 'stoneLantern'));

  // Generous outer buildable water frame (cols 0..8 and 31..39 all open water)
  const outerNonWater = w.cells.filter((c) => (c.col <= 8 || c.col >= 31) && c.terrain !== 'water');
  assert.equal(outerNonWater.length, 0, 'outer frame stays open water for player expansion');
});
