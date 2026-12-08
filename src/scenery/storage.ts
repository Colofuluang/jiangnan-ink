import { GRID_COLS, GRID_ROWS } from '../world/grid';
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
  if (!isPlainObject(raw.found)) return null;
  if (!Array.isArray(raw.hints)) return null;

  const validatedFound: Record<string, SceneryFoundRecord> = {};
  for (const [key, entry] of Object.entries(raw.found)) {
    if (!isValidSceneId(key)) return null;
    if (!isPlainObject(entry)) return null;
    if (!isValidIsoTimestamp(entry.at)) return null;
    if (!isValidAnchorCoord(entry.anchor, bounds)) return null;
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
    found: validatedFound,
    hints: validatedHints,
  };
}

export function loadScenerySave(
  storage: StorageLike | null = getDefaultStorage(),
  bounds: GridBounds = DEFAULT_BOUNDS,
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
    const validated = validateScenerySave(parsed, bounds);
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
  const validated = validateScenerySave(data, bounds);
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
      version: SCENERY_SCHEMA_VERSION,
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
  const cleaned = search.startsWith('?') ? search.slice(1) : search;
  if (!cleaned) return null;
  for (const pair of cleaned.split('&')) {
    const eq = pair.indexOf('=');
    const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
    if (rawKey !== 'scenery') continue;
    const rawVal = eq >= 0 ? pair.slice(eq + 1) : '';
    const val = decodeURIComponent(rawVal).trim().toLowerCase();
    if (val === 'reset' || val === 'all') {
      return val;
    }
  }
  return null;
}

/**
 * Parses ?sceneryDebug=1|true without touching DOM.
 */
export function parseSceneryDebugParam(search: string): boolean {
  const cleaned = search.startsWith('?') ? search.slice(1) : search;
  if (!cleaned) return false;
  for (const pair of cleaned.split('&')) {
    const eq = pair.indexOf('=');
    const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
    if (rawKey !== 'sceneryDebug') continue;
    const rawVal = eq >= 0 ? pair.slice(eq + 1) : '';
    const val = decodeURIComponent(rawVal).trim().toLowerCase();
    return val === '1' || val === 'true';
  }
  return false;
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
  const loaded = loadScenerySave(storage, bounds);
  return {
    data: loaded.data,
    source: loaded.fromStorage ? 'storage' : 'empty',
    recoveredFromError: loaded.recoveredFromError,
    persistAllowed: true,
  };
}
