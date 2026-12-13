// Economy tuning parameters for Little Harbor Charter mode.
// All values are flat numeric StyleValues registered via defineStyle('economy', ...).

import type { EdgeKind, FloorKind, PlacedKind } from '@/core/kinds';
import { defineStyle } from '@/core/style';

export const ECONOMY = defineStyle('economy', {
  // Initial resources and storage capacities
  initProvisions: 35,
  baseProvisionsCap: 60,
  barnProvisionsCap: 80,
  warehouseProvisionsCap: 120,
  initMaterials: 45,
  baseMaterialsCap: 80,
  warehouseMaterialsCap: 150,
  initFlorins: 20,
  initProsperity: 60,
  prosperityMin: 0,
  prosperityMax: 100,
  basePopCap: 60,

  // Errand and periodic production yields
  breadDeliverMilled: 6,
  breadDeliverFallback: 2,
  fishDeliver: 3,
  pickBasket: 3,
  tradeUnloadPerItem: 2,
  seasonSupplyMaterials: 10,
  retailSaleFlorins: 2,
  marketBuyFlorins: 4,
  marketDayTaxFlorins: 15,
  surplusExportFlorins: 15,

  // Daily consumption, upkeep, repair and harbor import
  dailyFoodPerPerson: 1,
  winterFoodMultiplier: 1.5,
  winterColdThreshold: 0.5,
  keepUpkeepFlorins: 6,
  rebuildMaterialsPerCell: 2,
  importMaterialsCostFlorins: 10,
  importMaterialsAmount: 16,
  importProvisionsCostFlorins: 6,
  importProvisionsAmount: 24,
  festivalDecreeCostFlorins: 12,
  festivalDecreeProsperity: 15,
  festivalDecreeCapRecovery: 4,
  royalBuildersCostFlorins: 18,
  royalBuildersDiscountRate: 0.25,

  // Ecology, regrowth, and tidal gifts
  treeRegrowThreshold: 18,
  treeRegrowCount: 2,
  forestTimberPerTrees: 3,
  forestTimberDailyCap: 4,
  gardenFoodPerTiles: 2,
  gardenFoodDailyCap: 6,
  gardenMoraleDailyCap: 3,
  tidalGiftAmount: 0,

  // Organic zone growth thresholds, intraday pulse schedule, and per-pulse limits
  zoneGrowthProsperityMin: 50,
  zoneGrowthProvisionsMin: 4,
  zoneGrowthMaxResidential: 1,
  zoneGrowthMaxAgro: 2,
  zoneGrowthInitialDelaySec: 2.5,
  zoneGrowthIntervalSec: 14,

  // Prosperity deltas and behavior thresholds
  wellDrawProsperity: 1,
  wellDrawDailyCap: 5,
  lampPatrolDailyProsperity: 5,
  schoolShowProsperity: 2,
  schoolShowDailyCap: 8,
  weddingProsperity: 15,
  festivalProsperity: 10,
  famineProsperityPerPerson: 2,
  shutInProsperityPerHouse: 3,
  ruinProsperityPerSite: 4,
  raidBurnProsperityPerSite: 6,
  briskProsperityThreshold: 80,
  emigrationProsperityThreshold: 40,
  recoveryProsperityThreshold: 50,

  // Tiered construction costs, refunds and smithy discounts
  costFloor: 1,
  costEdge: 1,
  costBasic: 3,
  costHeavy: 5,
  costMarbleMaterials: 8,
  costMarbleFlorins: 5,
  costTerrainPerLevel: 2,
  refundRate: 0.5,
  smithyDiscountRate: 0.15,
  smithyMaxStacks: 2,

  // Chapter milestones and win/loss thresholds
  chapter1PopTarget: 12,
  chapter2FlorinsTarget: 60,
  chapter3ProvisionsTarget: 120,
  chapter4ProsperityTarget: 75,
  lossPeakPopThreshold: 6,
  lossLowProsperityThreshold: 15,
  lossLowProsperitySeconds: 960,

  // Town Steward automation thresholds
  stewardUnlockPop: 12,
  stewardFoodRatio: 1.5,
  stewardRaidMinFlorins: 30,

  // Four-tier citizen demand thresholds, food multipliers, and caps
  tier1MaxPop: 12,
  tier2MaxPop: 25,
  tier3MaxPop: 42,
  tier1FoodMultiplier: 1,
  tier2FoodMultiplier: 1.2,
  tier3FoodMultiplier: 1.35,
  tier4FoodMultiplier: 1.5,
  tier2PenaltyMoraleCap: 65,
  tier2PenaltyTaxMultiplier: 0.5,
  tier3PenaltyMoraleCap: 70,
  tier4PenaltyMoraleCap: 75,
  tier4FulfilledTaxMultiplier: 2,

  // Old-Town Upgrades (Lv.0 -> 3): escalating costs & daily florins upkeep
  upgradeMaxLevel: 3,
  districtUpgradeMaterials: [12, 22, 36] as readonly number[],
  districtUpgradeFlorins: [10, 20, 34] as readonly number[],
  districtDailyUpkeep: [0, 2, 5, 9] as readonly number[],
  districtMoraleBonusPerLevel: 1,
  districtTaxBonusPerLevel: 0.1,
  workshopUpgradeMaterials: [14, 24, 38] as readonly number[],
  workshopUpgradeFlorins: [12, 22, 36] as readonly number[],
  workshopDailyUpkeep: [0, 3, 6, 10] as readonly number[],
  workshopOutputBonusPerLevel: 0.2,
  artilleryUpgradeMaterials: [15, 26, 40] as readonly number[],
  artilleryUpgradeFlorins: [14, 25, 40] as readonly number[],
  artilleryDailyUpkeep: [0, 3, 7, 12] as readonly number[],
  artilleryRaidSpeedBonusPerLevel: 0.25,

  // Modular monument mass multipliers (connected blocks + height)
  monumentCastlePerBlock: 0.03,
  monumentCastlePerHeight: 0.1,
  monumentCathedralPerBlock: 0.04,
  monumentCathedralPerHeight: 0.12,
  monumentMarketPerBlock: 0.03,
  monumentMarketPerHeight: 0.1,
  monumentMaxMultiplier: 3,

  // Escalating pirate waves (Wave 1-5 + Wave 6+ endless), early war-bell bounty, and loot
  raidMaxStoryWaves: 5,
  raidWaveIntervals: [180, 200, 220, 240, 260] as readonly number[],
  raidEndlessInterval: 210,
  raidWaveRaiders: [6, 9, 12, 16, 20] as readonly number[],
  raidEndlessRaidersStep: 3,
  raidWaveBoatCounts: [1, 1, 2, 3, 4] as readonly number[],
  raidEarlyBellBonusRate: 0.5,
  raidWarningPreviewSeconds: 30,
  raidKillFlorins: 4,
  raidKillMaterials: 1,
  raidChiefKillFlorins: 10,
  raidChiefKillMaterials: 2,
  raidVesselSinkFlorins: 15,
  raidVesselSinkMaterials: 8,
  raidWaveClearBonusFlorins: 12,

  // 3D tower/cannon defense projectiles & entity hit points
  defenseArrowRange: 14,
  defenseArrowInterval: 1.05,
  defenseArrowDamage: 1,
  defenseArrowFlightTime: 0.42,
  defenseArrowArcHeight: 2.0,
  defenseCannonRange: 20,
  defenseCannonInterval: 2.1,
  defenseCannonDamage: 3,
  defenseCannonSplashRadius: 2.0,
  defenseCannonFlightTime: 0.62,
  defenseCannonArcHeight: 3.2,
  defenseLighthouseRange: 18,
  defenseLighthouseInterval: 1.4,
  defenseLighthouseDamage: 2,
  defenseKeepRange: 22,
  defenseKeepInterval: 1.35,
  defenseKeepDamage: 3,
  defenseRaiderBaseHp: 2,
  defenseRaiderHpPerWave: 0.5,
  defenseVesselBaseHp: 6,
  defenseVesselHpPerWave: 2,

  // Sea Chart & procedural ring exploration costs
  seaChartBaseProvisions: 10,
  seaChartBaseFlorins: 8,
  seaChartRingCostScale: 0.5,
  seaChartInitialMaxRing: 1,
  seaChartNodesPerRingBase: 4,
  seaChartNodesPerRingStep: 1,
  seaChartMaxNodesPerRing: 10,

  // Fleet power, wonder diplomacy, pirate lairs, city-states & multi-island colonies
  fleetBasePower: 10,
  fleetPowerPerKeep: 12,
  fleetPowerPerTower: 4,
  fleetPowerPerArtilleryLevel: 15,
  fleetPowerCastleMultBonus: 20,

  diplomacyBase: 5,
  diplomacyPerMarket: 3,
  diplomacyPerTier: 5,
  diplomacyCathedralMultBonus: 25,
  diplomacyMarketMultBonus: 20,
  diplomacyPerColony: 5,

  pirateLairBasePower: 10,
  pirateLairPowerPerRing: 10,
  pirateLairPowerPerRichness: 4,
  pirateLairExpeditionProvisions: 10,
  pirateLairExpeditionFlorins: 8,
  pirateLairLootFlorins: 24,
  pirateLairLootMaterials: 16,
  pirateLairLootRingScale: 0.5,
  pirateLairSuppressionPerCleared: 0.15,
  pirateLairSuppressionCap: 0.6,

  cityStateConquestBasePower: 16,
  cityStateConquestPowerPerRing: 14,
  cityStateConquestPowerPerRichness: 5,
  cityStateConquestProvisions: 12,
  cityStateConquestFlorins: 10,
  cityStateTributeBaseFlorins: 10,
  cityStateTributeBaseMaterials: 4,
  cityStateTributePerRichness: 3,

  cityStateAllyBaseDiplomacy: 8,
  cityStateAllyDiplomacyPerRing: 8,
  cityStateAllyDiplomacyPerRichness: 4,
  cityStateAllyProvisions: 8,
  cityStateAllyFlorins: 12,
  cityStateAllyTradeBaseFlorins: 12,
  cityStateAllyTradeBaseProvisions: 5,
  cityStateAllyTradePerRichness: 3,
  cityStateAllyEscortReductionPerAlly: 0.2,
  cityStateAllyEscortCap: 0.6,

  colonyFoundProvisions: 15,
  colonyFoundMaterials: 15,
  colonyFoundFlorins: 12,
  colonyMaxCount: 8,
});

export interface PieceCost {
  readonly materials: number;
  readonly florins: number;
}

/** Lookup the material and florin cost of placing a single block of `kind`. */
export function blockCost(kind: PlacedKind): PieceCost {
  switch (kind) {
    case 'fence':
    case 'wall':
      return { materials: ECONOMY.costEdge, florins: 0 };
    case 'auto':
    case 'house':
    case 'dock':
    case 'tree':
    case 'stall':
    case 'fountain':
      return { materials: ECONOMY.costBasic, florins: 0 };
    case 'tower':
    case 'arch':
    case 'stairs':
    case 'pillar':
    case 'windmill':
    case 'lighthouse':
      return { materials: ECONOMY.costHeavy, florins: 0 };
    case 'marble':
      return { materials: ECONOMY.costMarbleMaterials, florins: ECONOMY.costMarbleFlorins };
  }
}

/** Lookup the material and florin cost of placing a single floor tile. */
export function floorCost(_kind: FloorKind): PieceCost {
  return { materials: ECONOMY.costFloor, florins: 0 };
}

/** Lookup the material and florin cost of placing a single edge piece. */
export function edgeCost(_kind: EdgeKind): PieceCost {
  return { materials: ECONOMY.costEdge, florins: 0 };
}
