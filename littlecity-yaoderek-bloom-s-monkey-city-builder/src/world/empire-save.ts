// Sidecar persistence for Little Harbor Charter's Sea Chart & Empire state.
// Uses injected TownStorage without modifying save.ts or CharterSaveV1.

import type { World } from '@/core/world';
import { ECONOMY } from '@/style/economy';
import { computeWorldHash } from './charter-save';
import {
  MOTHER_ISLAND_NODE_ID,
  parseSeaNodeId,
  rehydrateSeaChart,
  ringNodeCount,
  type SeaChartState,
} from './empire';
import type { TownStorage } from './save';

export const EMPIRE_SAVE_VERSION = 1 as const;
export const EMPIRE_STORAGE_PREFIX = 'little-city.empire.v1.';
const MAX_SAFE_SAVED_RING = 128;

export interface EmpireSaveV1 {
  readonly v: 1;
  readonly worldHash: number;
  readonly chartSeed: number;
  readonly maxGeneratedRing: number;
  readonly exploredIds: readonly string[];
  readonly discoveredDays: Readonly<Record<string, number>>;
}

/** Build the TownStorage key for a town's sidecar Empire / Sea Chart snapshot. */
export function empireStorageKey(townId: string): string {
  return `${EMPIRE_STORAGE_PREFIX}${townId}`;
}

function sanitizeExploredIds(raw: unknown): string[] {
  const seen = new Set<string>([MOTHER_ISLAND_NODE_ID]);
  const out: string[] = [MOTHER_ISLAND_NODE_ID];
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const parsed = parseSeaNodeId(item);
    if (!parsed || parsed.ring > MAX_SAFE_SAVED_RING) continue;
    if (parsed.slot >= ringNodeCount(parsed.ring)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function sanitizeDiscoveredDays(
  raw: unknown,
  exploredSet: ReadonlySet<string>,
): Record<string, number> {
  const out: Record<string, number> = { [MOTHER_ISLAND_NODE_ID]: 1 };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!exploredSet.has(k)) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 1) continue;
    out[k] = Math.floor(v);
  }
  return out;
}

/** Convert a SeaChartState + worldHash into the versioned EmpireSaveV1 payload. */
export function serializeEmpireChart(chart: SeaChartState, worldHash: number): EmpireSaveV1 {
  const exploredIds = sanitizeExploredIds(chart.exploredIds);
  const exploredSet = new Set(exploredIds);
  const discoveredDays = sanitizeDiscoveredDays(chart.discoveredDays, exploredSet);
  const maxGeneratedRing = Math.max(
    ECONOMY.seaChartInitialMaxRing,
    Math.min(MAX_SAFE_SAVED_RING, Math.floor(chart.maxGeneratedRing)),
  );
  return {
    v: EMPIRE_SAVE_VERSION,
    worldHash: worldHash >>> 0,
    chartSeed: chart.seed | 0,
    maxGeneratedRing,
    exploredIds,
    discoveredDays,
  };
}

/**
 * Validate and sanitize an untrusted EmpireSaveV1 payload into a deterministic SeaChartState.
 * Returns null if missing, non-object, unsupported version, corrupt fields, or worldHash mismatch.
 */
export function parseEmpirePayload(raw: unknown, expectedWorldHash?: number): SeaChartState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== EMPIRE_SAVE_VERSION) return null;

  if (expectedWorldHash !== undefined) {
    if (typeof obj.worldHash !== 'number' || !Number.isFinite(obj.worldHash)) return null;
    if ((obj.worldHash >>> 0) !== (expectedWorldHash >>> 0)) return null;
  }

  if (typeof obj.chartSeed !== 'number' || !Number.isFinite(obj.chartSeed)) return null;
  const chartSeed = obj.chartSeed | 0;

  const rawMaxRing =
    typeof obj.maxGeneratedRing === 'number' && Number.isFinite(obj.maxGeneratedRing)
      ? Math.floor(obj.maxGeneratedRing)
      : ECONOMY.seaChartInitialMaxRing;
  const maxGeneratedRing = Math.max(
    ECONOMY.seaChartInitialMaxRing,
    Math.min(MAX_SAFE_SAVED_RING, rawMaxRing),
  );

  const exploredIds = sanitizeExploredIds(obj.exploredIds);
  const discoveredDays = sanitizeDiscoveredDays(obj.discoveredDays, new Set(exploredIds));
  return rehydrateSeaChart(chartSeed, maxGeneratedRing, exploredIds, discoveredDays);
}

/** Save a town's SeaChartState sidecar snapshot via injected storage. Never throws. */
export function saveEmpireState(
  storage: TownStorage | null | undefined,
  townId: string,
  chart: SeaChartState,
  world: World,
): boolean {
  try {
    if (!storage || !townId) return false;
    const payload = serializeEmpireChart(chart, computeWorldHash(world));
    storage.setItem(empireStorageKey(townId), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Load a town's SeaChartState sidecar snapshot via injected storage. Never throws.
 * When `expectedWorld` is provided, discards snapshots whose `worldHash` does not match.
 */
export function loadEmpireState(
  storage: TownStorage | null | undefined,
  townId: string,
  expectedWorld?: World,
): SeaChartState | null {
  try {
    if (!storage || !townId) return null;
    const raw = storage.getItem(empireStorageKey(townId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const expectedHash = expectedWorld ? computeWorldHash(expectedWorld) : undefined;
    return parseEmpirePayload(parsed, expectedHash);
  } catch {
    return null;
  }
}
