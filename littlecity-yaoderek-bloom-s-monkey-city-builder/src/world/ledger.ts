// Pure economy ledger, blueprint diff pricing, and chapter/outcome evaluation.
// Strictly depends only on @/core/* and @/style/economy (no @/resolve/*, no RNG/clock/DOM).

import type { Terrain, World } from '@/core/world';
import { ECONOMY, blockCost, edgeCost, floorCost, type PieceCost } from '@/style/economy';
import { createEmptyZones, type ZonesState } from './zones';

export type CharterMode = 'charter' | 'sandbox';
export type CharterSpeed = 0 | 1 | 2 | 4;
export type CharterChapter = 1 | 2 | 3 | 4;
export type CharterOutcome = 'playing' | 'victory' | 'defeat_depopulated' | 'defeat_unrest';

export interface StewardConfig {
  autoFeed: boolean;
  autoRepair: boolean;
  autoRepel: boolean;
}

/** Default all-off configuration for Town Steward automation toggles. */
export function createDefaultStewardConfig(): StewardConfig {
  return {
    autoFeed: false,
    autoRepair: false,
    autoRepel: false,
  };
}

export interface LedgerState {
  mode: CharterMode;
  day: number;
  year: number;
  dayPhase: number;
  speed: CharterSpeed;
  provisions: number;
  materials: number;
  florins: number;
  prosperity: number;
  chapter: CharterChapter;
  lowProsperitySeconds: number;
  peakedPopulation: number;
  effectiveCap: number;
  raidedOnce: boolean;
  steward: StewardConfig;
  zones: ZonesState;
}

export interface StorageSummary {
  readonly barns: number;
  readonly warehouses: number;
}

export interface StorageCaps {
  readonly provisions: number;
  readonly materials: number;
}

/** Pure data summary of resolved town state supplied by upper layers. */
export interface TownSummary extends StorageSummary {
  readonly smithies: number;
  readonly population: number;
  readonly shutInCount: number;
  readonly ruinCount: number;
  readonly hasWell: boolean;
  readonly hasFishingChain: boolean;
  readonly hasQuay: boolean;
  readonly hasMarketPlaza: boolean;
  readonly hasBreadChain: boolean;
  readonly hasCathedralOrKeep: boolean;
  readonly festivalOrWeddingTriggered: boolean;
}

export interface BlueprintCostDiff {
  readonly grossMaterials: number;
  readonly discountedMaterials: number;
  readonly refundMaterials: number;
  readonly netMaterials: number;
  readonly florins: number;
  readonly terrainSteps: number;
}

/** Create a fresh LedgerState initialized to Year 1 Early Spring Day 1 Dawn. */
export function createInitialLedger(
  mode: CharterMode = 'charter',
  popCap: number = ECONOMY.basePopCap,
): LedgerState {
  return {
    mode,
    day: 1,
    year: 0,
    dayPhase: 0,
    speed: 1,
    provisions: ECONOMY.initProvisions,
    materials: ECONOMY.initMaterials,
    florins: ECONOMY.initFlorins,
    prosperity: ECONOMY.initProsperity,
    chapter: 1,
    lowProsperitySeconds: 0,
    peakedPopulation: 0,
    effectiveCap: Math.max(0, Math.floor(popCap)),
    raidedOnce: false,
    steward: createDefaultStewardConfig(),
    zones: createEmptyZones(),
  };
}

/** Check whether Town Steward automation is unlocked (Charter Act 2+ or 12+ citizens). */
export function isStewardUnlocked(
  ledger: Pick<LedgerState, 'chapter' | 'peakedPopulation'>,
  population: number,
): boolean {
  return (
    ledger.chapter >= 2 ||
    population >= ECONOMY.stewardUnlockPop ||
    ledger.peakedPopulation >= ECONOMY.stewardUnlockPop
  );
}

/** Compute storage capacity caps for provisions and materials from barn/warehouse counts. */
export function computeStorageCaps(summary: StorageSummary): StorageCaps {
  const barns = Math.max(0, summary.barns);
  const warehouses = Math.max(0, summary.warehouses);
  return {
    provisions:
      ECONOMY.baseProvisionsCap +
      barns * ECONOMY.barnProvisionsCap +
      warehouses * ECONOMY.warehouseProvisionsCap,
    materials: ECONOMY.baseMaterialsCap + warehouses * ECONOMY.warehouseMaterialsCap,
  };
}

/**
 * Apply stacked smithy construction discount (-15% each, max 2 stacks = -30%)
 * multiplied by an optional extra decree discount (e.g. Royal Builders -25%),
 * floored at 1 when gross > 0 so combined multiplier stays > 0.50 (no arbitrage).
 */
export function applySmithyDiscount(
  grossMaterials: number,
  smithyCount: number,
  extraDiscountRate = 0,
): number {
  if (grossMaterials <= 0) return 0;
  const stacks = Math.max(0, Math.min(ECONOMY.smithyMaxStacks, Math.floor(smithyCount)));
  const smithyFactor = 1 - stacks * ECONOMY.smithyDiscountRate;
  const extraFactor = extraDiscountRate > 0 ? Math.max(0.5, 1 - extraDiscountRate) : 1;
  if (stacks === 0 && extraFactor === 1) return grossMaterials;
  const discounted = Math.floor(grossMaterials * smithyFactor * extraFactor + 1e-9);
  return Math.max(1, discounted);
}

interface MutableDiffTotals {
  grossMaterials: number;
  refundMaterials: number;
  florins: number;
}

function accumulateMapDiff<K, V>(
  committedMap: ReadonlyMap<K, V>,
  draftMap: ReadonlyMap<K, V>,
  costOf: (value: V) => PieceCost,
  totals: MutableDiffTotals,
): void {
  for (const [k, prevVal] of committedMap) {
    const nextVal = draftMap.get(k);
    const oldCost = costOf(prevVal);
    if (nextVal === undefined) {
      totals.refundMaterials += Math.floor(oldCost.materials * ECONOMY.refundRate);
      continue;
    }
    const newCost = costOf(nextVal);
    if (newCost.materials > oldCost.materials) {
      totals.grossMaterials += newCost.materials - oldCost.materials;
    } else if (oldCost.materials > newCost.materials) {
      totals.refundMaterials += Math.floor((oldCost.materials - newCost.materials) * ECONOMY.refundRate);
    }
    if (newCost.florins > oldCost.florins) {
      totals.florins += newCost.florins - oldCost.florins;
    }
  }
  for (const [k, nextVal] of draftMap) {
    if (committedMap.has(k)) continue;
    const newCost = costOf(nextVal);
    totals.grossMaterials += newCost.materials;
    totals.florins += newCost.florins;
  }
}

/**
 * Compute blueprint material/florin diff from `committed` to `draft`.
 * Covers blocks, floors, edges, and terrainEdits (against `baseTerrainHeight`),
 * applying smithy discount to `grossMaterials` before subtracting `refundMaterials`.
 */
export function diffBlueprintCost(
  committed: World,
  draft: World,
  smithyCount = 0,
  baseTerrainHeight?: Terrain['height'] | Readonly<Record<number, number>>,
  extraDiscountRate = 0,
): BlueprintCostDiff {
  const totals: MutableDiffTotals = { grossMaterials: 0, refundMaterials: 0, florins: 0 };

  accumulateMapDiff(committed.blocks, draft.blocks, (b) => blockCost(b.kind), totals);
  accumulateMapDiff(committed.floors, draft.floors, floorCost, totals);
  accumulateMapDiff(committed.edges, draft.edges, edgeCost, totals);

  let terrainSteps = 0;
  if (committed.terrainEdits || draft.terrainEdits) {
    const cols = new Set<number>();
    if (committed.terrainEdits) {
      for (const col of committed.terrainEdits.keys()) cols.add(col);
    }
    if (draft.terrainEdits) {
      for (const col of draft.terrainEdits.keys()) cols.add(col);
    }
    for (const col of cols) {
      const base = baseTerrainHeight ? (baseTerrainHeight[col] ?? 0) : 0;
      const prevH = committed.terrainEdits?.get(col) ?? base;
      const nextH = draft.terrainEdits?.get(col) ?? base;
      const steps = Math.abs(nextH - prevH);
      terrainSteps += steps;
      totals.grossMaterials += steps * ECONOMY.costTerrainPerLevel;
    }
  }

  const discountedMaterials = applySmithyDiscount(
    totals.grossMaterials,
    smithyCount,
    extraDiscountRate,
  );
  const netMaterials = discountedMaterials - totals.refundMaterials;

  return {
    grossMaterials: totals.grossMaterials,
    discountedMaterials,
    refundMaterials: totals.refundMaterials,
    netMaterials,
    florins: totals.florins,
    terrainSteps,
  };
}

/** Check whether current ledger balances cover a blueprint cost diff. */
export function canAffordBlueprint(
  ledger: Pick<LedgerState, 'materials' | 'florins'>,
  diff: BlueprintCostDiff,
): boolean {
  return ledger.materials >= diff.netMaterials && ledger.florins >= diff.florins;
}

/** Compute dawn provisions consumption for `population` at winter coldness `cold`. */
export function computeDailyProvisionsConsumption(population: number, cold: number): number {
  const pop = Math.max(0, population);
  const mult = cold > ECONOMY.winterColdThreshold ? ECONOMY.winterFoodMultiplier : 1;
  return Math.ceil(pop * ECONOMY.dailyFoodPerPerson * mult);
}

/** Advance and return the highest unlocked Charter chapter (1..4) without regressing. */
export function evaluateChapter(ledger: LedgerState, summary: TownSummary): CharterChapter {
  let ch: CharterChapter = ledger.chapter;
  if (
    ch === 1 &&
    summary.population >= ECONOMY.chapter1PopTarget &&
    summary.hasWell &&
    summary.hasFishingChain &&
    summary.shutInCount === 0
  ) {
    ch = 2;
  }
  if (
    ch === 2 &&
    (summary.hasQuay || summary.hasMarketPlaza) &&
    ledger.florins >= ECONOMY.chapter2FlorinsTarget
  ) {
    ch = 3;
  }
  if (
    ch === 3 &&
    (summary.hasBreadChain || summary.barns > 0) &&
    ledger.provisions >= ECONOMY.chapter3ProvisionsTarget &&
    ledger.raidedOnce &&
    summary.ruinCount === 0
  ) {
    ch = 4;
  }
  return ch;
}

/** Check whether Act 4 (Winter Celebration) completion criteria are satisfied. */
export function isChapter4Complete(ledger: LedgerState, summary: TownSummary): boolean {
  return (
    evaluateChapter(ledger, summary) === 4 &&
    summary.hasCathedralOrKeep &&
    ledger.prosperity >= ECONOMY.chapter4ProsperityTarget &&
    summary.festivalOrWeddingTriggered
  );
}

/** Evaluate overall Charter win/loss/playing status. */
export function checkOutcome(ledger: LedgerState, summary: TownSummary): CharterOutcome {
  if (ledger.peakedPopulation >= ECONOMY.lossPeakPopThreshold && summary.population === 0) {
    return 'defeat_depopulated';
  }
  if (ledger.lowProsperitySeconds >= ECONOMY.lossLowProsperitySeconds) {
    return 'defeat_unrest';
  }
  if (isChapter4Complete(ledger, summary)) {
    return 'victory';
  }
  return 'playing';
}
