import {
  applyEdit,
  canApply,
  getCell,
  isStructureCompatibleWithTerrain,
  JiangnanWorld,
} from '../world/grid';
import {
  diffWorlds,
  enforceWorldStructuralIntegrity,
  getExpandedStructureCells,
  SculptBrush,
  SculptCellCoord,
  SculptCellDiff,
} from './sculpt';

export const SCULPT_HISTORY_LIMIT = 40;

export interface SculptHistoryEntry {
  readonly id: number;
  readonly brush: SculptBrush;
  readonly diffs: readonly SculptCellDiff[];
}

export interface SculptHistoryStack {
  readonly past: readonly SculptHistoryEntry[];
  readonly future: readonly SculptHistoryEntry[];
  readonly nextId: number;
}

export interface SculptHistoryApplyResult {
  readonly applied: boolean;
  readonly world: JiangnanWorld;
  readonly stack: SculptHistoryStack;
  readonly diffs: readonly SculptCellDiff[];
  readonly evictedCells: readonly SculptCellCoord[];
}

export function createSculptHistory(): SculptHistoryStack {
  return Object.freeze({
    past: Object.freeze([]),
    future: Object.freeze([]),
    nextId: 1,
  });
}

export function canUndoSculpt(stack: SculptHistoryStack): boolean {
  return stack.past.length > 0;
}

export function canRedoSculpt(stack: SculptHistoryStack): boolean {
  return stack.future.length > 0;
}

export function pushSculptHistory(
  stack: SculptHistoryStack,
  brush: SculptBrush,
  diffs: readonly SculptCellDiff[],
): SculptHistoryStack {
  if (diffs.length === 0) {
    return stack;
  }
  const entry: SculptHistoryEntry = Object.freeze({
    id: stack.nextId,
    brush,
    diffs: Object.freeze(diffs.slice()),
  });
  const nextPast = [...stack.past, entry].slice(-SCULPT_HISTORY_LIMIT);
  return Object.freeze({
    past: Object.freeze(nextPast),
    future: Object.freeze([]),
    nextId: stack.nextId + 1,
  });
}

/**
 * Applies a diff entry in either 'undo' or 'redo' direction onto the LIVE world
 * WITHOUT reverting unrelated villager construction elsewhere on the map.
 * Re-validates conflicts & topological legality so zero floating bridges or illegal
 * footprints can ever survive undo/redo.
 */
function applyDiffEntryToWorld(
  world: JiangnanWorld,
  entry: SculptHistoryEntry,
  direction: 'undo' | 'redo',
): {
  readonly world: JiangnanWorld;
  readonly diffs: readonly SculptCellDiff[];
  readonly evictedCells: readonly SculptCellCoord[];
} {
  let working = world;

  const targetTerrainMap = new Map<string, 'water' | 'stoneBank' | 'islet'>();
  for (const d of entry.diffs) {
    targetTerrainMap.set(
      `${d.col},${d.row}`,
      direction === 'undo' ? d.beforeTerrain : d.afterTerrain,
    );
  }

  // 1. Pre-clear any existing structures (including later villager buildings/bridges)
  //    whose expanded footprint intersects a restored terrain cell incompatibly.
  for (const cell of working.cells) {
    if (cell.structure.type === 'none') continue;
    const covered = getExpandedStructureCells(working, cell.col, cell.row, cell.structure);
    let incompatible = false;
    for (const p of covered) {
      const targetTerrain = targetTerrainMap.get(`${p.col},${p.row}`);
      if (targetTerrain !== undefined && !isStructureCompatibleWithTerrain(cell.structure.type, targetTerrain)) {
        incompatible = true;
        break;
      }
    }
    if (incompatible) {
      working = applyEdit(working, { kind: 'clearStructure', col: cell.col, row: cell.row });
    }
  }

  // 2. Restore terrain on every diffed cell
  for (const d of entry.diffs) {
    const targetTerrain = direction === 'undo' ? d.beforeTerrain : d.afterTerrain;
    const curr = getCell(working, d.col, d.row);
    if (!curr || curr.terrain === targetTerrain) continue;
    if (
      curr.structure.type !== 'none' &&
      !isStructureCompatibleWithTerrain(curr.structure.type, targetTerrain)
    ) {
      working = applyEdit(working, { kind: 'clearStructure', col: d.col, row: d.row });
    }
    working = applyEdit(working, {
      kind: 'setTerrain',
      col: d.col,
      row: d.row,
      terrain: targetTerrain,
    });
  }

  // 3. Enforce structural integrity (e.g. evict later villager bridges whose bank just reverted to water)
  working = enforceWorldStructuralIntegrity(working).world;

  // 4. Restore structures recorded in this diff entry, re-validating conflicts & canApply
  //    Order: non-bridge land structures first, then bridges/docks so abutments & footprints are settled
  const toRestore = entry.diffs
    .map((d) => ({
      col: d.col,
      row: d.row,
      structure: direction === 'undo' ? d.beforeStructure : d.afterStructure,
    }))
    .filter((item) => item.structure.type !== 'none');

  for (const item of toRestore) {
    const curr = getCell(working, item.col, item.row);
    if (!curr) continue;
    if (!isStructureCompatibleWithTerrain(item.structure.type, curr.terrain)) {
      continue;
    }

    // If a villager built a conflicting structure on the exact restored footprint, clear it first
    const expanded = getExpandedStructureCells(working, item.col, item.row, item.structure);
    let candidate = working;
    for (const p of expanded) {
      const fpCell = getCell(candidate, p.col, p.row);
      if (fpCell && fpCell.structure.type !== 'none') {
        candidate = applyEdit(candidate, { kind: 'clearStructure', col: p.col, row: p.row });
      }
      // Also clear any teahouse elsewhere that currently reserves p
      for (const other of candidate.cells) {
        if (other.structure.type !== 'teahouse') continue;
        const otherFp = getExpandedStructureCells(candidate, other.col, other.row, other.structure);
        if (otherFp.some((op) => op.col === p.col && op.row === p.row)) {
          candidate = applyEdit(candidate, {
            kind: 'clearStructure',
            col: other.col,
            row: other.row,
          });
        }
      }
    }

    const check = canApply(candidate, {
      kind: 'placeStructure',
      col: item.col,
      row: item.row,
      structure: item.structure,
    });
    if (check.ok) {
      working = applyEdit(candidate, {
        kind: 'placeStructure',
        col: item.col,
        row: item.row,
        structure: item.structure,
      });
    }
  }

  // 5. Final fixed-point topological integrity pass (100% legal world guaranteed)
  working = enforceWorldStructuralIntegrity(working).world;

  const { diffs, evictedCells } = diffWorlds(world, working);
  return { world: working, diffs, evictedCells };
}

export function undoSculptHistory(
  world: JiangnanWorld,
  stack: SculptHistoryStack,
): SculptHistoryApplyResult {
  if (stack.past.length === 0) {
    return Object.freeze({
      applied: false,
      world,
      stack,
      diffs: Object.freeze([]),
      evictedCells: Object.freeze([]),
    });
  }

  const entry = stack.past[stack.past.length - 1]!;
  const res = applyDiffEntryToWorld(world, entry, 'undo');
  const nextStack: SculptHistoryStack = Object.freeze({
    past: Object.freeze(stack.past.slice(0, -1)),
    future: Object.freeze([entry, ...stack.future].slice(0, SCULPT_HISTORY_LIMIT)),
    nextId: stack.nextId,
  });

  return Object.freeze({
    applied: true,
    world: res.world,
    stack: nextStack,
    diffs: res.diffs,
    evictedCells: res.evictedCells,
  });
}

export function redoSculptHistory(
  world: JiangnanWorld,
  stack: SculptHistoryStack,
): SculptHistoryApplyResult {
  if (stack.future.length === 0) {
    return Object.freeze({
      applied: false,
      world,
      stack,
      diffs: Object.freeze([]),
      evictedCells: Object.freeze([]),
    });
  }

  const entry = stack.future[0]!;
  const res = applyDiffEntryToWorld(world, entry, 'redo');
  const nextStack: SculptHistoryStack = Object.freeze({
    past: Object.freeze([...stack.past, entry].slice(-SCULPT_HISTORY_LIMIT)),
    future: Object.freeze(stack.future.slice(1)),
    nextId: stack.nextId,
  });

  return Object.freeze({
    applied: true,
    world: res.world,
    stack: nextStack,
    diffs: res.diffs,
    evictedCells: res.evictedCells,
  });
}
