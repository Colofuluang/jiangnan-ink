// Sidecar persistence for Little Harbor Charter's Sea Chart & Empire state.
// Uses injected TownStorage without modifying save.ts or CharterSaveV1.

import type { World } from '@/core/world';
import { ECONOMY } from '@/style/economy';
import { computeWorldHash } from './charter-save';
import {
  cloneIslandSnapshot,
  createEmptyIslandMonumentStats,
  createEmptyIslandNet,
  deriveColonyIslandSeed,
  isValidNodeStatusForKind,
  MOTHER_ISLAND_NODE_ID,
  parseSeaNodeId,
  rehydrateSeaChart,
  ringNodeCount,
  type EmpireState,
  type IslandColonySnapshot,
  type IslandDailyNet,
  type IslandMonumentStats,
  type SeaChartState,
  type SeaNode,
  type SeaNodeStrategicStatus,
} from './empire';
import { decodeTown, type TownStorage } from './save';
import { sanitizeZones } from './zones';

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
  readonly activeIslandId?: string;
  readonly nodeStates?: Readonly<Record<string, SeaNodeStrategicStatus>>;
  readonly islands?: Readonly<Record<string, IslandColonySnapshot>>;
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

const VALID_STRATEGIC_STATUSES = new Set<SeaNodeStrategicStatus>([
  'pirate_cleared',
  'vassal',
  'allied',
  'colonized',
]);

function finiteInt(raw: unknown, fallback = 0): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : fallback;
}

function finiteNonNegInt(raw: unknown, fallback = 0): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : fallback;
}

function finiteMult(raw: unknown, fallback = 1): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(1, Math.min(ECONOMY.monumentMaxMultiplier, raw));
}

function sanitizeDailyNet(raw: unknown): IslandDailyNet {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createEmptyIslandNet();
  }
  const obj = raw as Record<string, unknown>;
  return {
    foodNet: finiteInt(obj.foodNet, 0),
    timberNet: finiteInt(obj.timberNet, 0),
    florinsNet: finiteInt(obj.florinsNet, 0),
  };
}

function sanitizeMonumentStats(raw: unknown): IslandMonumentStats {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createEmptyIslandMonumentStats();
  }
  const obj = raw as Record<string, unknown>;
  return {
    keepCount: finiteNonNegInt(obj.keepCount, 0),
    watchtowerCount: finiteNonNegInt(obj.watchtowerCount, 0),
    marketCount: finiteNonNegInt(obj.marketCount, 0),
    castleMultiplier: finiteMult(obj.castleMultiplier, 1),
    cathedralMultiplier: finiteMult(obj.cathedralMultiplier, 1),
    marketMultiplier: finiteMult(obj.marketMultiplier, 1),
  };
}

function sanitizeNodeStates(
  raw: unknown,
  nodeById: ReadonlyMap<string, SeaNode>,
): Record<string, SeaNodeStrategicStatus> {
  const out: Record<string, SeaNodeStrategicStatus> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [id, st] of Object.entries(raw)) {
    if (id === MOTHER_ISLAND_NODE_ID) continue;
    if (typeof st !== 'string' || !VALID_STRATEGIC_STATUSES.has(st as SeaNodeStrategicStatus)) {
      continue;
    }
    const node = nodeById.get(id);
    if (!node || !node.explored) continue;
    const status = st as SeaNodeStrategicStatus;
    if (!isValidNodeStatusForKind(node.kind, status)) continue;
    out[id] = status;
  }
  return out;
}

function sanitizeIslands(
  raw: unknown,
  chartSeed: number,
  nodeById: ReadonlyMap<string, SeaNode>,
): Record<string, IslandColonySnapshot> {
  const out: Record<string, IslandColonySnapshot> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [id, item] of Object.entries(raw)) {
    const node = nodeById.get(id);
    const isMother = id === MOTHER_ISLAND_NODE_ID;
    if (!isMother && (!node || !node.explored || node.kind !== 'fertile_island')) continue;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const snap = item as Record<string, unknown>;
    if (typeof snap.townCode !== 'string') continue;
    if (snap.townCode.length > 0) {
      if (!decodeTown(snap.townCode).ok) continue;
    } else if (isMother) {
      continue;
    }
    const seed =
      typeof snap.seed === 'number' && Number.isFinite(snap.seed)
        ? snap.seed | 0
        : isMother
          ? chartSeed | 0
          : deriveColonyIslandSeed(chartSeed, node!);
    out[id] = {
      nodeId: id,
      seed,
      nameVariant: node?.nameVariant ?? 0,
      richness: node?.richness ?? 3,
      townCode: snap.townCode,
      zones: sanitizeZones(snap.zones),
      dailyNet: sanitizeDailyNet(snap.dailyNet),
      population: finiteNonNegInt(snap.population, 0),
      monumentStats: sanitizeMonumentStats(snap.monumentStats),
      foundedDay: Math.max(1, finiteNonNegInt(snap.foundedDay, 1)),
    };
  }
  return out;
}

/** Convert a full EmpireState + active island worldHash into EmpireSaveV1 payload. */
export function serializeEmpireState(empire: EmpireState, worldHash: number): EmpireSaveV1 {
  const base = serializeEmpireChart(empire.chart, worldHash);
  const nodeById = new Map(empire.chart.nodes.map((n) => [n.id, n]));
  const nodeStates = sanitizeNodeStates(empire.nodeStates, nodeById);
  const islands = sanitizeIslands(empire.islands, empire.chart.seed, nodeById);
  for (const id of Object.keys(islands)) {
    if (id !== MOTHER_ISLAND_NODE_ID) nodeStates[id] = 'colonized';
  }
  const activeIslandId =
    empire.activeIslandId === MOTHER_ISLAND_NODE_ID || Boolean(islands[empire.activeIslandId])
      ? empire.activeIslandId
      : MOTHER_ISLAND_NODE_ID;
  return {
    ...base,
    activeIslandId,
    nodeStates,
    islands,
  };
}

/**
 * Parse and sanitize an EmpireSaveV1 payload into a complete EmpireState.
 * Backward compatible with Step 19 payloads lacking `activeIslandId`, `nodeStates`, or `islands`.
 */
export function parseEmpireStatePayload(
  raw: unknown,
  expectedWorldHash?: number,
): EmpireState | null {
  const chart = parseEmpirePayload(raw, expectedWorldHash);
  if (!chart) return null;
  const obj = raw as Record<string, unknown>;
  const nodeById = new Map(chart.nodes.map((n) => [n.id, n]));
  const nodeStates = sanitizeNodeStates(obj.nodeStates, nodeById);
  const islands = sanitizeIslands(obj.islands, chart.seed, nodeById);

  for (const [id, st] of Object.entries(nodeStates)) {
    if (st === 'colonized' && !islands[id]) {
      delete nodeStates[id];
    }
  }
  for (const id of Object.keys(islands)) {
    if (id !== MOTHER_ISLAND_NODE_ID) {
      nodeStates[id] = 'colonized';
    }
  }

  const rawActive = typeof obj.activeIslandId === 'string' ? obj.activeIslandId : MOTHER_ISLAND_NODE_ID;
  const activeIslandId =
    rawActive === MOTHER_ISLAND_NODE_ID ||
    (nodeStates[rawActive] === 'colonized' && Boolean(islands[rawActive]))
      ? rawActive
      : MOTHER_ISLAND_NODE_ID;

  const cleanIslands: Record<string, IslandColonySnapshot> = {};
  for (const [id, snap] of Object.entries(islands)) {
    cleanIslands[id] = cloneIslandSnapshot(snap);
  }

  return {
    chart,
    nodeStates,
    activeIslandId,
    islands: cleanIslands,
  };
}

/** Save a complete multi-island EmpireState sidecar snapshot anchored to the active `world`. */
export function saveEmpireFullState(
  storage: TownStorage | null | undefined,
  townId: string,
  empire: EmpireState,
  activeWorld: World,
): boolean {
  try {
    if (!storage || !townId) return false;
    const payload = serializeEmpireState(empire, computeWorldHash(activeWorld));
    storage.setItem(empireStorageKey(townId), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Load a complete multi-island EmpireState sidecar snapshot via injected storage. Never throws.
 * Backward compatible with Step 19 EmpireSaveV1 snapshots.
 */
export function loadEmpireFullState(
  storage: TownStorage | null | undefined,
  townId: string,
  expectedActiveWorld?: World,
): EmpireState | null {
  try {
    if (!storage || !townId) return null;
    const raw = storage.getItem(empireStorageKey(townId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const expectedHash = expectedActiveWorld ? computeWorldHash(expectedActiveWorld) : undefined;
    return parseEmpireStatePayload(parsed, expectedHash);
  } catch {
    return null;
  }
}
