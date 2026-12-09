import { ChapterEvent, inferChapter, TownChapter } from './chapters';
import {
  CELL_SIZE,
  Facing,
  GRID_COLS,
  GRID_ROWS,
  HouseVariant,
  PavilionVariant,
  StructureType,
  WallWindowStyle,
  WORLD_SCHEMA_VERSION,
} from '../world/grid';
import { validateWorldPayload } from '../world/storage';
import { createAutonomyState } from './planner';
import {
  AUTONOMY_RECENT_DECISIONS_CAP,
  AUTONOMY_SCHEMA_VERSION,
  AUTONOMY_STORAGE_KEY,
  AutonomyDecision,
  AutonomyDecisionKind,
  AutonomyState,
  CityPersonality,
  VALID_ARTISAN_ROLES,
  VALID_DECISION_KINDS,
  VALID_WATERWAY_ARCHETYPES,
  WaterwayArchetype,
  ArtisanRole,
} from './types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface LoadAutonomyResult {
  readonly state: AutonomyState;
  readonly source: 'storage' | 'fresh' | 'fallback';
  readonly recoveredFromError: boolean;
}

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
const VALID_WALL_WINDOWS = new Set<WallWindowStyle>(['octagon', 'circle', 'none']);
const COOLDOWN_KEY_RE = /^(\d{1,2}),(\d{1,2})$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function hasForbiddenOwnKey(obj: Record<string, unknown>): boolean {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
  }
  return false;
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

function validatePersonality(raw: unknown): CityPersonality | null {
  if (!isPlainObject(raw) || hasForbiddenOwnKey(raw)) return null;
  const m = raw.marketOpera;
  const g = raw.secludedGarden;
  const b = raw.bridgeWaterway;
  if (
    typeof m !== 'number' ||
    typeof g !== 'number' ||
    typeof b !== 'number' ||
    !Number.isFinite(m) ||
    !Number.isFinite(g) ||
    !Number.isFinite(b) ||
    m < 0 ||
    m > 1 ||
    g < 0 ||
    g > 1 ||
    b < 0 ||
    b > 1
  ) {
    return null;
  }
  const sum = m + g + b;
  if (sum < 0.95 || sum > 1.05) return null;
  return Object.freeze({
    marketOpera: Number((m / sum).toFixed(4)),
    secludedGarden: Number((g / sum).toFixed(4)),
    bridgeWaterway: Number((b / sum).toFixed(4)),
  });
}

function validateDecision(raw: unknown): AutonomyDecision | null {
  if (!isPlainObject(raw) || hasForbiddenOwnKey(raw)) return null;
  if (
    typeof raw.step !== 'number' ||
    !Number.isInteger(raw.step) ||
    raw.step < 0 ||
    raw.step > 1_000_000
  ) {
    return null;
  }
  if (
    typeof raw.artisan !== 'string' ||
    !VALID_ARTISAN_ROLES.has(raw.artisan as ArtisanRole)
  ) {
    return null;
  }
  if (
    typeof raw.kind !== 'string' ||
    !VALID_DECISION_KINDS.has(raw.kind as AutonomyDecisionKind)
  ) {
    return null;
  }
  if (
    typeof raw.col !== 'number' ||
    typeof raw.row !== 'number' ||
    !Number.isInteger(raw.col) ||
    !Number.isInteger(raw.row) ||
    raw.col < 0 ||
    raw.col >= GRID_COLS ||
    raw.row < 0 ||
    raw.row >= GRID_ROWS
  ) {
    return null;
  }
  if (
    typeof raw.previousType !== 'string' ||
    !VALID_STRUCTURES.has(raw.previousType as StructureType)
  ) {
    return null;
  }
  if (typeof raw.score !== 'number' || !Number.isFinite(raw.score)) return null;
  if (typeof raw.reason !== 'string' || raw.reason.length === 0 || raw.reason.length > 32) {
    return null;
  }
  if (!isPlainObject(raw.structure) || hasForbiddenOwnKey(raw.structure)) return null;
  const sType = raw.structure.type;
  if (typeof sType !== 'string' || !VALID_STRUCTURES.has(sType as StructureType) || sType === 'none') {
    return null;
  }
  let facing: Facing | undefined;
  if (raw.structure.facing !== undefined) {
    if (typeof raw.structure.facing !== 'string' || !VALID_FACINGS.has(raw.structure.facing as Facing)) {
      return null;
    }
    facing = raw.structure.facing as Facing;
  }
  let houseVariant: HouseVariant | undefined;
  if (raw.structure.houseVariant !== undefined) {
    if (
      typeof raw.structure.houseVariant !== 'string' ||
      !VALID_HOUSE_VARIANTS.has(raw.structure.houseVariant as HouseVariant)
    ) {
      return null;
    }
    houseVariant = raw.structure.houseVariant as HouseVariant;
  }
  let pavilionVariant: PavilionVariant | undefined;
  if (raw.structure.pavilionVariant !== undefined) {
    if (raw.structure.pavilionVariant !== 'square' && raw.structure.pavilionVariant !== 'hexagon') {
      return null;
    }
    pavilionVariant = raw.structure.pavilionVariant;
  }
  let wallWindow: WallWindowStyle | undefined;
  if (raw.structure.wallWindow !== undefined) {
    if (
      typeof raw.structure.wallWindow !== 'string' ||
      !VALID_WALL_WINDOWS.has(raw.structure.wallWindow as WallWindowStyle)
    ) {
      return null;
    }
    wallWindow = raw.structure.wallWindow as WallWindowStyle;
  }
  let spanCells: 1 | 2 | undefined;
  if (raw.structure.spanCells !== undefined) {
    if (raw.structure.spanCells !== 1 && raw.structure.spanCells !== 2) return null;
    spanCells = raw.structure.spanCells;
  }
  let offsetX: number | undefined;
  if (raw.structure.offsetX !== undefined) {
    if (
      typeof raw.structure.offsetX !== 'number' ||
      !Number.isFinite(raw.structure.offsetX) ||
      Math.abs(raw.structure.offsetX) > CELL_SIZE * 0.5
    ) {
      return null;
    }
    offsetX = raw.structure.offsetX;
  }
  let offsetZ: number | undefined;
  if (raw.structure.offsetZ !== undefined) {
    if (
      typeof raw.structure.offsetZ !== 'number' ||
      !Number.isFinite(raw.structure.offsetZ) ||
      Math.abs(raw.structure.offsetZ) > CELL_SIZE * 0.5
    ) {
      return null;
    }
    offsetZ = raw.structure.offsetZ;
  }

  return Object.freeze({
    step: raw.step,
    artisan: raw.artisan as ArtisanRole,
    kind: raw.kind as AutonomyDecisionKind,
    col: raw.col,
    row: raw.row,
    structure: Object.freeze({
      type: sType as StructureType,
      ...(facing !== undefined ? { facing } : {}),
      ...(houseVariant !== undefined ? { houseVariant } : {}),
      ...(pavilionVariant !== undefined ? { pavilionVariant } : {}),
      ...(wallWindow !== undefined ? { wallWindow } : {}),
      ...(spanCells !== undefined ? { spanCells } : {}),
      ...(offsetX !== undefined ? { offsetX } : {}),
      ...(offsetZ !== undefined ? { offsetZ } : {}),
    }),
    previousType: raw.previousType as StructureType,
    score: raw.score,
    reason: raw.reason,
  });
}

/**
 * Strictly validates an untrusted JSON payload against the `jiangnan-ink:autonomy:v1` schema.
 * Rejects malformed JSON, out-of-bounds coordinates, invalid enums, and prototype pollution keys.
 */
export function validateAutonomyPayload(raw: unknown): AutonomyState | null {
  if (!isPlainObject(raw) || hasForbiddenOwnKey(raw)) return null;
  if (raw.version !== AUTONOMY_SCHEMA_VERSION) return null;

  if (
    typeof raw.seed !== 'number' ||
    !Number.isInteger(raw.seed) ||
    raw.seed <= 0 ||
    raw.seed > 0xffffffff
  ) {
    return null;
  }
  if (
    typeof raw.waterway !== 'string' ||
    !VALID_WATERWAY_ARCHETYPES.has(raw.waterway as WaterwayArchetype)
  ) {
    return null;
  }
  const personality = validatePersonality(raw.personality);
  if (!personality) return null;

  if (
    typeof raw.step !== 'number' ||
    !Number.isInteger(raw.step) ||
    raw.step < 0 ||
    raw.step > 1_000_000
  ) {
    return null;
  }
  if (
    typeof raw.rngState !== 'number' ||
    !Number.isInteger(raw.rngState) ||
    raw.rngState < 0 ||
    raw.rngState > 0xffffffff
  ) {
    return null;
  }
  if (
    typeof raw.lastRenovationStep !== 'number' ||
    !Number.isInteger(raw.lastRenovationStep) ||
    raw.lastRenovationStep < -100 ||
    raw.lastRenovationStep > raw.step
  ) {
    return null;
  }
  if (
    typeof raw.renovationCount !== 'number' ||
    !Number.isInteger(raw.renovationCount) ||
    raw.renovationCount < 0
  ) {
    return null;
  }
  if (
    typeof raw.retireToGardenCount !== 'number' ||
    !Number.isInteger(raw.retireToGardenCount) ||
    raw.retireToGardenCount < 0
  ) {
    return null;
  }

  // World must be a valid v3 40x40 world
  if (!isPlainObject(raw.world) || raw.world.version !== WORLD_SCHEMA_VERSION) {
    return null;
  }
  const world = validateWorldPayload(raw.world);
  if (!world) return null;

  // Cooldown map: strict key regex & bounds, reject prototype pollution
  if (!isPlainObject(raw.cellCooldownUntil) || hasForbiddenOwnKey(raw.cellCooldownUntil)) {
    return null;
  }
  const sanitizedCooldowns: Record<string, number> = {};
  const cdEntries = Object.entries(raw.cellCooldownUntil);
  if (cdEntries.length > GRID_COLS * GRID_ROWS) return null;
  for (const [k, v] of cdEntries) {
    const match = COOLDOWN_KEY_RE.exec(k);
    if (!match) return null;
    const c = Number.parseInt(match[1]!, 10);
    const r = Number.parseInt(match[2]!, 10);
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return null;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1_100_000) return null;
    sanitizedCooldowns[`${c},${r}`] = v;
  }

  if (
    !Array.isArray(raw.recentDecisions) ||
    raw.recentDecisions.length > AUTONOMY_RECENT_DECISIONS_CAP
  ) {
    return null;
  }
  const recentDecisions: AutonomyDecision[] = [];
  for (const item of raw.recentDecisions) {
    const validated = validateDecision(item);
    if (!validated) return null;
    recentDecisions.push(validated);
  }

  // Additive v1 metadata: old saves are normalized in memory without replacing their world or PRNG.
  if (raw.settled !== undefined && typeof raw.settled !== 'boolean') return null;
  const chapter = raw.chapter === undefined ? inferChapter(raw.step) : raw.chapter;
  if (typeof chapter !== 'number' || !Number.isInteger(chapter) || chapter < 1 || chapter > 5) return null;
  const started = raw.chapterStartedAt === undefined ? 0 : raw.chapterStartedAt;
  if (typeof started !== 'number' || !Number.isInteger(started) || started < 0 || started > raw.step) return null;
  let events: ChapterEvent[] = [];
  if (raw.chapterEvents === undefined) {
    events = Array.from({ length: chapter }, (_, i) => ({ chapter: (i + 1) as TownChapter, step: 0 }));
  } else {
    if (!Array.isArray(raw.chapterEvents) || raw.chapterEvents.length !== chapter) return null;
    let previousStep = -1;
    for (const [i, event] of raw.chapterEvents.entries()) {
      if (!isPlainObject(event) || hasForbiddenOwnKey(event) || event.chapter !== i + 1 ||
        typeof event.step !== 'number' || !Number.isInteger(event.step) || event.step < 0 || event.step < previousStep || event.step > raw.step) return null;
      events.push(Object.freeze({ chapter: event.chapter as TownChapter, step: event.step }));
      previousStep = event.step;
    }
  }
  if (events[0]?.step !== 0 || events[events.length - 1]?.step !== started) return null;
  return Object.freeze({
    version: AUTONOMY_SCHEMA_VERSION,
    seed: raw.seed,
    waterway: raw.waterway as WaterwayArchetype,
    personality,
    step: raw.step,
    rngState: raw.rngState,
    chapter: chapter as TownChapter,
    chapterStartedAt: started,
    settled: raw.settled === true,
    chapterEvents: Object.freeze(events),
    world,
    cellCooldownUntil: Object.freeze(sanitizedCooldowns),
    lastRenovationStep: raw.lastRenovationStep,
    renovationCount: raw.renovationCount,
    retireToGardenCount: raw.retireToGardenCount,
    recentDecisions: Object.freeze(recentDecisions),
  });
}

export function loadAutonomyState(
  storage: StorageLike | null = getDefaultStorage(),
  fallbackSeed?: number | string | null,
): LoadAutonomyResult {
  if (!storage) {
    return {
      state: createAutonomyState({ seed: fallbackSeed }),
      source: 'fresh',
      recoveredFromError: false,
    };
  }
  let rawText: string | null = null;
  try {
    rawText = storage.getItem(AUTONOMY_STORAGE_KEY);
  } catch {
    return {
      state: createAutonomyState({ seed: fallbackSeed }),
      source: 'fallback',
      recoveredFromError: true,
    };
  }
  if (!rawText) {
    return {
      state: createAutonomyState({ seed: fallbackSeed }),
      source: 'fresh',
      recoveredFromError: false,
    };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    const validated = validateAutonomyPayload(parsed);
    if (validated) {
      return {
        state: validated,
        source: 'storage',
        recoveredFromError: false,
      };
    }
  } catch {
    // Fall through to safe fallback
  }
  return {
    state: createAutonomyState({ seed: fallbackSeed }),
    source: 'fallback',
    recoveredFromError: true,
  };
}

export function saveAutonomyState(
  state: AutonomyState,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(AUTONOMY_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearAutonomyState(
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(AUTONOMY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}
