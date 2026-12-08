export const GRID_COLS = 18;
export const GRID_ROWS = 18;
export const CELL_SIZE = 6;

/**
 * World-space X/Z origin of cell (0, 0)'s north-west corner.
 * - X spans [-54, +54] (18 * 6m): cols 8 & 9 span [-6, +6] = 12m canal width.
 * - Z spans [-63, +45] (18 * 6m): row 1 center = -54 (pagoda islet),
 *   row 4 center = -36 (north bank), row 10 center = 0 (arch bridge),
 *   row 17 spans [+39, +45] (south bank).
 */
export const GRID_ORIGIN_X = -54;
export const GRID_ORIGIN_Z = -63;

export const WORLD_SCHEMA_VERSION = 1 as const;

export type TerrainType = 'water' | 'stoneBank' | 'islet';

export type Facing = 'N' | 'E' | 'S' | 'W';

export type StructureType =
  | 'none'
  | 'house'
  | 'courtyardWall'
  | 'archBridge'
  | 'pagoda'
  | 'willow'
  | 'peach'
  | 'lotus';

export type HouseVariant = 'front2F' | 'teahouse1F' | 'back2F';

export type WallWindowStyle = 'octagon' | 'circle' | 'none';

export interface CellStructure {
  readonly type: StructureType;
  readonly facing?: Facing;
  readonly houseVariant?: HouseVariant;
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

export function isStructureCompatibleWithTerrain(
  structureType: StructureType,
  terrain: TerrainType,
): boolean {
  switch (structureType) {
    case 'none':
      return true;
    case 'house':
      return terrain === 'stoneBank' || terrain === 'islet';
    case 'courtyardWall':
      return terrain === 'stoneBank';
    case 'pagoda':
      return terrain === 'islet';
    case 'willow':
    case 'peach':
      return terrain === 'stoneBank' || terrain === 'islet';
    case 'archBridge':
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
    if (structure.type === 'archBridge' || structure.type === 'lotus') {
      return { ok: false, reason: '拱桥与荷塘须置于河道水面' };
    }
    return { ok: false, reason: '建筑与树木须建于青石岸或水洲之上' };
  }

  if (cell.structure.type !== 'none') {
    return { ok: false, reason: '该格已有建筑或景物' };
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
