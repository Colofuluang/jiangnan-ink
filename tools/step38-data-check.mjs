import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const rootDir = process.cwd();

// 1. Static source boundary & security audits
const interventionSrc = fs.readFileSync(
  path.join(rootDir, 'src/autonomy/intervention.ts'),
  'utf8',
);
assert.equal(
  /\b(window|document|HTMLElement)\b/.test(interventionSrc),
  false,
  'intervention.ts must have zero DOM references',
);
assert.equal(
  /from\s+['"]three['"]/.test(interventionSrc),
  false,
  'intervention.ts must have zero Three.js imports',
);
assert.equal(
  /from\s+['"]\.\.\/scenery/.test(interventionSrc),
  false,
  'intervention.ts must not import scenery cheat rules',
);

const interactionSrc = fs.readFileSync(
  path.join(rootDir, 'src/life/autonomyInteraction.ts'),
  'utf8',
);
assert.equal(
  interactionSrc.includes('inkOutlineExclude = true'),
  true,
  'autonomyInteraction.ts must explicitly exempt all visuals from screen-space outline',
);
assert.equal(
  /from\s+['"][^'"]*townBuilder/.test(interactionSrc),
  false,
  'autonomyInteraction.ts must not import townBuilder (0 heightmap bakes)',
);

const focusBarSrc = fs.readFileSync(path.join(rootDir, 'src/ui/focusBar.ts'), 'utf8');
assert.equal(
  /innerHTML|outerHTML|insertAdjacentHTML/.test(focusBarSrc),
  false,
  'focusBar.ts must strictly use textContent',
);

const chronicleUiSrc = fs.readFileSync(
  path.join(rootDir, 'src/ui/autonomyChronicle.ts'),
  'utf8',
);
assert.equal(
  /innerHTML|outerHTML|insertAdjacentHTML/.test(chronicleUiSrc),
  false,
  'autonomyChronicle.ts must strictly use textContent',
);

const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main.ts'), 'utf8');
assert.equal(
  /^import\s+(?!type\b).*['"]\.\/life\/autonomyInteraction['"]/m.test(mainSrc),
  false,
  'main.ts must not statically import ./life/autonomyInteraction',
);
assert.equal(
  /^import\s+(?!type\b).*['"]\.\/autonomy\/intervention['"]/m.test(mainSrc),
  false,
  'main.ts must not statically import ./autonomy/intervention',
);

const server = await createServer({
  root: rootDir,
  logLevel: 'silent',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const {
    advanceDropFocusOnDecision,
    advanceGroundLureOnDecision,
    buildAutonomyFocusSummary,
    computeInterventionScoreBonus,
    createArtisanDropFocus,
    createAutonomyState,
    createGroundLure,
    getAutonomyFocusStageLabel,
    isElegantInspirationStructure,
    resolveArtisanDropCell,
    resolveLurePlacementCell,
    runAutonomySteps,
    stepAutonomy,
    tickDropFocus,
    tickGroundLure,
  } = await server.ssrLoadModule('/src/autonomy/index.ts');
  const { canApply, getCell } = await server.ssrLoadModule('/src/world/grid.ts');

  // 2. Artisan drop resolution (valid land, water snap-to-shore, out-of-bounds snap-to-shore)
  const base = createAutonomyState({
    seed: 38001,
    waterway: 'windingCanal',
    personalityPreset: 'balanced',
  });
  let bankCell = null;
  let waterCell = null;
  for (let r = 4; r < 36; r += 1) {
    for (let c = 4; c < 36; c += 1) {
      const cell = getCell(base.world, c, r);
      if (!bankCell && cell && cell.terrain === 'stoneBank') bankCell = { col: c, row: r };
      if (!waterCell && cell && cell.terrain === 'water') waterCell = { col: c, row: r };
    }
  }
  assert.ok(bankCell && waterCell, 'windingCanal must have both stoneBank and water cells');

  const directDrop = resolveArtisanDropCell(base.world, bankCell.col, bankCell.row);
  assert.equal(directDrop.col, bankCell.col);
  assert.equal(directDrop.row, bankCell.row);
  assert.equal(directDrop.snappedToShore, false);
  assert.equal(directDrop.terrain, 'stoneBank');

  const waterDrop = resolveArtisanDropCell(base.world, waterCell.col, waterCell.row);
  assert.equal(waterDrop.snappedToShore, true);
  assert.notEqual(waterDrop.terrain, 'water', 'water drop must gracefully snap to shore');

  const oobDrop = resolveArtisanDropCell(base.world, -12, 99);
  assert.equal(oobDrop.snappedToShore, true);
  assert.notEqual(oobDrop.terrain, 'water', 'out-of-bounds drop must gracefully snap to shore');
  assert.ok(oobDrop.col >= 1 && oobDrop.col <= 38 && oobDrop.row >= 1 && oobDrop.row <= 38);

  // 3. Lure placement resolution & score modulation
  const bridgeOnWater = resolveLurePlacementCell(base.world, waterCell.col, waterCell.row, 'bridge');
  assert.equal(bridgeOnWater.terrain, 'water', 'bridge lure may sit on water');

  const gardenOnWater = resolveLurePlacementCell(base.world, waterCell.col, waterCell.row, 'garden');
  assert.notEqual(gardenOnWater.terrain, 'water', 'garden lure on water snaps to shore');

  const lure = createGroundLure('garden', bankCell.col, bankCell.row, 0);
  const nearGardenBonus = computeInterventionScoreBonus(
    { col: bankCell.col, row: bankCell.row, structureType: 'pavilion', kind: 'build' },
    { lure },
  );
  const farGardenBonus = computeInterventionScoreBonus(
    { col: Math.min(38, bankCell.col + 12), row: bankCell.row, structureType: 'pavilion', kind: 'build' },
    { lure },
  );
  const mismatchBonus = computeInterventionScoreBonus(
    { col: bankCell.col, row: bankCell.row, structureType: 'dock', kind: 'build' },
    { lure },
  );
  assert.ok(nearGardenBonus > 1.5, 'garden lure must boost nearby garden structures');
  assert.equal(farGardenBonus, 0, 'garden lure must have 0 bonus outside radius');
  assert.equal(mismatchBonus, 0, 'garden lure must not boost unrelated structures');

  // 4. Lure lifecycle: adoption, max-step expiry, timeout expiry
  const adoptedRes = advanceGroundLureOnDecision(lure, {
    step: 1,
    artisan: 'gardener',
    kind: 'build',
    col: bankCell.col + 1,
    row: bankCell.row,
    structure: { type: 'bamboo' },
    previousType: 'none',
    score: 3.1,
    reason: 'test',
  });
  assert.equal(adoptedRes.adopted, true);
  assert.equal(adoptedRes.next, null, 'lure must dissolve when adopted');

  let curLure = lure;
  let expiredFlag = false;
  for (let i = 0; i < lure.remainingSteps; i += 1) {
    const res = advanceGroundLureOnDecision(curLure, {
      step: i + 1,
      artisan: 'carpenter',
      kind: 'build',
      col: 38,
      row: 38,
      structure: { type: 'house', facing: 'S', houseVariant: 'cottage1F' },
      previousType: 'none',
      score: 1.5,
      reason: 'far',
    });
    curLure = res.next;
    expiredFlag = res.expired;
  }
  assert.equal(curLure, null);
  assert.equal(expiredFlag, true, 'lure must expire after maxSteps');

  assert.equal(tickGroundLure(lure, lure.remainingSec + 1), null, 'lure must expire on timeout');

  // Drop focus lifecycle
  const dropFocus = createArtisanDropFocus('stonemason', bankCell.col, bankCell.row);
  assert.ok(
    computeInterventionScoreBonus(
      { col: bankCell.col, row: bankCell.row, structureType: 'stoneLantern', kind: 'build' },
      { dropFocus },
    ) > 2.5,
    'dropFocus must boost matching artisan near drop cell',
  );
  assert.equal(
    advanceDropFocusOnDecision(dropFocus, {
      step: 1,
      artisan: 'stonemason',
      kind: 'build',
      col: bankCell.col,
      row: bankCell.row,
      structure: { type: 'stoneLantern' },
      previousType: 'none',
      score: 4,
      reason: 'test',
    }),
    null,
    'dropFocus dissolves once dropped artisan builds nearby',
  );
  assert.equal(tickDropFocus(dropFocus, dropFocus.remainingSec + 1), null);

  // 5. Focus inspiration boosts refined/elegant Jiangnan architecture across seeds while staying 100% canApply legal
  let baseElegant = 0;
  let inspiredElegant = 0;
  for (const seed of [38101, 38102, 38103]) {
    const s0 = runAutonomySteps(
      createAutonomyState({ seed, waterway: 'windingCanal', personalityPreset: 'balanced' }),
      25,
    ).finalState;
    const normalRun = runAutonomySteps(s0, 35);
    const inspiredRun = runAutonomySteps(s0, 35, { inspirationActive: true });
    for (const d of normalRun.decisions) {
      if (isElegantInspirationStructure(d.structure.type)) baseElegant += 1;
    }
    for (const d of inspiredRun.decisions) {
      if (isElegantInspirationStructure(d.structure.type)) inspiredElegant += 1;
    }
    // Verify single-step determinism without context
    const a = stepAutonomy(s0);
    const b = stepAutonomy(s0, null);
    assert.deepEqual(a.decision, b.decision, 'no-context stepAutonomy must remain deterministic');
    if (a.decision && a.decision.kind === 'build') {
      assert.equal(
        canApply(s0.world, {
          kind: 'placeStructure',
          col: a.decision.col,
          row: a.decision.row,
          structure: a.decision.structure,
        }).ok,
        true,
      );
    }
  }
  assert.ok(
    inspiredElegant > baseElegant,
    `inspired elegant structures (${inspiredElegant}) should exceed baseline (${baseElegant})`,
  );

  // 6. Focus completion summary & stage labels
  assert.ok(getAutonomyFocusStageLabel(0.1).includes('灵感'));
  assert.ok(getAutonomyFocusStageLabel(0.95).includes('新成'));

  const emptySummary = buildAutonomyFocusSummary([], 15);
  assert.equal(emptySummary.badge, '本炷香间 · 水乡新成风物');
  assert.equal(emptySummary.count, 0);
  assert.ok(emptySummary.detail.includes('15 分钟'));

  const richSummary = buildAutonomyFocusSummary(
    [
      {
        step: 10,
        artisan: 'carpenter',
        kind: 'renovate',
        col: 18,
        row: 18,
        structure: { type: 'teahouse', facing: 'S' },
        previousType: 'house',
        score: 3.2,
        reason: 'r',
      },
      {
        step: 11,
        artisan: 'gardener',
        kind: 'retireToGarden',
        col: 19,
        row: 18,
        structure: { type: 'pavilion', pavilionVariant: 'hexagon' },
        previousType: 'house',
        score: 3.1,
        reason: 'g',
      },
      {
        step: 12,
        artisan: 'carpenter',
        kind: 'build',
        col: 20,
        row: 18,
        structure: { type: 'teahouse', facing: 'E' },
        previousType: 'none',
        score: 3.0,
        reason: 'b',
      },
    ],
    25,
  );
  assert.equal(richSummary.count, 3);
  assert.ok(richSummary.detail.includes('临水茶楼 ×2'));
  assert.ok(richSummary.detail.includes('六角攒尖亭'));
  assert.ok(richSummary.detail.includes('翻新 1 处'));
  assert.ok(richSummary.detail.includes('退屋还园 1 处'));

  console.log(
    `Step 38 data & intervention checks passed (inspired elegant=${inspiredElegant} vs baseline=${baseElegant}).`,
  );
} finally {
  await server.close();
}
