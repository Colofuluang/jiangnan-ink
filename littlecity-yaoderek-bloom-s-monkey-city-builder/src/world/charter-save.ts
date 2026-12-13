// Dual-track lossless save extension for Little Harbor Charter.
// Extends .town JSON envelopes with an optional `charter` payload and stores
// per-town sidecar snapshots via injected TownStorage without touching save.ts.

import type { World } from '@/core/world';
import { ECONOMY } from '@/style/economy';
import {
  createDefaultStewardConfig,
  createInitialLedger,
  sanitizeBlessingIds,
  sanitizePendingBlessings,
  sanitizeTriggeredTiers,
  sanitizeUpgrades,
  type CharterChapter,
  type CharterMode,
  type CharterSpeed,
  type LedgerState,
  type StewardConfig,
} from './ledger';
import { encodeTown, readTownFile, townFileText, type TownStorage } from './save';
import { cloneZones, sanitizeZones } from './zones';

export const CHARTER_SAVE_VERSION = 1 as const;
export const CHARTER_STORAGE_PREFIX = 'little-city.charter.v1.';

export interface CharterSaveV1 extends LedgerState {
  readonly v: 1;
  readonly worldHash: number;
}

export type CharterTownReadResult =
  | { ok: true; world: World; charter: LedgerState | null }
  | { ok: false; reason: string };

/** Deterministic unsigned 32-bit FNV-1a hash over a town share code. */
export function computeWorldHashFromCode(code: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) {
    h = Math.imul(h ^ code.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic unsigned 32-bit FNV-1a hash of a World via its canonical share code. */
export function computeWorldHash(w: World): number {
  return computeWorldHashFromCode(encodeTown(w));
}

function finiteNonNegInt(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(0, Math.floor(raw));
}

function finiteNonNeg(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return fallback;
  return raw;
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

/** Convert a LedgerState + worldHash into the versioned CharterSaveV1 payload. */
export function serializeCharter(ledger: LedgerState, worldHash: number): CharterSaveV1 {
  const blessings = sanitizeBlessingIds(ledger.blessings);
  return {
    v: CHARTER_SAVE_VERSION,
    mode: ledger.mode,
    worldHash: worldHash >>> 0,
    day: ledger.day,
    year: ledger.year,
    dayPhase: ledger.dayPhase,
    speed: ledger.speed,
    provisions: ledger.provisions,
    materials: ledger.materials,
    florins: ledger.florins,
    prosperity: ledger.prosperity,
    chapter: ledger.chapter,
    lowProsperitySeconds: ledger.lowProsperitySeconds,
    peakedPopulation: ledger.peakedPopulation,
    effectiveCap: ledger.effectiveCap,
    raidedOnce: ledger.raidedOnce,
    steward: {
      autoFeed: Boolean(ledger.steward?.autoFeed),
      autoRepair: Boolean(ledger.steward?.autoRepair),
      autoRepel: Boolean(ledger.steward?.autoRepel),
    },
    zones: cloneZones(ledger.zones),
    upgrades: sanitizeUpgrades(ledger.upgrades),
    raidWave: finiteNonNegInt(ledger.raidWave, 0),
    raidClearedWaves: finiteNonNegInt(ledger.raidClearedWaves, 0),
    raidCountdownSec: finiteNonNeg(ledger.raidCountdownSec, ECONOMY.raidWaveIntervals[0] ?? 180),
    raidEarlyBonusActive: Boolean(ledger.raidEarlyBonusActive),
    raidKillsTotal: finiteNonNegInt(ledger.raidKillsTotal, 0),
    raidSunkTotal: finiteNonNegInt(ledger.raidSunkTotal, 0),
    blessings,
    pendingBlessings: sanitizePendingBlessings(ledger.pendingBlessings, blessings),
    triggeredBlessingTiers: sanitizeTriggeredTiers(ledger.triggeredBlessingTiers),
  };
}

function parseStewardConfig(raw: unknown): StewardConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createDefaultStewardConfig();
  }
  const s = raw as Record<string, unknown>;
  return {
    autoFeed: typeof s.autoFeed === 'boolean' ? s.autoFeed : false,
    autoRepair: typeof s.autoRepair === 'boolean' ? s.autoRepair : false,
    autoRepel: typeof s.autoRepel === 'boolean' ? s.autoRepel : false,
  };
}

/**
 * Validate and sanitize an untrusted `charter` payload into a safe LedgerState.
 * Returns null if missing, non-object, unsupported version, or worldHash mismatch.
 */
export function parseCharterPayload(raw: unknown, expectedWorldHash?: number): LedgerState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== CHARTER_SAVE_VERSION) return null;

  if (expectedWorldHash !== undefined) {
    if (typeof obj.worldHash !== 'number' || !Number.isFinite(obj.worldHash)) return null;
    if ((obj.worldHash >>> 0) !== (expectedWorldHash >>> 0)) return null;
  }

  const mode: CharterMode = obj.mode === 'sandbox' ? 'sandbox' : 'charter';
  const defaults = createInitialLedger(mode);

  const day = Math.max(1, finiteNonNegInt(obj.day, defaults.day));
  const year = finiteNonNeg(obj.year, defaults.year);
  const rawPhase = finiteNonNeg(obj.dayPhase, defaults.dayPhase);
  const dayPhase = rawPhase >= 1 ? rawPhase % 1 : rawPhase;
  const speed: CharterSpeed =
    obj.speed === 0 || obj.speed === 1 || obj.speed === 2 || obj.speed === 4
      ? obj.speed
      : defaults.speed;
  const chapter: CharterChapter =
    obj.chapter === 1 || obj.chapter === 2 || obj.chapter === 3 || obj.chapter === 4
      ? obj.chapter
      : defaults.chapter;

  const blessings = sanitizeBlessingIds(obj.blessings);

  return {
    mode,
    day,
    year,
    dayPhase,
    speed,
    provisions: finiteNonNegInt(obj.provisions, defaults.provisions),
    materials: finiteNonNegInt(obj.materials, defaults.materials),
    florins: finiteNonNegInt(obj.florins, defaults.florins),
    prosperity: clampInt(obj.prosperity, ECONOMY.prosperityMin, ECONOMY.prosperityMax, defaults.prosperity),
    chapter,
    lowProsperitySeconds: finiteNonNeg(obj.lowProsperitySeconds, defaults.lowProsperitySeconds),
    peakedPopulation: finiteNonNegInt(obj.peakedPopulation, defaults.peakedPopulation),
    effectiveCap: finiteNonNegInt(obj.effectiveCap, defaults.effectiveCap),
    raidedOnce: typeof obj.raidedOnce === 'boolean' ? obj.raidedOnce : defaults.raidedOnce,
    steward: parseStewardConfig(obj.steward),
    zones: sanitizeZones(obj.zones),
    upgrades: sanitizeUpgrades(obj.upgrades),
    raidWave: finiteNonNegInt(obj.raidWave, defaults.raidWave),
    raidClearedWaves: finiteNonNegInt(obj.raidClearedWaves, defaults.raidClearedWaves),
    raidCountdownSec: finiteNonNeg(obj.raidCountdownSec, defaults.raidCountdownSec),
    raidEarlyBonusActive:
      typeof obj.raidEarlyBonusActive === 'boolean'
        ? obj.raidEarlyBonusActive
        : defaults.raidEarlyBonusActive,
    raidKillsTotal: finiteNonNegInt(obj.raidKillsTotal, defaults.raidKillsTotal),
    raidSunkTotal: finiteNonNegInt(obj.raidSunkTotal, defaults.raidSunkTotal),
    blessings,
    pendingBlessings: sanitizePendingBlessings(obj.pendingBlessings, blessings),
    triggeredBlessingTiers: sanitizeTriggeredTiers(obj.triggeredBlessingTiers),
  };
}

/** Serialize a World + LedgerState into a backward-compatible `.town` JSON envelope. */
export function charterTownFileText(w: World, ledger: LedgerState): string {
  const base = JSON.parse(townFileText(w)) as { littleCity: number; town: string };
  const charter = serializeCharter(ledger, computeWorldHashFromCode(base.town));
  return JSON.stringify({ littleCity: base.littleCity, town: base.town, charter }) + '\n';
}

/**
 * Read a `.town` file, link, or share code, returning both `world` and optional `charter`.
 * Never throws; invalid or mismatched `charter` fields cleanly degrade to `charter: null`.
 */
export function readCharterTownFile(text: string): CharterTownReadResult {
  try {
    const decoded = readTownFile(text);
    if (!decoded.ok) return decoded;
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed.startsWith('{')) {
      return { ok: true, world: decoded.world, charter: null };
    }
    const parsed = JSON.parse(trimmed) as { town?: unknown; charter?: unknown } | null;
    if (!parsed || typeof parsed !== 'object' || parsed.charter === undefined) {
      return { ok: true, world: decoded.world, charter: null };
    }
    const expectedHash =
      typeof parsed.town === 'string'
        ? computeWorldHashFromCode(parsed.town)
        : computeWorldHash(decoded.world);
    const charter = parseCharterPayload(parsed.charter, expectedHash);
    return { ok: true, world: decoded.world, charter };
  } catch {
    return { ok: false, reason: 'This is not a Little City town.' };
  }
}

/** Build the storage key for a town's sidecar Charter snapshot. */
export function charterStorageKey(townId: string): string {
  return `${CHARTER_STORAGE_PREFIX}${townId}`;
}

/** Save a town's LedgerState sidecar snapshot via injected storage. Never throws. */
export function saveCharterState(
  storage: TownStorage | null | undefined,
  townId: string,
  ledger: LedgerState,
  world: World,
): boolean {
  try {
    if (!storage || !townId) return false;
    const payload = serializeCharter(ledger, computeWorldHash(world));
    storage.setItem(charterStorageKey(townId), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Load a town's LedgerState sidecar snapshot via injected storage. Never throws.
 * When `expectedWorld` is provided, discards snapshots whose `worldHash` does not match.
 */
export function loadCharterState(
  storage: TownStorage | null | undefined,
  townId: string,
  expectedWorld?: World,
): LedgerState | null {
  try {
    if (!storage || !townId) return null;
    const raw = storage.getItem(charterStorageKey(townId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const expectedHash = expectedWorld ? computeWorldHash(expectedWorld) : undefined;
    return parseCharterPayload(parsed, expectedHash);
  } catch {
    return null;
  }
}
