import { migrateSceneryAnchors } from '../scenery/storage';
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
  GRID_SIZE,
  V2_GRID_SIZE,
  createBaseWorld,
  StructureType,
  TerrainType,
  WallWindowStyle,
  WORLD_SCHEMA_VERSION,
} from './grid';

export const WORLD_STORAGE_KEY = 'jiangnan-ink:world:v3';
export const V2_STORAGE_KEY = 'jiangnan-ink:world:v2';
export function isWorldPersistAllowed(search: string, hash: string): boolean {
  const params = new URLSearchParams(search);
  return !hash.startsWith('#scroll') && !['town', 'season', 'festival', 'scenery', 'people', 'scaffold', 'sceneryDebug', 'outline', 'cam', 'time', 'weather', 'focusProgress', 'mode', 'autonomyPreviewSteps', 'autonomySeed', 'autonomyFast', 'waterway', 'personality', 'focusFast', 'seed', 'build', 'peopleCount', 'lanterns', 'poem', 'poemModal', 'postcard'].some(key => params.has(key));
}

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

  const sourceSize = raw.version === 1 ? LEGACY_GRID_SIZE : raw.version === 2 ? V2_GRID_SIZE : GRID_SIZE;
  const legacy = raw.version === 1 || raw.version === 2;
  const cols = sourceSize;
  const rows = sourceSize;
  if (
    (!legacy && raw.version !== WORLD_SCHEMA_VERSION) ||
    raw.cols !== cols ||
    raw.rows !== rows ||
    raw.cellSize !== CELL_SIZE ||
    raw.originX !== -sourceSize * CELL_SIZE / 2 ||
    raw.originZ !== -sourceSize * CELL_SIZE / 2 - CELL_SIZE * 1.5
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
    const offset = (GRID_SIZE - sourceSize) / 2;
    const cells = [...createBaseWorld(() => 'water').cells];
    for (const cell of sanitizedCells) {
      const col = cell.col + offset;
      const row = cell.row + offset;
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
  readonly migrationPending?: boolean;
  readonly scenerySourceSize?: number;
}

/**
 * Loads the persisted JiangnanWorld from localStorage with strict schema validation.
 * Automatically falls back to createDefaultTown() on missing, tampered, or invalid data.
 */
export function loadSavedWorld(persistAllowed: boolean): LoadWorldResult {
  let scenerySourceSize = V2_GRID_SIZE;
  const fallback = (recoveredFromError: boolean): LoadWorldResult => {
    let migrationPending = false;
    if (persistAllowed) {
      try { migrationPending = !migrateSceneryAnchors(scenerySourceSize, window.localStorage); }
      catch { migrationPending = true; }
    }
    return { world: createDefaultTown(), source: 'default', recoveredFromError, scenerySourceSize, migrationPending };
  };
  try {
    const storage = window.localStorage;
    const v3 = storage.getItem(WORLD_STORAGE_KEY);
    const v2 = v3 === null ? storage.getItem(V2_STORAGE_KEY) : null;
    const sourceVersion = v3 !== null ? 3 : v2 !== null ? 2 : 1;
    scenerySourceSize = sourceVersion === 1 ? LEGACY_GRID_SIZE : V2_GRID_SIZE;
    const rawText = v3 ?? v2 ?? storage.getItem(LEGACY_STORAGE_KEY);
    if (rawText === null) {
      scenerySourceSize = V2_GRID_SIZE; // Albums existed in v2 even before a world was ever saved.
      return fallback(false);
    }

    const parsed: unknown = JSON.parse(rawText);
    const validated = validateWorldPayload(parsed);
    if (!validated) return fallback(true);

    if ((parsed as { version?: unknown }).version !== sourceVersion) {
      return fallback(true);
    }
    // Album first: its coordinate marker makes retries safe if the later world write fails.
    // Never advance v3 while an album write is pending, or the source frame would be lost.
    const migrationPending = persistAllowed &&
      (!migrateSceneryAnchors(scenerySourceSize, storage) || (sourceVersion !== 3 && !saveWorld(validated)));
    return {
      world: validated,
      source: 'storage',
      recoveredFromError: false,
      migrationPending,
      scenerySourceSize,
    };
  } catch {
    return fallback(true);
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
    window.localStorage.removeItem(V2_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
