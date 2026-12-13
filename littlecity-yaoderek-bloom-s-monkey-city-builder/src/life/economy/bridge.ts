// Shared per-stage bridge and TownSummary extraction for Little Harbor Charter.

import {
  DIR4,
  NO_CELL,
  SEA_Y,
  SIZE_X,
  SIZE_Z,
  columnIndex,
  edgeCells,
  key,
  keyX,
  keyY,
  keyZ,
  type CellKey,
} from '@/core/grid';
import { KINDS } from '@/core/kinds';
import { hash } from '@/core/rand';
import type { Tag } from '@/core/vocab';
import type { Terrain } from '@/core/world';
import type { LifeStage } from '@/life/api';
import { plazas } from '@/resolve/facts/plazas.fact';
import type { DressingPlan, ShapePlan, Structure, StructureId } from '@/resolve/plan';
import { landingsOf, planRaid, raidField } from '../raid/site';
import { ECONOMY } from '@/style/economy';
import type { BlessingEffects, BlessingId } from '@/world/blessings';
import { isRuin } from '@/world/damage';
import {
  citizenTierForPopulation,
  computeDailyProvisionsConsumption,
  computeMonumentMultiplier,
  computeStorageCaps,
  computeTotalUpgradesUpkeep,
  createDefaultUpgrades,
  evaluateCitizenTier,
  getDistrictTaxMultiplier,
  getWorkshopOutputMultiplier,
  isStewardUnlocked,
  type BlueprintCostDiff,
  type CharterMode,
  type CharterOutcome,
  type CitizenTier,
  type CitizenTierEvaluation,
  type LedgerState,
  type StewardConfig,
  type StorageCaps,
  type TownSummary,
  type UpgradeCost,
  type UpgradeKind,
  type UpgradeLevel,
  type UpgradesState,
} from '@/world/ledger';
import type { Crowd } from '../people/crowd';
import {
  createEmptyIslandMonumentStats,
  type CityStateAllyRequirement,
  type CityStateConquestRequirement,
  type ColonyFoundCost,
  type EmpireState,
  type ExplorationCost,
  type IslandDailyNet,
  type IslandMonumentStats,
  type PirateLairRequirement,
  type SeaChartState,
  type SeaNode,
  type SeaNodeKind,
} from '@/world/empire';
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
  | 'zone_growth'
  | 'upgrade_done'
  | 'upgrades_unpaid'
  | 'tier_up'
  | 'tier_blocked'
  | 'blessing_offered'
  | 'blessing_chosen'
  | 'blessing_convert'
  | 'sea_explored'
  | 'pirate_lair_cleared'
  | 'city_state_conquered'
  | 'city_state_allied'
  | 'colony_founded'
  | 'island_switched'
  | 'empire_tribute';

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
  readonly artilleryLevel?: UpgradeLevel;
  readonly castleMultiplier?: number;
  readonly wave?: number;
  readonly nextWave?: number;
  readonly endless?: boolean;
  readonly clearedWaves?: number;
  readonly countdownSec?: number;
  readonly earlyBonusActive?: boolean;
  readonly canRingBell?: boolean;
  readonly predictedLanding?: readonly [number, number, number] | null;
  readonly killsTotal?: number;
  readonly sunkTotal?: number;
}

export interface MonumentTierDetail {
  readonly active: boolean;
  readonly blocks: number;
  readonly height: number;
  readonly multiplier: number;
}

export interface CharterMonuments {
  readonly castle: MonumentTierDetail;
  readonly cathedral: MonumentTierDetail;
  readonly market: MonumentTierDetail;
}

export interface UpgradeSlotStatus {
  readonly kind: UpgradeKind;
  readonly level: UpgradeLevel;
  readonly maxLevel: number;
  readonly nextCost: UpgradeCost | null;
  readonly canAfford: boolean;
  readonly currentUpkeep: number;
  readonly nextUpkeep: number;
}

export interface CharterUpgradesStatus {
  readonly paidToday: boolean;
  readonly totalDailyUpkeep: number;
  readonly slots: Readonly<Record<UpgradeKind, UpgradeSlotStatus>>;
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

export interface CharterBlessingsStatus {
  readonly owned: readonly BlessingId[];
  readonly pendingOffer: readonly BlessingId[] | null;
  readonly pendingCount: number;
  readonly triggeredTiers: readonly CitizenTier[];
  readonly effects: BlessingEffects;
}

export interface ZoneGrowthResult {
  readonly houses: number;
  readonly agro: number;
}

export type ZoneGrowthBlockReason =
  | 'inactive'
  | 'no_zones'
  | 'low_provisions'
  | 'low_prosperity'
  | 'tier_locked';

export interface ZoneGrowthStatus {
  readonly active: boolean;
  readonly hasZones: boolean;
  readonly countdownSec: number;
  readonly intervalSec: number;
  readonly initialDelaySec: number;
  readonly blockReason: ZoneGrowthBlockReason | null;
  readonly residentialLimit: number;
  readonly agroLimit: number;
  readonly residentialBlockedByTier: boolean;
  readonly prosperityMin: number;
  readonly provisionsMin: number;
  readonly lastGrowthDay: number;
  readonly lastGrowthHouses: number;
  readonly lastGrowthAgro: number;
}

export interface CharterWorldHooks {
  readonly regrowTrees?: (day: number, count: number) => number;
  readonly repairAllRuins?: () => number;
  readonly growZones?: (
    day: number,
    zones: ZonesState,
    limits: { readonly residential: number; readonly agro: number; readonly cold: number },
  ) => ZoneGrowthResult;
  readonly exportCurrentIsland?: () => { readonly townCode: string } | null;
  readonly createColonyTownCode?: (seed: number) => string;
  readonly loadIslandWorld?: (payload: {
    readonly nodeId: string;
    readonly isNew: boolean;
    readonly seed: number;
    readonly townCode: string | null;
    readonly zones: ZonesState;
  }) => boolean;
}

export type ExploreSeaFailReason =
  | 'inactive'
  | 'not_found'
  | 'already_explored'
  | 'ring_locked'
  | 'insufficient_provisions'
  | 'insufficient_florins';

export type ExploreSeaNodeResult =
  | {
      readonly ok: true;
      readonly node: SeaNode;
      readonly cost: ExplorationCost;
      readonly expandedToRing: number | null;
    }
  | {
      readonly ok: false;
      readonly reason: ExploreSeaFailReason;
      readonly cost?: ExplorationCost;
    };

export interface EmpirePowerStatus {
  readonly fleetPower: number;
  readonly diplomacy: number;
  readonly raidSuppression: number;
  readonly allyEscortReduction: number;
  readonly clearedPirateLairs: number;
  readonly vassalCityStates: number;
  readonly alliedCityStates: number;
  readonly colonizedIslands: number;
  readonly dailyTribute: { readonly florins: number; readonly materials: number };
  readonly dailyAllianceTrade: { readonly florins: number; readonly provisions: number };
}

export interface IslandSummaryItem {
  readonly nodeId: string;
  readonly kind: SeaNodeKind;
  readonly nameVariant: number;
  readonly richness: 1 | 2 | 3;
  readonly population: number;
  readonly dailyNet: IslandDailyNet;
  readonly isActive: boolean;
}

export interface EmpireCrossIslandSummary {
  readonly activeIslandId: string;
  readonly activeIslandNameVariant: number;
  readonly activeIslandKind: SeaNodeKind;
  readonly islandCount: number;
  readonly islands: readonly IslandSummaryItem[];
  readonly islandNetSum: IslandDailyNet;
  readonly empireTotalNet: IslandDailyNet;
  readonly power: EmpirePowerStatus;
}

export type SeaStrategyFailReason =
  | 'inactive'
  | 'not_found'
  | 'not_explored'
  | 'wrong_kind'
  | 'already_resolved'
  | 'not_colonized'
  | 'insufficient_fleet_power'
  | 'insufficient_diplomacy'
  | 'insufficient_provisions'
  | 'insufficient_florins'
  | 'insufficient_materials'
  | 'colony_limit'
  | 'missing_world_hook';

export type RaidPirateLairResult =
  | {
      readonly ok: true;
      readonly node: SeaNode;
      readonly req: PirateLairRequirement;
    }
  | {
      readonly ok: false;
      readonly reason: SeaStrategyFailReason;
      readonly req?: PirateLairRequirement;
    };

export type ConquerCityStateResult =
  | {
      readonly ok: true;
      readonly node: SeaNode;
      readonly req: CityStateConquestRequirement;
    }
  | {
      readonly ok: false;
      readonly reason: SeaStrategyFailReason;
      readonly req?: CityStateConquestRequirement;
    };

export type AllyCityStateResult =
  | {
      readonly ok: true;
      readonly node: SeaNode;
      readonly req: CityStateAllyRequirement;
    }
  | {
      readonly ok: false;
      readonly reason: SeaStrategyFailReason;
      readonly req?: CityStateAllyRequirement;
    };

export type ColonizeIslandResult =
  | {
      readonly ok: true;
      readonly node: SeaNode;
      readonly cost: ColonyFoundCost;
      readonly colonySeed: number;
    }
  | {
      readonly ok: false;
      readonly reason: SeaStrategyFailReason;
      readonly cost?: ColonyFoundCost;
    };

export type SwitchIslandResult =
  | {
      readonly ok: true;
      readonly nodeId: string;
      readonly alreadyActive: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: SeaStrategyFailReason;
    };

export interface CharterSessionSnapshot {
  readonly provisionsInToday: number;
  readonly provisionsInPrevDay: number;
  readonly materialsInToday: number;
  readonly materialsInPrevDay: number;
  readonly materialsOutToday: number;
  readonly florinsInToday: number;
  readonly florinsInPrevDay: number;
  readonly florinsOutToday: number;
  readonly festivalDecreeUsedToday: boolean;
  readonly royalBuildersUsedToday: boolean;
  readonly stewardFedToday: boolean;
  readonly stewardRepairedToday: boolean;
  readonly upgradesPaidToday: boolean;
  readonly keepUpkeepPaidToday: boolean;
  readonly marketDayToday: boolean;
  readonly marketTaxPaidToday: boolean;
  readonly festivalOrWeddingTriggered: boolean;
  readonly stewardLog: readonly StewardLogEntry[];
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
  getTierStatus(): CitizenTierEvaluation;
  getMonuments(): CharterMonuments;
  getUpgradesStatus(): CharterUpgradesStatus;
  performUpgrade(kind: UpgradeKind): boolean;
  setStewardConfig(patch: Partial<StewardConfig>): boolean;
  getZones(): ZonesState;
  setZones(zones: ZonesState): boolean;
  paintZones(cols: readonly number[], brush: ZoneBrush, terrain?: Terrain): boolean;
  clearZones(): boolean;
  getZoneGrowthStatus?(): ZoneGrowthStatus;
  setMode(mode: CharterMode): void;
  loadLedger(next: LedgerState): void;
  applyBlueprintDiff(diff: BlueprintCostDiff): boolean;
  importMaterials(): boolean;
  importProvisions(): boolean;
  enactFestivalDecree(): boolean;
  enactRoyalBuilders(): boolean;
  repelRaid(): boolean;
  ringRaidBell?(): boolean;
  getBlessingsStatus?(): CharterBlessingsStatus;
  chooseBlessing?(id: BlessingId): boolean;
  getSeaChart?(): SeaChartState;
  loadSeaChart?(next: SeaChartState): void;
  resetSeaChart?(seed?: number): void;
  exploreSeaNode?(nodeId: string): ExploreSeaNodeResult;
  getEmpireState?(): EmpireState;
  loadEmpireState?(next: EmpireState): void;
  resetEmpireState?(seed?: number): void;
  getEmpirePower?(): EmpirePowerStatus;
  getEmpireSummary?(): EmpireCrossIslandSummary;
  raidPirateLair?(nodeId: string): RaidPirateLairResult;
  conquerCityState?(nodeId: string): ConquerCityStateResult;
  allyCityState?(nodeId: string): AllyCityStateResult;
  foundColony?(nodeId: string): ColonizeIslandResult;
  switchIsland?(nodeId: string): SwitchIslandResult;
  syncActiveIslandSnapshot?(townCode: string): void;
  exportSessionSnapshot?(): CharterSessionSnapshot;
  importSessionSnapshot?(snap: CharterSessionSnapshot): void;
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

function structureSampleCells(s: Structure): readonly CellKey[] {
  if (s.cells.length > 0) return s.cells;
  const out: CellKey[] = [];
  for (const e of s.edges) {
    const [a, b] = edgeCells(e);
    out.push(a);
    if (b !== NO_CELL) out.push(b);
  }
  return out;
}

function cellsNear(a: readonly CellKey[], b: readonly CellKey[], maxXzDist = 2): boolean {
  for (const ca of a) {
    const ax = keyX(ca);
    const az = keyZ(ca);
    for (const cb of b) {
      if (Math.abs(ax - keyX(cb)) + Math.abs(az - keyZ(cb)) <= maxXzDist) return true;
    }
  }
  return false;
}

function expandConnectedRoleGroup(
  shape: ShapePlan,
  seeds: readonly StructureId[],
  allowedRoles: ReadonlySet<string>,
): Set<StructureId> {
  const group = new Set<StructureId>(seeds);
  const queue = [...seeds];
  const candidates: Array<{ sid: StructureId; cells: readonly CellKey[] }> = [];
  for (const [sid, r] of shape.roles) {
    if (!allowedRoles.has(r.role) || group.has(sid)) continue;
    const s = shape.structures.get(sid);
    if (!s) continue;
    const cells = structureSampleCells(s);
    if (cells.length > 0) candidates.push({ sid, cells });
  }
  for (let head = 0; head < queue.length; head++) {
    const curSid = queue[head]!;
    const curStruct = shape.structures.get(curSid);
    if (!curStruct) continue;
    const curCells = structureSampleCells(curStruct);
    if (curCells.length === 0) continue;
    for (const cand of candidates) {
      if (group.has(cand.sid)) continue;
      if (cellsNear(curCells, cand.cells, 2)) {
        group.add(cand.sid);
        queue.push(cand.sid);
      }
    }
  }
  return group;
}

function measureStructureGroup(
  shape: ShapePlan,
  sids: ReadonlySet<StructureId>,
): { readonly blocks: number; readonly height: number } {
  let blocks = 0;
  let maxHeight = 0;
  for (const sid of sids) {
    const s = shape.structures.get(sid);
    if (!s) continue;
    if (s.cells.length > 0) {
      blocks += s.cells.length;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const c of s.cells) {
        const y = keyY(c);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (maxY >= minY) {
        maxHeight = Math.max(maxHeight, maxY - minY + 1);
      }
    } else if (s.edges.length > 0) {
      blocks += s.edges.length;
      maxHeight = Math.max(maxHeight, 1);
    }
  }
  return { blocks, height: maxHeight };
}

const CASTLE_COMPANION_ROLES = new Set(['keep', 'castle-turret', 'curtain-wall', 'gatehouse']);
const CATHEDRAL_COMPANION_ROLES = new Set([
  'chapel',
  'steeple',
  'temple',
  'flying-buttress',
  'podium',
]);
const MARKET_COMPANION_ROLES = new Set([
  'market-stall',
  'fish-stall',
  'flower-stall',
  'shop',
  'bridge-shop',
  'inn',
  'stoa',
  'town-hall',
  'plinth',
]);

function activeMarketSquares(shape: ShapePlan | null) {
  if (!shape || !shape.facts) return [];
  const squares = plazas(shape.facts).list.filter((p) => p.square);
  if (squares.length === 0) return [];
  const stallCells: CellKey[] = [];
  for (const [cell, block] of shape.world.blocks) {
    if (block.kind === 'stall') stallCells.push(cell);
  }
  if (stallCells.length < 2) return [];
  const active: Array<{ cells: readonly CellKey[]; edgeStalls: readonly CellKey[] }> = [];
  for (const sq of squares) {
    const plazaSet = new Set<CellKey>(sq.cells);
    const edgeStalls: CellKey[] = [];
    for (const cell of stallCells) {
      if (plazaSet.has(cell)) continue;
      const x = keyX(cell);
      const y = keyY(cell);
      const z = keyZ(cell);
      if (DIR4.some(([dx, dz]) => plazaSet.has(key(x + dx, y, z + dz)))) edgeStalls.push(cell);
    }
    if (edgeStalls.length >= 2) active.push({ cells: sq.cells, edgeStalls });
  }
  return active;
}

function hasActiveMarketSquare(shape: ShapePlan | null): boolean {
  return activeMarketSquares(shape).length > 0;
}

/**
 * Extract Castle Fortress, Grand Cathedral, and Grand Market Bazaar modular monument
 * mass (connected block count and vertical height) and real-time multipliers from ShapePlan.
 */
export function computeMonuments(
  shape: ShapePlan | null,
  blessings?: BlessingEffects,
): CharterMonuments {
  const empty: MonumentTierDetail = { active: false, blocks: 0, height: 0, multiplier: 1 };
  if (!shape) {
    return { castle: empty, cathedral: empty, market: empty };
  }

  // 1. Castle Fortress: physical marble keep (or >= 4-cell keep) + connected turrets/walls/gatehouses
  const keepSeeds: StructureId[] = [];
  for (const [sid, r] of shape.roles) {
    if (r.role !== 'keep') continue;
    const s = shape.structures.get(sid);
    if (s && (s.kind === 'marble' || s.cells.length >= 4)) {
      keepSeeds.push(sid);
    }
  }
  let castle: MonumentTierDetail = empty;
  if (keepSeeds.length > 0) {
    const castleGroup = expandConnectedRoleGroup(shape, keepSeeds, CASTLE_COMPANION_ROLES);
    const mass = measureStructureGroup(shape, castleGroup);
    if (mass.blocks > 0) {
      castle = {
        active: true,
        blocks: mass.blocks,
        height: mass.height,
        multiplier: computeMonumentMultiplier('castle', mass, blessings),
      };
    }
  }

  // 2. Grand Cathedral: chapel with steeple (or adjacent steeple) or temple + connected spires/buttresses
  const cathedralSeeds: StructureId[] = [];
  for (const [sid, r] of shape.roles) {
    if (r.role === 'temple') {
      if (shape.structures.has(sid)) cathedralSeeds.push(sid);
      continue;
    }
    if (r.role === 'chapel') {
      const s = shape.structures.get(sid);
      if (!s) continue;
      if (shape.tags.get(sid)?.has('has-steeple')) {
        cathedralSeeds.push(sid);
        continue;
      }
      // Also support chapels adjacent to a steeple role
      for (const [otherSid, otherRole] of shape.roles) {
        if (otherRole.role !== 'steeple') continue;
        const os = shape.structures.get(otherSid);
        if (os && cellsNear(s.cells, os.cells, 2)) {
          cathedralSeeds.push(sid);
          break;
        }
      }
    }
  }
  let cathedral: MonumentTierDetail = empty;
  if (cathedralSeeds.length > 0) {
    const cathedralGroup = expandConnectedRoleGroup(
      shape,
      cathedralSeeds,
      CATHEDRAL_COMPANION_ROLES,
    );
    const mass = measureStructureGroup(shape, cathedralGroup);
    if (mass.blocks > 0) {
      cathedral = {
        active: true,
        blocks: mass.blocks,
        height: mass.height,
        multiplier: computeMonumentMultiplier('cathedral', mass, blessings),
      };
    }
  }

  // 3. Grand Market Bazaar: active 3x3+ plaza + adjacent stalls/shops/inns/stoa/town-hall
  const markets = activeMarketSquares(shape);
  let market: MonumentTierDetail = empty;
  if (markets.length > 0) {
    const plazaCells = new Set<CellKey>();
    const allMarketCells: CellKey[] = [];
    for (const m of markets) {
      for (const c of m.cells) {
        if (!plazaCells.has(c)) {
          plazaCells.add(c);
          allMarketCells.push(c);
        }
      }
    }
    const companionSids = new Set<StructureId>();
    for (const [sid, r] of shape.roles) {
      if (!MARKET_COMPANION_ROLES.has(r.role)) continue;
      const s = shape.structures.get(sid);
      if (s && cellsNear(allMarketCells, structureSampleCells(s), 2)) {
        companionSids.add(sid);
      }
    }
    const compMass = measureStructureGroup(shape, companionSids);
    const countedSet = new Set<CellKey>(plazaCells);
    for (const sid of companionSids) {
      const s = shape.structures.get(sid);
      if (s) for (const c of s.cells) countedSet.add(c);
    }
    // Include outer-edge stalls even if ungrouped or lacking a role entry
    let extraEdgeStalls = 0;
    for (const m of markets) {
      for (const cell of m.edgeStalls) {
        if (!countedSet.has(cell)) {
          countedSet.add(cell);
          extraEdgeStalls++;
        }
      }
    }
    const blocks = plazaCells.size + compMass.blocks + extraEdgeStalls;
    const height = Math.max(1, compMass.height);
    market = {
      active: true,
      blocks,
      height,
      multiplier: computeMonumentMultiplier('market', { blocks, height }, blessings),
    };
  }

  return { castle, cathedral, market };
}

/** Extract pure monument & defense structure counts for Empire Fleet Power & Diplomacy aggregation. */
export function extractIslandMonumentStats(
  shape: ShapePlan | null,
  monuments: CharterMonuments,
): IslandMonumentStats {
  if (!shape) return createEmptyIslandMonumentStats();
  const keepCount = countRole(shape, 'keep');
  const watchtowerCount =
    Math.max(countRole(shape, 'watchtower'), countKind(shape, 'tower')) +
    Math.max(countRole(shape, 'lighthouse'), countKind(shape, 'lighthouse'));
  const marketCount =
    countRole(shape, 'shop') +
    countRole(shape, 'bridge-shop') +
    countRole(shape, 'market-stall') +
    countRole(shape, 'fish-stall') +
    countRole(shape, 'flower-stall') +
    countRole(shape, 'inn');
  return {
    keepCount,
    watchtowerCount,
    marketCount,
    castleMultiplier: monuments.castle.multiplier,
    cathedralMultiplier: monuments.cathedral.multiplier,
    marketMultiplier: monuments.market.multiplier,
  };
}

export interface ProjectedOutputOpts {
  readonly assumeFullLabor?: boolean;
  readonly upgrades?: Readonly<UpgradesState>;
  readonly upgradesPaid?: boolean;
  readonly tier?: CitizenTierEvaluation;
  readonly monuments?: CharterMonuments;
  readonly blessings?: BlessingEffects;
  readonly excludeGlobalShared?: boolean;
}

/**
 * Single source of truth for deterministic projected daily production, consumption,
 * storage caps, and labor satisfaction across HUD metrics and blueprint draft previews.
 */
export function computeProjectedOutput(
  shape: ShapePlan | null,
  population: number,
  isWinter: boolean,
  opts?: ProjectedOutputOpts,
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

  const upgrades = opts?.upgrades ?? createDefaultUpgrades();
  const upgradesActive = opts?.upgradesPaid !== false;
  const workshopMult = upgradesActive ? getWorkshopOutputMultiplier(upgrades.workshop) : 1;
  const districtTaxMult = upgradesActive ? getDistrictTaxMultiplier(upgrades.district) : 1;
  const blessings = opts?.blessings;
  const monuments = opts?.monuments ?? computeMonuments(shape, blessings);
  const tierFoodMult =
    opts?.tier?.foodMultiplier ?? citizenTierForPopulation(laborAvailable).foodMultiplier;
  const tierTaxMult = opts?.tier?.taxMultiplier ?? 1;
  const tradeMult = blessings?.tradeOutputMult ?? 1;
  const marketMult = blessings?.marketFlorinsMult ?? 1;
  const upkeepMult = blessings?.upkeepMult ?? 1;

  const passiveGardenFood = Math.min(
    ECONOMY.gardenFoodDailyCap,
    Math.floor(gardenCount / ECONOMY.gardenFoodPerTiles),
  );
  const staffedFood =
    breadChains * ECONOMY.breadDeliverMilled * 2 +
    Math.max(0, breadOutlets - mills) * ECONOMY.breadDeliverFallback * 2 +
    fishChains * ECONOMY.fishDeliver * 2;
  const foodIn = Math.round(passiveGardenFood + staffedFood * laborRatio * workshopMult);
  const foodOut = computeDailyProvisionsConsumption(
    laborAvailable,
    isWinter ? ECONOMY.winterColdThreshold + 0.1 : 0,
    tierFoodMult,
  );
  const foodNet = foodIn - foodOut;

  const passiveForest = Math.min(
    ECONOMY.forestTimberDailyCap,
    Math.floor(treeCount / ECONOMY.forestTimberPerTrees),
  );
  const passiveSupply = opts?.excludeGlobalShared ? 0 : Math.floor(ECONOMY.seasonSupplyMaterials / 3);
  const staffedTimber = harbourChains * ECONOMY.tradeUnloadPerItem * 3 * tradeMult;
  const timberIn = Math.round(passiveForest + passiveSupply + staffedTimber * laborRatio * workshopMult);
  const timberOut = 0;
  const timberNet = timberIn;

  const staffedFlorins =
    retailSpots * ECONOMY.retailSaleFlorins * 2 +
    (hasMarketSquare ? ECONOMY.marketDayTaxFlorins : 0);
  const florinsIn = Math.round(
    staffedFlorins * laborRatio * monuments.market.multiplier * districtTaxMult * tierTaxMult * marketMult,
  );
  const upgradesUpkeep = opts?.excludeGlobalShared
    ? 0
    : computeTotalUpgradesUpkeep(upgrades, upkeepMult);
  const florinsOut =
    Math.round(keepCount * ECONOMY.keepUpkeepFlorins * upkeepMult) + upgradesUpkeep;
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

/** Compute an individual island's local daily net production/consumption without global shared supply/upkeep. */
export function computeIslandLocalNet(
  shape: ShapePlan | null,
  population: number,
  isWinter: boolean,
  opts?: Omit<ProjectedOutputOpts, 'excludeGlobalShared'>,
): IslandDailyNet {
  const local = computeProjectedOutput(shape, population, isWinter, {
    ...opts,
    excludeGlobalShared: true,
  });
  return {
    foodNet: local.foodNet,
    timberNet: local.timberNet,
    florinsNet: local.florinsNet,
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

export { isStewardUnlocked, evaluateCitizenTier };

export function hasLighthouse(shape: ShapePlan | null): boolean {
  return hasRole(shape, 'lighthouse') || hasKind(shape, 'lighthouse');
}

export function hasWatchtower(shape: ShapePlan | null): boolean {
  return hasRole(shape, 'watchtower') || hasKind(shape, 'tower');
}

export function hasKeep(shape: ShapePlan | null): boolean {
  return hasRole(shape, 'keep');
}

/** Count placed building blocks at low/coastal elevation (matching raid eligibility >= 3). */
export function countRaidableBuildings(shape: ShapePlan | null): number {
  if (!shape) return 0;
  let buildings = 0;
  for (const [c, k] of shape.kinds) {
    if (KINDS[k as keyof typeof KINDS]?.building && keyY(c) <= 3) buildings++;
  }
  return buildings;
}

/**
 * Predict a coastal sea approach point `[x, SEA_Y, z]` and whether `planRaid` found a reachable shore landing.
 * Uses `planRaid` when navigation is available, falling back to nearest coastal sea column for visual preview.
 */
export function resolveRaidPrediction(
  shape: ShapePlan | null,
  dressing: DressingPlan | null,
  wave: number,
): { readonly pos: readonly [number, number, number] | null; readonly reachable: boolean } {
  if (!shape) return { pos: null, reachable: false };
  const seed = hash(shape.world.seed, 'charter-wave', Math.max(1, Math.floor(wave)));
  let reachable = false;
  if (dressing?.nav && countRaidableBuildings(shape) >= 3) {
    const site = planRaid(shape, dressing.nav, seed);
    const l = site?.landings[0];
    if (l) {
      return {
        pos: [
          Math.max(1.5, Math.min(SIZE_X - 1.5, l.x + l.ox * 2.5)),
          SEA_Y,
          Math.max(1.5, Math.min(SIZE_Z - 1.5, l.z + l.oz * 2.5)),
        ],
        reachable: true,
      };
    }
    // Fall back to checking whether mainPart(nav) has any y<=1 open-sea landing (handles compact test islands).
    reachable = landingsOf(shape, dressing.nav, raidField(shape, [])).length > 0;
  }
  let sumX = 0;
  let sumZ = 0;
  let count = 0;
  for (const [cell, block] of shape.world.blocks) {
    if (block.kind === 'tree') continue;
    sumX += keyX(cell) + 0.5;
    sumZ += keyZ(cell) + 0.5;
    count++;
  }
  const hx = count > 0 ? sumX / count : SIZE_X / 2;
  const hz = count > 0 ? sumZ / count : SIZE_Z / 2;
  const h = shape.terrain.height;
  let best: readonly [number, number, number] | null = null;
  let bestD = Infinity;
  for (let z = 1; z < SIZE_Z - 1; z++) {
    for (let x = 1; x < SIZE_X - 1; x++) {
      if ((h[columnIndex(x, z)] ?? 0) !== 0) continue;
      let shoreDir: readonly [number, number] | null = null;
      for (const [dx, dz] of DIR4) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx >= 0 && nx < SIZE_X && nz >= 0 && nz < SIZE_Z && (h[columnIndex(nx, nz)] ?? 0) >= 1) {
          shoreDir = [dx, dz];
          break;
        }
      }
      if (!shoreDir) continue;
      const d = Math.hypot(x + 0.5 - hx, z + 0.5 - hz);
      if (d < bestD) {
        bestD = d;
        best = [
          Math.max(1.5, Math.min(SIZE_X - 1.5, x + 0.5 - shoreDir[0] * 1.5)),
          SEA_Y,
          Math.max(1.5, Math.min(SIZE_Z - 1.5, z + 0.5 - shoreDir[1] * 1.5)),
        ];
      }
    }
  }
  return { pos: best, reachable };
}

/**
 * Predict a coastal sea approach point `[x, SEA_Y, z]` for the next pirate wave warning marker.
 * Uses `planRaid` when navigation is available, falling back to nearest coastal sea column.
 */
export function predictRaidLanding(
  shape: ShapePlan | null,
  dressing: DressingPlan | null,
  wave: number,
): readonly [number, number, number] | null {
  return resolveRaidPrediction(shape, dressing, wave).pos;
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

  let hasStallBlock = false;
  let gardenCount = 0;
  let pathCount = 0;
  let plazaCount = 0;
  if (shape) {
    for (const b of shape.world.blocks.values()) {
      if (b.kind === 'stall') {
        hasStallBlock = true;
        break;
      }
    }
    for (const f of shape.world.floors.values()) {
      if (f === 'garden') gardenCount++;
      else if (f === 'path') pathCount++;
      else if (f === 'plaza') plazaCount++;
    }
  }
  const hasMarketStall =
    hasStallBlock ||
    hasMarketPlaza ||
    hasRole(shape, 'market-stall') ||
    hasRole(shape, 'fish-stall') ||
    hasRole(shape, 'flower-stall') ||
    hasRole(shape, 'shop') ||
    hasRole(shape, 'bridge-shop');
  const hasGreenery =
    gardenCount > 0 ||
    hasWell ||
    hasRole(shape, 'park-lawn') ||
    hasRole(shape, 'flower-garden') ||
    hasRole(shape, 'herb-garden') ||
    hasRole(shape, 'kitchen-garden');
  const hasPavedRoad = hasMarketPlaza || plazaCount > 0 || pathCount >= 4;
  const hasSecurity =
    smithies > 0 || hasWatchtower(shape) || hasKeep(shape) || hasLighthouse(shape);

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
    hasMarketStall,
    hasGreenery,
    hasPavedRoad,
    hasSecurity,
  };
}
