// Shared per-stage bridge and TownSummary extraction for Little Harbor Charter.

import { DIR4, key, keyX, keyY, keyZ, type CellKey } from '@/core/grid';
import type { Tag } from '@/core/vocab';
import type { Terrain } from '@/core/world';
import type { LifeStage } from '@/life/api';
import { plazas } from '@/resolve/facts/plazas.fact';
import type { ShapePlan, StructureId } from '@/resolve/plan';
import { ECONOMY } from '@/style/economy';
import { isRuin } from '@/world/damage';
import {
  computeDailyProvisionsConsumption,
  computeStorageCaps,
  isStewardUnlocked,
  type BlueprintCostDiff,
  type CharterMode,
  type CharterOutcome,
  type LedgerState,
  type StewardConfig,
  type StorageCaps,
  type TownSummary,
} from '@/world/ledger';
import type { Crowd } from '../people/crowd';
import type { ZoneBrush, ZonesState } from '@/world/zones';

export type CharterNoticeKind =
  | 'raid_warning'
  | 'keep_unpaid'
  | 'famine'
  | 'rebuild_paused'
  | 'surplus_export'
  | 'season_supply'
  | 'chapter_up'
  | 'tidal_driftwood'
  | 'tidal_fish'
  | 'tidal_tip'
  | 'steward_feed'
  | 'steward_repair'
  | 'steward_repel'
  | 'zone_growth';

export type StewardActionKind = 'feed' | 'repair' | 'repel';

export interface StewardLogEntry {
  readonly day: number;
  readonly action: StewardActionKind;
}

export type StewardAdviceKind =
  | 'blocked_doors'
  | 'ruins'
  | 'famine_risk'
  | 'defense_weak'
  | 'timber_low'
  | 'morale_low'
  | 'grow_pop'
  | 'all_clear';

export interface StewardStatus {
  readonly unlocked: boolean;
  readonly config: Readonly<StewardConfig>;
  readonly advice: StewardAdviceKind;
  readonly log: readonly StewardLogEntry[];
}

export interface CharterNotice {
  readonly kind: CharterNoticeKind;
  readonly day: number;
  readonly detail?: string;
}

export const REPEL_RAID_COST = 15;

export type CharterDefenseLevel = 'none' | 'watch' | 'garrison' | 'fortified';

export interface ProjectedOutput {
  readonly foodIn: number;
  readonly foodOut: number;
  readonly foodNet: number;
  readonly timberIn: number;
  readonly timberOut: number;
  readonly timberNet: number;
  readonly florinsIn: number;
  readonly florinsOut: number;
  readonly florinsNet: number;
  readonly foodCap: number;
  readonly timberCap: number;
  readonly laborNeeded: number;
  readonly laborAvailable: number;
  readonly laborRatio: number;
}

export interface CharterMetrics {
  readonly population: number;
  readonly popCap: number;
  readonly shutInCount: number;
  readonly ruinCount: number;
  readonly provisionsInToday: number;
  readonly provisionsInPrevDay: number;
  readonly provisionsOutTomorrow: number;
  readonly provisionsNet: number;
  readonly materialsInToday: number;
  readonly materialsInPrevDay: number;
  readonly materialsOutToday: number;
  readonly materialsNet: number;
  readonly florinsInToday: number;
  readonly florinsInPrevDay: number;
  readonly florinsOutToday: number;
  readonly florinsNet: number;
  readonly daysToSeasonSupply: number;
  readonly isWinter: boolean;
  readonly projected: ProjectedOutput;
}

export interface CharterDefenseStatus {
  readonly level: CharterDefenseLevel;
  readonly hasLighthouse: boolean;
  readonly hasWatchtower: boolean;
  readonly hasKeep: boolean;
  readonly keepPaid: boolean;
  readonly raidActive: boolean;
  readonly raidBeat: 'sighted' | 'landing' | 'ashore' | 'recall' | 'away' | 'done' | null;
  readonly raidRepelled: boolean;
  readonly canRepel: boolean;
  readonly repelCost: number;
  readonly raidFocus: readonly [number, number, number] | null;
}

export interface CharterDecreeStatus {
  readonly festivalUsedToday: boolean;
  readonly royalBuildersUsedToday: boolean;
  readonly royalBuildersActiveToday: boolean;
  readonly canImportMaterials: boolean;
  readonly canImportProvisions: boolean;
  readonly canEnactFestival: boolean;
  readonly canEnactRoyalBuilders: boolean;
}

export interface ZoneGrowthResult {
  readonly houses: number;
  readonly agro: number;
}

export interface CharterWorldHooks {
  readonly regrowTrees?: (day: number, count: number) => number;
  readonly repairAllRuins?: () => number;
  readonly growZones?: (
    day: number,
    zones: ZonesState,
    limits: { readonly residential: number; readonly agro: number; readonly cold: number },
  ) => ZoneGrowthResult;
}

export interface CharterBridge {
  getState(): Readonly<LedgerState>;
  getSummary(): TownSummary;
  getCaps(): StorageCaps;
  getOutcome(): CharterOutcome;
  getMetrics(): CharterMetrics;
  getProjectedOutput(): ProjectedOutput;
  getDefenseStatus(): CharterDefenseStatus;
  getDecreeStatus(): CharterDecreeStatus;
  getStewardStatus(): StewardStatus;
  setStewardConfig(patch: Partial<StewardConfig>): boolean;
  getZones(): ZonesState;
  setZones(zones: ZonesState): boolean;
  paintZones(cols: readonly number[], brush: ZoneBrush, terrain?: Terrain): boolean;
  clearZones(): boolean;
  setMode(mode: CharterMode): void;
  loadLedger(next: LedgerState): void;
  applyBlueprintDiff(diff: BlueprintCostDiff): boolean;
  importMaterials(): boolean;
  importProvisions(): boolean;
  enactFestivalDecree(): boolean;
  enactRoyalBuilders(): boolean;
  repelRaid(): boolean;
  connectWorldHooks(hooks: CharterWorldHooks | null): void;
  readonly keepUpkeepPaidToday: boolean;
  readonly raidWarningActive: boolean;
  onNotice(fn: (n: CharterNotice) => void): () => void;
}

const byStage = new WeakMap<LifeStage, CharterBridge>();

/** Retrieve the CharterBridge registered for `stage`, or null if none. */
export function charterOf(stage: LifeStage): CharterBridge | null {
  return byStage.get(stage) ?? null;
}

/** Register or clear the CharterBridge for `stage`. */
export function setCharterBridge(stage: LifeStage, bridge: CharterBridge | null): void {
  if (bridge) byStage.set(stage, bridge);
  else byStage.delete(stage);
}

/** Read `?mode=charter` from globalThis.location.search safely in Node or browser. */
export function urlCharterMode(): CharterMode {
  try {
    const search = (globalThis as { location?: { search?: string } }).location?.search;
    if (typeof search !== 'string' || !search) return 'sandbox';
    return new URLSearchParams(search).get('mode') === 'charter' ? 'charter' : 'sandbox';
  } catch {
    return 'sandbox';
  }
}

/** Read `?chapter=1..4` debug override from globalThis.location.search safely. */
export function urlCharterChapter(): 1 | 2 | 3 | 4 | null {
  try {
    const search = (globalThis as { location?: { search?: string } }).location?.search;
    if (typeof search !== 'string' || !search) return null;
    const raw = Number(new URLSearchParams(search).get('chapter'));
    if (raw === 1 || raw === 2 || raw === 3 || raw === 4) return raw;
    return null;
  } catch {
    return null;
  }
}

export function hasRole(shape: ShapePlan | null, role: string): boolean {
  if (!shape) return false;
  for (const r of shape.roles.values()) {
    if (r.role === role) return true;
  }
  return false;
}

export function countRole(shape: ShapePlan | null, role: string): number {
  if (!shape) return 0;
  let n = 0;
  for (const r of shape.roles.values()) {
    if (r.role === role) n++;
  }
  return n;
}

export function hasTag(shape: ShapePlan | null, tag: Tag): boolean {
  if (!shape) return false;
  for (const set of shape.tags.values()) {
    if (set.has(tag)) return true;
  }
  return false;
}

export function hasKind(shape: ShapePlan | null, kind: string): boolean {
  if (!shape) return false;
  for (const s of shape.structures.values()) {
    if (s.kind === kind) return true;
  }
  return false;
}

export function countKind(shape: ShapePlan | null, kind: string): number {
  if (!shape) return 0;
  let n = 0;
  for (const s of shape.structures.values()) {
    if (s.kind === kind) n++;
  }
  return n;
}

function hasActiveMarketSquare(shape: ShapePlan | null): boolean {
  if (!shape) return false;
  const squares = plazas(shape.facts).list.filter((p) => p.square);
  if (squares.length === 0) return false;
  const stallCells: CellKey[] = [];
  for (const [cell, block] of shape.world.blocks) {
    if (block.kind === 'stall') stallCells.push(cell);
  }
  if (stallCells.length < 2) return false;
  for (const sq of squares) {
    const plazaSet = new Set<CellKey>(sq.cells);
    let edgeStalls = 0;
    for (const cell of stallCells) {
      if (plazaSet.has(cell)) continue;
      const x = keyX(cell);
      const y = keyY(cell);
      const z = keyZ(cell);
      if (DIR4.some(([dx, dz]) => plazaSet.has(key(x + dx, y, z + dz)))) edgeStalls++;
    }
    if (edgeStalls >= 2) return true;
  }
  return false;
}

/**
 * Single source of truth for deterministic projected daily production, consumption,
 * storage caps, and labor satisfaction across HUD metrics and blueprint draft previews.
 */
export function computeProjectedOutput(
  shape: ShapePlan | null,
  population: number,
  isWinter: boolean,
  opts?: { readonly assumeFullLabor?: boolean },
): ProjectedOutput {
  const barns = countRole(shape, 'barn');
  const warehouses = countRole(shape, 'warehouse');
  const quays = countRole(shape, 'quay');
  const piers = countRole(shape, 'pier');
  const fishOutlets =
    countRole(shape, 'fish-stall') + countRole(shape, 'shop') + countRole(shape, 'bridge-shop');
  const mills = countKind(shape, 'windmill') + countRole(shape, 'watermill');
  const breadOutlets =
    countRole(shape, 'shop') +
    countRole(shape, 'bridge-shop') +
    countRole(shape, 'inn') +
    countRole(shape, 'market-stall');
  const retailSpots =
    countRole(shape, 'shop') +
    countRole(shape, 'bridge-shop') +
    countRole(shape, 'market-stall') +
    countRole(shape, 'fish-stall') +
    countRole(shape, 'flower-stall');
  const hasMarketSquare = hasActiveMarketSquare(shape);
  const keepCount = countRole(shape, 'keep');

  let treeCount = 0;
  let gardenCount = 0;
  if (shape) {
    for (const b of shape.world.blocks.values()) {
      if (b.kind === 'tree') treeCount++;
    }
    for (const f of shape.world.floors.values()) {
      if (f === 'garden') gardenCount++;
    }
  }

  const breadChains = Math.min(mills, breadOutlets);
  const fishChains = Math.min(piers, fishOutlets);
  const harbourChains = Math.min(quays, warehouses);
  const laborNeeded = (breadChains + fishChains + harbourChains + retailSpots) * 2;
  const laborAvailable = Math.max(0, population);
  const laborRatio =
    opts?.assumeFullLabor || laborNeeded === 0 ? 1 : Math.min(1, laborAvailable / laborNeeded);

  const passiveGardenFood = Math.min(
    ECONOMY.gardenFoodDailyCap,
    Math.floor(gardenCount / ECONOMY.gardenFoodPerTiles),
  );
  const staffedFood =
    breadChains * ECONOMY.breadDeliverMilled * 2 +
    Math.max(0, breadOutlets - mills) * ECONOMY.breadDeliverFallback * 2 +
    fishChains * ECONOMY.fishDeliver * 2;
  const foodIn = Math.round(passiveGardenFood + staffedFood * laborRatio);
  const foodOut = computeDailyProvisionsConsumption(
    laborAvailable,
    isWinter ? ECONOMY.winterColdThreshold + 0.1 : 0,
  );
  const foodNet = foodIn - foodOut;

  const passiveForest = Math.min(
    ECONOMY.forestTimberDailyCap,
    Math.floor(treeCount / ECONOMY.forestTimberPerTrees),
  );
  const passiveSupply = Math.floor(ECONOMY.seasonSupplyMaterials / 3);
  const staffedTimber = harbourChains * ECONOMY.tradeUnloadPerItem * 3;
  const timberIn = Math.round(passiveForest + passiveSupply + staffedTimber * laborRatio);
  const timberOut = 0;
  const timberNet = timberIn;

  const staffedFlorins =
    retailSpots * ECONOMY.retailSaleFlorins * 2 +
    (hasMarketSquare ? ECONOMY.marketDayTaxFlorins : 0);
  const florinsIn = Math.round(staffedFlorins * laborRatio);
  const florinsOut = keepCount * ECONOMY.keepUpkeepFlorins;
  const florinsNet = florinsIn - florinsOut;

  const caps = computeStorageCaps({ barns, warehouses });

  return {
    foodIn,
    foodOut,
    foodNet,
    timberIn,
    timberOut,
    timberNet,
    florinsIn,
    florinsOut,
    florinsNet,
    foodCap: caps.provisions,
    timberCap: caps.materials,
    laborNeeded,
    laborAvailable,
    laborRatio,
  };
}

/** Deterministic one-sentence morning advice computed purely from town metrics and defense state. */
export function computeStewardAdvice(
  ledger: Readonly<LedgerState>,
  summary: TownSummary,
  metrics: CharterMetrics,
  defense: CharterDefenseStatus,
): StewardAdviceKind {
  if (summary.shutInCount > 0) return 'blocked_doors';
  if (summary.ruinCount > 0) return 'ruins';
  if (
    metrics.projected.foodNet < 0 ||
    ledger.provisions < Math.ceil(metrics.provisionsOutTomorrow * ECONOMY.stewardFoodRatio)
  ) {
    return 'famine_risk';
  }
  if (defense.level === 'none' && (ledger.chapter >= 2 || summary.population >= 8)) {
    return 'defense_weak';
  }
  if (ledger.materials < 10 && metrics.projected.timberNet <= 2) {
    return 'timber_low';
  }
  if (ledger.prosperity < 55) {
    return 'morale_low';
  }
  if (summary.population < ECONOMY.chapter1PopTarget) {
    return 'grow_pop';
  }
  return 'all_clear';
}

export { isStewardUnlocked };

export function hasLighthouse(shape: ShapePlan | null): boolean {
  return hasRole(shape, 'lighthouse') || hasKind(shape, 'lighthouse');
}

export function hasWatchtower(shape: ShapePlan | null): boolean {
  return hasRole(shape, 'watchtower') || hasKind(shape, 'tower');
}

export function hasKeep(shape: ShapePlan | null): boolean {
  return hasRole(shape, 'keep');
}

export function countRuinedStructures(shape: ShapePlan | null): number {
  if (!shape) return 0;
  const sids = new Set<StructureId>();
  let ungrouped = 0;
  for (const [cell, b] of shape.world.blocks) {
    if (!isRuin(b.ruin)) continue;
    const sid = shape.structureAt.get(cell);
    if (sid !== undefined) sids.add(sid);
    else ungrouped++;
  }
  return sids.size + ungrouped;
}

/** Build a pure TownSummary snapshot from ShapePlan and Crowd for ledger evaluation. */
export function extractTownSummary(
  shape: ShapePlan | null,
  crowd: Crowd | null,
  festivalOrWeddingTriggered: boolean,
): TownSummary {
  const barns = countRole(shape, 'barn');
  const warehouses = countRole(shape, 'warehouse');
  const smithies = countRole(shape, 'smithy');

  let population = 0;
  const shutInHomes = new Set<StructureId>();
  if (crowd) {
    for (const p of crowd.people) {
      if (p.raider || p.mode === 'gone') continue;
      if (p.shutIn) shutInHomes.add(p.home);
      else if (!p.leaving) population++;
    }
  }

  const hasWell =
    hasKind(shape, 'fountain') ||
    hasRole(shape, 'well') ||
    hasRole(shape, 'basin') ||
    hasRole(shape, 'tiered-fountain');
  const hasFishingChain =
    hasRole(shape, 'pier') &&
    (hasRole(shape, 'fish-stall') || hasRole(shape, 'shop') || hasRole(shape, 'bridge-shop'));
  const hasQuay = hasRole(shape, 'quay');
  const hasMarketPlaza = shape ? plazas(shape.facts).list.some((p) => p.square) : false;
  const hasBreadChain =
    (hasKind(shape, 'windmill') || hasRole(shape, 'watermill')) &&
    (hasRole(shape, 'shop') ||
      hasRole(shape, 'bridge-shop') ||
      hasRole(shape, 'inn') ||
      hasRole(shape, 'market-stall'));
  const hasCathedralOrKeep =
    (hasRole(shape, 'chapel') && (hasTag(shape, 'has-steeple') || hasRole(shape, 'steeple'))) ||
    hasKeep(shape);

  return {
    barns,
    warehouses,
    smithies,
    population,
    shutInCount: shutInHomes.size,
    ruinCount: countRuinedStructures(shape),
    hasWell,
    hasFishingChain,
    hasQuay,
    hasMarketPlaza,
    hasBreadChain,
    hasCathedralOrKeep,
    festivalOrWeddingTriggered,
  };
}
