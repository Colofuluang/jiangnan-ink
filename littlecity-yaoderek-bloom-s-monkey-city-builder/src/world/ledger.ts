// Pure economy ledger, blueprint diff pricing, and chapter/outcome evaluation.
// Strictly depends only on @/core/* and @/style/economy (no @/resolve/*, no RNG/clock/DOM).

import type { Terrain, World } from '@/core/world';
import { ECONOMY, blockCost, edgeCost, floorCost, type PieceCost } from '@/style/economy';
import {
  sanitizeBlessingIds,
  sanitizePendingBlessings,
  type BlessingEffects,
  type BlessingId,
} from './blessings';
import { createEmptyZones, type ZonesState } from './zones';

export type CharterMode = 'charter' | 'sandbox';
export type CharterSpeed = 0 | 1 | 2 | 4;
export type CharterChapter = 1 | 2 | 3 | 4;
export type CharterOutcome = 'playing' | 'victory' | 'defeat_depopulated' | 'defeat_unrest';
export type CitizenTier = 1 | 2 | 3 | 4;
export type UpgradeKind = 'district' | 'workshop' | 'artillery';
export type UpgradeLevel = 0 | 1 | 2 | 3;

export interface UpgradesState {
  district: UpgradeLevel;
  workshop: UpgradeLevel;
  artillery: UpgradeLevel;
}

/** Default all-Lv.0 configuration for Old-Town Upgrades. */
export function createDefaultUpgrades(): UpgradesState {
  return {
    district: 0,
    workshop: 0,
    artillery: 0,
  };
}

function clampUpgradeLevel(raw: unknown): UpgradeLevel {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  const lv = Math.max(0, Math.min(ECONOMY.upgradeMaxLevel, Math.floor(raw)));
  return (lv === 1 || lv === 2 || lv === 3 ? lv : 0) as UpgradeLevel;
}

/** Validate and clamp untrusted Old-Town Upgrades payloads cleanly to Lv.0..3. */
export function sanitizeUpgrades(raw: unknown): UpgradesState {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createDefaultUpgrades();
  }
  const obj = raw as Record<string, unknown>;
  return {
    district: clampUpgradeLevel(obj.district),
    workshop: clampUpgradeLevel(obj.workshop),
    artillery: clampUpgradeLevel(obj.artillery),
  };
}

/** Deep-clone an UpgradesState object. */
export function cloneUpgrades(upgrades: Readonly<UpgradesState> | null | undefined): UpgradesState {
  return sanitizeUpgrades(upgrades);
}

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
  upgrades: UpgradesState;
  raidWave: number;
  raidClearedWaves: number;
  raidCountdownSec: number;
  raidEarlyBonusActive: boolean;
  raidKillsTotal: number;
  raidSunkTotal: number;
  blessings: BlessingId[];
  pendingBlessings: BlessingId[][];
  triggeredBlessingTiers: CitizenTier[];
}

/** Validate and deduplicate triggered citizen tier records (2..4). */
export function sanitizeTriggeredTiers(raw: unknown): CitizenTier[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<CitizenTier>();
  const out: CitizenTier[] = [];
  for (const item of raw) {
    if (item !== 2 && item !== 3 && item !== 4) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export { sanitizeBlessingIds, sanitizePendingBlessings };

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
  readonly hasMarketStall?: boolean;
  readonly hasGreenery?: boolean;
  readonly hasPavedRoad?: boolean;
  readonly hasSecurity?: boolean;
}

export interface CitizenTierNeeds {
  readonly well: boolean;
  readonly breadAndStall: boolean;
  readonly greeneryAndSecurity: boolean;
  readonly monument: boolean;
}

export interface CitizenTierEvaluation {
  readonly tier: CitizenTier;
  readonly population: number;
  readonly foodMultiplier: number;
  readonly moraleCap: number;
  readonly taxMultiplier: number;
  readonly blockResidentialGrowth: boolean;
  readonly needsMet: boolean;
  readonly needs: CitizenTierNeeds;
}

export interface UpgradeCost {
  readonly materials: number;
  readonly florins: number;
}

export interface MonumentMassInput {
  readonly blocks: number;
  readonly height: number;
}

export interface BlueprintCostDiff {
  readonly grossMaterials: number;
  readonly discountedMaterials: number;
  readonly refundMaterials: number;
  readonly netMaterials: number;
  readonly florins: number;
  readonly terrainSteps: number;
}

export interface RaidWaveConfig {
  readonly wave: number;
  readonly endless: boolean;
  readonly intervalSec: number;
  readonly raiderCount: number;
  readonly boatCount: number;
  readonly raiderHp: number;
  readonly vesselHp: number;
  readonly clearBonusFlorins: number;
}

export interface RaidLoot {
  readonly florins: number;
  readonly materials: number;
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
    upgrades: createDefaultUpgrades(),
    raidWave: 0,
    raidClearedWaves: 0,
    raidCountdownSec: ECONOMY.raidWaveIntervals[0] ?? 180,
    raidEarlyBonusActive: false,
    raidKillsTotal: 0,
    raidSunkTotal: 0,
    blessings: [],
    pendingBlessings: [],
    triggeredBlessingTiers: [],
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

/** Return the citizen tier (1..4) and daily ration multiplier for a population count. */
export function citizenTierForPopulation(population: number): {
  readonly tier: CitizenTier;
  readonly foodMultiplier: number;
} {
  const pop = Math.max(0, Math.floor(population));
  if (pop <= ECONOMY.tier1MaxPop) {
    return { tier: 1, foodMultiplier: ECONOMY.tier1FoodMultiplier };
  }
  if (pop <= ECONOMY.tier2MaxPop) {
    return { tier: 2, foodMultiplier: ECONOMY.tier2FoodMultiplier };
  }
  if (pop <= ECONOMY.tier3MaxPop) {
    return { tier: 3, foodMultiplier: ECONOMY.tier3FoodMultiplier };
  }
  return { tier: 4, foodMultiplier: ECONOMY.tier4FoodMultiplier };
}

/**
 * Evaluate 4-tier citizen demand progression:
 * - Tier 1 (1–12): 1.0x food, no morale/tax penalty.
 * - Tier 2 (13–25): 1.2x food; requires bread chain + market stall (else morale cap 65 & 0.5x tax).
 * - Tier 3 (26–42): 1.35x food; adds greenery + paved road + security (else morale cap 70 & block residential growth).
 * - Tier 4 (43–60): 1.5x food; adds cathedral/keep monument (fulfilled -> 2.0x tax; unmet -> morale cap 75).
 */
export function evaluateCitizenTier(
  summary: Pick<
    TownSummary,
    | 'population'
    | 'hasWell'
    | 'hasBreadChain'
    | 'hasCathedralOrKeep'
    | 'hasMarketStall'
    | 'hasGreenery'
    | 'hasPavedRoad'
    | 'hasSecurity'
  >,
): CitizenTierEvaluation {
  const pop = Math.max(0, Math.floor(summary.population));
  const { tier, foodMultiplier } = citizenTierForPopulation(pop);

  const needs: CitizenTierNeeds = {
    well: summary.hasWell,
    breadAndStall: summary.hasBreadChain && Boolean(summary.hasMarketStall),
    greeneryAndSecurity:
      Boolean(summary.hasGreenery) && Boolean(summary.hasPavedRoad) && Boolean(summary.hasSecurity),
    monument: summary.hasCathedralOrKeep,
  };

  let moraleCap: number = ECONOMY.prosperityMax;
  let taxMultiplier = 1;
  let blockResidentialGrowth = false;
  let needsMet = true;

  if (tier >= 2 && !needs.breadAndStall) {
    moraleCap = Math.min(moraleCap, ECONOMY.tier2PenaltyMoraleCap);
    taxMultiplier = ECONOMY.tier2PenaltyTaxMultiplier;
    needsMet = false;
  }
  if (tier >= 3 && !needs.greeneryAndSecurity) {
    moraleCap = Math.min(moraleCap, ECONOMY.tier3PenaltyMoraleCap);
    blockResidentialGrowth = true;
    needsMet = false;
  }
  if (tier >= 4) {
    if (!needs.monument) {
      moraleCap = Math.min(moraleCap, ECONOMY.tier4PenaltyMoraleCap);
      needsMet = false;
    } else if (needsMet) {
      taxMultiplier = ECONOMY.tier4FulfilledTaxMultiplier;
    }
  }
  if (tier === 1 && pop > 0 && !needs.well) {
    needsMet = false;
  }

  return {
    tier,
    population: pop,
    foodMultiplier,
    moraleCap,
    taxMultiplier,
    blockResidentialGrowth,
    needsMet,
    needs,
  };
}

/** Lookup escalating materials + florins cost for the next Old-Town Upgrade level (null at Lv.3). */
export function getUpgradeCost(kind: UpgradeKind, currentLevel: UpgradeLevel): UpgradeCost | null {
  const level = clampUpgradeLevel(currentLevel);
  if (level >= ECONOMY.upgradeMaxLevel) return null;
  switch (kind) {
    case 'district':
      return {
        materials: ECONOMY.districtUpgradeMaterials[level] ?? 0,
        florins: ECONOMY.districtUpgradeFlorins[level] ?? 0,
      };
    case 'workshop':
      return {
        materials: ECONOMY.workshopUpgradeMaterials[level] ?? 0,
        florins: ECONOMY.workshopUpgradeFlorins[level] ?? 0,
      };
    case 'artillery':
      return {
        materials: ECONOMY.artilleryUpgradeMaterials[level] ?? 0,
        florins: ECONOMY.artilleryUpgradeFlorins[level] ?? 0,
      };
  }
}

/** Lookup daily florin upkeep for a single Old-Town Upgrade slot at `level`. */
export function getUpgradeDailyUpkeep(kind: UpgradeKind, level: UpgradeLevel): number {
  const lv = clampUpgradeLevel(level);
  switch (kind) {
    case 'district':
      return ECONOMY.districtDailyUpkeep[lv] ?? 0;
    case 'workshop':
      return ECONOMY.workshopDailyUpkeep[lv] ?? 0;
    case 'artillery':
      return ECONOMY.artilleryDailyUpkeep[lv] ?? 0;
  }
}

/** Compute combined daily florin upkeep across all three Old-Town Upgrades. */
export function computeTotalUpgradesUpkeep(upgrades: Readonly<UpgradesState>, upkeepMult = 1): number {
  const base =
    getUpgradeDailyUpkeep('district', upgrades.district) +
    getUpgradeDailyUpkeep('workshop', upgrades.workshop) +
    getUpgradeDailyUpkeep('artillery', upgrades.artillery);
  const mult = Number.isFinite(upkeepMult) ? Math.max(0, upkeepMult) : 1;
  return mult === 1 ? base : Math.round(base * mult);
}

/** Check whether ledger balances cover an Old-Town Upgrade step. */
export function canAffordUpgrade(
  ledger: Pick<LedgerState, 'materials' | 'florins'>,
  cost: UpgradeCost,
): boolean {
  return ledger.materials >= cost.materials && ledger.florins >= cost.florins;
}

/** Compute active output multiplier from Workshop Craftsmanship level (1.0 .. 1.6). */
export function getWorkshopOutputMultiplier(level: UpgradeLevel): number {
  return Number((1 + clampUpgradeLevel(level) * ECONOMY.workshopOutputBonusPerLevel).toFixed(2));
}

/** Compute active tax/retail multiplier from District Renewal level (1.0 .. 1.3). */
export function getDistrictTaxMultiplier(level: UpgradeLevel): number {
  return Number((1 + clampUpgradeLevel(level) * ECONOMY.districtTaxBonusPerLevel).toFixed(2));
}

/** Compute active raid acceleration bonus from Heavy Artillery level (0 .. 0.75). */
export function getArtilleryDefenseBonus(level: UpgradeLevel): number {
  return Number((clampUpgradeLevel(level) * ECONOMY.artilleryRaidSpeedBonusPerLevel).toFixed(2));
}

/** Compute deterministic Wave 1-5 and Wave 6+ endless raid scaling configuration. */
export function getRaidWaveConfig(waveRaw: number): RaidWaveConfig {
  const wave = Math.max(1, Math.floor(Number.isFinite(waveRaw) ? waveRaw : 1));
  const endless = wave > ECONOMY.raidMaxStoryWaves;
  const idx = wave - 1;
  const intervalSec = endless
    ? ECONOMY.raidEndlessInterval
    : (ECONOMY.raidWaveIntervals[idx] ?? ECONOMY.raidEndlessInterval);
  const baseWave5Raiders = ECONOMY.raidWaveRaiders[ECONOMY.raidWaveRaiders.length - 1] ?? 20;
  const raiderCount = endless
    ? baseWave5Raiders + (wave - ECONOMY.raidMaxStoryWaves) * ECONOMY.raidEndlessRaidersStep
    : (ECONOMY.raidWaveRaiders[idx] ?? baseWave5Raiders);
  const maxBoats = ECONOMY.raidWaveBoatCounts[ECONOMY.raidWaveBoatCounts.length - 1] ?? 4;
  const boatCount = endless ? maxBoats : (ECONOMY.raidWaveBoatCounts[idx] ?? maxBoats);
  const raiderHp = Math.max(
    1,
    Math.round(ECONOMY.defenseRaiderBaseHp + idx * ECONOMY.defenseRaiderHpPerWave),
  );
  const vesselHp = Math.max(
    1,
    Math.round(ECONOMY.defenseVesselBaseHp + idx * ECONOMY.defenseVesselHpPerWave),
  );
  const clearBonusFlorins = Math.round(ECONOMY.raidWaveClearBonusFlorins * (1 + idx * 0.25));
  return {
    wave,
    endless,
    intervalSec,
    raiderCount,
    boatCount,
    raiderHp,
    vesselHp,
    clearBonusFlorins,
  };
}

/** Compute countdown seconds before the next raid wave given cleared waves count. */
export function computeNextRaidInterval(clearedWaves: number): number {
  const nextWave = Math.max(1, Math.floor(Number.isFinite(clearedWaves) ? clearedWaves : 0) + 1);
  return getRaidWaveConfig(nextWave).intervalSec;
}

/** Compute kill/sink loot in florins & timber with optional +50% early-bell bounty and blessing multiplier. */
export function computeRaidLoot(
  kind: 'raider' | 'chief' | 'vessel',
  earlyBonusActive: boolean,
  florinsMult = 1,
): RaidLoot {
  const mult = earlyBonusActive ? 1 + ECONOMY.raidEarlyBellBonusRate : 1;
  const fMult = Number.isFinite(florinsMult) ? Math.max(0, florinsMult) : 1;
  let baseFlorins = ECONOMY.raidKillFlorins;
  let baseMaterials = ECONOMY.raidKillMaterials;
  if (kind === 'vessel') {
    baseFlorins = ECONOMY.raidVesselSinkFlorins;
    baseMaterials = ECONOMY.raidVesselSinkMaterials;
  } else if (kind === 'chief') {
    baseFlorins = ECONOMY.raidChiefKillFlorins;
    baseMaterials = ECONOMY.raidChiefKillMaterials;
  }
  return {
    florins: Math.round(baseFlorins * mult * fMult),
    materials: Math.round(baseMaterials * mult),
  };
}

/** Compute modular monument multiplier from connected block count, height, and optional blessing resonance. */
export function computeMonumentMultiplier(
  kind: 'castle' | 'cathedral' | 'market',
  mass: MonumentMassInput,
  effects?: Pick<
    BlessingEffects,
    'monumentScaleBonus' | 'monumentMinActiveBonus' | 'monumentMaxMult'
  >,
): number {
  const blocks = Math.max(0, Math.floor(mass.blocks));
  const height = Math.max(0, Math.floor(mass.height));
  if (blocks <= 0 || height <= 0) return 1;
  let perBlock = ECONOMY.monumentCastlePerBlock;
  let perHeight = ECONOMY.monumentCastlePerHeight;
  if (kind === 'cathedral') {
    perBlock = ECONOMY.monumentCathedralPerBlock;
    perHeight = ECONOMY.monumentCathedralPerHeight;
  } else if (kind === 'market') {
    perBlock = ECONOMY.monumentMarketPerBlock;
    perHeight = ECONOMY.monumentMarketPerHeight;
  }
  const delta = blocks * perBlock + height * perHeight;
  const scale = effects?.monumentScaleBonus ?? 1;
  const minActive = effects?.monumentMinActiveBonus ?? 0;
  const maxMult = effects?.monumentMaxMult ?? ECONOMY.monumentMaxMultiplier;
  const raw = 1 + Math.max(minActive, delta * scale);
  return Number(Math.min(maxMult, raw).toFixed(2));
}

/** Compute dawn provisions consumption for `population` at winter coldness `cold` and citizen tier multiplier. */
export function computeDailyProvisionsConsumption(
  population: number,
  cold: number,
  tierFoodMultiplier?: number,
): number {
  const pop = Math.max(0, population);
  const winterMult = cold > ECONOMY.winterColdThreshold ? ECONOMY.winterFoodMultiplier : 1;
  const tierMult =
    tierFoodMultiplier !== undefined && Number.isFinite(tierFoodMultiplier) && tierFoodMultiplier > 0
      ? tierFoodMultiplier
      : citizenTierForPopulation(pop).foodMultiplier;
  return Math.ceil(pop * ECONOMY.dailyFoodPerPerson * winterMult * tierMult);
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
