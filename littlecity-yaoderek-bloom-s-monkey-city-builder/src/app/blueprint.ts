// Blueprint draft staging session and spatial recipe diff predictor.
// Zero bare English UI strings; returns structured RecipeId / BlueprintErrorCode IDs.

import { DIR4, key, keyX, keyY, keyZ, type CellKey } from '@/core/grid';
import type { Edit, EditResult, Terrain, World } from '@/core/world';
import { computeMonuments, computeProjectedOutput, type CharterBridge } from '@/life/economy/bridge';
import { plazas } from '@/resolve/facts/plazas.fact';
import type { ShapePlan, StructureId } from '@/resolve/plan';
import { ECONOMY } from '@/style/economy';
import { canAffordBlueprint, diffBlueprintCost, type BlueprintCostDiff } from '@/world/ledger';
import { applyEdit, canApply } from '@/world/world';
import type { Game } from './game';

export type RecipeId =
  | 'staple_bread_chain'
  | 'winter_fishery'
  | 'deep_harbour'
  | 'market_square'
  | 'smithy_forge'
  | 'coastal_fortress';

export const ALL_RECIPE_IDS: readonly RecipeId[] = [
  'staple_bread_chain',
  'winter_fishery',
  'deep_harbour',
  'market_square',
  'smithy_forge',
  'coastal_fortress',
];

export type BlueprintErrorCode =
  | 'empty_draft'
  | 'insufficient_materials'
  | 'insufficient_florins'
  | 'no_applicable_edits';

export interface RecipeDiff {
  readonly active: readonly RecipeId[];
  readonly unlocked: readonly RecipeId[];
  readonly upgraded: readonly RecipeId[];
  readonly counts: Readonly<Record<RecipeId, number>>;
}

export interface ProjectedDelta {
  readonly foodNet: number;
  readonly timberNet: number;
  readonly florinsNet: number;
  readonly foodCap: number;
  readonly timberCap: number;
}

export interface BlueprintSnapshot {
  readonly dirty: boolean;
  readonly editCount: number;
  readonly draftWorld: World;
  readonly previewShape: ShapePlan;
  readonly cost: BlueprintCostDiff;
  readonly affordable: boolean;
  readonly recipes: RecipeDiff;
  readonly projectedDelta: ProjectedDelta;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export type BlueprintCommitResult =
  | { readonly ok: true; readonly applied: number; readonly cost: BlueprintCostDiff; readonly recipes: RecipeDiff }
  | { readonly ok: false; readonly code: BlueprintErrorCode };

export interface BlueprintSession {
  readonly baseTerrain: Terrain;
  readonly dirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  stage(edit: Edit): EditResult;
  stageAll(edits: readonly Edit[]): number;
  undo(): boolean;
  redo(): boolean;
  clear(): void;
  reset(nextBaseTerrain?: Terrain): void;
  snapshot(): BlueprintSnapshot;
  commit(): BlueprintCommitResult;
}

function countRoleStructures(shape: ShapePlan, ...roles: readonly string[]): StructureId[] {
  const set = new Set(roles);
  const ids: StructureId[] = [];
  for (const [sid, info] of shape.roles) {
    if (set.has(info.role)) ids.push(sid);
  }
  return ids;
}

function minCellDistance(a: readonly CellKey[], b: readonly CellKey[]): number {
  let best = Infinity;
  for (const ca of a) {
    const ax = keyX(ca);
    const az = keyZ(ca);
    for (const cb of b) {
      const d = Math.abs(ax - keyX(cb)) + Math.abs(az - keyZ(cb));
      if (d < best) best = d;
    }
  }
  return best;
}

function countMarketSquares(shape: ShapePlan): number {
  const squares = plazas(shape.facts).list.filter((p) => p.square);
  if (squares.length === 0) return 0;

  const stallCells: CellKey[] = [];
  for (const [cell, block] of shape.world.blocks) {
    if (block.kind === 'stall') stallCells.push(cell);
  }
  if (stallCells.length < 2) return 0;

  let count = 0;
  for (const sq of squares) {
    const plazaSet = new Set<CellKey>(sq.cells);
    let edgeStalls = 0;
    for (const cell of stallCells) {
      if (plazaSet.has(cell)) continue;
      const x = keyX(cell);
      const y = keyY(cell);
      const z = keyZ(cell);
      const touchesOuterEdge = DIR4.some(([dx, dz]) => plazaSet.has(key(x + dx, y, z + dz)));
      if (touchesOuterEdge) edgeStalls++;
    }
    if (edgeStalls >= 2) count++;
  }
  return count;
}

/** Count active instances of each of the 6 spatial recipes on a resolved ShapePlan. */
export function detectSpatialRecipes(shape: ShapePlan): Record<RecipeId, number> {
  const mills =
    [...shape.structures.values()].filter((s) => s.kind === 'windmill').length +
    countRoleStructures(shape, 'watermill').length;
  const breadOutlets = countRoleStructures(shape, 'shop', 'bridge-shop', 'inn', 'market-stall').length;
  const stapleBread = Math.min(mills, breadOutlets);

  const piers = countRoleStructures(shape, 'pier');
  const fishOutlets = countRoleStructures(shape, 'fish-stall', 'shop', 'bridge-shop');
  let winterFishery = 0;
  for (const pid of piers) {
    const pierCells = shape.structures.get(pid)?.cells;
    if (!pierCells) continue;
    const nearOutlet = fishOutlets.some((oid) => {
      const outletCells = shape.structures.get(oid)?.cells;
      return outletCells ? minCellDistance(pierCells, outletCells) <= 20 : false;
    });
    if (nearOutlet) winterFishery++;
  }

  const quays = countRoleStructures(shape, 'quay').length;
  const warehouses = countRoleStructures(shape, 'warehouse').length;
  const deepHarbour = Math.min(quays, warehouses);

  const marketSquare = countMarketSquares(shape);
  const smithyForge = countRoleStructures(shape, 'smithy').length;

  const keeps = countRoleStructures(shape, 'keep').length;
  const hasLighthouse =
    countRoleStructures(shape, 'lighthouse').length > 0 ||
    [...shape.structures.values()].some((s) => s.kind === 'lighthouse');
  const hasBastionSupport =
    hasLighthouse || countRoleStructures(shape, 'castle-turret', 'curtain-wall').length > 0;
  const coastalFortress = keeps > 0 && hasBastionSupport ? keeps : 0;

  return {
    staple_bread_chain: stapleBread,
    winter_fishery: winterFishery,
    deep_harbour: deepHarbour,
    market_square: marketSquare,
    smithy_forge: smithyForge,
    coastal_fortress: coastalFortress,
  };
}

/** Compare committed vs draft ShapePlans to report newly unlocked or upgraded spatial recipes. */
export function diffSpatialRecipes(committed: ShapePlan, draft: ShapePlan): RecipeDiff {
  const before = detectSpatialRecipes(committed);
  const after = detectSpatialRecipes(draft);
  const active: RecipeId[] = [];
  const unlocked: RecipeId[] = [];
  const upgraded: RecipeId[] = [];

  for (const id of ALL_RECIPE_IDS) {
    if (after[id] > 0) active.push(id);
    if (before[id] === 0 && after[id] > 0) unlocked.push(id);
    else if (after[id] > before[id]) upgraded.push(id);
  }

  return { active, unlocked, upgraded, counts: after };
}

interface DraftEntry {
  readonly world: World;
  readonly edits: readonly Edit[];
}

/** Create an isolated blueprint draft session around `game` and unedited `baseTerrain`. */
export function createBlueprintSession(
  game: Game,
  baseTerrain: Terrain,
  bridgeOrGetter: CharterBridge | (() => CharterBridge | null) | null = null,
): BlueprintSession {
  const getBridge =
    typeof bridgeOrGetter === 'function' ? bridgeOrGetter : () => bridgeOrGetter;
  let terrain = baseTerrain;
  let baseWorld = game.world;
  let entries: DraftEntry[] = [{ world: game.world, edits: [] }];
  let cursor = 0;

  const ensureRebased = (): void => {
    if (baseWorld === game.world) return;
    const nextBase = game.world;
    if (entries.length === 1 && entries[0]!.edits.length === 0) {
      baseWorld = nextBase;
      entries = [{ world: nextBase, edits: [] }];
      cursor = 0;
      return;
    }
    const nextEntries: DraftEntry[] = [{ world: nextBase, edits: [] }];
    let sim = nextBase;
    const cumulative: Edit[] = [];
    let nextCursor = 0;
    for (let i = 1; i < entries.length; i++) {
      const prevLen = entries[i - 1]!.edits.length;
      const stepEdits = entries[i]!.edits.slice(prevLen);
      const accepted: Edit[] = [];
      for (const e of stepEdits) {
        if (!canApply(sim, terrain, e).ok) continue;
        sim = applyEdit(sim, terrain, e);
        accepted.push(e);
      }
      if (accepted.length > 0) {
        cumulative.push(...accepted);
        nextEntries.push({ world: sim, edits: [...cumulative] });
      }
      if (i <= cursor) {
        nextCursor = nextEntries.length - 1;
      }
    }
    baseWorld = nextBase;
    entries = nextEntries;
    cursor = nextCursor;
  };

  const currentEntry = (): DraftEntry => {
    ensureRebased();
    return entries[cursor]!;
  };

  const activeSmithyCount = (): number => countRoleStructures(game.shape, 'smithy').length;
  const extraDiscountRate = (): number =>
    getBridge()?.getDecreeStatus?.().royalBuildersActiveToday
      ? ECONOMY.royalBuildersDiscountRate
      : 0;

  return {
    get baseTerrain() {
      return terrain;
    },
    get dirty() {
      return currentEntry().edits.length > 0;
    },
    get canUndo() {
      ensureRebased();
      return cursor > 0;
    },
    get canRedo() {
      ensureRebased();
      return cursor < entries.length - 1;
    },

    stage(edit) {
      const cur = currentEntry();
      const verdict = canApply(cur.world, terrain, edit);
      if (!verdict.ok) return verdict;
      const nextWorld = applyEdit(cur.world, terrain, edit);
      entries = [...entries.slice(0, cursor + 1), { world: nextWorld, edits: [...cur.edits, edit] }];
      cursor = entries.length - 1;
      return verdict;
    },

    stageAll(edits) {
      const cur = currentEntry();
      let nextWorld = cur.world;
      const accepted: Edit[] = [];
      for (const e of edits) {
        if (!canApply(nextWorld, terrain, e).ok) continue;
        nextWorld = applyEdit(nextWorld, terrain, e);
        accepted.push(e);
      }
      if (accepted.length === 0) return 0;
      entries = [
        ...entries.slice(0, cursor + 1),
        { world: nextWorld, edits: [...cur.edits, ...accepted] },
      ];
      cursor = entries.length - 1;
      return accepted.length;
    },

    undo() {
      ensureRebased();
      if (cursor <= 0) return false;
      cursor--;
      return true;
    },

    redo() {
      ensureRebased();
      if (cursor >= entries.length - 1) return false;
      cursor++;
      return true;
    },

    clear() {
      baseWorld = game.world;
      entries = [{ world: game.world, edits: [] }];
      cursor = 0;
    },

    reset(nextBaseTerrain) {
      if (nextBaseTerrain) terrain = nextBaseTerrain;
      baseWorld = game.world;
      entries = [{ world: game.world, edits: [] }];
      cursor = 0;
    },

    snapshot() {
      const cur = currentEntry();
      const dirty = cur.edits.length > 0;
      const previewShape = dirty ? game.preview(cur.world) : game.shape;
      const cost = diffBlueprintCost(
        game.world,
        cur.world,
        activeSmithyCount(),
        terrain.height,
        extraDiscountRate(),
      );
      const bridge = getBridge();
      const affordable =
        !bridge || bridge.getState().mode !== 'charter'
          ? true
          : canAffordBlueprint(bridge.getState(), cost);
      const recipes = diffSpatialRecipes(game.shape, previewShape);
      let projectedDelta: ProjectedDelta = {
        foodNet: 0,
        timberNet: 0,
        florinsNet: 0,
        foodCap: 0,
        timberCap: 0,
      };
      if (dirty) {
        const metrics = bridge?.getMetrics?.();
        const pop = metrics?.population ?? 0;
        const isWinter = metrics?.isWinter ?? false;
        const assumeFullLabor = pop === 0;
        const charterState = bridge?.getState?.();
        const tier = bridge?.getTierStatus?.();
        const upgradesStatus = bridge?.getUpgradesStatus?.();
        const beforeMonuments = bridge?.getMonuments?.();
        const afterMonuments = computeMonuments(previewShape);
        const sharedOpts = {
          assumeFullLabor,
          upgrades: charterState?.upgrades,
          upgradesPaid: upgradesStatus?.paidToday ?? true,
          tier,
        };
        const before = computeProjectedOutput(game.shape, pop, isWinter, {
          ...sharedOpts,
          monuments: beforeMonuments,
        });
        const after = computeProjectedOutput(previewShape, pop, isWinter, {
          ...sharedOpts,
          monuments: afterMonuments,
        });
        projectedDelta = {
          foodNet: after.foodNet - before.foodNet,
          timberNet: after.timberNet - before.timberNet,
          florinsNet: after.florinsNet - before.florinsNet,
          foodCap: after.foodCap - before.foodCap,
          timberCap: after.timberCap - before.timberCap,
        };
      }
      return {
        dirty,
        editCount: cur.edits.length,
        draftWorld: cur.world,
        previewShape,
        cost,
        affordable,
        recipes,
        projectedDelta,
        canUndo: cursor > 0,
        canRedo: cursor < entries.length - 1,
      };
    },

    commit() {
      const cur = currentEntry();
      if (cur.edits.length === 0) return { ok: false, code: 'empty_draft' };

      let testWorld = game.world;
      const applicable: Edit[] = [];
      for (const e of cur.edits) {
        if (!canApply(testWorld, terrain, e).ok) continue;
        testWorld = applyEdit(testWorld, terrain, e);
        applicable.push(e);
      }
      if (applicable.length === 0) return { ok: false, code: 'no_applicable_edits' };

      const cost = diffBlueprintCost(
        game.world,
        testWorld,
        activeSmithyCount(),
        terrain.height,
        extraDiscountRate(),
      );
      const bridge = getBridge();
      if (bridge && bridge.getState().mode === 'charter') {
        const state = bridge.getState();
        if (state.materials < cost.netMaterials) {
          return { ok: false, code: 'insufficient_materials' };
        }
        if (state.florins < cost.florins) {
          return { ok: false, code: 'insufficient_florins' };
        }
      }

      const previewShape = game.preview(testWorld);
      const recipes = diffSpatialRecipes(game.shape, previewShape);

      if (bridge && !bridge.applyBlueprintDiff(cost)) {
        return { ok: false, code: 'insufficient_materials' };
      }

      const applied = game.editRun(applicable);
      baseWorld = game.world;
      entries = [{ world: game.world, edits: [] }];
      cursor = 0;
      return { ok: true, applied, cost, recipes };
    },
  };
}
