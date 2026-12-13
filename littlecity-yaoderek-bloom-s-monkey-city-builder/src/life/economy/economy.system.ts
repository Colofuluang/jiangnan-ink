// Economy runtime system for Little Harbor Charter (order 25).
// Completely passive in 'sandbox' mode; active only in 'charter' mode.

import {
  defineSystem,
  type DayPart,
  type LifeStage,
  type Signals,
  type SignalsDriver,
  type SystemContext,
  type Town,
} from '@/life/api';
import { CELL_H, SEA_Y, keyX, keyY, keyZ } from '@/core/grid';
import { hash, rand } from '@/core/rand';
import type { DressingPlan, ShapePlan, StructureId } from '@/resolve/plan';
import { ECONOMY } from '@/style/economy';
import { RAID } from '@/style/raid';
import type { Terrain } from '@/core/world';
import {
  computeBlessingEffects,
  drawBlessingChoices,
  isBlessingId,
  type BlessingEffects,
  type BlessingId,
} from '@/world/blessings';
import { isRuin, ruinMending } from '@/world/damage';
import {
  canAffordBlueprint,
  canAffordUpgrade,
  checkOutcome,
  cloneUpgrades,
  computeDailyProvisionsConsumption,
  computeNextRaidInterval,
  computeStorageCaps,
  computeTotalUpgradesUpkeep,
  createDefaultStewardConfig,
  createInitialLedger,
  evaluateChapter,
  evaluateCitizenTier,
  getArtilleryDefenseBonus,
  getDistrictTaxMultiplier,
  getRaidWaveConfig,
  getUpgradeCost,
  getUpgradeDailyUpkeep,
  getWorkshopOutputMultiplier,
  isStewardUnlocked,
  sanitizeBlessingIds,
  sanitizePendingBlessings,
  sanitizeTriggeredTiers,
  sanitizeUpgrades,
  type BlueprintCostDiff,
  type CharterMode,
  type CitizenTier,
  type LedgerState,
  type StewardConfig,
  type UpgradeKind,
  type UpgradeLevel,
} from '@/world/ledger';
import {
  MOTHER_ISLAND_NODE_ID,
  allyCityState as applyAllyCityState,
  canExploreSeaNode,
  cloneEmpireState,
  cloneSeaChart,
  computeCrossIslandDailyNet,
  computeEmpireBonuses,
  computeEmpirePower,
  conquerCityState as applyConquerCityState,
  createInitialEmpireState,
  deriveColonyIslandSeed,
  exploreSeaNode as applyExploreSeaNode,
  foundColony as applyFoundColony,
  getSeaNodeStatus,
  raidPirateLair as applyRaidPirateLair,
  rehydrateSeaChart,
  type EmpireState,
  type IslandColonySnapshot,
  type IslandDailyNet,
  type IslandMonumentStats,
  type SeaChartState,
} from '@/world/empire';
import {
  cloneZones,
  createEmptyZones,
  paintZones as applyZoneBrush,
  sanitizeZones,
  type ZoneBrush,
  type ZonesState,
} from '@/world/zones';
import { crowdOf } from '../doors/table';
import type { Person } from '../people/crowd';
import { mischiefOf } from '../mischief/director';
import type { Raid } from '../raid/raid';
import { raidsOf } from '../raid/raids';
import { seasonOf } from '../season';
import { harbourOf } from '../ships/visit';
import {
  computeIslandLocalNet,
  computeMonuments,
  computeProjectedOutput,
  computeStewardAdvice,
  countRaidableBuildings,
  extractIslandMonumentStats,
  extractTownSummary,
  hasKeep,
  hasLighthouse,
  hasWatchtower,
  resolveRaidPrediction,
  REPEL_RAID_COST,
  setCharterBridge,
  urlCharterChapter,
  urlCharterMode,
  type AllyCityStateResult,
  type CharterBlessingsStatus,
  type CharterBridge,
  type CharterDecreeStatus,
  type CharterDefenseLevel,
  type CharterDefenseStatus,
  type CharterMetrics,
  type CharterNotice,
  type CharterSessionSnapshot,
  type CharterUpgradesStatus,
  type CharterWorldHooks,
  type ColonizeIslandResult,
  type ConquerCityStateResult,
  type EmpireCrossIslandSummary,
  type EmpirePowerStatus,
  type ExploreSeaNodeResult,
  type IslandSummaryItem,
  type RaidPirateLairResult,
  type StewardActionKind,
  type StewardLogEntry,
  type StewardStatus,
  type SwitchIslandResult,
  type UpgradeSlotStatus,
  type ZoneGrowthBlockReason,
  type ZoneGrowthStatus,
} from './bridge';
import type { ErrandStepDoneEvent, RaidLootDroppedEvent } from './events';

interface State {
  stage: LifeStage;
  signals: Signals;
  ledger: LedgerState;
  empire: EmpireState;
  shape: ShapePlan | null;
  dressing: DressingPlan | null;
  lastPart: DayPart;
  wellProsperityToday: number;
  cultureProsperityToday: number;
  lampProsperityToday: boolean;
  weddingCreditedToday: boolean;
  festivalCreditedToday: boolean;
  marketDayToday: boolean;
  marketTaxPaidToday: boolean;
  festivalOrWeddingTriggered: boolean;
  keepUpkeepPaidToday: boolean;
  raidWarningActive: boolean;
  autumnSummonAttempted: boolean;
  lastRaidN: number;
  activeWaveRaidN: number;
  activeWaveRaidObj: Raid | null;
  charterWaveActive: boolean;
  lastRaidFocus: readonly [number, number, number] | null;
  cachedPredShape: ShapePlan | null;
  cachedPredDressing: DressingPlan | null;
  cachedPredWave: number;
  cachedPredPos: readonly [number, number, number] | null;
  cachedPredReachable: boolean;
  provisionsInToday: number;
  provisionsInPrevDay: number;
  materialsInToday: number;
  materialsInPrevDay: number;
  materialsOutToday: number;
  florinsInToday: number;
  florinsInPrevDay: number;
  florinsOutToday: number;
  festivalDecreeUsedToday: boolean;
  royalBuildersUsedToday: boolean;
  stewardFedToday: boolean;
  stewardRepairedToday: boolean;
  upgradesPaidToday: boolean;
  lastTier: CitizenTier;
  tierBlockedNotifiedFor: CitizenTier | 0;
  zoneGrowthCountdownSec: number;
  lastZoneGrowthDay: number;
  lastZoneGrowthHouses: number;
  lastZoneGrowthAgro: number;
  stewardLog: StewardLogEntry[];
  worldHooks: CharterWorldHooks | null;
  repelledRaids: WeakSet<object>;
  raidLitStructures: Set<StructureId>;
  billedMending: Set<StructureId>;
  exportedVoyages: Set<string>;
  convertedPeople: Set<Person>;
  noticeListeners: Set<(n: CharterNotice) => void>;
  unsubscribes: Array<() => void>;
  bridge: CharterBridge;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function emitNotice(s: State, notice: CharterNotice): void {
  for (const fn of s.noticeListeners) {
    try {
      fn(notice);
    } catch {
      // listener failure must not halt life simulation
    }
  }
}

function pushStewardLog(s: State, action: StewardActionKind): void {
  s.stewardLog.unshift({ day: s.ledger.day, action });
  if (s.stewardLog.length > 6) s.stewardLog.length = 6;
  emitNotice(s, { kind: `steward_${action}`, day: s.ledger.day });
}

function currentStewardStatus(s: State): StewardStatus {
  const summary = currentSummary(s);
  const metrics = currentMetrics(s);
  const defense = currentDefenseStatus(s);
  return {
    unlocked: isStewardUnlocked(s.ledger, summary.population),
    config: { ...s.ledger.steward },
    advice: computeStewardAdvice(s.ledger, summary, metrics, defense),
    log: s.stewardLog.slice(),
  };
}

function currentSummary(s: State) {
  return extractTownSummary(s.shape, crowdOf(s.stage), s.festivalOrWeddingTriggered);
}

function currentTier(s: State) {
  return evaluateCitizenTier(currentSummary(s));
}

function currentBlessings(s: State): BlessingEffects {
  return computeBlessingEffects(s.ledger.blessings);
}

function currentMonuments(s: State) {
  return computeMonuments(s.shape, currentBlessings(s));
}

function currentActiveMonumentStats(s: State): IslandMonumentStats {
  return extractIslandMonumentStats(s.shape, currentMonuments(s));
}

function currentActiveLocalNet(s: State): IslandDailyNet {
  const summary = currentSummary(s);
  const tier = evaluateCitizenTier(summary);
  const effects = currentBlessings(s);
  const monuments = currentMonuments(s);
  const isWinter = seasonOf(s.signals).cold >= ECONOMY.winterColdThreshold;
  return computeIslandLocalNet(s.shape, summary.population, isWinter, {
    upgrades: s.ledger.upgrades,
    upgradesPaid: s.upgradesPaidToday,
    tier,
    monuments,
    blessings: effects,
  });
}

function currentEmpirePower(s: State): EmpirePowerStatus {
  const tier = currentTier(s);
  const artilleryLevel = s.upgradesPaidToday ? s.ledger.upgrades.artillery : 0;
  const activeStats = currentActiveMonumentStats(s);
  const otherStats: IslandMonumentStats[] = [];
  for (const [id, snap] of Object.entries(s.empire.islands)) {
    if (id !== s.empire.activeIslandId) {
      otherStats.push(snap.monumentStats);
    }
  }
  const bonuses = computeEmpireBonuses(s.empire);
  const { fleetPower, diplomacy } = computeEmpirePower({
    artilleryLevel,
    citizenTier: tier.tier,
    activeMonumentStats: activeStats,
    otherIslandStats: otherStats,
    colonizedCount: bonuses.colonizedIslands,
  });
  return {
    fleetPower,
    diplomacy,
    raidSuppression: bonuses.raidSuppression,
    allyEscortReduction: bonuses.allyEscortReduction,
    clearedPirateLairs: bonuses.clearedPirateLairs,
    vassalCityStates: bonuses.vassalCityStates,
    alliedCityStates: bonuses.alliedCityStates,
    colonizedIslands: bonuses.colonizedIslands,
    dailyTribute: bonuses.dailyTribute,
    dailyAllianceTrade: bonuses.dailyAllianceTrade,
  };
}

function buildActiveIslandSnapshot(s: State, townCode: string): IslandColonySnapshot {
  const activeId = s.empire.activeIslandId;
  const node = s.empire.chart.nodes.find((n) => n.id === activeId);
  const existing = s.empire.islands[activeId];
  return {
    nodeId: activeId,
    seed: existing?.seed ?? s.shape?.world.seed ?? s.empire.chart.seed,
    nameVariant: node?.nameVariant ?? existing?.nameVariant ?? 0,
    richness: node?.richness ?? existing?.richness ?? 3,
    townCode,
    zones: cloneZones(s.ledger.zones),
    dailyNet: currentActiveLocalNet(s),
    population: currentSummary(s).population,
    monumentStats: currentActiveMonumentStats(s),
    foundedDay: existing?.foundedDay ?? node?.discoveredDay ?? 1,
  };
}

function currentEmpireSummary(s: State): EmpireCrossIslandSummary {
  const activeId = s.empire.activeIslandId;
  const activeNode =
    s.empire.chart.nodes.find((n) => n.id === activeId) ??
    s.empire.chart.nodes.find((n) => n.id === MOTHER_ISLAND_NODE_ID)!;
  const activePop = currentSummary(s).population;
  const activeLocalNet = currentActiveLocalNet(s);
  const effects = currentBlessings(s);
  const power = currentEmpirePower(s);

  const islands: IslandSummaryItem[] = [];
  for (const node of s.empire.chart.nodes) {
    const isMother = node.id === MOTHER_ISLAND_NODE_ID;
    const isColonized = isMother || getSeaNodeStatus(s.empire, node.id) === 'colonized';
    if (!isColonized) continue;
    const isActive = node.id === activeId;
    const snap = s.empire.islands[node.id];
    islands.push({
      nodeId: node.id,
      kind: node.kind,
      nameVariant: node.nameVariant,
      richness: node.richness,
      population: isActive ? activePop : (snap?.population ?? 0),
      dailyNet: isActive ? activeLocalNet : (snap?.dailyNet ?? { foodNet: 0, timberNet: 0, florinsNet: 0 }),
      isActive,
    });
  }

  const islandNetSum = computeCrossIslandDailyNet(s.empire, activeLocalNet);
  const globalSupply = Math.floor(ECONOMY.seasonSupplyMaterials / 3);
  const globalUpgradesUpkeep = computeTotalUpgradesUpkeep(s.ledger.upgrades, effects.upkeepMult);
  const empireTotalNet: IslandDailyNet = {
    foodNet: islandNetSum.foodNet + power.dailyAllianceTrade.provisions,
    timberNet: islandNetSum.timberNet + globalSupply + power.dailyTribute.materials,
    florinsNet:
      islandNetSum.florinsNet -
      globalUpgradesUpkeep +
      power.dailyTribute.florins +
      power.dailyAllianceTrade.florins,
  };

  return {
    activeIslandId: activeId,
    activeIslandNameVariant: activeNode.nameVariant,
    activeIslandKind: activeNode.kind,
    islandCount: islands.length,
    islands,
    islandNetSum,
    empireTotalNet,
    power,
  };
}

function currentBlessingsStatus(s: State): CharterBlessingsStatus {
  const owned = sanitizeBlessingIds(s.ledger.blessings);
  const pending = sanitizePendingBlessings(s.ledger.pendingBlessings, owned);
  return {
    owned,
    pendingOffer: pending[0] ? [...pending[0]] : null,
    pendingCount: pending.length,
    triggeredTiers: sanitizeTriggeredTiers(s.ledger.triggeredBlessingTiers),
    effects: computeBlessingEffects(owned),
  };
}

function enqueueBlessingOffer(s: State, reason: 'wave' | 'tier', detailNum: number): void {
  if (s.ledger.mode !== 'charter') return;
  const exclude: BlessingId[] = [
    ...s.ledger.blessings,
    ...s.ledger.pendingBlessings.flat(),
  ];
  const seed = hash(
    s.shape?.world.seed ?? 1,
    'charter-blessing',
    reason,
    detailNum,
    s.ledger.day,
    s.ledger.blessings.length,
    s.ledger.pendingBlessings.length,
  );
  const choices = drawBlessingChoices(exclude, seed, 3);
  if (choices.length === 0) return;
  s.ledger.pendingBlessings.push(choices);
  emitNotice(s, {
    kind: 'blessing_offered',
    day: s.ledger.day,
    detail: `${reason}:${detailNum}`,
  });
}

function convertPirateToResident(s: State, nearX: number, nearZ: number): boolean {
  if (s.ledger.mode !== 'charter') return false;
  const crowd = crowdOf(s.stage);
  if (!crowd) return false;

  let sx = nearX;
  let sy = SEA_Y;
  let sz = nearZ;
  if (crowd.nav && crowd.nav.nodes.length > 0) {
    let bestDist = Infinity;
    for (const node of crowd.nav.nodes) {
      const nx = keyX(node.cell) + 0.5;
      const nz = keyZ(node.cell) + 0.5;
      const d = Math.hypot(nx - nearX, nz - nearZ);
      if (d < bestDist) {
        bestDist = d;
        sx = nx;
        sy = keyY(node.cell) * CELL_H;
        sz = nz;
      }
    }
  }

  const look = hash(s.ledger.day, Math.round(nearX), Math.round(nearZ), s.convertedPeople.size);
  const person = crowd.ashore(sx, sy, sz, 0, look);
  if (!person) return false;
  person.leaving = false;
  person.raider = false;
  person.costume = null;
  if (s.shape) {
    for (const [sid, st] of s.shape.structures) {
      if (st.kind === 'house') {
        person.home = sid;
        break;
      }
    }
  }
  s.convertedPeople.add(person);
  const maxCap = ECONOMY.basePopCap + currentBlessings(s).popCapBonus;
  const pop = currentSummary(s).population;
  s.ledger.effectiveCap = Math.min(maxCap, Math.max(s.ledger.effectiveCap + 1, pop));
  syncCrowdBehavior(s);
  emitNotice(s, {
    kind: 'blessing_convert',
    day: s.ledger.day,
    detail: String(s.convertedPeople.size),
  });
  return true;
}

function currentCaps(s: State) {
  return computeStorageCaps(currentSummary(s));
}

function clampResources(s: State): void {
  const caps = currentCaps(s);
  const tier = currentTier(s);
  s.ledger.provisions = clamp(Math.floor(s.ledger.provisions), 0, caps.provisions);
  s.ledger.materials = clamp(Math.floor(s.ledger.materials), 0, caps.materials);
  s.ledger.florins = Math.max(0, Math.floor(s.ledger.florins));
  s.ledger.prosperity = clamp(
    Math.round(s.ledger.prosperity),
    ECONOMY.prosperityMin,
    tier.moraleCap,
  );
}

function addProsperity(s: State, delta: number, applyCathedral = false): void {
  const tier = currentTier(s);
  const effects = currentBlessings(s);
  const mult = (applyCathedral ? currentMonuments(s).cathedral.multiplier : 1) * effects.moraleGainMult;
  const scaled = delta > 0 ? Math.round(delta * mult) : delta;
  s.ledger.prosperity = clamp(
    s.ledger.prosperity + scaled,
    ECONOMY.prosperityMin,
    tier.moraleCap,
  );
}

function syncCrowdBehavior(s: State): void {
  if (s.ledger.mode !== 'charter') return;
  const crowd = crowdOf(s.stage);
  if (!crowd) return;
  for (const p of s.convertedPeople) {
    if (p.mode === 'gone') {
      s.convertedPeople.delete(p);
    } else {
      p.leaving = false;
      p.raider = false;
    }
  }
  crowd.setTownBrisk(s.ledger.prosperity >= ECONOMY.briskProsperityThreshold);
  crowd.setEffectiveCap(s.ledger.effectiveCap);
}

function reconcileRebuild(s: State): void {
  if (s.ledger.mode !== 'charter') return;
  const director = mischiefOf(s.stage);
  const shape = s.shape;
  if (!shape) {
    director.rebuild = true;
    return;
  }

  const ruinedBySid = new Map<StructureId, boolean>();
  const cellsBySid = new Map<StructureId, number>();

  for (const [cell, block] of shape.world.blocks) {
    if (!isRuin(block.ruin)) continue;
    const sid = shape.structureAt.get(cell) ?? ((-cell - 1) as StructureId);
    cellsBySid.set(sid, (cellsBySid.get(sid) ?? 0) + 1);
    if (ruinMending(block.ruin)) {
      ruinedBySid.set(sid, true);
    } else if (!ruinedBySid.has(sid)) {
      ruinedBySid.set(sid, false);
    }
  }

  for (const sid of [...s.billedMending]) {
    if (!ruinedBySid.has(sid)) s.billedMending.delete(sid);
  }

  for (const [sid, mending] of ruinedBySid) {
    if (mending && !s.billedMending.has(sid)) {
      const cells = cellsBySid.get(sid) ?? 1;
      const cost = cells * ECONOMY.rebuildMaterialsPerCell;
      s.ledger.materials = Math.max(0, s.ledger.materials - cost);
      s.materialsOutToday += cost;
      s.billedMending.add(sid);
    }
  }

  let minUnbilledCost = Infinity;
  for (const sid of ruinedBySid.keys()) {
    if (s.billedMending.has(sid)) continue;
    const cost = (cellsBySid.get(sid) ?? 1) * ECONOMY.rebuildMaterialsPerCell;
    if (cost < minUnbilledCost) minUnbilledCost = cost;
  }

  const canRebuild = minUnbilledCost === Infinity || s.ledger.materials >= minUnbilledCost;
  if (!canRebuild && director.rebuild) {
    emitNotice(s, { kind: 'rebuild_paused', day: s.ledger.day });
  }
  director.rebuild = canRebuild;
}

function handleErrandStepDone(s: State, ev: ErrandStepDoneEvent): void {
  if (s.ledger.mode !== 'charter') return;
  const { tag } = ev;
  const tier = currentTier(s);
  const effects = currentBlessings(s);
  const monuments = currentMonuments(s);
  const workshopMult = s.upgradesPaidToday
    ? getWorkshopOutputMultiplier(s.ledger.upgrades.workshop)
    : 1;
  const districtTaxMult = s.upgradesPaidToday
    ? getDistrictTaxMultiplier(s.ledger.upgrades.district)
    : 1;
  const taxMult =
    monuments.market.multiplier *
    districtTaxMult *
    tier.taxMultiplier *
    effects.marketFlorinsMult;
  const cathedralMult = monuments.cathedral.multiplier;

  if (tag === 'bread:deliver') {
    const base = ev.planHasBreadLift ? ECONOMY.breadDeliverMilled : ECONOMY.breadDeliverFallback;
    const gain = Math.round(base * workshopMult);
    s.ledger.provisions += gain;
    s.provisionsInToday += gain;
  } else if (tag === 'fish:deliver') {
    const gain = Math.round(ECONOMY.fishDeliver * workshopMult);
    s.ledger.provisions += gain;
    s.provisionsInToday += gain;
  } else if (tag === 'pick:basket') {
    const gain = Math.round(ECONOMY.pickBasket * workshopMult);
    s.ledger.provisions += gain;
    s.provisionsInToday += gain;
  } else if (tag === 'trade:unload') {
    const gain = Math.round(
      ev.unloadedCount * ECONOMY.tradeUnloadPerItem * workshopMult * effects.tradeOutputMult,
    );
    s.ledger.materials += gain;
    s.materialsInToday += gain;
  } else if (tag === 'bread:buy' || tag === 'fish:buy' || tag === 'vend:browse') {
    const gain = Math.max(1, Math.round(ECONOMY.retailSaleFlorins * taxMult));
    s.ledger.florins += gain;
    s.florinsInToday += gain;
  } else if (tag === 'market:buy') {
    const gain = Math.max(1, Math.round(ECONOMY.marketBuyFlorins * taxMult));
    s.ledger.florins += gain;
    s.florinsInToday += gain;
    s.marketDayToday = true;
  } else if (tag === 'market:set-up') {
    s.marketDayToday = true;
  } else if (tag.startsWith('water:') && tag !== 'water:home') {
    const moraleMult = cathedralMult * effects.moraleGainMult;
    const cap = Math.round(ECONOMY.wellDrawDailyCap * moraleMult);
    const room = Math.max(0, cap - s.wellProsperityToday);
    const gain = Math.min(room, Math.round(ECONOMY.wellDrawProsperity * moraleMult));
    s.wellProsperityToday += gain;
    addProsperity(s, gain);
  } else if (tag === 'school:lesson' || tag === 'show:watch') {
    const moraleMult = cathedralMult * effects.moraleGainMult;
    const cap = Math.round(ECONOMY.schoolShowDailyCap * moraleMult);
    const room = Math.max(0, cap - s.cultureProsperityToday);
    const gain = Math.min(room, Math.round(ECONOMY.schoolShowProsperity * moraleMult));
    s.cultureProsperityToday += gain;
    addProsperity(s, gain);
  } else if (tag === 'wedding:vows' || tag === 'wedding:ring') {
    s.festivalOrWeddingTriggered = true;
    if (!s.weddingCreditedToday) {
      s.weddingCreditedToday = true;
      addProsperity(s, ECONOMY.weddingProsperity, true);
    }
  } else if (tag === 'picnic:here' || tag === 'beach:stay' || tag === 'carol:listen') {
    if (tag === 'carol:listen') s.festivalOrWeddingTriggered = true;
    if (!s.festivalCreditedToday) {
      s.festivalCreditedToday = true;
      addProsperity(s, ECONOMY.festivalProsperity, true);
    }
  }

  clampResources(s);
  reconcileRebuild(s);
}

function hasAnyZones(zones: ZonesState): boolean {
  return zones.residential.length > 0 || zones.agro.length > 0;
}

function computeZoneGrowthPlan(s: State) {
  const zones = s.ledger.zones;
  const hasZones = hasAnyZones(zones);
  const tier = currentTier(s);
  const effects = currentBlessings(s);
  const residentialLimit = tier.blockResidentialGrowth
    ? 0
    : ECONOMY.zoneGrowthMaxResidential +
      (s.upgradesPaidToday && s.ledger.upgrades.district >= 2 ? 1 : 0) +
      effects.zoneResidentialBonus;
  const agroLimit = ECONOMY.zoneGrowthMaxAgro + effects.zoneAgroBonus;
  const prosperityMin = Math.max(
    0,
    ECONOMY.zoneGrowthProsperityMin - effects.zoneProsperityDiscount,
  );
  const provisionsMin = ECONOMY.zoneGrowthProvisionsMin;
  const residentialBlockedByTier = zones.residential.length > 0 && tier.blockResidentialGrowth;

  let blockReason: ZoneGrowthBlockReason | null = null;
  if (s.ledger.mode !== 'charter') {
    blockReason = 'inactive';
  } else if (!hasZones) {
    blockReason = 'no_zones';
  } else if (s.ledger.provisions < provisionsMin) {
    blockReason = 'low_provisions';
  } else if (s.ledger.prosperity < prosperityMin) {
    blockReason = 'low_prosperity';
  } else if (residentialBlockedByTier && zones.agro.length === 0) {
    blockReason = 'tier_locked';
  }

  return {
    hasZones,
    blockReason,
    residentialLimit,
    agroLimit,
    residentialBlockedByTier,
    prosperityMin,
    provisionsMin,
  };
}

function currentZoneGrowthStatus(s: State): ZoneGrowthStatus {
  const plan = computeZoneGrowthPlan(s);
  const countdownSec =
    plan.blockReason === 'inactive' || plan.blockReason === 'no_zones'
      ? 0
      : Math.max(0, Math.round(s.zoneGrowthCountdownSec * 1000) / 1000);
  return {
    active: s.ledger.mode === 'charter',
    hasZones: plan.hasZones,
    countdownSec,
    intervalSec: ECONOMY.zoneGrowthIntervalSec,
    initialDelaySec: ECONOMY.zoneGrowthInitialDelaySec,
    blockReason: plan.blockReason,
    residentialLimit: plan.residentialLimit,
    agroLimit: plan.agroLimit,
    residentialBlockedByTier: plan.residentialBlockedByTier,
    prosperityMin: plan.prosperityMin,
    provisionsMin: plan.provisionsMin,
    lastGrowthDay: s.lastZoneGrowthDay,
    lastGrowthHouses: s.lastZoneGrowthHouses,
    lastGrowthAgro: s.lastZoneGrowthAgro,
  };
}

function runZoneGrowthPulse(s: State, cold: number, famineToday = false): boolean {
  if (s.ledger.mode !== 'charter' || famineToday) return false;
  const plan = computeZoneGrowthPlan(s);
  if (plan.blockReason !== null) return false;

  const grown = s.worldHooks?.growZones?.(s.ledger.day, cloneZones(s.ledger.zones), {
    residential: plan.residentialLimit,
    agro: plan.agroLimit,
    cold,
  });
  s.zoneGrowthCountdownSec = ECONOMY.zoneGrowthIntervalSec;
  if (grown && (grown.houses > 0 || grown.agro > 0)) {
    s.lastZoneGrowthDay = s.ledger.day;
    s.lastZoneGrowthHouses = grown.houses;
    s.lastZoneGrowthAgro = grown.agro;
    emitNotice(s, {
      kind: 'zone_growth',
      day: s.ledger.day,
      detail: `${grown.houses},${grown.agro}`,
    });
    return true;
  }
  return false;
}

function stepZoneGrowth(s: State, dt: number, cold: number): void {
  if (s.ledger.mode !== 'charter' || dt <= 0) return;
  const plan = computeZoneGrowthPlan(s);
  if (plan.blockReason !== null) return;
  if (s.zoneGrowthCountdownSec <= 0) {
    s.zoneGrowthCountdownSec = ECONOMY.zoneGrowthInitialDelaySec;
  }
  s.zoneGrowthCountdownSec = Math.max(0, s.zoneGrowthCountdownSec - dt);
  if (s.zoneGrowthCountdownSec <= 0) {
    runZoneGrowthPulse(s, cold);
  }
}

function syncZoneTimerAfterPaint(s: State, hadBefore: boolean, prioritizeInitial: boolean): void {
  const hasNow = hasAnyZones(s.ledger.zones);
  if (!hasNow) {
    s.zoneGrowthCountdownSec = 0;
    return;
  }
  if (!hadBefore) {
    s.zoneGrowthCountdownSec = ECONOMY.zoneGrowthInitialDelaySec;
    return;
  }
  if (prioritizeInitial) {
    s.zoneGrowthCountdownSec =
      s.zoneGrowthCountdownSec > 0
        ? Math.min(s.zoneGrowthCountdownSec, ECONOMY.zoneGrowthInitialDelaySec)
        : ECONOMY.zoneGrowthInitialDelaySec;
  }
}

function resetDailyFlows(s: State): void {
  s.provisionsInToday = 0;
  s.provisionsInPrevDay = 0;
  s.materialsInToday = 0;
  s.materialsInPrevDay = 0;
  s.materialsOutToday = 0;
  s.florinsInToday = 0;
  s.florinsInPrevDay = 0;
  s.florinsOutToday = 0;
}

function settleDawn(s: State): void {
  s.ledger.day += 1;
  s.provisionsInPrevDay = s.provisionsInToday;
  s.materialsInPrevDay = s.materialsInToday;
  s.florinsInPrevDay = s.florinsInToday;
  s.provisionsInToday = 0;
  s.materialsInToday = 0;
  s.materialsOutToday = 0;
  s.florinsInToday = 0;
  s.florinsOutToday = 0;
  s.wellProsperityToday = 0;
  s.cultureProsperityToday = 0;
  s.lampProsperityToday = false;
  s.weddingCreditedToday = false;
  s.festivalCreditedToday = false;
  s.marketDayToday = false;
  s.marketTaxPaidToday = false;
  s.festivalDecreeUsedToday = false;
  s.royalBuildersUsedToday = false;
  s.stewardFedToday = false;
  s.stewardRepairedToday = false;
  s.tierBlockedNotifiedFor = 0;

  const summary = currentSummary(s);
  const tier = evaluateCitizenTier(summary);
  const effects = currentBlessings(s);
  const monuments = currentMonuments(s);
  if (summary.population > s.ledger.peakedPopulation) {
    s.ledger.peakedPopulation = summary.population;
  }
  const stewardUnlocked = isStewardUnlocked(s.ledger, summary.population);

  // Old-Town Upgrades daily florins upkeep (unpaid treasury suspends upgrade bonuses for the day)
  const upgradesUpkeep = computeTotalUpgradesUpkeep(s.ledger.upgrades, effects.upkeepMult);
  if (upgradesUpkeep > 0) {
    if (s.ledger.florins >= upgradesUpkeep) {
      s.ledger.florins -= upgradesUpkeep;
      s.florinsOutToday += upgradesUpkeep;
      s.upgradesPaidToday = true;
    } else {
      s.florinsOutToday += s.ledger.florins;
      s.ledger.florins = 0;
      s.upgradesPaidToday = false;
      emitNotice(s, {
        kind: 'upgrades_unpaid',
        day: s.ledger.day,
        detail: String(upgradesUpkeep),
      });
    }
  } else {
    s.upgradesPaidToday = true;
  }

  if (s.upgradesPaidToday && s.ledger.upgrades.district > 0) {
    addProsperity(s, s.ledger.upgrades.district * ECONOMY.districtMoraleBonusPerLevel);
  }
  if (effects.dawnMoraleBonus > 0) {
    addProsperity(s, effects.dawnMoraleBonus);
  }

  // Royal supply ship at the start of every 3-day season (Day 4, 7, 10, ...)
  if ((s.ledger.day - 1) % 3 === 0) {
    s.ledger.materials += ECONOMY.seasonSupplyMaterials;
    s.materialsInToday += ECONOMY.seasonSupplyMaterials;
    emitNotice(s, { kind: 'season_supply', day: s.ledger.day });
  }

  // Empire diplomacy: daily vassal tribute, allied high-margin trade routes & off-screen colony net output
  const bonuses = computeEmpireBonuses(s.empire);
  const tributeFl = bonuses.dailyTribute.florins;
  const tributeMat = bonuses.dailyTribute.materials;
  const tradeFl = bonuses.dailyAllianceTrade.florins;
  const tradeFood = bonuses.dailyAllianceTrade.provisions;
  if (tributeFl + tradeFl > 0) {
    s.ledger.florins += tributeFl + tradeFl;
    s.florinsInToday += tributeFl + tradeFl;
  }
  if (tributeMat > 0) {
    s.ledger.materials += tributeMat;
    s.materialsInToday += tributeMat;
  }
  if (tradeFood > 0) {
    s.ledger.provisions += tradeFood;
    s.provisionsInToday += tradeFood;
  }
  if (tributeFl + tributeMat + tradeFl + tradeFood > 0) {
    emitNotice(s, {
      kind: 'empire_tribute',
      day: s.ledger.day,
      detail: `${tributeFl + tradeFl}:${tributeMat}:${tradeFood}`,
    });
  }

  for (const [id, snap] of Object.entries(s.empire.islands)) {
    if (id === s.empire.activeIslandId) continue;
    const { foodNet, timberNet, florinsNet } = snap.dailyNet;
    if (foodNet > 0) {
      s.ledger.provisions += foodNet;
      s.provisionsInToday += foodNet;
    } else if (foodNet < 0) {
      s.ledger.provisions = Math.max(0, s.ledger.provisions + foodNet);
    }
    if (timberNet > 0) {
      s.ledger.materials += timberNet;
      s.materialsInToday += timberNet;
    } else if (timberNet < 0) {
      const matLoss = Math.min(s.ledger.materials, -timberNet);
      s.ledger.materials -= matLoss;
      s.materialsOutToday += matLoss;
    }
    if (florinsNet > 0) {
      s.ledger.florins += florinsNet;
      s.florinsInToday += florinsNet;
    } else if (florinsNet < 0) {
      const flLoss = Math.min(s.ledger.florins, -florinsNet);
      s.ledger.florins -= flLoss;
      s.florinsOutToday += flLoss;
    }
  }

  // Ecology yields: forest timber, garden food/morale, and non-winter tree regrowth
  const cold = seasonOf(s.signals).cold;
  let treeCount = 0;
  let gardenCount = 0;
  if (s.shape) {
    for (const b of s.shape.world.blocks.values()) {
      if (b.kind === 'tree') treeCount++;
    }
    for (const f of s.shape.world.floors.values()) {
      if (f === 'garden') gardenCount++;
    }
  }
  const forestTimber = Math.min(
    ECONOMY.forestTimberDailyCap,
    Math.floor(treeCount / ECONOMY.forestTimberPerTrees),
  );
  if (forestTimber > 0) {
    s.ledger.materials += forestTimber;
    s.materialsInToday += forestTimber;
  }
  const gardenSteps = Math.floor(gardenCount / ECONOMY.gardenFoodPerTiles);
  const gardenFood = Math.min(ECONOMY.gardenFoodDailyCap, gardenSteps);
  if (gardenFood > 0) {
    s.ledger.provisions += gardenFood;
    s.provisionsInToday += gardenFood;
  }
  const gardenMorale = Math.min(
    Math.round(ECONOMY.gardenMoraleDailyCap * monuments.cathedral.multiplier),
    Math.round(gardenSteps * monuments.cathedral.multiplier),
  );
  if (gardenMorale > 0) {
    addProsperity(s, gardenMorale);
  }
  if (cold < ECONOMY.winterColdThreshold && treeCount < ECONOMY.treeRegrowThreshold) {
    s.worldHooks?.regrowTrees?.(s.ledger.day, ECONOMY.treeRegrowCount);
  }

  // Daily food consumption (1.5x during winter cold * tier demand multiplier); Steward auto-feed acts before rationing
  let famineToday = false;
  const need = computeDailyProvisionsConsumption(summary.population, cold, tier.foodMultiplier);
  if (stewardUnlocked && s.ledger.steward.autoFeed && !s.stewardFedToday && need > 0) {
    const threshold = Math.ceil(need * ECONOMY.stewardFoodRatio);
    if (s.ledger.provisions < threshold && s.bridge.importProvisions()) {
      s.stewardFedToday = true;
      pushStewardLog(s, 'feed');
    }
  }
  if (s.ledger.provisions >= need) {
    s.ledger.provisions -= need;
  } else {
    famineToday = true;
    const deficit = need - s.ledger.provisions;
    s.ledger.provisions = 0;
    addProsperity(s, -deficit * ECONOMY.famineProsperityPerPerson);
    emitNotice(s, { kind: 'famine', day: s.ledger.day, detail: String(deficit) });
  }

  // Keep garrison upkeep
  const keepUpkeep = Math.round(ECONOMY.keepUpkeepFlorins * effects.upkeepMult);
  if (hasKeep(s.shape)) {
    if (s.ledger.florins >= keepUpkeep) {
      s.ledger.florins -= keepUpkeep;
      s.florinsOutToday += keepUpkeep;
      s.keepUpkeepPaidToday = true;
    } else {
      s.keepUpkeepPaidToday = false;
      emitNotice(s, { kind: 'keep_unpaid', day: s.ledger.day });
    }
  } else {
    s.keepUpkeepPaidToday = false;
  }

  // Shut-in and unmended ruin penalties
  if (summary.shutInCount > 0) {
    addProsperity(s, -summary.shutInCount * ECONOMY.shutInProsperityPerHouse);
  }
  if (summary.ruinCount > 0) {
    addProsperity(s, -summary.ruinCount * ECONOMY.ruinProsperityPerSite);
  }

  // Emigration / cap recovery based on prosperity thresholds
  const crowd = crowdOf(s.stage);
  const maxPopCap = ECONOMY.basePopCap + effects.popCapBonus;
  if (s.ledger.prosperity < ECONOMY.emigrationProsperityThreshold) {
    const drop = s.ledger.prosperity < 20 ? 2 : 1;
    const baseCurrent = crowd ? Math.min(crowd.effectiveCap, summary.population) : s.ledger.effectiveCap;
    s.ledger.effectiveCap = Math.max(0, Math.min(s.ledger.effectiveCap, baseCurrent) - drop);
  } else if (
    s.ledger.prosperity >= ECONOMY.recoveryProsperityThreshold &&
    s.ledger.effectiveCap < maxPopCap
  ) {
    s.ledger.effectiveCap = Math.min(maxPopCap, s.ledger.effectiveCap + 1);
  }

  clampResources(s);
  syncCrowdBehavior(s);
  reconcileRebuild(s);

  // Organic zone growth at dawn when provisions, morale, and citizen tier allow
  runZoneGrowthPulse(s, cold, famineToday);

  // Steward auto-repair: buy harbor timber once at dawn when ruins wait for stalled rebuilds
  if (
    stewardUnlocked &&
    s.ledger.steward.autoRepair &&
    !s.stewardRepairedToday &&
    summary.ruinCount > 0 &&
    !mischiefOf(s.stage).rebuild &&
    s.bridge.importMaterials()
  ) {
    s.stewardRepairedToday = true;
    pushStewardLog(s, 'repair');
  }
}

function settleDusk(s: State): void {
  if (s.marketDayToday && !s.marketTaxPaidToday) {
    s.marketTaxPaidToday = true;
    const tier = currentTier(s);
    const effects = currentBlessings(s);
    const monuments = currentMonuments(s);
    const districtTaxMult = s.upgradesPaidToday
      ? getDistrictTaxMultiplier(s.ledger.upgrades.district)
      : 1;
    const taxGain = Math.max(
      1,
      Math.round(
        ECONOMY.marketDayTaxFlorins *
          monuments.market.multiplier *
          districtTaxMult *
          tier.taxMultiplier *
          effects.marketFlorinsMult,
      ),
    );
    s.ledger.florins += taxGain;
    s.florinsInToday += taxGain;
    clampResources(s);
  }
}

function stepHarbourExports(s: State): void {
  const harbour = harbourOf(s.stage);
  if (!harbour) return;
  const caps = currentCaps(s);
  if (caps.provisions <= 0 || s.ledger.provisions < caps.provisions) return;
  const exportGain = Math.round(
    ECONOMY.surplusExportFlorins * currentBlessings(s).exportFlorinsMult,
  );

  for (const ship of harbour.ships) {
    if (ship.phase !== 'warp-out' && ship.phase !== 'leaving') continue;
    const voyageKey = `${ship.id}:${ship.visits}`;
    if (s.exportedVoyages.has(voyageKey)) continue;
    s.exportedVoyages.add(voyageKey);
    s.ledger.florins += exportGain;
    s.florinsInToday += exportGain;
    emitNotice(s, { kind: 'surplus_export', day: s.ledger.day });
  }
}

function currentMetrics(s: State): CharterMetrics {
  const summary = currentSummary(s);
  const tier = evaluateCitizenTier(summary);
  const effects = currentBlessings(s);
  const monuments = currentMonuments(s);
  const cold = seasonOf(s.signals).cold;
  const isWinter = cold >= ECONOMY.winterColdThreshold;
  const provisionsOutTomorrow = computeDailyProvisionsConsumption(
    summary.population,
    cold,
    tier.foodMultiplier,
  );
  const recentFoodIn = s.provisionsInToday > 0 ? s.provisionsInToday : s.provisionsInPrevDay;
  const provisionsNet = recentFoodIn - provisionsOutTomorrow;
  const recentMatIn = s.materialsInToday > 0 ? s.materialsInToday : s.materialsInPrevDay;
  const materialsNet = recentMatIn - s.materialsOutToday;
  const keepUpkeepExpected =
    (hasKeep(s.shape) ? Math.round(ECONOMY.keepUpkeepFlorins * effects.upkeepMult) : 0) +
    computeTotalUpgradesUpkeep(s.ledger.upgrades, effects.upkeepMult);
  const recentFlorinIn = s.florinsInToday > 0 ? s.florinsInToday : s.florinsInPrevDay;
  const florinsNet = recentFlorinIn - Math.max(s.florinsOutToday, keepUpkeepExpected);
  const daysToSeasonSupply = 3 - (((Math.max(1, s.ledger.day) - 1) % 3 + 3) % 3);
  const projected = computeProjectedOutput(s.shape, summary.population, isWinter, {
    upgrades: s.ledger.upgrades,
    upgradesPaid: s.upgradesPaidToday,
    tier,
    monuments,
    blessings: effects,
  });

  return {
    population: summary.population,
    popCap: s.ledger.effectiveCap,
    shutInCount: summary.shutInCount,
    ruinCount: summary.ruinCount,
    provisionsInToday: s.provisionsInToday,
    provisionsInPrevDay: s.provisionsInPrevDay,
    provisionsOutTomorrow: provisionsOutTomorrow,
    provisionsNet,
    materialsInToday: s.materialsInToday,
    materialsInPrevDay: s.materialsInPrevDay,
    materialsOutToday: s.materialsOutToday,
    materialsNet,
    florinsInToday: s.florinsInToday,
    florinsInPrevDay: s.florinsInPrevDay,
    florinsOutToday: s.florinsOutToday,
    florinsNet,
    daysToSeasonSupply,
    isWinter,
    projected,
  };
}

function currentDefenseStatus(s: State): CharterDefenseStatus {
  const lighthouse = hasLighthouse(s.shape);
  const watchtower = hasWatchtower(s.shape);
  const keep = hasKeep(s.shape);
  const keepPaid = keep && s.keepUpkeepPaidToday;
  const artilleryLevel: UpgradeLevel = s.upgradesPaidToday ? s.ledger.upgrades.artillery : 0;
  const castleMultiplier = currentMonuments(s).castle.multiplier;

  let level: CharterDefenseLevel = 'none';
  if ((keepPaid && (lighthouse || watchtower)) || (artilleryLevel >= 2 && (keepPaid || lighthouse || watchtower))) {
    level = 'fortified';
  } else if (keepPaid || artilleryLevel >= 1) {
    level = 'garrison';
  } else if (lighthouse || watchtower) {
    level = 'watch';
  }

  const raid = raidsOf(s.stage).current;
  const raidActive = raid !== null && raid.beat !== 'done';
  const raidBeat = raid ? raid.beat : null;
  const raidRepelled = raid !== null && s.repelledRaids.has(raid);
  const canRepel =
    s.ledger.mode === 'charter' &&
    raid !== null &&
    !raidRepelled &&
    (raid.beat === 'sighted' || raid.beat === 'landing' || raid.beat === 'ashore') &&
    s.ledger.florins >= REPEL_RAID_COST;

  let raidFocus: readonly [number, number, number] | null = null;
  if (raidActive && raid) {
    if (typeof (raid as { focus?: unknown }).focus === 'function') {
      const f = raid.focus();
      raidFocus = [f.x, f.y, f.z];
    } else if (raid.site?.landings?.[0]) {
      const l = raid.site.landings[0];
      raidFocus = [l.x, l.y, l.z];
    }
  }

  const nextWave = Math.max(1, s.ledger.raidClearedWaves + 1);
  const wave = raidActive ? Math.max(1, s.ledger.raidWave || nextWave) : s.ledger.raidWave;
  const endless = (raidActive ? wave : nextWave) > ECONOMY.raidMaxStoryWaves;
  const raids = raidsOf(s.stage);
  let predictedLanding: readonly [number, number, number] | null = null;
  if (s.ledger.mode === 'charter') {
    if (raidActive && raid) {
      const lead = (raid as { lead?: { x: number; z: number } }).lead;
      if (lead && Number.isFinite(lead.x) && Number.isFinite(lead.z)) {
        predictedLanding = [lead.x, SEA_Y, lead.z];
      } else {
        predictedLanding = raidFocus;
      }
    } else {
      predictedLanding = getPredictedLanding(s, nextWave);
    }
  }

  const canRingBell =
    s.ledger.mode === 'charter' &&
    !raidActive &&
    raids.start !== null &&
    s.shape !== null &&
    (s.dressing !== null || raids.dressing !== null) &&
    countRaidableBuildings(s.shape) >= 3 &&
    s.cachedPredReachable;

  return {
    level,
    hasLighthouse: lighthouse,
    hasWatchtower: watchtower,
    hasKeep: keep,
    keepPaid,
    raidActive,
    raidBeat,
    raidRepelled,
    canRepel,
    repelCost: REPEL_RAID_COST,
    raidFocus,
    artilleryLevel: s.ledger.upgrades.artillery,
    castleMultiplier,
    wave,
    nextWave,
    endless,
    clearedWaves: s.ledger.raidClearedWaves,
    countdownSec: Math.max(0, Math.ceil(s.ledger.raidCountdownSec)),
    earlyBonusActive: s.ledger.raidEarlyBonusActive,
    canRingBell,
    predictedLanding,
    killsTotal: s.ledger.raidKillsTotal,
    sunkTotal: s.ledger.raidSunkTotal,
  };
}

function buildUpgradeSlot(s: State, kind: UpgradeKind, upkeepMult: number): UpgradeSlotStatus {
  const level = s.ledger.upgrades[kind];
  const nextCost = getUpgradeCost(kind, level);
  const currentUpkeep = Math.round(getUpgradeDailyUpkeep(kind, level) * upkeepMult);
  const nextUpkeep =
    level < ECONOMY.upgradeMaxLevel
      ? Math.round(getUpgradeDailyUpkeep(kind, (level + 1) as UpgradeLevel) * upkeepMult)
      : currentUpkeep;
  return {
    kind,
    level,
    maxLevel: ECONOMY.upgradeMaxLevel,
    nextCost,
    canAfford:
      s.ledger.mode === 'charter' &&
      nextCost !== null &&
      canAffordUpgrade(s.ledger, nextCost),
    currentUpkeep,
    nextUpkeep,
  };
}

function currentUpgradesStatus(s: State): CharterUpgradesStatus {
  const upkeepMult = currentBlessings(s).upkeepMult;
  return {
    paidToday: s.upgradesPaidToday,
    totalDailyUpkeep: computeTotalUpgradesUpkeep(s.ledger.upgrades, upkeepMult),
    slots: {
      district: buildUpgradeSlot(s, 'district', upkeepMult),
      workshop: buildUpgradeSlot(s, 'workshop', upkeepMult),
      artillery: buildUpgradeSlot(s, 'artillery', upkeepMult),
    },
  };
}

function currentDecreeStatus(s: State): CharterDecreeStatus {
  const active = s.ledger.mode === 'charter';
  const caps = currentCaps(s);
  return {
    festivalUsedToday: s.festivalDecreeUsedToday,
    royalBuildersUsedToday: s.royalBuildersUsedToday,
    royalBuildersActiveToday: active && s.royalBuildersUsedToday,
    canImportMaterials:
      active &&
      s.ledger.florins >= ECONOMY.importMaterialsCostFlorins &&
      s.ledger.materials < caps.materials,
    canImportProvisions:
      active &&
      s.ledger.florins >= ECONOMY.importProvisionsCostFlorins &&
      s.ledger.provisions < caps.provisions,
    canEnactFestival:
      active && !s.festivalDecreeUsedToday && s.ledger.florins >= ECONOMY.festivalDecreeCostFlorins,
    canEnactRoyalBuilders:
      active && !s.royalBuildersUsedToday && s.ledger.florins >= ECONOMY.royalBuildersCostFlorins,
  };
}

function getPredictedLanding(s: State, wave: number): readonly [number, number, number] | null {
  const dressing = s.dressing ?? raidsOf(s.stage).dressing;
  if (
    s.cachedPredShape === s.shape &&
    s.cachedPredDressing === dressing &&
    s.cachedPredWave === wave
  ) {
    return s.cachedPredPos;
  }
  const { pos, reachable } = resolveRaidPrediction(s.shape, dressing, wave);
  s.cachedPredShape = s.shape;
  s.cachedPredDressing = dressing;
  s.cachedPredWave = wave;
  s.cachedPredPos = pos;
  s.cachedPredReachable = reachable;
  return pos;
}

function launchCharterWave(s: State, earlyBonus: boolean): boolean {
  if (s.ledger.mode !== 'charter') return false;
  const raids = raidsOf(s.stage);
  if (raids.current !== null && raids.current.beat !== 'done') return false;
  const nextWave = Math.max(1, s.ledger.raidClearedWaves + 1);
  const cfg = getRaidWaveConfig(nextWave);
  const bonuses = computeEmpireBonuses(s.empire);
  const suppressedRaiders = Math.max(
    2,
    Math.round(cfg.raiderCount * (1 - bonuses.raidSuppression)),
  );
  const pred = getPredictedLanding(s, nextWave);
  const err = raids.summon({
    at: pred ? { x: pred[0], z: pred[2] } : null,
    auto: true,
  });
  if (err !== null) return false;
  if (raids.current) {
    if (typeof raids.current.applyWaveConfig === 'function') {
      raids.current.applyWaveConfig({
        wave: nextWave,
        raiderCount: suppressedRaiders,
        raiderHp: cfg.raiderHp,
        vesselHp: cfg.vesselHp,
      });
    }
    s.activeWaveRaidN = raids.current.n;
    s.activeWaveRaidObj = raids.current;
    s.charterWaveActive = true;
    s.ledger.raidCountdownSec = 0;
  } else {
    s.charterWaveActive = false;
    s.ledger.raidCountdownSec = Math.round(
      computeNextRaidInterval(s.ledger.raidClearedWaves) * (1 + bonuses.raidSuppression),
    );
  }
  s.ledger.raidWave = nextWave;
  s.ledger.raidEarlyBonusActive = earlyBonus;
  s.ledger.raidedOnce = true;
  return true;
}

function handleRaidLootDropped(s: State, ev: RaidLootDroppedEvent): void {
  if (s.ledger.mode !== 'charter' || ev.kind === 'wave_clear') return;
  if (ev.florins > 0) {
    s.ledger.florins += ev.florins;
    s.florinsInToday += ev.florins;
  }
  if (ev.materials > 0) {
    s.ledger.materials += ev.materials;
    s.materialsInToday += ev.materials;
  }
  if (ev.kind === 'vessel') s.ledger.raidSunkTotal += 1;
  else {
    s.ledger.raidKillsTotal += 1;
    if (currentBlessings(s).bellConversion) {
      const converted =
        ev.kind === 'chief' ||
        rand(
          s.shape?.world.seed ?? s.ledger.day,
          'bell-convert',
          s.ledger.raidKillsTotal,
          Math.round(ev.x),
          Math.round(ev.z),
        ) < 0.5;
      if (converted) {
        convertPirateToResident(s, ev.x, ev.z);
      }
    }
  }
  clampResources(s);
  reconcileRebuild(s);
}

function stepRaidDefense(s: State, dt: number): void {
  const raids = raidsOf(s.stage);
  const raid = raids.current;

  if (raid && raid.beat !== 'done') {
    s.activeWaveRaidN = raid.n;
    s.activeWaveRaidObj = raid;
    if (s.ledger.raidWave <= 0) {
      s.ledger.raidWave = Math.max(1, s.ledger.raidClearedWaves + 1);
    }
    if (typeof (raid as { focus?: unknown }).focus === 'function') {
      const f = raid.focus();
      s.lastRaidFocus = [f.x, f.y, f.z];
    } else if (raid.site?.landings?.[0]) {
      const l = raid.site.landings[0];
      s.lastRaidFocus = [l.x, l.y, l.z];
    }

    const watch = hasLighthouse(s.shape) || hasWatchtower(s.shape);
    const artilleryBonus = s.upgradesPaidToday
      ? getArtilleryDefenseBonus(s.ledger.upgrades.artillery)
      : 0;
    const monuments = currentMonuments(s);
    const castleBonus =
      monuments.castle.active && s.keepUpkeepPaidToday
        ? Math.max(0, monuments.castle.multiplier - 1)
        : 0;
    const bonuses = computeEmpireBonuses(s.empire);
    if (raid.n !== s.lastRaidN) {
      s.lastRaidN = raid.n;
      s.raidLitStructures.clear();
      s.ledger.raidedOnce = true;
      s.raidWarningActive = watch;
      if (s.raidWarningActive) {
        emitNotice(s, { kind: 'raid_warning', day: s.ledger.day });
      }
      let allowanceRate = hasKeep(s.shape) && s.keepUpkeepPaidToday ? 0.5 : 0;
      if (artilleryBonus > 0 || castleBonus > 0) {
        allowanceRate = Math.min(0.85, allowanceRate + artilleryBonus * 0.2 + castleBonus * 0.15);
      }
      if (bonuses.allyEscortReduction > 0) {
        allowanceRate = Math.min(0.9, allowanceRate + bonuses.allyEscortReduction);
      }
      if (allowanceRate > 0) {
        const allowance = Math.max(0, Math.floor(raid.burnWant * allowanceRate));
        raid.burnt = Math.max(raid.burnt, allowance);
      }
    } else if (!s.raidWarningActive && watch) {
      s.raidWarningActive = true;
    }

    if (
      !s.repelledRaids.has(raid) &&
      (raid.beat === 'sighted' || raid.beat === 'landing' || raid.beat === 'ashore') &&
      s.ledger.steward.autoRepel &&
      s.ledger.florins >= ECONOMY.stewardRaidMinFlorins &&
      isStewardUnlocked(s.ledger, currentSummary(s).population)
    ) {
      if (s.bridge.repelRaid()) {
        pushStewardLog(s, 'repel');
      }
    }

    if (s.repelledRaids.has(raid)) {
      raid.burnt = Math.max(raid.burnt, raid.burnWant);
      if (raid.beat === 'ashore') {
        raid.t = Math.max(raid.t, RAID.ashore);
      }
    } else if (raid.beat === 'ashore') {
      // Paid garrison cuts ashore raid time in half; standalone watchtower trims 25%.
      if (hasKeep(s.shape) && s.keepUpkeepPaidToday) {
        raid.t += dt;
      } else if (hasWatchtower(s.shape)) {
        raid.t += dt / 3;
      }
      if (artilleryBonus > 0 || castleBonus > 0) {
        raid.t += dt * (artilleryBonus + castleBonus * 0.5);
      }
      if (bonuses.allyEscortReduction > 0) {
        raid.t += dt * bonuses.allyEscortReduction * 1.5;
      }
    }
    return;
  }

  if (s.raidWarningActive) s.raidWarningActive = false;
  if (s.raidLitStructures.size > 0) s.raidLitStructures.clear();

  if (s.activeWaveRaidN !== -1) {
    const finishedWave = Math.max(1, s.ledger.raidWave);
    const wasDone = s.charterWaveActive || s.activeWaveRaidObj?.beat === 'done';
    const wasRepelled = s.activeWaveRaidObj !== null && s.repelledRaids.has(s.activeWaveRaidObj);
    const earlyBonus = s.ledger.raidEarlyBonusActive;
    s.activeWaveRaidN = -1;
    s.activeWaveRaidObj = null;
    s.charterWaveActive = false;
    if (wasDone) {
      const prevCleared = s.ledger.raidClearedWaves;
      s.ledger.raidClearedWaves = Math.max(s.ledger.raidClearedWaves, finishedWave);
      s.ledger.raidEarlyBonusActive = false;
      const bonuses = computeEmpireBonuses(s.empire);
      s.ledger.raidCountdownSec = Math.round(
        computeNextRaidInterval(s.ledger.raidClearedWaves) * (1 + bonuses.raidSuppression),
      );
      if (!wasRepelled) {
        const effects = currentBlessings(s);
        const cfg = getRaidWaveConfig(finishedWave);
        const bonus = Math.round(
          cfg.clearBonusFlorins *
            (earlyBonus ? 1 + ECONOMY.raidEarlyBellBonusRate : 1) *
            effects.waveClearFlorinsMult,
        );
        if (bonus > 0) {
          s.ledger.florins += bonus;
          s.florinsInToday += bonus;
          clampResources(s);
          const focus = s.lastRaidFocus ?? [24, SEA_Y + 0.8, 24];
          (s.signals as Partial<SignalsDriver>).emit?.('raidLootDropped', {
            kind: 'wave_clear',
            x: focus[0],
            y: focus[1],
            z: focus[2],
            florins: bonus,
            materials: 0,
            wave: finishedWave,
            earlyBonus,
          });
        }
        if (finishedWave > prevCleared) {
          enqueueBlessingOffer(s, 'wave', finishedWave);
        }
      }
    }
  }

  if (raid === null && countRaidableBuildings(s.shape) >= 3) {
    s.ledger.raidCountdownSec = Math.max(0, s.ledger.raidCountdownSec - dt);
    if (s.ledger.raidCountdownSec <= 0) {
      if (!launchCharterWave(s, false)) {
        s.ledger.raidCountdownSec = 15;
      }
      return;
    }
  }

  // Autumn Day 8 fallback raid guarantee to prevent chapter 3 softlock
  if (
    !s.ledger.raidedOnce &&
    !s.autumnSummonAttempted &&
    s.ledger.day >= 8 &&
    s.signals.time.isDay
  ) {
    s.autumnSummonAttempted = true;
    launchCharterWave(s, false);
  }
}

export default defineSystem<State>({
  id: 'economy',
  order: 25,
  create(ctx: SystemContext): State {
    const initialMode: CharterMode = urlCharterMode();
    const initialLedger = createInitialLedger(initialMode, ECONOMY.basePopCap);
    if (initialMode === 'charter') {
      const ch = urlCharterChapter();
      if (ch !== null) {
        initialLedger.chapter = ch;
        if (ch === 4) {
          initialLedger.day = Math.max(initialLedger.day, 10);
          initialLedger.raidedOnce = true;
        }
      }
    }
    const state: State = {
      stage: ctx.stage,
      signals: ctx.signals,
      ledger: initialLedger,
      empire: createInitialEmpireState(ctx.seed ?? 1),
      shape: null,
      dressing: null,
      lastPart: ctx.signals.time.part,
      wellProsperityToday: 0,
      cultureProsperityToday: 0,
      lampProsperityToday: false,
      weddingCreditedToday: false,
      festivalCreditedToday: false,
      marketDayToday: false,
      marketTaxPaidToday: false,
      festivalOrWeddingTriggered: false,
      keepUpkeepPaidToday: false,
      raidWarningActive: false,
      autumnSummonAttempted: false,
      lastRaidN: -1,
      activeWaveRaidN: -1,
      activeWaveRaidObj: null,
      charterWaveActive: false,
      lastRaidFocus: null,
      cachedPredShape: null,
      cachedPredDressing: null,
      cachedPredWave: -1,
      cachedPredPos: null,
      cachedPredReachable: false,
      provisionsInToday: 0,
      provisionsInPrevDay: 0,
      materialsInToday: 0,
      materialsInPrevDay: 0,
      materialsOutToday: 0,
      florinsInToday: 0,
      florinsInPrevDay: 0,
      florinsOutToday: 0,
      festivalDecreeUsedToday: false,
      royalBuildersUsedToday: false,
      stewardFedToday: false,
      stewardRepairedToday: false,
      upgradesPaidToday: true,
      lastTier: 1,
      tierBlockedNotifiedFor: 0,
      zoneGrowthCountdownSec: 0,
      lastZoneGrowthDay: 0,
      lastZoneGrowthHouses: 0,
      lastZoneGrowthAgro: 0,
      stewardLog: [],
      worldHooks: null,
      repelledRaids: new WeakSet(),
      raidLitStructures: new Set(),
      billedMending: new Set(),
      exportedVoyages: new Set(),
      convertedPeople: new Set(),
      noticeListeners: new Set(),
      unsubscribes: [],
      bridge: null as unknown as CharterBridge,
    };

    const bridge: CharterBridge = {
      getState: () => ({
        ...state.ledger,
        steward: { ...state.ledger.steward },
        zones: cloneZones(state.ledger.zones),
        upgrades: cloneUpgrades(state.ledger.upgrades),
        blessings: [...state.ledger.blessings],
        pendingBlessings: state.ledger.pendingBlessings.map((offer) => [...offer]),
        triggeredBlessingTiers: [...state.ledger.triggeredBlessingTiers],
      }),
      getSummary: () => currentSummary(state),
      getCaps: () => currentCaps(state),
      getOutcome: () => {
        const summary = currentSummary(state);
        let empirePop = summary.population;
        for (const [id, isl] of Object.entries(state.empire.islands)) {
          if (id === state.empire.activeIslandId) continue;
          empirePop += Math.max(0, isl.population);
        }
        return checkOutcome(
          state.ledger,
          empirePop === summary.population ? summary : { ...summary, population: empirePop },
        );
      },
      getMetrics: () => currentMetrics(state),
      getProjectedOutput: () => currentMetrics(state).projected,
      getDefenseStatus: () => currentDefenseStatus(state),
      getDecreeStatus: () => currentDecreeStatus(state),
      getStewardStatus: () => currentStewardStatus(state),
      getTierStatus: () => currentTier(state),
      getMonuments: () => currentMonuments(state),
      getUpgradesStatus: () => currentUpgradesStatus(state),
      performUpgrade(kind: UpgradeKind): boolean {
        if (state.ledger.mode !== 'charter') return false;
        const curLevel = state.ledger.upgrades[kind];
        const cost = getUpgradeCost(kind, curLevel);
        if (!cost || !canAffordUpgrade(state.ledger, cost)) return false;
        state.ledger.materials -= cost.materials;
        state.ledger.florins -= cost.florins;
        state.materialsOutToday += cost.materials;
        state.florinsOutToday += cost.florins;
        const nextLevel = (curLevel + 1) as UpgradeLevel;
        state.ledger.upgrades[kind] = nextLevel;
        clampResources(state);
        reconcileRebuild(state);
        emitNotice(state, {
          kind: 'upgrade_done',
          day: state.ledger.day,
          detail: `${kind}:${nextLevel}`,
        });
        return true;
      },
      setStewardConfig(patch: Partial<StewardConfig>): boolean {
        if (state.ledger.mode !== 'charter') return false;
        if (typeof patch.autoFeed === 'boolean') state.ledger.steward.autoFeed = patch.autoFeed;
        if (typeof patch.autoRepair === 'boolean') state.ledger.steward.autoRepair = patch.autoRepair;
        if (typeof patch.autoRepel === 'boolean') state.ledger.steward.autoRepel = patch.autoRepel;
        return true;
      },
      getZones: () => cloneZones(state.ledger.zones),
      setZones(zones: ZonesState): boolean {
        if (state.ledger.mode !== 'charter') return false;
        const hadBefore = hasAnyZones(state.ledger.zones);
        state.ledger.zones = sanitizeZones(zones);
        syncZoneTimerAfterPaint(state, hadBefore, true);
        return true;
      },
      paintZones(cols: readonly number[], brush: ZoneBrush, terrain?: Terrain): boolean {
        if (state.ledger.mode !== 'charter') return false;
        const hadBefore = hasAnyZones(state.ledger.zones);
        const next = applyZoneBrush(state.ledger.zones, cols, brush, terrain);
        if (next === state.ledger.zones) return false;
        state.ledger.zones = next;
        syncZoneTimerAfterPaint(state, hadBefore, brush !== 'erase');
        return true;
      },
      clearZones(): boolean {
        if (state.ledger.mode !== 'charter') return false;
        if (
          state.ledger.zones.residential.length === 0 &&
          state.ledger.zones.agro.length === 0
        ) {
          return false;
        }
        state.ledger.zones = createEmptyZones();
        state.zoneGrowthCountdownSec = 0;
        return true;
      },
      getZoneGrowthStatus: () => currentZoneGrowthStatus(state),
      setMode(mode: CharterMode) {
        if (state.ledger.mode === mode) return;
        state.ledger.mode = mode;
        raidsOf(state.stage).auto = mode !== 'charter';
        state.lastPart = state.signals.time.part;
        state.activeWaveRaidN = -1;
        state.activeWaveRaidObj = null;
        state.charterWaveActive = false;
        state.lastRaidFocus = null;
        state.festivalDecreeUsedToday = false;
        state.royalBuildersUsedToday = false;
        state.stewardFedToday = false;
        state.stewardRepairedToday = false;
        state.upgradesPaidToday = true;
        state.tierBlockedNotifiedFor = 0;
        state.lastTier = mode === 'charter' ? currentTier(state).tier : 1;
        state.stewardLog = [];
        state.convertedPeople.clear();
        state.lastZoneGrowthDay = 0;
        state.lastZoneGrowthHouses = 0;
        state.lastZoneGrowthAgro = 0;
        state.zoneGrowthCountdownSec =
          mode === 'charter' && hasAnyZones(state.ledger.zones)
            ? ECONOMY.zoneGrowthInitialDelaySec
            : 0;
        resetDailyFlows(state);
        if (mode === 'charter') {
          syncCrowdBehavior(state);
          reconcileRebuild(state);
        }
      },
      loadLedger(next: LedgerState) {
        const modeChanged = next.mode !== state.ledger.mode;
        const dayOrModeChanged = next.day !== state.ledger.day || modeChanged;
        const hadZonesBefore = hasAnyZones(state.ledger.zones);
        const blessings = sanitizeBlessingIds(next.blessings);
        state.ledger = {
          ...next,
          steward: next.steward ? { ...next.steward } : createDefaultStewardConfig(),
          zones: sanitizeZones(next.zones),
          upgrades: sanitizeUpgrades(next.upgrades),
          blessings,
          pendingBlessings: sanitizePendingBlessings(next.pendingBlessings, blessings),
          triggeredBlessingTiers: sanitizeTriggeredTiers(next.triggeredBlessingTiers),
        };
        raidsOf(state.stage).auto = state.ledger.mode !== 'charter';
        state.lastPart = state.signals.time.part;
        state.billedMending.clear();
        state.raidLitStructures.clear();
        if (dayOrModeChanged) {
          state.festivalDecreeUsedToday = false;
          state.royalBuildersUsedToday = false;
          state.stewardFedToday = false;
          state.stewardRepairedToday = false;
          state.upgradesPaidToday = true;
          state.tierBlockedNotifiedFor = 0;
          resetDailyFlows(state);
        }
        if (modeChanged) {
          state.stewardLog = [];
          state.lastZoneGrowthDay = 0;
          state.lastZoneGrowthHouses = 0;
          state.lastZoneGrowthAgro = 0;
        }
        if (state.ledger.mode !== 'charter' || !hasAnyZones(state.ledger.zones)) {
          state.zoneGrowthCountdownSec = 0;
        } else if (dayOrModeChanged || !hadZonesBefore) {
          state.zoneGrowthCountdownSec = ECONOMY.zoneGrowthInitialDelaySec;
        }
        state.lastTier = state.ledger.mode === 'charter' ? currentTier(state).tier : 1;
        if (state.ledger.mode === 'charter') {
          clampResources(state);
          syncCrowdBehavior(state);
          reconcileRebuild(state);
        }
      },
      applyBlueprintDiff(diff: BlueprintCostDiff): boolean {
        if (state.ledger.mode !== 'charter') return true;
        if (!canAffordBlueprint(state.ledger, diff)) return false;
        state.ledger.materials -= diff.netMaterials;
        state.ledger.florins -= diff.florins;
        if (diff.netMaterials > 0) state.materialsOutToday += diff.netMaterials;
        else if (diff.netMaterials < 0) state.materialsInToday += -diff.netMaterials;
        if (diff.florins > 0) state.florinsOutToday += diff.florins;
        clampResources(state);
        reconcileRebuild(state);
        return true;
      },
      importMaterials(): boolean {
        if (state.ledger.mode !== 'charter') return false;
        if (state.ledger.florins < ECONOMY.importMaterialsCostFlorins) return false;
        const caps = currentCaps(state);
        if (state.ledger.materials >= caps.materials) return false;
        const amount = Math.round(
          ECONOMY.importMaterialsAmount * currentBlessings(state).tradeOutputMult,
        );
        state.ledger.florins -= ECONOMY.importMaterialsCostFlorins;
        state.ledger.materials = Math.min(caps.materials, state.ledger.materials + amount);
        state.florinsOutToday += ECONOMY.importMaterialsCostFlorins;
        state.materialsInToday += amount;
        reconcileRebuild(state);
        return true;
      },
      importProvisions(): boolean {
        if (state.ledger.mode !== 'charter') return false;
        if (state.ledger.florins < ECONOMY.importProvisionsCostFlorins) return false;
        const caps = currentCaps(state);
        if (state.ledger.provisions >= caps.provisions) return false;
        const amount = Math.round(
          ECONOMY.importProvisionsAmount * currentBlessings(state).tradeOutputMult,
        );
        state.ledger.florins -= ECONOMY.importProvisionsCostFlorins;
        state.ledger.provisions = Math.min(caps.provisions, state.ledger.provisions + amount);
        state.florinsOutToday += ECONOMY.importProvisionsCostFlorins;
        state.provisionsInToday += amount;
        return true;
      },
      enactFestivalDecree(): boolean {
        if (state.ledger.mode !== 'charter' || state.festivalDecreeUsedToday) return false;
        if (state.ledger.florins < ECONOMY.festivalDecreeCostFlorins) return false;
        state.ledger.florins -= ECONOMY.festivalDecreeCostFlorins;
        state.florinsOutToday += ECONOMY.festivalDecreeCostFlorins;
        state.festivalDecreeUsedToday = true;
        addProsperity(state, ECONOMY.festivalDecreeProsperity);
        const maxPopCap = ECONOMY.basePopCap + currentBlessings(state).popCapBonus;
        if (state.ledger.effectiveCap < maxPopCap) {
          state.ledger.effectiveCap = Math.min(
            maxPopCap,
            state.ledger.effectiveCap + ECONOMY.festivalDecreeCapRecovery,
          );
        }
        clampResources(state);
        syncCrowdBehavior(state);
        return true;
      },
      enactRoyalBuilders(): boolean {
        if (state.ledger.mode !== 'charter' || state.royalBuildersUsedToday) return false;
        if (state.ledger.florins < ECONOMY.royalBuildersCostFlorins) return false;
        state.ledger.florins -= ECONOMY.royalBuildersCostFlorins;
        state.florinsOutToday += ECONOMY.royalBuildersCostFlorins;
        state.royalBuildersUsedToday = true;
        state.worldHooks?.repairAllRuins?.();
        state.billedMending.clear();
        clampResources(state);
        reconcileRebuild(state);
        return true;
      },
      connectWorldHooks(hooks: CharterWorldHooks | null) {
        state.worldHooks = hooks;
      },
      repelRaid(): boolean {
        if (state.ledger.mode !== 'charter') return false;
        const raid = raidsOf(state.stage).current;
        if (!raid || state.repelledRaids.has(raid)) return false;
        if (raid.beat !== 'sighted' && raid.beat !== 'landing' && raid.beat !== 'ashore') {
          return false;
        }
        if (state.ledger.florins < REPEL_RAID_COST) return false;
        state.ledger.florins -= REPEL_RAID_COST;
        state.florinsOutToday += REPEL_RAID_COST;
        state.repelledRaids.add(raid);
        raid.burnt = Math.max(raid.burnt, raid.burnWant);
        if (raid.beat === 'ashore') {
          raid.t = Math.max(raid.t, RAID.ashore);
        }
        clampResources(state);
        return true;
      },
      ringRaidBell(): boolean {
        const launched = launchCharterWave(state, true);
        if (launched && currentBlessings(state).bellConversion) {
          const pred = getPredictedLanding(state, Math.max(1, state.ledger.raidWave));
          const focus = pred ?? state.lastRaidFocus ?? [24, SEA_Y, 24];
          convertPirateToResident(state, focus[0], focus[2]);
        }
        return launched;
      },
      getBlessingsStatus: () => currentBlessingsStatus(state),
      chooseBlessing(id: BlessingId): boolean {
        if (state.ledger.mode !== 'charter') return false;
        if (!isBlessingId(id)) return false;
        const offer = state.ledger.pendingBlessings[0];
        if (!offer || !offer.includes(id) || state.ledger.blessings.includes(id)) return false;
        state.ledger.pendingBlessings.shift();
        state.ledger.blessings.push(id);
        if (id === 'rapid_districts') {
          const maxCap = ECONOMY.basePopCap + currentBlessings(state).popCapBonus;
          state.ledger.effectiveCap = Math.min(maxCap, state.ledger.effectiveCap + 8);
          syncCrowdBehavior(state);
        } else if (id === 'sacred_sanctuary') {
          addProsperity(state, 5);
          clampResources(state);
        }
        emitNotice(state, { kind: 'blessing_chosen', day: state.ledger.day, detail: id });
        return true;
      },
      getSeaChart: () => cloneSeaChart(state.empire.chart),
      loadSeaChart(next: SeaChartState) {
        state.empire = {
          ...state.empire,
          chart: rehydrateSeaChart(
            next.seed,
            next.maxGeneratedRing,
            next.exploredIds,
            next.discoveredDays,
          ),
        };
      },
      resetSeaChart(seed?: number) {
        const nextSeed = seed ?? state.shape?.world.seed ?? state.empire.chart.seed;
        state.empire = createInitialEmpireState(nextSeed);
      },
      exploreSeaNode(nodeId: string): ExploreSeaNodeResult {
        if (state.ledger.mode !== 'charter') {
          return { ok: false, reason: 'inactive' };
        }
        const check = canExploreSeaNode(state.empire.chart, nodeId);
        if (!check.ok) {
          return { ok: false, reason: check.reason };
        }
        if (state.ledger.provisions < check.cost.provisions) {
          return { ok: false, reason: 'insufficient_provisions', cost: check.cost };
        }
        if (state.ledger.florins < check.cost.florins) {
          return { ok: false, reason: 'insufficient_florins', cost: check.cost };
        }
        const outcome = applyExploreSeaNode(state.empire.chart, nodeId, state.ledger.day);
        if (!outcome.ok) {
          return { ok: false, reason: outcome.reason };
        }
        state.ledger.provisions -= outcome.cost.provisions;
        state.ledger.florins -= outcome.cost.florins;
        state.florinsOutToday += outcome.cost.florins;
        state.empire = {
          ...state.empire,
          chart: outcome.chart,
        };
        clampResources(state);
        emitNotice(state, {
          kind: 'sea_explored',
          day: state.ledger.day,
          detail: `${outcome.node.kind}:${outcome.node.ring}`,
        });
        return {
          ok: true,
          node: outcome.node,
          cost: outcome.cost,
          expandedToRing: outcome.expandedToRing,
        };
      },
      getEmpireState: () => cloneEmpireState(state.empire),
      loadEmpireState(next: EmpireState) {
        const cloned = cloneEmpireState(next);
        state.empire = {
          ...cloned,
          chart: rehydrateSeaChart(
            cloned.chart.seed,
            cloned.chart.maxGeneratedRing,
            cloned.chart.exploredIds,
            cloned.chart.discoveredDays,
          ),
        };
      },
      resetEmpireState(seed?: number) {
        const nextSeed = seed ?? state.shape?.world.seed ?? state.empire.chart.seed;
        state.empire = createInitialEmpireState(nextSeed);
      },
      getEmpirePower: () => currentEmpirePower(state),
      getEmpireSummary: () => currentEmpireSummary(state),
      raidPirateLair(nodeId: string): RaidPirateLairResult {
        if (state.ledger.mode !== 'charter') {
          return { ok: false, reason: 'inactive' };
        }
        const power = currentEmpirePower(state);
        const outcome = applyRaidPirateLair(state.empire, nodeId, power.fleetPower);
        if (!outcome.ok) {
          return { ok: false, reason: outcome.reason };
        }
        if (state.ledger.provisions < outcome.req.cost.provisions) {
          return { ok: false, reason: 'insufficient_provisions', req: outcome.req };
        }
        if (state.ledger.florins < outcome.req.cost.florins) {
          return { ok: false, reason: 'insufficient_florins', req: outcome.req };
        }
        state.ledger.provisions -= outcome.req.cost.provisions;
        state.ledger.florins -= outcome.req.cost.florins;
        state.florinsOutToday += outcome.req.cost.florins;
        state.ledger.florins += outcome.req.loot.florins;
        state.florinsInToday += outcome.req.loot.florins;
        state.ledger.materials += outcome.req.loot.materials;
        state.materialsInToday += outcome.req.loot.materials;
        state.empire = outcome.empire;
        clampResources(state);
        reconcileRebuild(state);
        emitNotice(state, {
          kind: 'pirate_lair_cleared',
          day: state.ledger.day,
          detail: `${outcome.node.ring}:${outcome.req.loot.florins}:${outcome.req.loot.materials}`,
        });
        return { ok: true, node: outcome.node, req: outcome.req };
      },
      conquerCityState(nodeId: string): ConquerCityStateResult {
        if (state.ledger.mode !== 'charter') {
          return { ok: false, reason: 'inactive' };
        }
        const power = currentEmpirePower(state);
        const outcome = applyConquerCityState(state.empire, nodeId, power.fleetPower);
        if (!outcome.ok) {
          return { ok: false, reason: outcome.reason };
        }
        if (state.ledger.provisions < outcome.req.cost.provisions) {
          return { ok: false, reason: 'insufficient_provisions', req: outcome.req };
        }
        if (state.ledger.florins < outcome.req.cost.florins) {
          return { ok: false, reason: 'insufficient_florins', req: outcome.req };
        }
        state.ledger.provisions -= outcome.req.cost.provisions;
        state.ledger.florins -= outcome.req.cost.florins;
        state.florinsOutToday += outcome.req.cost.florins;
        state.empire = outcome.empire;
        clampResources(state);
        emitNotice(state, {
          kind: 'city_state_conquered',
          day: state.ledger.day,
          detail: `${outcome.node.ring}:${outcome.req.dailyTribute.florins}:${outcome.req.dailyTribute.materials}`,
        });
        return { ok: true, node: outcome.node, req: outcome.req };
      },
      allyCityState(nodeId: string): AllyCityStateResult {
        if (state.ledger.mode !== 'charter') {
          return { ok: false, reason: 'inactive' };
        }
        const power = currentEmpirePower(state);
        const outcome = applyAllyCityState(state.empire, nodeId, power.diplomacy);
        if (!outcome.ok) {
          return { ok: false, reason: outcome.reason };
        }
        if (state.ledger.provisions < outcome.req.cost.provisions) {
          return { ok: false, reason: 'insufficient_provisions', req: outcome.req };
        }
        if (state.ledger.florins < outcome.req.cost.florins) {
          return { ok: false, reason: 'insufficient_florins', req: outcome.req };
        }
        state.ledger.provisions -= outcome.req.cost.provisions;
        state.ledger.florins -= outcome.req.cost.florins;
        state.florinsOutToday += outcome.req.cost.florins;
        state.empire = outcome.empire;
        clampResources(state);
        emitNotice(state, {
          kind: 'city_state_allied',
          day: state.ledger.day,
          detail: `${outcome.node.ring}:${outcome.req.dailyTrade.florins}:${outcome.req.dailyTrade.provisions}`,
        });
        return { ok: true, node: outcome.node, req: outcome.req };
      },
      foundColony(nodeId: string): ColonizeIslandResult {
        if (state.ledger.mode !== 'charter') {
          return { ok: false, reason: 'inactive' };
        }
        const previewOutcome = applyFoundColony(state.empire, nodeId, state.ledger.day);
        if (!previewOutcome.ok) {
          return { ok: false, reason: previewOutcome.reason };
        }
        const { cost, colonySeed } = previewOutcome;
        if (state.ledger.provisions < cost.provisions) {
          return { ok: false, reason: 'insufficient_provisions', cost };
        }
        if (state.ledger.materials < cost.materials) {
          return { ok: false, reason: 'insufficient_materials', cost };
        }
        if (state.ledger.florins < cost.florins) {
          return { ok: false, reason: 'insufficient_florins', cost };
        }
        const initialTownCode = state.worldHooks?.createColonyTownCode?.(colonySeed) ?? '';
        const finalOutcome = applyFoundColony(
          state.empire,
          nodeId,
          state.ledger.day,
          initialTownCode,
        );
        if (!finalOutcome.ok) {
          return { ok: false, reason: finalOutcome.reason };
        }
        state.ledger.provisions -= cost.provisions;
        state.ledger.materials -= cost.materials;
        state.ledger.florins -= cost.florins;
        state.materialsOutToday += cost.materials;
        state.florinsOutToday += cost.florins;
        state.empire = finalOutcome.empire;
        clampResources(state);
        reconcileRebuild(state);
        emitNotice(state, {
          kind: 'colony_founded',
          day: state.ledger.day,
          detail: `${finalOutcome.node.ring}:${finalOutcome.node.nameVariant}`,
        });
        return {
          ok: true,
          node: finalOutcome.node,
          cost,
          colonySeed,
        };
      },
      switchIsland(nodeId: string): SwitchIslandResult {
        if (state.ledger.mode !== 'charter') {
          return { ok: false, reason: 'inactive' };
        }
        const node = state.empire.chart.nodes.find((n) => n.id === nodeId);
        if (!node) {
          return { ok: false, reason: 'not_found' };
        }
        const isMother = nodeId === MOTHER_ISLAND_NODE_ID;
        if (!isMother) {
          if (!node.explored) return { ok: false, reason: 'not_explored' };
          if (node.kind !== 'fertile_island') return { ok: false, reason: 'wrong_kind' };
          if (getSeaNodeStatus(state.empire, nodeId) !== 'colonized') {
            return { ok: false, reason: 'not_colonized' };
          }
        }
        if (nodeId === state.empire.activeIslandId) {
          return { ok: true, nodeId, alreadyActive: true };
        }
        const exportHook = state.worldHooks?.exportCurrentIsland;
        const loadHook = state.worldHooks?.loadIslandWorld;
        if (!exportHook || !loadHook) {
          return { ok: false, reason: 'missing_world_hook' };
        }
        const exported = exportHook();
        if (!exported) {
          return { ok: false, reason: 'missing_world_hook' };
        }

        const currentSnap = buildActiveIslandSnapshot(state, exported.townCode);
        const nextIslands: Record<string, IslandColonySnapshot> = {
          ...state.empire.islands,
          [state.empire.activeIslandId]: currentSnap,
        };
        const targetSnap = nextIslands[nodeId];
        const targetZones = targetSnap ? cloneZones(targetSnap.zones) : createEmptyZones();
        const targetSeed = isMother
          ? (targetSnap?.seed ?? state.empire.chart.seed)
          : (targetSnap?.seed ?? deriveColonyIslandSeed(state.empire.chart.seed, node));

        state.empire = {
          ...state.empire,
          activeIslandId: nodeId,
          islands: nextIslands,
        };
        state.ledger.zones = cloneZones(targetZones);
        state.lastZoneGrowthDay = 0;
        state.lastZoneGrowthHouses = 0;
        state.lastZoneGrowthAgro = 0;
        state.zoneGrowthCountdownSec = hasAnyZones(targetZones)
          ? ECONOMY.zoneGrowthInitialDelaySec
          : 0;
        emitNotice(state, {
          kind: 'island_switched',
          day: state.ledger.day,
          detail: nodeId,
        });
        const loaded = loadHook({
          nodeId,
          isNew: !targetSnap?.townCode,
          seed: targetSeed,
          townCode: targetSnap?.townCode || null,
          zones: targetZones,
        });
        if (!loaded) {
          return { ok: false, reason: 'missing_world_hook' };
        }
        return { ok: true, nodeId, alreadyActive: false };
      },
      syncActiveIslandSnapshot(townCode: string) {
        if (state.ledger.mode !== 'charter') return;
        const snap = buildActiveIslandSnapshot(state, townCode);
        state.empire = {
          ...state.empire,
          islands: {
            ...state.empire.islands,
            [state.empire.activeIslandId]: snap,
          },
        };
      },
      exportSessionSnapshot(): CharterSessionSnapshot {
        return {
          provisionsInToday: state.provisionsInToday,
          provisionsInPrevDay: state.provisionsInPrevDay,
          materialsInToday: state.materialsInToday,
          materialsInPrevDay: state.materialsInPrevDay,
          materialsOutToday: state.materialsOutToday,
          florinsInToday: state.florinsInToday,
          florinsInPrevDay: state.florinsInPrevDay,
          florinsOutToday: state.florinsOutToday,
          festivalDecreeUsedToday: state.festivalDecreeUsedToday,
          royalBuildersUsedToday: state.royalBuildersUsedToday,
          stewardFedToday: state.stewardFedToday,
          stewardRepairedToday: state.stewardRepairedToday,
          upgradesPaidToday: state.upgradesPaidToday,
          keepUpkeepPaidToday: state.keepUpkeepPaidToday,
          marketDayToday: state.marketDayToday,
          marketTaxPaidToday: state.marketTaxPaidToday,
          festivalOrWeddingTriggered: state.festivalOrWeddingTriggered,
          stewardLog: state.stewardLog.map((e) => ({ ...e })),
        };
      },
      importSessionSnapshot(snap: CharterSessionSnapshot) {
        state.provisionsInToday = snap.provisionsInToday;
        state.provisionsInPrevDay = snap.provisionsInPrevDay;
        state.materialsInToday = snap.materialsInToday;
        state.materialsInPrevDay = snap.materialsInPrevDay;
        state.materialsOutToday = snap.materialsOutToday;
        state.florinsInToday = snap.florinsInToday;
        state.florinsInPrevDay = snap.florinsInPrevDay;
        state.florinsOutToday = snap.florinsOutToday;
        state.festivalDecreeUsedToday = snap.festivalDecreeUsedToday;
        state.royalBuildersUsedToday = snap.royalBuildersUsedToday;
        state.stewardFedToday = snap.stewardFedToday;
        state.stewardRepairedToday = snap.stewardRepairedToday;
        state.upgradesPaidToday = snap.upgradesPaidToday;
        state.keepUpkeepPaidToday = snap.keepUpkeepPaidToday;
        state.marketDayToday = snap.marketDayToday;
        state.marketTaxPaidToday = snap.marketTaxPaidToday;
        state.festivalOrWeddingTriggered = snap.festivalOrWeddingTriggered;
        state.stewardLog = snap.stewardLog.map((e) => ({ ...e }));
      },
      get keepUpkeepPaidToday() {
        return state.keepUpkeepPaidToday;
      },
      get raidWarningActive() {
        return state.raidWarningActive;
      },
      onNotice(fn) {
        state.noticeListeners.add(fn);
        return () => {
          state.noticeListeners.delete(fn);
        };
      },
    };
    state.bridge = bridge;

    const director = mischiefOf(ctx.stage);
    state.unsubscribes.push(
      ctx.signals.on('errandStepDone', (ev) => handleErrandStepDone(state, ev)),
      ctx.signals.on('raidLootDropped', (ev) => handleRaidLootDropped(state, ev)),
      ctx.signals.on('lampReached', () => {
        if (state.ledger.mode !== 'charter' || state.lampProsperityToday) return;
        state.lampProsperityToday = true;
        addProsperity(state, ECONOMY.lampPatrolDailyProsperity);
      }),
      director.on((ev) => {
        if (state.ledger.mode !== 'charter' || ev.type !== 'lit') return;
        if (!raidsOf(state.stage).current) return;
        const sid = state.shape?.structureAt.get(ev.cell) ?? ((-ev.cell - 1) as StructureId);
        if (state.raidLitStructures.has(sid)) return;
        state.raidLitStructures.add(sid);
        const penalty = state.raidWarningActive
          ? Math.floor(ECONOMY.raidBurnProsperityPerSite * 0.5)
          : ECONOMY.raidBurnProsperityPerSite;
        addProsperity(state, -penalty);
      }),
    );

    if (initialMode === 'charter') {
      raidsOf(ctx.stage).auto = false;
    }
    setCharterBridge(ctx.stage, bridge);
    (globalThis as { __lcCharter?: CharterBridge }).__lcCharter = bridge;
    return state;
  },

  sync(state: State, next: Town): void {
    state.shape = next.shape;
    if (next.dressing !== null) state.dressing = next.dressing;
    if (state.ledger.mode !== 'charter') return;
    clampResources(state);
    syncCrowdBehavior(state);
    reconcileRebuild(state);
  },

  update(state: State, dt: number, signals: Signals): void {
    if (state.ledger.mode !== 'charter') return;

    const part = signals.time.part;
    if (part !== state.lastPart) {
      state.lastPart = part;
      if (part === 'dawn') settleDawn(state);
      else if (part === 'dusk') settleDusk(state);
    }

    const season = seasonOf(signals);
    state.ledger.year = season.year;
    state.ledger.dayPhase = signals.time.phase;

    if (season.festival > 0.5) {
      state.festivalOrWeddingTriggered = true;
      if (!state.festivalCreditedToday) {
        state.festivalCreditedToday = true;
        addProsperity(state, ECONOMY.festivalProsperity);
      }
    }

    if (state.ledger.prosperity < ECONOMY.lossLowProsperityThreshold) {
      state.ledger.lowProsperitySeconds += dt;
    } else {
      state.ledger.lowProsperitySeconds = 0;
    }

    const summary = currentSummary(state);
    if (summary.population > state.ledger.peakedPopulation) {
      state.ledger.peakedPopulation = summary.population;
    }

    const nextChapter = evaluateChapter(state.ledger, summary);
    if (nextChapter > state.ledger.chapter) {
      state.ledger.chapter = nextChapter;
      emitNotice(state, { kind: 'chapter_up', day: state.ledger.day, detail: String(nextChapter) });
    }

    const tier = evaluateCitizenTier(summary);
    if (tier.tier > state.lastTier) {
      state.lastTier = tier.tier;
      emitNotice(state, { kind: 'tier_up', day: state.ledger.day, detail: String(tier.tier) });
      for (const candidate of [2, 3, 4] as const) {
        if (candidate <= tier.tier && !state.ledger.triggeredBlessingTiers.includes(candidate)) {
          state.ledger.triggeredBlessingTiers.push(candidate);
          enqueueBlessingOffer(state, 'tier', candidate);
        }
      }
    } else if (tier.tier < state.lastTier) {
      state.lastTier = tier.tier;
    }
    if (tier.tier >= 2 && !tier.needsMet && state.tierBlockedNotifiedFor !== tier.tier) {
      state.tierBlockedNotifiedFor = tier.tier;
      emitNotice(state, { kind: 'tier_blocked', day: state.ledger.day, detail: String(tier.tier) });
    }

    reconcileRebuild(state);
    stepZoneGrowth(state, dt, season.cold);
    stepHarbourExports(state);
    stepRaidDefense(state, dt);
  },

  dispose(state: State): void {
    for (const off of state.unsubscribes) off();
    state.unsubscribes.length = 0;
    state.noticeListeners.clear();
    state.convertedPeople.clear();
    state.worldHooks = null;
    setCharterBridge(state.stage, null);
    const g = globalThis as { __lcCharter?: CharterBridge };
    if (g.__lcCharter === state.bridge) {
      delete g.__lcCharter;
    }
  },
});
