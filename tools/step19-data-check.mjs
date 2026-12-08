import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  root: process.cwd(),
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const { createDefaultTown, createShowcaseTown } = await server.ssrLoadModule('/src/world/blueprints.ts');
  const { getCell, getStructureFootprint, gridToWorld } = await server.ssrLoadModule('/src/world/grid.ts');
  const { resolveJiangnanTown } = await server.ssrLoadModule('/src/world/resolver.ts');
  const { INK_PALETTE } = await server.ssrLoadModule('/src/style/palette.ts');

  // 1. Mineral pigment constants exist (Step 19 Item 4)
  for (const key of ['mineralAzurite', 'mineralMalachite', 'mineralOchre', 'mineralCinnabar']) {
    assert.match(INK_PALETTE[key], /^#[0-9a-f]{6}$/i, `${key} must be a valid hex color`);
  }

  // 2. De-parking-lot narrow paving strips & gravel paths (Step 19 R4)
  const defaultWorld = createDefaultTown();
  const r1 = resolveJiangnanTown(defaultWorld);
  const r2 = resolveJiangnanTown(defaultWorld);

  let stoneStripCount = 0;
  let gravelStripCount = 0;
  for (const bank of r1.banks) {
    for (const strip of bank.pavingStrips) {
      assert.ok(
        !(strip.width >= 5.5 && strip.depth >= 5.5),
        `bank (${bank.col},${bank.row}) must not have a full-cell 6x6 parking-lot stone slab`,
      );
      if (strip.kind === 'stone') stoneStripCount += 1;
      if (strip.kind === 'gravel') gravelStripCount += 1;
    }
  }
  assert.ok(stoneStripCount > 40, `expected narrow bluestone strips across default town, got ${stoneStripCount}`);
  assert.ok(gravelStripCount > 5, `expected crushed-gravel footpaths in default town, got ${gravelStripCount}`);

  // 3. Deterministic sparse life props & strict avoidance (Step 19 R4)
  assert.equal(r1.props.length, r2.props.length, 'prop scattering must be deterministic');
  assert.deepEqual(r1.props, r2.props, 'prop positions & kinds must be identical across runs');
  assert.ok(r1.props.length >= 12, `expected sparse life props in default town, got ${r1.props.length}`);

  const propKinds = new Set(r1.props.map((p) => p.kind));
  for (const kind of ['waterVat', 'bambooFence', 'dryingPole', 'stoneBench']) {
    assert.ok(propKinds.has(kind), `default town must include prop kind ${kind}`);
  }

  // Verify zero props overlap occupied building footprints, stairs, or water cells
  const occupied = new Set();
  for (const cell of defaultWorld.cells) {
    if (cell.structure.type !== 'none') {
      for (const p of getStructureFootprint(cell.col, cell.row, cell.structure)) {
        occupied.add(`${p.col},${p.row}`);
      }
    }
  }
  const stairSet = new Set(r1.stairs.map((s) => `${s.col},${s.row}`));

  for (const prop of r1.props) {
    const k = `${prop.col},${prop.row}`;
    const cell = getCell(defaultWorld, prop.col, prop.row);
    assert.equal(cell?.terrain, 'stoneBank', `prop at (${k}) must be on stoneBank`);
    assert.equal(occupied.has(k), false, `prop at (${k}) must not overlap a building footprint`);
    assert.equal(stairSet.has(k), false, `prop at (${k}) must not block waterside stairs`);
    const center = gridToWorld(defaultWorld, prop.col, prop.row);
    assert.ok(
      Math.abs(prop.x - center.x) <= 2.3 && Math.abs(prop.z - center.z) <= 2.3,
      `prop at (${k}) must stay comfortably inside its cell`,
    );
  }

  // 4. Showcase town also resolves cleanly with narrow paving & props
  const showcaseResolved = resolveJiangnanTown(createShowcaseTown());
  assert.ok(showcaseResolved.props.length > 0, 'showcase town should also scatter props cleanly');

  console.log(
    `step19-data-check: ALL PASS (stoneStrips=${stoneStripCount}, gravelStrips=${gravelStripCount}, props=${r1.props.length}, kinds=${[...propKinds].join(',')})`,
  );
} finally {
  await server.close();
}
