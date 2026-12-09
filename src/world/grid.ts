export const GRID_SIZE = 40;
export const GRID_COLS = GRID_SIZE;
export const GRID_ROWS = GRID_SIZE;
export const CELL_SIZE = 6;
/** Historical blueprint coordinates and deterministic variation stay anchored to v1. */
export const LEGACY_GRID_SIZE = 18;
export const V2_GRID_SIZE = 32;
export const V2_GRID_OFFSET = (GRID_SIZE - V2_GRID_SIZE) / 2;
export const LEGACY_GRID_OFFSET = (GRID_SIZE - LEGACY_GRID_SIZE) / 2;

/**
 * Preserve the historical world center (0, -9); expanding preserves the center and
 * shifts the origin by whole cells and keeps all migrated object/camera coordinates fixed.
 */
export const GRID_ORIGIN_X = -GRID_SIZE * CELL_SIZE / 2;
export const GRID_ORIGIN_Z = GRID_ORIGIN_X - CELL_SIZE * 1.5;

export const WORLD_SCHEMA_VERSION = 3 as const;

export type TerrainType = 'water' | 'stoneBank' | 'islet';

export type Facing = 'N' | 'E' | 'S' | 'W';

export type StructureType =
  | 'none'
  | 'house'
  | 'teahouse'
  | 'operaStage'
  | 'watersideCorridor'
  | 'pavilion'
  | 'courtyardWall'
  | 'archBridge'
  | 'zigzagBridge'
  | 'flatBridge'
  | 'paifang'
  | 'dock'
  | 'pagoda'
  | 'willow'
  | 'peach'
  | 'lotus'
  | 'bamboo'
  | 'taihuRock'
  | 'stoneLantern';

export type HouseVariant = 'front2F' | 'teahouse1F' | 'back2F'
  | 'cottage1F' | 'balcony2F' | 'shopResidence';

export type PavilionVariant = 'square' | 'hexagon';
export type JiangnanBuildingType = 'teahouse' | 'operaStage' | 'watersideCorridor' | 'pavilion';
export type BridgeGardenType =
  | 'zigzagBridge'
  | 'flatBridge'
  | 'paifang'
  | 'dock'
  | 'bamboo'
  | 'taihuRock'
  | 'stoneLantern';

export function isJiangnanBuilding(type: StructureType): type is JiangnanBuildingType {
  return type === 'teahouse' || type === 'operaStage' || type === 'watersideCorridor' || type === 'pavilion';
}

export function isBridgeGardenType(type: StructureType): type is BridgeGardenType {
  return (
    type === 'zigzagBridge' ||
    type === 'flatBridge' ||
    type === 'paifang' ||
    type === 'dock' ||
    type === 'bamboo' ||
    type === 'taihuRock' ||
    type === 'stoneLantern'
  );
}

export type WallWindowStyle = 'octagon' | 'circle' | 'none';

export interface CellStructure {
  readonly type: StructureType;
  readonly facing?: Facing;
  readonly houseVariant?: HouseVariant;
  readonly pavilionVariant?: PavilionVariant;
  readonly wallWindow?: WallWindowStyle;
  /** Number of 6m cells along the main span/ridge (default 1; 2 for classic longhouses/bridges). */
  readonly spanCells?: 1 | 2;
  /** Optional fine metric offset within [-3, +3] for authentic Jiangnan setback rhythm. */
  readonly offsetX?: number;
  readonly offsetZ?: number;
}

export interface JiangnanCell {
  readonly col: number;
  readonly row: number;
  readonly terrain: TerrainType;
  readonly structure: CellStructure;
}

export interface JiangnanWorld {
  readonly version: typeof WORLD_SCHEMA_VERSION;
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly originX: number;
  readonly originZ: number;
  readonly cells: readonly JiangnanCell[];
}

export type WorldEditAction =
  | {
      readonly kind: 'setTerrain';
      readonly col: number;
      readonly row: number;
      readonly terrain: TerrainType;
    }
  | {
      readonly kind: 'placeStructure';
      readonly col: number;
      readonly row: number;
      readonly structure: CellStructure;
    }
  | {
      readonly kind: 'clearStructure';
      readonly col: number;
      readonly row: number;
    };

export interface EditValidationResult {
  readonly ok: boolean;
  readonly reason?: string;
}

export const EMPTY_STRUCTURE: CellStructure = Object.freeze({ type: 'none' });

export function isInBounds(
  world: Pick<JiangnanWorld, 'cols' | 'rows'>,
  col: number,
  row: number,
): boolean {
  return (
    Number.isInteger(col) &&
    Number.isInteger(row) &&
    col >= 0 &&
    col < world.cols &&
    row >= 0 &&
    row < world.rows
  );
}

export function getCellIndex(
  world: Pick<JiangnanWorld, 'cols'>,
  col: number,
  row: number,
): number {
  return row * world.cols + col;
}

export function getCell(
  world: JiangnanWorld,
  col: number,
  row: number,
): JiangnanCell | null {
  if (!isInBounds(world, col, row)) {
    return null;
  }
  return world.cells[getCellIndex(world, col, row)] ?? null;
}

/**
 * Returns the world-space center (x, z) of grid cell (col, row).
 */
export function gridToWorld(
  world: Pick<JiangnanWorld, 'cellSize' | 'originX' | 'originZ'>,
  col: number,
  row: number,
): { x: number; z: number } {
  return {
    x: world.originX + (col + 0.5) * world.cellSize,
    z: world.originZ + (row + 0.5) * world.cellSize,
  };
}

/**
 * Converts a world-space (x, z) coordinate into its containing grid cell, or null if outside.
 */
export function worldToGrid(
  world: Pick<JiangnanWorld, 'cols' | 'rows' | 'cellSize' | 'originX' | 'originZ'>,
  x: number,
  z: number,
): { col: number; row: number } | null {
  const col = Math.floor((x - world.originX) / world.cellSize);
  const row = Math.floor((z - world.originZ) / world.cellSize);
  if (!isInBounds(world, col, row)) {
    return null;
  }
  return { col, row };
}

export function facingToRadians(facing: Facing = 'E'): number {
  switch (facing) {
    case 'N':
      return Math.PI;
    case 'E':
      return Math.PI / 2;
    case 'S':
      return 0;
    case 'W':
      return -Math.PI / 2;
  }
}

/** Tea balconies span two ridge cells; implicit reservations keep old save cells untouched. */
export function getStructureFootprint(col: number, row: number, structure: CellStructure): Array<{ col: number; row: number }> {
  if (structure.type !== 'teahouse') return [{ col, row }];
  const ns = (structure.facing ?? 'S') === 'S' || structure.facing === 'N';
  const cx = (ns ? CELL_SIZE / 2 : 0) + (structure.offsetX ?? 0);
  const cz = (ns ? 0 : CELL_SIZE / 2) + (structure.offsetZ ?? 0);
  const hx = ns ? 4.15 : 2.14, hz = ns ? 2.14 : 4.15;
  const result: Array<{ col: number; row: number }> = [];
  for (let r = Math.floor((cz - hz + CELL_SIZE / 2) / CELL_SIZE); r <= Math.floor((cz + hz + CELL_SIZE / 2) / CELL_SIZE); r++) {
    for (let c = Math.floor((cx - hx + CELL_SIZE / 2) / CELL_SIZE); c <= Math.floor((cx + hx + CELL_SIZE / 2) / CELL_SIZE); c++) result.push({ col: col + c, row: row + r });
  }
  return result;
}

function reservedByTeahouse(world: JiangnanWorld, col: number, row: number): boolean {
  return world.cells.some(c => c.structure.type === 'teahouse' && getStructureFootprint(c.col, c.row, c.structure).some(p => p.col === col && p.row === row));
}

export function isStructureCompatibleWithTerrain(
  structureType: StructureType,
  terrain: TerrainType,
): boolean {
  switch (structureType) {
    case 'none':
      return true;
    case 'house':
    case 'teahouse':
    case 'operaStage':
    case 'watersideCorridor':
    case 'pavilion':
      return terrain === 'stoneBank' || terrain === 'islet';
    case 'courtyardWall':
      return terrain === 'stoneBank';
    case 'pagoda':
      return terrain === 'islet';
    case 'willow':
    case 'peach':
    case 'paifang':
    case 'bamboo':
    case 'taihuRock':
    case 'stoneLantern':
      return terrain === 'stoneBank' || terrain === 'islet';
    case 'archBridge':
    case 'zigzagBridge':
    case 'flatBridge':
    case 'dock':
    case 'lotus':
      return terrain === 'water';
  }
}

/**
 * Returns all 4-connected 'islet' cells belonging to the same river islet as (col, row).
 */
export function getConnectedIsletCells(
  world: JiangnanWorld,
  col: number,
  row: number,
): JiangnanCell[] {
  const start = getCell(world, col, row);
  if (!start || start.terrain !== 'islet') {
    return [];
  }

  const visited = new Set<number>([getCellIndex(world, col, row)]);
  const queue: JiangnanCell[] = [start];
  const cluster: JiangnanCell[] = [];
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  while (queue.length > 0) {
    const curr = queue.shift();
    if (!curr) {
      continue;
    }
    cluster.push(curr);
    for (const [dc, dr] of offsets) {
      const nb = getCell(world, curr.col + dc, curr.row + dr);
      if (!nb || nb.terrain !== 'islet') {
        continue;
      }
      const nIdx = getCellIndex(world, nb.col, nb.row);
      if (!visited.has(nIdx)) {
        visited.add(nIdx);
        queue.push(nb);
      }
    }
  }

  return cluster;
}

function hasAdjacentTerrain(
  world: JiangnanWorld,
  col: number,
  row: number,
  target: TerrainType,
): boolean {
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dc, dr] of offsets) {
    const neighbor = getCell(world, col + dc, row + dr);
    if (neighbor && neighbor.terrain === target) {
      return true;
    }
  }
  return false;
}

/**
 * Validates whether a single edit action is legally applicable to the immutable world.
 */
export function canApply(
  world: JiangnanWorld,
  action: WorldEditAction,
): EditValidationResult {
  const cell = getCell(world, action.col, action.row);
  if (!cell) {
    return { ok: false, reason: '超出水乡营造边界' };
  }

  if (action.kind === 'clearStructure') {
    if (cell.structure.type === 'none') {
      return { ok: false, reason: '该格暂无可拆除景物' };
    }
    return { ok: true };
  }

  if (action.kind === 'setTerrain') {
    if (reservedByTeahouse(world, action.col, action.row) && !isStructureCompatibleWithTerrain('teahouse', action.terrain)) {
      return { ok: false, reason: '请先拆除占用该格的茶楼' };
    }
    if (!isStructureCompatibleWithTerrain(cell.structure.type, action.terrain)) {
      return {
        ok: false,
        reason: '请先拆除该格现有建筑或景物，再改变水陆地形',
      };
    }
    return { ok: true };
  }

  // placeStructure
  const { structure } = action;
  if (structure.type === 'none') {
    return { ok: false, reason: '请使用拆除操作清空该格' };
  }

  if (
    structure.offsetX !== undefined &&
    (!Number.isFinite(structure.offsetX) || Math.abs(structure.offsetX) > CELL_SIZE * 0.5)
  ) {
    return { ok: false, reason: '横向微调偏移超出单格范围' };
  }
  if (
    structure.offsetZ !== undefined &&
    (!Number.isFinite(structure.offsetZ) || Math.abs(structure.offsetZ) > CELL_SIZE * 0.5)
  ) {
    return { ok: false, reason: '纵向微调偏移超出单格范围' };
  }

  if (!isStructureCompatibleWithTerrain(structure.type, cell.terrain)) {
    if (structure.type === 'pagoda') {
      return { ok: false, reason: '古塔须矗立于水洲高台之上' };
    }
    if (
      structure.type === 'archBridge' ||
      structure.type === 'zigzagBridge' ||
      structure.type === 'flatBridge' ||
      structure.type === 'dock' ||
      structure.type === 'lotus'
    ) {
      return { ok: false, reason: '桥梁、码头与荷塘须置于河道水面' };
    }
    return { ok: false, reason: '建筑与树木须建于青石岸或水洲之上' };
  }

  for (const p of getStructureFootprint(action.col, action.row, structure)) {
    const occupied = getCell(world, p.col, p.row);
    if (!occupied || !isStructureCompatibleWithTerrain(structure.type, occupied.terrain)) {
      return { ok: false, reason: '建筑占地须完整落在可建陆地内' };
    }
    if (occupied.structure.type !== 'none' || reservedByTeahouse(world, p.col, p.row)) {
      return { ok: false, reason: '该格已有建筑或被茶楼占用' };
    }
  }

  if (
    cell.terrain === 'islet' &&
    (structure.type === 'house' || structure.type === 'pagoda')
  ) {
    const isletCluster = getConnectedIsletCells(world, action.col, action.row);
    const hasMainTower = isletCluster.some(
      (c) => c.structure.type === 'pagoda' || c.structure.type === 'house',
    );
    if (hasMainTower) {
      return { ok: false, reason: '同座水洲仅宜立一座主塔' };
    }
  }

  if (structure.type === 'archBridge') {
    if (!hasAdjacentTerrain(world, action.col, action.row, 'stoneBank')) {
      return { ok: false, reason: '单孔拱桥须临近青石驳岸起坡' };
    }
  }

  return { ok: true };
}

/**
 * Pure immutable state transition returning a new JiangnanWorld when the edit is valid.
 */
export function applyEdit(
  world: JiangnanWorld,
  action: WorldEditAction,
): JiangnanWorld {
  const check = canApply(world, action);
  if (!check.ok) {
    return world;
  }

  const idx = getCellIndex(world, action.col, action.row);
  const current = world.cells[idx];
  if (!current) {
    return world;
  }

  let nextCell: JiangnanCell;
  if (action.kind === 'setTerrain') {
    if (current.terrain === action.terrain) {
      return world;
    }
    nextCell = Object.freeze({
      ...current,
      terrain: action.terrain,
    });
  } else if (action.kind === 'clearStructure') {
    nextCell = Object.freeze({
      ...current,
      structure: EMPTY_STRUCTURE,
    });
  } else {
    nextCell = Object.freeze({
      ...current,
      structure: Object.freeze({ ...action.structure }),
    });
  }

  const nextCells = world.cells.slice();
  nextCells[idx] = nextCell;

  return Object.freeze({
    ...world,
    cells: Object.freeze(nextCells),
  });
}

export function createBaseWorld(
  terrainResolver: (col: number, row: number) => TerrainType,
): JiangnanWorld {
  const cells: JiangnanCell[] = [];
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      cells.push(
        Object.freeze({
          col,
          row,
          terrain: terrainResolver(col, row),
          structure: EMPTY_STRUCTURE,
        }),
      );
    }
  }
  return Object.freeze({
    version: WORLD_SCHEMA_VERSION,
    cols: GRID_COLS,
    rows: GRID_ROWS,
    cellSize: CELL_SIZE,
    originX: GRID_ORIGIN_X,
    originZ: GRID_ORIGIN_Z,
    cells: Object.freeze(cells),
  });
}
