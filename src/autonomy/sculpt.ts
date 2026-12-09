import {
  applyEdit,
  canApply,
  CELL_SIZE,
  CellStructure,
  EMPTY_STRUCTURE,
  getCell,
  getConnectedIsletCells,
  getStructureFootprint,
  GRID_COLS,
  GRID_ROWS,
  isInBounds,
  isStructureCompatibleWithTerrain,
  JiangnanCell,
  JiangnanWorld,
  StructureType,
  TerrainType,
} from '../world/grid';
import type { AutonomyState } from './types';

export type SculptBrush = TerrainType;

export interface SculptCellCoord {
  readonly col: number;
  readonly row: number;
}

export interface SculptCellDiff {
  readonly col: number;
  readonly row: number;
  readonly beforeTerrain: TerrainType;
  readonly afterTerrain: TerrainType;
  readonly beforeStructure: CellStructure;
  readonly afterStructure: CellStructure;
}

export interface SculptStrokeResult {
  readonly changed: boolean;
  readonly world: JiangnanWorld;
  readonly diffs: readonly SculptCellDiff[];
  readonly evictedCells: readonly SculptCellCoord[];
  readonly terrainChangedCount: number;
}

export interface SculptCellPreview {
  readonly valid: boolean;
  readonly changed: boolean;
  readonly willEvict: boolean;
  readonly evictedCells: readonly SculptCellCoord[];
}

const FOUR_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export function hasAnyLandCell(world: JiangnanWorld): boolean {
  for (const cell of world.cells) {
    if (cell.terrain !== 'water') {
      return true;
    }
  }
  return false;
}

/**
 * Pure Bresenham grid line interpolation so fast drag strokes never skip cells.
 */
export function interpolateGridLine(
  c0: number,
  r0: number,
  c1: number,
  r1: number,
): SculptCellCoord[] {
  const result: SculptCellCoord[] = [];
  let x0 = Math.trunc(c0);
  let y0 = Math.trunc(r0);
  const x1 = Math.trunc(c1);
  const y1 = Math.trunc(r1);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  for (let guard = 0; guard < GRID_COLS + GRID_ROWS + 4; guard += 1) {
    result.push({ col: x0, row: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return result;
}

/**
 * Returns every grid cell covered by a structure, including:
 * - teahouse 2-cell ridge footprint
 * - operaStage cross-cell overhang when offsetX/offsetZ shifts across cell boundary
 * - spanCells=2 houses and 2-cell archBridges
 */
export function getExpandedStructureCells(
  world: JiangnanWorld,
  col: number,
  row: number,
  structure: CellStructure,
): SculptCellCoord[] {
  if (structure.type === 'none') return [];

  if (structure.type === 'teahouse') {
    return getStructureFootprint(col, row, structure);
  }

  if (structure.type === 'operaStage') {
    const ox = structure.offsetX ?? 0;
    const oz = structure.offsetZ ?? 0;
    const ns = (structure.facing ?? 'S') === 'S' || structure.facing === 'N';
    const hx = ns ? 2.85 : 2.38;
    const hz = ns ? 2.38 : 2.85;
    const cells: SculptCellCoord[] = [];
    for (
      let dr = Math.floor((oz - hz + CELL_SIZE / 2) / CELL_SIZE);
      dr <= Math.floor((oz + hz + CELL_SIZE / 2) / CELL_SIZE);
      dr += 1
    ) {
      for (
        let dc = Math.floor((ox - hx + CELL_SIZE / 2) / CELL_SIZE);
        dc <= Math.floor((ox + hx + CELL_SIZE / 2) / CELL_SIZE);
        dc += 1
      ) {
        cells.push({ col: col + dc, row: row + dr });
      }
    }
    return cells.length > 0 ? cells : [{ col, row }];
  }

  if (structure.type === 'house' && structure.spanCells === 2) {
    const ns = (structure.facing ?? 'S') === 'S' || structure.facing === 'N';
    const second = ns ? { col: col + 1, row } : { col, row: row + 1 };
    return isInBounds(world, second.col, second.row)
      ? [{ col, row }, second]
      : [{ col, row }];
  }

  if (structure.type === 'archBridge' && structure.spanCells === 2) {
    const ew = (structure.facing ?? 'E') === 'E' || structure.facing === 'W';
    const cells: SculptCellCoord[] = [{ col, row }];
    if (ew) {
      const eCell = getCell(world, col + 1, row);
      const wCell = getCell(world, col - 1, row);
      if (eCell?.terrain === 'water' && getCell(world, col + 2, row)?.terrain === 'stoneBank') {
        cells.push({ col: col + 1, row });
      } else if (wCell?.terrain === 'water' && getCell(world, col - 2, row)?.terrain === 'stoneBank') {
        cells.push({ col: col - 1, row });
      } else if (eCell?.terrain === 'water') {
        cells.push({ col: col + 1, row });
      } else if (wCell?.terrain === 'water') {
        cells.push({ col: col - 1, row });
      }
    } else {
      const sCell = getCell(world, col, row + 1);
      const nCell = getCell(world, col, row - 1);
      if (sCell?.terrain === 'water' && getCell(world, col, row + 2)?.terrain === 'stoneBank') {
        cells.push({ col, row: row + 1 });
      } else if (nCell?.terrain === 'water' && getCell(world, col, row - 2)?.terrain === 'stoneBank') {
        cells.push({ col, row: row - 1 });
      } else if (sCell?.terrain === 'water') {
        cells.push({ col, row: row + 1 });
      } else if (nCell?.terrain === 'water') {
        cells.push({ col, row: row - 1 });
      }
    }
    return cells;
  }

  return [{ col, row }];
}

function isArchBridgeSupported(
  world: JiangnanWorld,
  col: number,
  row: number,
  structure: CellStructure,
): boolean {
  const self = getCell(world, col, row);
  if (!self || self.terrain !== 'water') return false;

  const span = structure.spanCells ?? 1;
  const isBank = (c: number, r: number): boolean => getCell(world, c, r)?.terrain === 'stoneBank';
  const isWater = (c: number, r: number): boolean => getCell(world, c, r)?.terrain === 'water';

  if (span === 2) {
    const ewRight = isBank(col - 1, row) && isWater(col + 1, row) && isBank(col + 2, row);
    const ewLeft = isBank(col + 1, row) && isWater(col - 1, row) && isBank(col - 2, row);
    const nsDown = isBank(col, row - 1) && isWater(col, row + 1) && isBank(col, row + 2);
    const nsUp = isBank(col, row + 1) && isWater(col, row - 1) && isBank(col, row - 2);
    return ewRight || ewLeft || nsDown || nsUp;
  }

  const ew1 = isBank(col - 1, row) && isBank(col + 1, row);
  const ns1 = isBank(col, row - 1) && isBank(col, row + 1);
  return ew1 || ns1;
}

function isFootBridgeSupported(world: JiangnanWorld, col: number, row: number): boolean {
  const self = getCell(world, col, row);
  if (!self || self.terrain !== 'water') return false;

  const isFootBridgeCell = (c: number, r: number): boolean => {
    const nb = getCell(world, c, r);
    return (
      nb !== null &&
      nb.terrain === 'water' &&
      (nb.structure.type === 'flatBridge' || nb.structure.type === 'zigzagBridge')
    );
  };

  const checkAxis = (dc: number, dr: number): boolean => {
    let negBank = false;
    for (let step = 1; step <= 6; step += 1) {
      const nb = getCell(world, col - dc * step, row - dr * step);
      if (!nb) break;
      if (nb.terrain === 'stoneBank') {
        negBank = true;
        break;
      }
      if (!isFootBridgeCell(nb.col, nb.row)) break;
    }
    if (!negBank) return false;

    for (let step = 1; step <= 6; step += 1) {
      const nb = getCell(world, col + dc * step, row + dr * step);
      if (!nb) break;
      if (nb.terrain === 'stoneBank') {
        return true;
      }
      if (!isFootBridgeCell(nb.col, nb.row)) break;
    }
    return false;
  };

  return checkAxis(1, 0) || checkAxis(0, 1);
}

function isDockSupported(world: JiangnanWorld, col: number, row: number): boolean {
  const self = getCell(world, col, row);
  if (!self || self.terrain !== 'water') return false;
  for (const [dc, dr] of FOUR_DIRS) {
    if (getCell(world, col + dc, row + dr)?.terrain === 'stoneBank') {
      return true;
    }
  }
  return false;
}

function isStructureValidInWorld(world: JiangnanWorld, cell: JiangnanCell): boolean {
  const st: StructureType = cell.structure.type;
  if (st === 'none') return true;

  if (!isStructureCompatibleWithTerrain(st, cell.terrain)) {
    return false;
  }

  const expanded = getExpandedStructureCells(world, cell.col, cell.row, cell.structure);
  for (const p of expanded) {
    const fpCell = getCell(world, p.col, p.row);
    if (!fpCell || !isStructureCompatibleWithTerrain(st, fpCell.terrain)) {
      return false;
    }
    if (st === 'teahouse' && (p.col !== cell.col || p.row !== cell.row) && fpCell.structure.type !== 'none') {
      return false;
    }
  }

  if (st === 'archBridge') {
    return isArchBridgeSupported(world, cell.col, cell.row, cell.structure);
  }
  if (st === 'flatBridge' || st === 'zigzagBridge') {
    return isFootBridgeSupported(world, cell.col, cell.row);
  }
  if (st === 'dock') {
    return isDockSupported(world, cell.col, cell.row);
  }

  return true;
}

/**
 * Fixed-point topological integrity pass:
 * - Evicts structures incompatible with current terrain on any footprint cell
 * - Evicts bridges that lost bank abutment support (including 2-cell archBridges & footbridge chains)
 * - Evicts docks floating without adjacent stoneBank
 * - Enforces single pagoda/house per connected islet component
 */
export function enforceWorldStructuralIntegrity(world: JiangnanWorld): {
  readonly world: JiangnanWorld;
  readonly evictedCells: readonly SculptCellCoord[];
} {
  let curr = world;
  const evictedMap = new Map<string, SculptCellCoord>();

  for (let pass = 0; pass < 12; pass += 1) {
    const toClear: SculptCellCoord[] = [];

    for (const cell of curr.cells) {
      if (cell.structure.type === 'none') continue;
      if (!isStructureValidInWorld(curr, cell)) {
        toClear.push({ col: cell.col, row: cell.row });
      }
    }

    // Enforce at most 1 main tower (pagoda/house) per connected islet component
    const visitedIslets = new Set<number>();
    for (const cell of curr.cells) {
      if (cell.terrain !== 'islet') continue;
      const idx = cell.row * curr.cols + cell.col;
      if (visitedIslets.has(idx)) continue;
      const cluster = getConnectedIsletCells(curr, cell.col, cell.row);
      let keptTower = false;
      for (const c of cluster) {
        visitedIslets.add(c.row * curr.cols + c.col);
        if (c.structure.type === 'pagoda' || c.structure.type === 'house') {
          if (!keptTower) {
            keptTower = true;
          } else {
            toClear.push({ col: c.col, row: c.row });
          }
        }
      }
    }

    if (toClear.length === 0) break;

    let changed = false;
    for (const pos of toClear) {
      const next = applyEdit(curr, { kind: 'clearStructure', col: pos.col, row: pos.row });
      if (next !== curr) {
        curr = next;
        changed = true;
        evictedMap.set(`${pos.col},${pos.row}`, pos);
      }
    }
    if (!changed) break;
  }

  return {
    world: curr,
    evictedCells: Object.freeze(Array.from(evictedMap.values())),
  };
}

/**
 * Verifies that every non-empty structure in the world passes both topological support
 * and `canApply` legality when re-placed on its cleared cell.
 */
export function verifyWorldSculptLegality(world: JiangnanWorld): string[] {
  const errors: string[] = [];
  for (const cell of world.cells) {
    if (cell.structure.type === 'none') continue;
    if (!isStructureValidInWorld(world, cell)) {
      errors.push(`invalid-support:${cell.col},${cell.row}:${cell.structure.type}`);
      continue;
    }
    const cleared = applyEdit(world, { kind: 'clearStructure', col: cell.col, row: cell.row });
    const check = canApply(cleared, {
      kind: 'placeStructure',
      col: cell.col,
      row: cell.row,
      structure: cell.structure,
    });
    if (!check.ok) {
      errors.push(`canApply-fail:${cell.col},${cell.row}:${cell.structure.type}:${check.reason ?? ''}`);
    }
  }
  return errors;
}

export function diffWorlds(
  beforeWorld: JiangnanWorld,
  afterWorld: JiangnanWorld,
): {
  readonly diffs: readonly SculptCellDiff[];
  readonly evictedCells: readonly SculptCellCoord[];
  readonly terrainChangedCount: number;
} {
  const diffs: SculptCellDiff[] = [];
  const evictedCells: SculptCellCoord[] = [];
  let terrainChangedCount = 0;

  for (let i = 0; i < beforeWorld.cells.length; i += 1) {
    const b = beforeWorld.cells[i]!;
    const a = afterWorld.cells[i]!;
    const terrainDiff = b.terrain !== a.terrain;
    const structDiff =
      b.structure.type !== a.structure.type ||
      b.structure.facing !== a.structure.facing ||
      b.structure.houseVariant !== a.structure.houseVariant ||
      b.structure.pavilionVariant !== a.structure.pavilionVariant ||
      b.structure.wallWindow !== a.structure.wallWindow ||
      b.structure.spanCells !== a.structure.spanCells ||
      b.structure.offsetX !== a.structure.offsetX ||
      b.structure.offsetZ !== a.structure.offsetZ;

    if (terrainDiff || structDiff) {
      if (terrainDiff) terrainChangedCount += 1;
      if (b.structure.type !== 'none' && a.structure.type === 'none') {
        evictedCells.push(Object.freeze({ col: b.col, row: b.row }));
      }
      diffs.push(
        Object.freeze({
          col: b.col,
          row: b.row,
          beforeTerrain: b.terrain,
          afterTerrain: a.terrain,
          beforeStructure: b.structure,
          afterStructure: a.structure,
        }),
      );
    }
  }

  return {
    diffs: Object.freeze(diffs),
    evictedCells: Object.freeze(evictedCells),
    terrainChangedCount,
  };
}

/**
 * Atomically applies a water-sculpting brush stroke across one or more grid cells:
 * 1. Evicts primary & secondary footprint cells of any structure incompatible with `brush`
 *    (including teahouse 2-cell footprints, operaStage cross-cell overhangs, spanCells=2 houses/bridges)
 * 2. Applies `setTerrain` via `grid.ts` `applyEdit`
 * 3. Runs fixed-point topological integrity pass to evict unsupported bridges/docks/duplicate islet towers
 */
export function applySculptStroke(
  world: JiangnanWorld,
  targets: readonly SculptCellCoord[],
  brush: SculptBrush,
): SculptStrokeResult {
  const seen = new Set<string>();
  const validTargets: SculptCellCoord[] = [];
  for (const t of targets) {
    if (!isInBounds(world, t.col, t.row)) continue;
    const key = `${t.col},${t.row}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cell = getCell(world, t.col, t.row);
    if (cell && cell.terrain !== brush) {
      validTargets.push({ col: t.col, row: t.row });
    }
  }

  if (validTargets.length === 0) {
    return Object.freeze({
      changed: false,
      world,
      diffs: Object.freeze([]),
      evictedCells: Object.freeze([]),
      terrainChangedCount: 0,
    });
  }

  const targetKeys = new Set(validTargets.map((t) => `${t.col},${t.row}`));
  let working = world;

  // 1. Pre-evict any structure whose expanded footprint intersects a target cell and is incompatible with `brush`
  for (const cell of working.cells) {
    if (cell.structure.type === 'none') continue;
    const covered = getExpandedStructureCells(working, cell.col, cell.row, cell.structure);
    const hitsTarget = covered.some((p) => targetKeys.has(`${p.col},${p.row}`));
    if (!hitsTarget) continue;
    if (!isStructureCompatibleWithTerrain(cell.structure.type, brush)) {
      working = applyEdit(working, {
        kind: 'clearStructure',
        col: cell.col,
        row: cell.row,
      });
    }
  }

  // 2. Apply terrain changes through grid.ts applyEdit
  for (const t of validTargets) {
    const currentCell = getCell(working, t.col, t.row);
    if (!currentCell || currentCell.terrain === brush) continue;
    if (
      currentCell.structure.type !== 'none' &&
      !isStructureCompatibleWithTerrain(currentCell.structure.type, brush)
    ) {
      working = applyEdit(working, { kind: 'clearStructure', col: t.col, row: t.row });
    }
    working = applyEdit(working, {
      kind: 'setTerrain',
      col: t.col,
      row: t.row,
      terrain: brush,
    });
  }

  // 3. Enforce topological integrity (unsupported bridges/docks/duplicate islet towers)
  working = enforceWorldStructuralIntegrity(working).world;

  const { diffs, evictedCells, terrainChangedCount } = diffWorlds(world, working);
  return Object.freeze({
    changed: diffs.length > 0,
    world: working,
    diffs,
    evictedCells,
    terrainChangedCount,
  });
}

/**
 * Fast single-cell hover preview to inform the follow ghost tint (青墨 vs 淡朱砂).
 */
export function previewSculptCell(
  world: JiangnanWorld,
  col: number,
  row: number,
  brush: SculptBrush,
): SculptCellPreview {
  if (!isInBounds(world, col, row)) {
    return Object.freeze({
      valid: false,
      changed: false,
      willEvict: false,
      evictedCells: Object.freeze([]),
    });
  }
  const result = applySculptStroke(world, [{ col, row }], brush);
  return Object.freeze({
    valid: true,
    changed: result.changed,
    willEvict: result.evictedCells.length > 0,
    evictedCells: result.evictedCells,
  });
}

/**
 * Applies a sculpted world into AutonomyState without mutating unrelated progression,
 * clearing cooldowns on touched cells and awakening a settled town if new land/islet was opened.
 */
export function applySculptWorldToAutonomyState(
  state: AutonomyState,
  nextWorld: JiangnanWorld,
  diffs: readonly SculptCellDiff[],
): AutonomyState {
  if (nextWorld === state.world) return state;

  const touchedKeys = new Set(diffs.map((d) => `${d.col},${d.row}`));
  const nextCooldowns: Record<string, number> = {};
  for (const [k, until] of Object.entries(state.cellCooldownUntil)) {
    if (!touchedKeys.has(k)) {
      nextCooldowns[k] = until;
    }
  }

  let landTotal = 0;
  let landOccupied = 0;
  for (const cell of nextWorld.cells) {
    if (cell.terrain !== 'water') {
      landTotal += 1;
      if (cell.structure.type !== 'none') landOccupied += 1;
    }
  }
  const landRatio = landTotal > 0 ? landOccupied / landTotal : 0;
  const addedNewLandOrIslet = diffs.some(
    (d) => d.afterTerrain !== 'water' && d.beforeTerrain !== d.afterTerrain,
  );
  const nextSettled =
    state.settled && landRatio >= 0.48 && !addedNewLandOrIslet;

  return Object.freeze({
    ...state,
    world: nextWorld,
    settled: nextSettled,
    cellCooldownUntil: Object.freeze(nextCooldowns),
  });
}

export { EMPTY_STRUCTURE };
