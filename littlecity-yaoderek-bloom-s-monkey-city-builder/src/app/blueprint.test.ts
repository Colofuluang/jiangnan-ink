import { describe, expect, test } from 'vitest';
import { createBlueprintSession, diffSpatialRecipes } from '@/app/blueprint';
import { createGame } from '@/app/game';
import { columnIndex, key } from '@/core/grid';
import type { InstanceHandle, LifeStage } from '@/life/api';
import { charterOf } from '@/life/economy/bridge';
import economySystem from '@/life/economy/economy.system';
import { createSignals } from '@/life/signals';
import { flatTerrain } from '@/scenario';
import { createInitialLedger } from '@/world/ledger';
import { emptyWorld } from '@/world/world';

function makeFakeStage(): LifeStage {
  const handle = (): InstanceHandle => ({
    base: new Float32Array(16),
    setMatrix() {},
    setVisible() {},
    setParams() {},
    release() {},
  });
  return {
    instance: () => null,
    spawn: () => handle(),
    spawnMesh: () => handle(),
    liftStructure: () => null,
    socket: () => null,
  };
}

function makeCharterSetup(seed = 17, materials = 60, florins = 30) {
  const terrain = flatTerrain(4);
  const world = emptyWorld(seed);
  const game = createGame({ world, terrain }, { show() {} });
  const stage = makeFakeStage();
  const signals = createSignals(seed);
  const state = economySystem.create({ stage, signals, seed });
  const bridge = charterOf(stage)!;
  bridge.loadLedger({ ...createInitialLedger('charter'), materials, florins });
  const session = createBlueprintSession(game, terrain, bridge);
  return {
    terrain,
    game,
    stage,
    signals,
    bridge,
    session,
    cleanup: () => economySystem.dispose?.(state, { stage, signals, seed }),
  };
}

describe('BlueprintSession staging, undo/redo isolation, and commit locking', () => {
  test('staging 10 blocks then erasing 10 blocks costs 0 and never mutates game.world until commit', () => {
    const { game, bridge, session, cleanup } = makeCharterSetup();

    for (let i = 0; i < 10; i++) {
      expect(
        session.stage({
          type: 'placeBlock',
          cell: key(10 + i, 1, 10),
          kind: 'house',
          color: 0,
          from: null,
        }).ok,
      ).toBe(true);
    }
    expect(session.snapshot().cost.grossMaterials).toBe(30);
    expect(game.world.blocks.size).toBe(0);

    for (let i = 0; i < 10; i++) {
      expect(session.stage({ type: 'eraseBlock', cell: key(10 + i, 1, 10) }).ok).toBe(true);
    }

    const snap = session.snapshot();
    expect(snap.cost.grossMaterials).toBe(0);
    expect(snap.cost.netMaterials).toBe(0);
    expect(snap.draftWorld.blocks.size).toBe(0);
    expect(bridge.getState().materials).toBe(60);
    cleanup();
  });

  test('draft undo/redo is free and post-commit undo is locked on the session', () => {
    const { game, bridge, session, cleanup } = makeCharterSetup();

    session.stage({ type: 'placeBlock', cell: key(12, 1, 12), kind: 'house', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(14, 1, 12), kind: 'tower', color: 0, from: null });
    expect(session.snapshot().cost.netMaterials).toBe(8);
    expect(session.canUndo).toBe(true);

    expect(session.undo()).toBe(true);
    expect(session.snapshot().cost.netMaterials).toBe(3);
    expect(session.canRedo).toBe(true);
    expect(session.redo()).toBe(true);
    expect(session.snapshot().cost.netMaterials).toBe(8);

    const res = session.commit();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.applied).toBe(2);
      expect(res.cost.netMaterials).toBe(8);
    }
    expect(game.world.blocks.size).toBe(2);
    expect(bridge.getState().materials).toBe(52);

    // Post-commit: draft history is wiped so session.undo cannot roll back paid construction
    expect(session.snapshot().canUndo).toBe(false);
    expect(session.undo()).toBe(false);
    expect(game.world.blocks.size).toBe(2);
    cleanup();
  });

  test('pre-validates empty draft, insufficient materials, and insufficient florins before charging', () => {
    const { game, bridge, session, cleanup } = makeCharterSetup(5, 5, 2);

    expect(session.commit()).toEqual({ ok: false, code: 'empty_draft' });

    // Marble costs 8 materials + 5 florins: materials short first
    session.stage({ type: 'placeBlock', cell: key(10, 1, 10), kind: 'marble', color: 0, from: null });
    expect(session.commit()).toEqual({ ok: false, code: 'insufficient_materials' });
    expect(bridge.getState().materials).toBe(5);
    expect(bridge.getState().florins).toBe(2);
    expect(game.world.blocks.size).toBe(0);

    // Enough materials (20) but short on florins (2 < 5)
    bridge.loadLedger({ ...createInitialLedger('charter'), materials: 20, florins: 2 });
    expect(session.commit()).toEqual({ ok: false, code: 'insufficient_florins' });
    expect(bridge.getState().materials).toBe(20);
    expect(bridge.getState().florins).toBe(2);
    expect(game.world.blocks.size).toBe(0);

    cleanup();
  });

  test('tracks terrainEdits against unedited baseTerrain and supports reset()', () => {
    const { game, bridge, session, cleanup } = makeCharterSetup(9, 40, 20);
    const col = columnIndex(15, 15);

    expect(session.stage({ type: 'land', up: [col], down: [] }).ok).toBe(true);
    expect(session.snapshot().cost.terrainSteps).toBe(1);
    expect(session.snapshot().cost.netMaterials).toBe(2);

    const res = session.commit();
    expect(res.ok).toBe(true);
    expect(bridge.getState().materials).toBe(38);

    // Lowering the raised column back to baseTerrain.height still charges 2 materials (no refund)
    expect(session.stage({ type: 'land', up: [], down: [col] }).ok).toBe(true);
    expect(session.snapshot().cost.terrainSteps).toBe(1);
    expect(session.snapshot().cost.netMaterials).toBe(2);

    const nextTerrain = flatTerrain(7);
    game.restart({ world: emptyWorld(99), terrain: nextTerrain });
    session.reset(nextTerrain);
    expect(session.baseTerrain).toBe(nextTerrain);
    expect(session.snapshot().dirty).toBe(false);
    cleanup();
  });
});

describe('diffSpatialRecipes 6-recipe predictor', () => {
  test('detects market_square only when >= 2 stalls sit on the outer edge of a >= 3x3 plaza', () => {
    const { session, cleanup } = makeCharterSetup(21, 200, 50);

    // Build 3x3 plaza at x=12..14, z=12..14
    for (let x = 12; x <= 14; x++) {
      for (let z = 12; z <= 14; z++) {
        session.stage({ type: 'placeFloor', cell: key(x, 1, z), floor: 'plaza' });
      }
    }
    // Place 2 stalls INSIDE the plaza (12,12) and (14,14) -> must NOT count as outer-edge stalls
    session.stage({ type: 'placeBlock', cell: key(12, 1, 12), kind: 'stall', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(14, 1, 14), kind: 'stall', color: 0, from: null });
    expect(session.snapshot().recipes.unlocked).not.toContain('market_square');

    // Clear and rebuild clean 3x3 plaza + 2 stalls on the OUTER edge (11,13) & (15,13)
    session.clear();
    for (let x = 12; x <= 14; x++) {
      for (let z = 12; z <= 14; z++) {
        session.stage({ type: 'placeFloor', cell: key(x, 1, z), floor: 'plaza' });
      }
    }
    session.stage({ type: 'placeBlock', cell: key(11, 1, 13), kind: 'stall', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(15, 1, 13), kind: 'stall', color: 0, from: null });
    expect(session.snapshot().recipes.unlocked).toContain('market_square');

    cleanup();
  });

  test('detects smithy_forge, staple_bread_chain, winter_fishery, deep_harbour, and coastal_fortress', () => {
    const { game, session, cleanup } = makeCharterSetup(33, 500, 100);

    // 1. Smithy forge: 1-storey house flush against a 1-2 storey tower
    session.stage({ type: 'placeBlock', cell: key(10, 1, 10), kind: 'house', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(11, 1, 10), kind: 'tower', color: 1, from: null });
    expect(session.snapshot().recipes.unlocked).toContain('smithy_forge');

    // 2. Staple bread chain: windmill + market-stall (or shop/inn)
    session.stage({ type: 'placeBlock', cell: key(15, 1, 10), kind: 'windmill', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(17, 1, 10), kind: 'stall', color: 0, from: null });
    expect(session.snapshot().recipes.unlocked).toContain('staple_bread_chain');

    // 3. Winter fishery (pier of 3+ dock cells at water y=0 + fish-stall near dock) & deep harbour (quay + 2-storey warehouse)
    session.stage({ type: 'placeBlock', cell: key(1, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(2, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(3, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(4, 1, 10), kind: 'stall', color: 0, from: null });

    // Synthetic role diff verification for deep_harbour and coastal_fortress on ShapePlan
    const baseShape = game.shape;
    const roles = new Map(baseShape.roles);
    roles.set(100, { role: 'quay', rule: 'test' });
    roles.set(101, { role: 'warehouse', rule: 'test' });
    roles.set(102, { role: 'keep', rule: 'test' });
    roles.set(103, { role: 'lighthouse', rule: 'test' });
    const augmented = { ...baseShape, roles };
    const roleDiff = diffSpatialRecipes(baseShape, augmented);
    expect(roleDiff.unlocked).toEqual(expect.arrayContaining(['deep_harbour', 'coastal_fortress']));

    const draftRecipes = session.snapshot().recipes;
    expect(draftRecipes.unlocked).toContain('smithy_forge');
    expect(draftRecipes.unlocked).toContain('staple_bread_chain');
    expect(draftRecipes.unlocked).toContain('winter_fishery');

    cleanup();
  });

  test('applies Royal Builders -25% discount multiplicatively in snapshot and commit', () => {
    const { bridge, session, cleanup } = makeCharterSetup(29, 60, 30);

    // Stage 4 houses = 12 gross materials; without decree cost is 12
    for (let i = 0; i < 4; i++) {
      expect(
        session.stage({
          type: 'placeBlock',
          cell: key(10 + i * 2, 1, 10),
          kind: 'house',
          color: 0,
          from: null,
        }).ok,
      ).toBe(true);
    }
    expect(session.snapshot().cost.discountedMaterials).toBe(12);

    // Enact Royal Builders (-25%): floor(12 * 0.75) = 9
    expect(bridge.enactRoyalBuilders()).toBe(true);
    expect(session.snapshot().cost.discountedMaterials).toBe(9);
    const res = session.commit();
    expect(res.ok).toBe(true);
    expect(bridge.getState().materials).toBe(51);

    cleanup();
  });

  test('computes projectedDelta preview for gardens, fisheries, and barns in snapshot()', () => {
    const { session, cleanup } = makeCharterSetup(37, 200, 50);

    // Clean session has zero projectedDelta
    expect(session.snapshot().projectedDelta).toEqual({
      foodNet: 0,
      timberNet: 0,
      florinsNet: 0,
      foodCap: 0,
      timberCap: 0,
    });

    // Stage 2 garden tiles (+1 passive food/day) + 3-tile pier + fish stall (+6 food/day, +4 florins/day)
    session.stage({ type: 'placeFloor', cell: key(14, 1, 14), floor: 'garden' });
    session.stage({ type: 'placeFloor', cell: key(15, 1, 14), floor: 'garden' });
    session.stage({ type: 'placeBlock', cell: key(1, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(2, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(3, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(4, 1, 10), kind: 'stall', color: 0, from: null });

    const delta = session.snapshot().projectedDelta;
    expect(delta.foodNet).toBe(7); // +1 garden + 6 fishery
    expect(delta.florinsNet).toBe(4);

    cleanup();
  });

  test('propagates active workshop upgrade and modular market monument multipliers into projectedDelta', () => {
    const { bridge, session, cleanup } = makeCharterSetup(43, 500, 150);

    // Stage 3-tile pier + fish stall + 3x3 plaza + 2 outer-edge stalls (active Market Square monument + fishery)
    session.stage({ type: 'placeBlock', cell: key(1, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(2, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(3, 0, 10), kind: 'dock', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(4, 1, 10), kind: 'stall', color: 0, from: null });
    for (let x = 12; x <= 14; x++) {
      for (let z = 12; z <= 14; z++) {
        session.stage({ type: 'placeFloor', cell: key(x, 1, z), floor: 'plaza' });
      }
    }
    session.stage({ type: 'placeBlock', cell: key(11, 1, 13), kind: 'stall', color: 0, from: null });
    session.stage({ type: 'placeBlock', cell: key(15, 1, 13), kind: 'stall', color: 0, from: null });

    const beforeUpgrade = session.snapshot().projectedDelta;
    // Fishery (6) + 2 fallback plaza stalls (8) = 14 before workshop upgrade
    expect(beforeUpgrade.foodNet).toBe(14);

    // Upgrade workshop to Lv.1 (+20% food & timber from staffed mills/piers)
    expect(bridge.performUpgrade('workshop')).toBe(true);

    const delta = session.snapshot().projectedDelta;
    // Staffed food = round(14 * 1.2) = 17 (vs 14 without workshop)
    expect(delta.foodNet).toBe(17);
    // Market square + 3 retail stalls: base florins = 4*3 + 15 = 27, amplified by modular market monument multiplier (> 1.0x)
    expect(delta.florinsNet).toBeGreaterThan(27);

    cleanup();
  });

  test('rebases open draft cleanly when game.amend modifies other cells mid-draft', () => {
    const { game, bridge, session, cleanup } = makeCharterSetup(59, 40, 20);

    // Stage a 3-material fountain draft
    expect(
      session.stage({
        type: 'placeBlock',
        cell: key(10, 1, 10),
        kind: 'fountain',
        color: 0,
        from: null,
      }).ok,
    ).toBe(true);
    expect(session.snapshot().cost.netMaterials).toBe(3);
    expect(session.snapshot().cost.refundMaterials).toBe(0);

    // External intraday zone growth amends a house, path, and two gardens elsewhere on the island
    const amended = game.amend([
      { type: 'placeFloor', cell: key(20, 1, 20), floor: 'path' },
      { type: 'placeBlock', cell: key(21, 1, 20), kind: 'house', color: 'auto', from: null },
      { type: 'placeFloor', cell: key(24, 1, 24), floor: 'garden' },
      { type: 'placeFloor', cell: key(25, 1, 24), floor: 'garden' },
    ]);
    expect(amended).toBe(4);

    // Snapshot must rebase onto the amended world without phantom refunds or negative foodNet delta
    const snap = session.snapshot();
    expect(snap.dirty).toBe(true);
    expect(snap.cost.grossMaterials).toBe(3);
    expect(snap.cost.refundMaterials).toBe(0);
    expect(snap.cost.netMaterials).toBe(3);
    expect(snap.projectedDelta.foodNet).toBe(0);

    // Undo and commit still act strictly on the staged fountain
    expect(session.undo()).toBe(true);
    expect(session.dirty).toBe(false);
    expect(session.redo()).toBe(true);
    const commitRes = session.commit();
    expect(commitRes.ok).toBe(true);
    expect(bridge.getState().materials).toBe(37);
    expect(game.world.blocks.get(key(10, 1, 10))?.kind).toBe('fountain');
    expect(game.world.blocks.get(key(21, 1, 20))?.kind).toBe('house');

    cleanup();
  });
});
