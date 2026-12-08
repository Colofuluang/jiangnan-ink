import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { test } from 'node:test';

await mkdir('.context/step18-tests', { recursive: true });
const bundled = await build({
  stdin: {
    contents: `
      export * from './src/world/grid';
      export * from './src/world/storage';
      export * from './src/world/blueprints';
      export * from './src/world/resolver';
      export * from './src/world/generator';
      export * from './src/scene/cameraFraming';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  external: ['three'],
});
const file = resolve('.context/step18-tests/data.mjs');
await writeFile(file, bundled.outputFiles[0].text);
const api = await import(pathToFileURL(file).href);

const WORLD_SPAN = api.GRID_SIZE * api.CELL_SIZE;

test('computeOrthoFraming falls back to full 32x32 platform on empty town and frames built towns to ~60%-75% of short side in landscape & 390x844 portrait', () => {
  const empty = api.createEmptyTown();
  const emptyBounds = api.computeBuiltContentBounds(empty);
  assert.equal(emptyBounds.isEmpty, true, 'empty town must be flagged isEmpty');
  const emptyDesk = api.computeOrthoFraming(emptyBounds, {
    aspect: 1440 / 900,
    worldSpan: WORLD_SPAN,
  });
  assert.equal(emptyDesk.isFallbackFullPlatform, true);
  assert.equal(emptyDesk.zoom, 1);

  const worlds = [
    ['default', api.createDefaultTown()],
    ['crossCanal', api.generateJiangnanTown('crossCanal', 's18').world],
    ['ringLakePagoda', api.generateJiangnanTown('ringLakePagoda', 's18').world],
    ['windingTeaGarden', api.generateJiangnanTown('windingTeaGarden', 's18').world],
  ];

  for (const [name, world] of worlds) {
    const bounds = api.computeBuiltContentBounds(world);
    assert.equal(bounds.isEmpty, false, `${name} must not be empty`);

    // Verify pagoda cell is inside bounds
    const pagodaCell = world.cells.find((c) => c.structure.type === 'pagoda');
    assert.ok(pagodaCell, `${name} must have a pagoda`);
    const pPos = api.gridToWorld(world, pagodaCell.col, pagodaCell.row);
    assert.ok(
      pPos.x >= bounds.minX && pPos.x <= bounds.maxX && pPos.z >= bounds.minZ && pPos.z <= bounds.maxZ,
      `${name} bounds must include distant pagoda`,
    );

    for (const [label, aspect] of [
      ['desktop-1440x900', 1440 / 900],
      ['mobile-390x844', 390 / 844],
    ]) {
      const framing = api.computeOrthoFraming(bounds, {
        aspect,
        worldSpan: WORLD_SPAN,
        mode: 'overview',
      });
      assert.equal(framing.isFallbackFullPlatform, false);
      assert.ok(framing.zoom > 1.0, `${name} (${label}) zoom must exceed 1.0, got ${framing.zoom}`);
      assert.ok(
        framing.shortSideOccupancy >= 0.58 && framing.shortSideOccupancy <= 0.78,
        `${name} (${label}) short-side occupancy must be ~60%-75%, got ${(framing.shortSideOccupancy * 100).toFixed(1)}%`,
      );
    }
  }
});

test('densified default town and all 3 generated layouts have high built density, multi-segment zigzag bridges, valid footprints, and navigable boat routes', () => {
  const cases = [
    ['default', api.createDefaultTown()],
    ['crossCanal', api.generateJiangnanTown('crossCanal', 'step18-a').world],
    ['ringLakePagoda', api.generateJiangnanTown('ringLakePagoda', 'step18-b').world],
    ['windingTeaGarden', api.generateJiangnanTown('windingTeaGarden', 'step18-c').world],
  ];

  for (const [name, world] of cases) {
    assert.ok(api.validateWorldPayload(world), `${name} must pass schema validation`);
    let landCells = 0;
    let builtLandCells = 0;
    for (const cell of world.cells) {
      if (cell.terrain === 'stoneBank') {
        landCells += 1;
        if (cell.structure.type !== 'none') builtLandCells += 1;
      }
    }
    const builtRatio = builtLandCells / Math.max(1, landCells);
    assert.ok(
      builtRatio >= 0.45,
      `${name} built land density should be >= 45%, got ${(builtRatio * 100).toFixed(1)}% (${builtLandCells}/${landCells})`,
    );

    const resolved = api.resolveJiangnanTown(world);
    assert.ok(
      resolved.waterRoutes.awningRoutes.length >= 1,
      `${name} must keep navigable awning boat routes`,
    );
    assert.ok(
      resolved.waterRoutes.paintedBoatRoute !== null,
      `${name} must keep navigable painted boat route`,
    );

    const multiZigzags = resolved.bridgeGarden.filter(
      (item) => item.kind === 'zigzagBridge' && (item.spanCells ?? 1) >= 2,
    );
    assert.ok(
      multiZigzags.length >= 1,
      `${name} must include at least 1 multi-segment (>=2 cells) zigzag bridge`,
    );
    for (const z of multiZigzags) {
      assert.ok(
        (z.bendCount ?? 0) >= 3,
        `${name} multi-segment zigzag bridge must have >= 3 bends, got ${z.bendCount}`,
      );
    }
  }
});

test('multi-segment zigzag bridge merges contiguous EW/NS runs, preserves single-cell bridges, and splits L/T junctions deterministically with zero overlap', () => {
  // 1. 3-cell EW run between two banks
  let ewWorld = api.createBaseWorld((col, row) => {
    if (row === 16 && (col === 12 || col === 16)) return 'stoneBank';
    return 'water';
  });
  for (const col of [13, 14, 15]) {
    ewWorld = api.applyEdit(ewWorld, {
      kind: 'placeStructure',
      col,
      row: 16,
      structure: { type: 'zigzagBridge', facing: 'E' },
    });
  }
  const ewResolved = api.resolveJiangnanTown(ewWorld);
  const ewZigs = ewResolved.bridgeGarden.filter((i) => i.kind === 'zigzagBridge');
  assert.equal(ewZigs.length, 1, '3 contiguous EW cells must merge into 1 zigzag item');
  assert.equal(ewZigs[0].spanCells, 3);
  assert.equal(ewZigs[0].bendCount, 5);
  assert.equal(ewZigs[0].rotY, 0);
  assert.equal(ewZigs[0].abutNegX, true);
  assert.equal(ewZigs[0].abutPosX, true);

  // 2. 2-cell NS run between two banks
  let nsWorld = api.createBaseWorld((col, row) => {
    if (col === 15 && (row === 12 || row === 15)) return 'stoneBank';
    return 'water';
  });
  for (const row of [13, 14]) {
    nsWorld = api.applyEdit(nsWorld, {
      kind: 'placeStructure',
      col: 15,
      row,
      structure: { type: 'zigzagBridge', facing: 'S' },
    });
  }
  const nsResolved = api.resolveJiangnanTown(nsWorld);
  const nsZigs = nsResolved.bridgeGarden.filter((i) => i.kind === 'zigzagBridge');
  assert.equal(nsZigs.length, 1, '2 contiguous NS cells must merge into 1 zigzag item');
  assert.equal(nsZigs[0].spanCells, 2);
  assert.equal(nsZigs[0].bendCount, 3);
  assert.ok(Math.abs(nsZigs[0].rotY - Math.PI / 2) < 1e-6);
  assert.equal(nsZigs[0].abutNegX, true);
  assert.equal(nsZigs[0].abutPosX, true);

  // 3. Single-cell zigzag bridge stays unchanged (spanCells undefined)
  let singleWorld = api.createBaseWorld((col, row) => {
    if (row === 16 && (col === 14 || col === 16)) return 'stoneBank';
    return 'water';
  });
  singleWorld = api.applyEdit(singleWorld, {
    kind: 'placeStructure',
    col: 15,
    row: 16,
    structure: { type: 'zigzagBridge', facing: 'S' },
  });
  const singleResolved = api.resolveJiangnanTown(singleWorld);
  const singleZigs = singleResolved.bridgeGarden.filter((i) => i.kind === 'zigzagBridge');
  assert.equal(singleZigs.length, 1);
  assert.equal(singleZigs[0].spanCells, undefined);

  // 4. T-junction splits deterministically with zero duplicate/dropped cells
  let tWorld = api.createBaseWorld((col, row) => {
    if ((row === 16 && (col === 12 || col === 16)) || (col === 14 && row === 19)) {
      return 'stoneBank';
    }
    return 'water';
  });
  const tCoords = [
    [13, 16],
    [14, 16],
    [15, 16],
    [14, 17],
    [14, 18],
  ];
  for (const [col, row] of tCoords) {
    tWorld = api.applyEdit(tWorld, {
      kind: 'placeStructure',
      col,
      row,
      structure: { type: 'zigzagBridge', facing: 'E' },
    });
  }
  const tResolved = api.resolveJiangnanTown(tWorld);
  const tZigs = tResolved.bridgeGarden.filter((i) => i.kind === 'zigzagBridge');
  assert.equal(tZigs.length, 2, 'T-junction must split cleanly into 1 EW run + 1 NS run');
  const seen = new Set();
  for (const item of tZigs) {
    const cells = item.cells ?? [{ col: item.col, row: item.row }];
    for (const c of cells) {
      const key = `${c.col},${c.row}`;
      assert.ok(!seen.has(key), `duplicate zigzag bridge cell ${key}`);
      seen.add(key);
    }
  }
  assert.equal(seen.size, tCoords.length, 'every T-junction zigzag cell must be accounted for exactly once');
});
