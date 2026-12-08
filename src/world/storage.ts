import { createDefaultTown } from './blueprints';
import {
  CELL_SIZE,
  CellStructure,
  EMPTY_STRUCTURE,
  Facing,
  GRID_COLS,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Z,
  GRID_ROWS,
  HouseVariant,
  getStructureFootprint,
  PavilionVariant,
  isStructureCompatibleWithTerrain,
  JiangnanCell,
  JiangnanWorld,
  LEGACY_GRID_SIZE,
  LEGACY_GRID_OFFSET,
  createBaseWorld,
  StructureType,
  TerrainType,
  WallWindowStyle,
  WORLD_SCHEMA_VERSION,
} from './grid';

export const WORLD_STORAGE_KEY = 'jiangnan-ink:world:v2';
export const LEGACY_STORAGE_KEY = 'jiangnan-ink:world:v1';

const VALID_TERRAINS = new Set<TerrainType>(['water', 'stoneBank', 'islet']);
const VALID_STRUCTURES = new Set<StructureType>([
  'none',
  'house',
  'teahouse',
  'operaStage',
  'watersideCorridor',
  'pavilion',
  'courtyardWall',
  'archBridge',
  'zigzagBridge',
  'flatBridge',
  'paifang',
  'dock',
  'pagoda',
  'willow',
  'peach',
  'lotus',
  'bamboo',
  'taihuRock',
  'stoneLantern',
]);
const VALID_FACINGS = new Set<Facing>(['N', 'E', 'S', 'W']);
const VALID_HOUSE_VARIANTS = new Set<HouseVariant>([
  'front2F',
  'teahouse1F',
  'back2F',
  'cottage1F',
  'balcony2F',
  'shopResidence',
]);
const VALID_WALL_WINDOWS = new Set<WallWindowStyle>([
  'octagon',
  'circle',
  'none',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateStructure(
  raw: unknown,
  terrain: TerrainType,
): CellStructure | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const rawType = raw.type;
  if (
    typeof rawType !== 'string' ||
    !VALID_STRUCTURES.has(rawType as StructureType)
  ) {
    return null;
  }
  const type = rawType as StructureType;

  if (!isStructureCompatibleWithTerrain(type, terrain)) {
    return null;
  }

  let facing: Facing | undefined;
  if (raw.facing !== undefined) {
    if (
      typeof raw.facing !== 'string' ||
      !VALID_FACINGS.has(raw.facing as Facing)
    ) {
      return null;
    }
    facing = raw.facing as Facing;
  }

  let houseVariant: HouseVariant | undefined;
  if (raw.houseVariant !== undefined) {
    if (
      typeof raw.houseVariant !== 'string' ||
      !VALID_HOUSE_VARIANTS.has(raw.houseVariant as HouseVariant)
    ) {
      return null;
    }
    houseVariant = raw.houseVariant as HouseVariant;
  }

  let pavilionVariant: PavilionVariant | undefined;
  if (raw.pavilionVariant !== undefined) {
    if (raw.pavilionVariant !== 'square' && raw.pavilionVariant !== 'hexagon') return null;
    pavilionVariant = raw.pavilionVariant;
  }

  let wallWindow: WallWindowStyle | undefined;
  if (raw.wallWindow !== undefined) {
    if (
      typeof raw.wallWindow !== 'string' ||
      !VALID_WALL_WINDOWS.has(raw.wallWindow as WallWindowStyle)
    ) {
      return null;
    }
    wallWindow = raw.wallWindow as WallWindowStyle;
  }

  let spanCells: 1 | 2 | undefined;
  if (raw.spanCells !== undefined) {
    if (raw.spanCells !== 1 && raw.spanCells !== 2) {
      return null;
    }
    spanCells = raw.spanCells;
  }

  const maxOffset = CELL_SIZE * 0.5;
  let offsetX: number | undefined;
  if (raw.offsetX !== undefined) {
    if (
      typeof raw.offsetX !== 'number' ||
      !Number.isFinite(raw.offsetX) ||
      Math.abs(raw.offsetX) > maxOffset
    ) {
      return null;
    }
    offsetX = raw.offsetX;
  }

  let offsetZ: number | undefined;
  if (raw.offsetZ !== undefined) {
    if (
      typeof raw.offsetZ !== 'number' ||
      !Number.isFinite(raw.offsetZ) ||
      Math.abs(raw.offsetZ) > maxOffset
    ) {
      return null;
    }
    offsetZ = raw.offsetZ;
  }

  if (type === 'none') return EMPTY_STRUCTURE;
  return Object.freeze({
    type,
    ...(facing !== undefined ? { facing } : {}),
    ...(houseVariant !== undefined ? { houseVariant } : {}),
    ...(pavilionVariant !== undefined ? { pavilionVariant } : {}),
    ...(wallWindow !== undefined ? { wallWindow } : {}),
    ...(spanCells !== undefined ? { spanCells } : {}),
    ...(offsetX !== undefined ? { offsetX } : {}),
    ...(offsetZ !== undefined ? { offsetZ } : {}),
  });
}

/**
 * Validate the complete source schema before sanitizing/migrating; never repair partial saves.
 * Returns a fresh, frozen, sanitized JiangnanWorld or null on any mismatch.
 */
export function validateWorldPayload(raw: unknown): JiangnanWorld | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const legacy = raw.version === 1;
  const cols = legacy ? LEGACY_GRID_SIZE : GRID_COLS;
  const rows = legacy ? LEGACY_GRID_SIZE : GRID_ROWS;
  if (
    (!legacy && raw.version !== WORLD_SCHEMA_VERSION) ||
    raw.cols !== cols ||
    raw.rows !== rows ||
    raw.cellSize !== CELL_SIZE ||
    raw.originX !== (legacy ? -54 : GRID_ORIGIN_X) ||
    raw.originZ !== (legacy ? -63 : GRID_ORIGIN_Z)
  ) {
    return null;
  }

  if (!Array.isArray(raw.cells) || raw.cells.length !== cols * rows) {
    return null;
  }

  const sanitizedCells: JiangnanCell[] = [];
  for (let i = 0; i < raw.cells.length; i += 1) {
    const entry: unknown = raw.cells[i];
    if (!isPlainObject(entry)) {
      return null;
    }

    const expectedCol = i % cols;
    const expectedRow = Math.floor(i / cols);
    if (entry.col !== expectedCol || entry.row !== expectedRow) {
      return null;
    }

    if (
      typeof entry.terrain !== 'string' ||
      !VALID_TERRAINS.has(entry.terrain as TerrainType)
    ) {
      return null;
    }
    const terrain = entry.terrain as TerrainType;

    const structure = validateStructure(entry.structure, terrain);
    if (!structure) {
      return null;
    }

    sanitizedCells.push(
      Object.freeze({
        col: expectedCol,
        row: expectedRow,
        terrain,
        structure,
      }),
    );
  }

  const reserved = new Set<string>();
  for (const cell of sanitizedCells) {
    if (cell.structure.type !== 'teahouse') continue;
    for (const p of getStructureFootprint(cell.col, cell.row, cell.structure)) {
      const target = p.col >= 0 && p.row >= 0 && p.col < cols && p.row < rows ? sanitizedCells[p.row * cols + p.col] : null;
      const key = `${p.col},${p.row}`;
      if (!target || !isStructureCompatibleWithTerrain('teahouse', target.terrain) || reserved.has(key) ||
        ((p.col !== cell.col || p.row !== cell.row) && target.structure.type !== 'none')) return null;
      reserved.add(key);
    }
  }

  if (legacy) {
    const cells = [...createBaseWorld(() => 'water').cells];
    for (const cell of sanitizedCells) {
      const col = cell.col + LEGACY_GRID_OFFSET;
      const row = cell.row + LEGACY_GRID_OFFSET;
      cells[row * GRID_COLS + col] = Object.freeze({ ...cell, col, row });
    }
    return Object.freeze({ ...createBaseWorld(() => 'water'), cells: Object.freeze(cells) });
  }

  return Object.freeze({
    version: WORLD_SCHEMA_VERSION,
    cols: GRID_COLS,
    rows: GRID_ROWS,
    cellSize: CELL_SIZE,
    originX: GRID_ORIGIN_X,
    originZ: GRID_ORIGIN_Z,
    cells: Object.freeze(sanitizedCells),
  });
}

export interface LoadWorldResult {
  readonly world: JiangnanWorld;
  readonly source: 'storage' | 'default';
  readonly recoveredFromError: boolean;
}

/**
 * Loads the persisted JiangnanWorld from localStorage with strict schema validation.
 * Automatically falls back to createDefaultTown() on missing, tampered, or invalid data.
 */
export function loadSavedWorld(): LoadWorldResult {
  try {
    const v2 = window.localStorage.getItem(WORLD_STORAGE_KEY);
    const rawText = v2 ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawText === null) {
      return {
        world: createDefaultTown(),
        source: 'default',
        recoveredFromError: false,
      };
    }

    const parsed: unknown = JSON.parse(rawText);
    const validated = validateWorldPayload(parsed);
    if (!validated) {
      return {
        world: createDefaultTown(),
        source: 'default',
        recoveredFromError: true,
      };
    }

    // Keep v1 untouched as a backup, even when quota/privacy settings block the v2 write.
    if (v2 === null) saveWorld(validated);
    return {
      world: validated,
      source: 'storage',
      recoveredFromError: false,
    };
  } catch {
    return {
      world: createDefaultTown(),
      source: 'default',
      recoveredFromError: true,
    };
  }
}

/**
 * Persists a validated JiangnanWorld snapshot to localStorage.
 */
export function saveWorld(world: JiangnanWorld): boolean {
  try {
    const validated = validateWorldPayload(world);
    if (!validated) {
      return false;
    }
    window.localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears the persisted world so the next load restores the classic default Jiangnan water town.
 */
export function clearSavedWorld(): boolean {
  try {
    window.localStorage.removeItem(WORLD_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
