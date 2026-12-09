import { GRID_COLS, GRID_ROWS, GRID_SIZE, LEGACY_GRID_SIZE, V2_GRID_SIZE } from '../world/grid';
import { isValidSceneId, SCENE_ID_LIST } from './catalog';
import {
  GridCoord,
  SCENERY_SCHEMA_VERSION,
  SceneHit,
  SceneId,
  SceneryFoundRecord,
  ScenerySaveData,
} from './types';

export const SCENERY_STORAGE_KEY = 'jiangnan-ink:scenery';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface GridBounds {
  readonly cols: number;
  readonly rows: number;
}

export interface LoadSceneryResult {
  readonly data: ScenerySaveData;
  readonly source: 'storage' | 'empty' | 'url-reset' | 'url-all';
  readonly recoveredFromError: boolean;
  readonly persistAllowed: boolean;
}

export type SceneryUrlMode = 'reset' | 'all' | null;

const DEFAULT_BOUNDS: GridBounds = { cols: GRID_COLS, rows: GRID_ROWS };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getDefaultStorage(): StorageLike | null {
  try {
    const maybe = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (
      maybe &&
      typeof maybe.getItem === 'function' &&
      typeof maybe.setItem === 'function'
    ) {
      return maybe;
    }
    return null;
  } catch {
    return null;
  }
}

export function createEmptyScenerySave(): ScenerySaveData {
  return {
    version: SCENERY_SCHEMA_VERSION,
    gridSize: GRID_SIZE,
    found: {},
    hints: [],
  };
}

export function createAllFoundScenerySave(
  nowIso: string = new Date().toISOString(),
  anchors?: ReadonlyMap<SceneId, GridCoord>,
): ScenerySaveData {
  const found: Record<string, SceneryFoundRecord> = {};
  for (const id of SCENE_ID_LIST) {
    const anchor = anchors?.get(id) ?? [Math.floor(GRID_COLS / 2), Math.floor(GRID_ROWS / 2)];
    found[id] = {
      at: nowIso,
      anchor: [anchor[0], anchor[1]],
    };
  }
  return {
    version: SCENERY_SCHEMA_VERSION,
    gridSize: GRID_SIZE,
    found,
    hints: [],
  };
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return false;
  return Number.isFinite(Date.parse(trimmed));
}

function isValidAnchorCoord(value: unknown, bounds: GridBounds): value is GridCoord {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const col: unknown = value[0];
  const row: unknown = value[1];
  return (
    typeof col === 'number' &&
    typeof row === 'number' &&
    Number.isInteger(col) &&
    Number.isInteger(row) &&
    col >= 0 &&
    col < bounds.cols &&
    row >= 0 &&
    row < bounds.rows
  );
}

/**
 * Strictly validates a parsed JSON payload against the ScenerySaveData v1 contract.
 * Returns null on any schema violation so callers cleanly fall back to an empty album.
 */
export function validateScenerySave(
  raw: unknown,
  bounds: GridBounds = DEFAULT_BOUNDS,
): ScenerySaveData | null {
  if (!isPlainObject(raw)) return null;
  if (raw.version !== SCENERY_SCHEMA_VERSION) return null;
  if (raw.gridSize !== undefined && ![LEGACY_GRID_SIZE, V2_GRID_SIZE, GRID_SIZE].includes(raw.gridSize as number)) return null;
  if (!isPlainObject(raw.found)) return null;
  if (!Array.isArray(raw.hints)) return null;

  const validatedFound: Record<string, SceneryFoundRecord> = {};
  for (const [key, entry] of Object.entries(raw.found)) {
    if (!isValidSceneId(key)) return null;
    if (!isPlainObject(entry)) return null;
    if (!isValidIsoTimestamp(entry.at)) return null;
    if (!isValidAnchorCoord(entry.anchor, raw.gridSize === undefined ? bounds : { cols: Math.min(bounds.cols, raw.gridSize as number), rows: Math.min(bounds.rows, raw.gridSize as number) })) return null;
    validatedFound[key] = {
      at: entry.at.trim(),
      anchor: [entry.anchor[0], entry.anchor[1]],
    };
  }

  const seenHints = new Set<SceneId>();
  const validatedHints: SceneId[] = [];
  for (const item of raw.hints) {
    if (!isValidSceneId(item)) return null;
    if (!seenHints.has(item)) {
      seenHints.add(item);
      validatedHints.push(item);
    }
  }

  return {
    version: SCENERY_SCHEMA_VERSION,
    ...(raw.gridSize !== undefined ? { gridSize: raw.gridSize as number } : {}),
    found: validatedFound,
    hints: validatedHints,
  };
}

/** Normalize a proven source frame without any storage side effects. */
function normalizeSceneryCoordinates(raw: unknown, sourceSize: number): ScenerySaveData | null {
  if (!isPlainObject(raw)) return null;
  const frame = typeof raw.gridSize === 'number' ? raw.gridSize : sourceSize;
  if (![LEGACY_GRID_SIZE, V2_GRID_SIZE, GRID_SIZE].includes(frame)) return null;
  const save = validateScenerySave(raw, { cols: frame, rows: frame });
  if (!save) return null;
  const offset = (GRID_SIZE - frame) / 2;
  const found = Object.fromEntries(Object.entries(save.found).map(([id, record]) =>
    [id, { ...record, anchor: [record.anchor[0] + offset, record.anchor[1] + offset] as const }],
  ));
  return { ...save, gridSize: GRID_SIZE, found };
}

/** Called only on an allowed editable load or explicitly confirmed clone. */
export function migrateSceneryAnchors(sourceSize: number, storage: StorageLike): boolean {
  try {
    const text = storage.getItem(SCENERY_STORAGE_KEY);
    if (text === null) return true;
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return true; }
    if (isPlainObject(raw) && raw.gridSize === GRID_SIZE) return true;
    const normalized = normalizeSceneryCoordinates(raw, sourceSize);
    return saveScenerySave(normalized ?? createEmptyScenerySave(), storage);
  } catch { return false; }
}

export function loadScenerySave(
  storage: StorageLike | null = getDefaultStorage(),
  bounds: GridBounds = DEFAULT_BOUNDS,
  sourceSize?: number,
): { readonly data: ScenerySaveData; readonly recoveredFromError: boolean; readonly fromStorage: boolean } {
  if (!storage) {
    return { data: createEmptyScenerySave(), recoveredFromError: false, fromStorage: false };
  }
  try {
    const rawText = storage.getItem(SCENERY_STORAGE_KEY);
    if (rawText === null) {
      return { data: createEmptyScenerySave(), recoveredFromError: false, fromStorage: false };
    }
    const parsed: unknown = JSON.parse(rawText);
    const validated = sourceSize === undefined ? validateScenerySave(parsed, bounds) : normalizeSceneryCoordinates(parsed, sourceSize);
    if (!validated) {
      return { data: createEmptyScenerySave(), recoveredFromError: true, fromStorage: false };
    }
    return { data: validated, recoveredFromError: false, fromStorage: true };
  } catch {
    return { data: createEmptyScenerySave(), recoveredFromError: true, fromStorage: false };
  }
}

export function saveScenerySave(
  data: ScenerySaveData,
  storage: StorageLike | null = getDefaultStorage(),
  bounds: GridBounds = DEFAULT_BOUNDS,
): boolean {
  if (!storage) return false;
  const validated = validateScenerySave({ ...data, gridSize: data.gridSize ?? GRID_SIZE }, bounds);
  if (!validated) return false;
  try {
    storage.setItem(SCENERY_STORAGE_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

/**
 * Purely merges newly detected SceneHits into an existing ScenerySaveData.
 * Each sceneId is recorded at most once (existing records keep their original timestamp & anchor).
 */
export function recordSceneHits(
  save: ScenerySaveData,
  hits: readonly SceneHit[],
  nowIso: string = new Date().toISOString(),
): { readonly next: ScenerySaveData; readonly newlyFound: readonly SceneHit[] } {
  const newlyFound: SceneHit[] = [];
  let nextFound: Record<string, SceneryFoundRecord> | null = null;

  for (const hit of hits) {
    if (!isValidSceneId(hit.sceneId)) continue;
    const alreadyInBase = Object.prototype.hasOwnProperty.call(save.found, hit.sceneId);
    const alreadyInNext =
      nextFound !== null && Object.prototype.hasOwnProperty.call(nextFound, hit.sceneId);
    if (alreadyInBase || alreadyInNext) continue;

    if (!nextFound) {
      nextFound = { ...save.found };
    }
    nextFound[hit.sceneId] = {
      at: nowIso,
      anchor: [hit.anchor[0], hit.anchor[1]],
    };
    newlyFound.push(hit);
  }

  if (!nextFound) {
    return { next: save, newlyFound };
  }

  return {
    next: {
      ...save,
      found: nextFound,
      hints: save.hints,
    },
    newlyFound,
  };
}

/**
 * Parses ?scenery=reset|all without touching DOM (operates on a raw query string).
 */
export function parseSceneryModeParam(search: string): SceneryUrlMode {
  const val = new URLSearchParams(search).get('scenery')?.trim().toLowerCase();
  return val === 'reset' || val === 'all' ? val : null;
}

/**
 * Parses ?sceneryDebug=1|true without touching DOM.
 */
export function parseSceneryDebugParam(search: string): boolean {
  const val = new URLSearchParams(search).get('sceneryDebug')?.trim().toLowerCase();
  return val === '1' || val === 'true';
}

/**
 * Loads session scenery state respecting URL overrides (?scenery=reset|all).
 * URL overrides are strictly session-only and NEVER write to localStorage.
 */
export function loadSessionScenery(
  search: string,
  storage: StorageLike | null = getDefaultStorage(),
  bounds: GridBounds = DEFAULT_BOUNDS,
  nowIso: string = new Date().toISOString(),
  sourceSize?: number,
): LoadSceneryResult {
  const mode = parseSceneryModeParam(search);
  if (mode === 'reset') {
    return {
      data: createEmptyScenerySave(),
      source: 'url-reset',
      recoveredFromError: false,
      persistAllowed: false,
    };
  }
  if (mode === 'all') {
    return {
      data: createAllFoundScenerySave(nowIso),
      source: 'url-all',
      recoveredFromError: false,
      persistAllowed: false,
    };
  }
  const loaded = loadScenerySave(storage, bounds, sourceSize);
  return {
    data: loaded.data,
    source: loaded.fromStorage ? 'storage' : 'empty',
    recoveredFromError: loaded.recoveredFromError,
    persistAllowed: true,
  };
}
