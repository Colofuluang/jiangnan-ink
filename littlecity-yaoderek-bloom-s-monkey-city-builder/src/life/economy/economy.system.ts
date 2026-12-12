// Economy runtime system for Little Harbor Charter (order 25).
// Completely passive in 'sandbox' mode; active only in 'charter' mode.

import {
  defineSystem,
  type DayPart,
  type LifeStage,
  type Signals,
  type SystemContext,
  type Town,
} from '@/life/api';
import type { ShapePlan, StructureId } from '@/resolve/plan';
import { ECONOMY } from '@/style/economy';
import { RAID } from '@/style/raid';
import type { Terrain } from '@/core/world';
import { isRuin, ruinMending } from '@/world/damage';
import {
  canAffordBlueprint,
  checkOutcome,
  computeDailyProvisionsConsumption,
  computeStorageCaps,
  createDefaultStewardConfig,
  createInitialLedger,
  evaluateChapter,
  isStewardUnlocked,
  type BlueprintCostDiff,
  type CharterMode,
  type LedgerState,
  type StewardConfig,
} from '@/world/ledger';
import {
  cloneZones,
  createEmptyZones,
  paintZones as applyZoneBrush,
  sanitizeZones,
  type ZoneBrush,
  type ZonesState,
} from '@/world/zones';
import { crowdOf } from '../doors/table';
import { mischiefOf } from '../mischief/director';
import { raidsOf } from '../raid/raids';
import { seasonOf } from '../season';
import { harbourOf } from '../ships/visit';
import {
  computeProjectedOutput,
  computeStewardAdvice,
  extractTownSummary,
  hasKeep,
  hasLighthouse,
  hasWatchtower,
  REPEL_RAID_COST,
  setCharterBridge,
  urlCharterChapter,
  urlCharterMode,
  type CharterBridge,
  type CharterDecreeStatus,
  type CharterDefenseLevel,
  type CharterDefenseStatus,
  type CharterMetrics,
  type CharterNotice,
  type CharterWorldHooks,
  type StewardActionKind,
  type StewardLogEntry,
  type StewardStatus,
} from './bridge';
import type { ErrandStepDoneEvent } from './events';

interface State {
  stage: LifeStage;
  signals: Signals;
  ledger: LedgerState;
  shape: ShapePlan | null;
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
  stewardLog: StewardLogEntry[];
  worldHooks: CharterWorldHooks | null;
  repelledRaids: WeakSet<object>;
  raidLitStructures: Set<StructureId>;
  billedMending: Set<StructureId>;
  exportedVoyages: Set<string>;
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

function currentCaps(s: State) {
  return computeStorageCaps(currentSummary(s));
}

function clampResources(s: State): void {
  const caps = currentCaps(s);
  s.ledger.provisions = clamp(Math.floor(s.ledger.provisions), 0, caps.provisions);
  s.ledger.materials = clamp(Math.floor(s.ledger.materials), 0, caps.materials);
  s.ledger.florins = Math.max(0, Math.floor(s.ledger.florins));
  s.ledger.prosperity = clamp(
    Math.round(s.ledger.prosperity),
    ECONOMY.prosperityMin,
    ECONOMY.prosperityMax,
  );
}

function addProsperity(s: State, delta: number): void {
  s.ledger.prosperity = clamp(
    s.ledger.prosperity + delta,
    ECONOMY.prosperityMin,
    ECONOMY.prosperityMax,
  );
}

function syncCrowdBehavior(s: State): void {
  if (s.ledger.mode !== 'charter') return;
  const crowd = crowdOf(s.stage);
  if (!crowd) return;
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

  if (tag === 'bread:deliver') {
    const gain = ev.planHasBreadLift ? ECONOMY.breadDeliverMilled : ECONOMY.breadDeliverFallback;
    s.ledger.provisions += gain;
    s.provisionsInToday += gain;
  } else if (tag === 'fish:deliver') {
    s.ledger.provisions += ECONOMY.fishDeliver;
    s.provisionsInToday += ECONOMY.fishDeliver;
  } else if (tag === 'pick:basket') {
    s.ledger.provisions += ECONOMY.pickBasket;
    s.provisionsInToday += ECONOMY.pickBasket;
  } else if (tag === 'trade:unload') {
    const gain = ev.unloadedCount * ECONOMY.tradeUnloadPerItem;
    s.ledger.materials += gain;
    s.materialsInToday += gain;
  } else if (tag === 'bread:buy' || tag === 'fish:buy' || tag === 'vend:browse') {
    s.ledger.florins += ECONOMY.retailSaleFlorins;
    s.florinsInToday += ECONOMY.retailSaleFlorins;
  } else if (tag === 'market:buy') {
    s.ledger.florins += ECONOMY.marketBuyFlorins;
    s.florinsInToday += ECONOMY.marketBuyFlorins;
    s.marketDayToday = true;
  } else if (tag === 'market:set-up') {
    s.marketDayToday = true;
  } else if (tag.startsWith('water:') && tag !== 'water:home') {
    const room = Math.max(0, ECONOMY.wellDrawDailyCap - s.wellProsperityToday);
    const gain = Math.min(room, ECONOMY.wellDrawProsperity);
    s.wellProsperityToday += gain;
    addProsperity(s, gain);
  } else if (tag === 'school:lesson' || tag === 'show:watch') {
    const room = Math.max(0, ECONOMY.schoolShowDailyCap - s.cultureProsperityToday);
    const gain = Math.min(room, ECONOMY.schoolShowProsperity);
    s.cultureProsperityToday += gain;
    addProsperity(s, gain);
  } else if (tag === 'wedding:vows' || tag === 'wedding:ring') {
    s.festivalOrWeddingTriggered = true;
    if (!s.weddingCreditedToday) {
      s.weddingCreditedToday = true;
      addProsperity(s, ECONOMY.weddingProsperity);
    }
  } else if (tag === 'picnic:here' || tag === 'beach:stay' || tag === 'carol:listen') {
    if (tag === 'carol:listen') s.festivalOrWeddingTriggered = true;
    if (!s.festivalCreditedToday) {
      s.festivalCreditedToday = true;
      addProsperity(s, ECONOMY.festivalProsperity);
    }
  }

  clampResources(s);
  reconcileRebuild(s);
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

  const summary = currentSummary(s);
  if (summary.population > s.ledger.peakedPopulation) {
    s.ledger.peakedPopulation = summary.population;
  }
  const stewardUnlocked = isStewardUnlocked(s.ledger, summary.population);

  // Royal supply ship at the start of every 3-day season (Day 4, 7, 10, ...)
  if ((s.ledger.day - 1) % 3 === 0) {
    s.ledger.materials += ECONOMY.seasonSupplyMaterials;
    s.materialsInToday += ECONOMY.seasonSupplyMaterials;
    emitNotice(s, { kind: 'season_supply', day: s.ledger.day });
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
  const gardenMorale = Math.min(ECONOMY.gardenMoraleDailyCap, gardenSteps);
  if (gardenMorale > 0) {
    addProsperity(s, gardenMorale);
  }
  if (cold < ECONOMY.winterColdThreshold && treeCount < ECONOMY.treeRegrowThreshold) {
    s.worldHooks?.regrowTrees?.(s.ledger.day, ECONOMY.treeRegrowCount);
  }

  // Daily food consumption (1.5x during winter cold); Steward auto-feed acts before rationing
  let famineToday = false;
  const need = computeDailyProvisionsConsumption(summary.population, cold);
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
  if (hasKeep(s.shape)) {
    if (s.ledger.florins >= ECONOMY.keepUpkeepFlorins) {
      s.ledger.florins -= ECONOMY.keepUpkeepFlorins;
      s.florinsOutToday += ECONOMY.keepUpkeepFlorins;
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
  if (s.ledger.prosperity < ECONOMY.emigrationProsperityThreshold) {
    const drop = s.ledger.prosperity < 20 ? 2 : 1;
    const baseCurrent = crowd ? Math.min(crowd.effectiveCap, summary.population) : s.ledger.effectiveCap;
    s.ledger.effectiveCap = Math.max(0, Math.min(s.ledger.effectiveCap, baseCurrent) - drop);
  } else if (
    s.ledger.prosperity >= ECONOMY.recoveryProsperityThreshold &&
    s.ledger.effectiveCap < ECONOMY.basePopCap
  ) {
    s.ledger.effectiveCap = Math.min(ECONOMY.basePopCap, s.ledger.effectiveCap + 1);
  }

  clampResources(s);
  syncCrowdBehavior(s);
  reconcileRebuild(s);

  // Organic zone growth at dawn when provisions and morale meet thresholds
  const zones = s.ledger.zones;
  if (
    !famineToday &&
    s.ledger.provisions >= ECONOMY.zoneGrowthProvisionsMin &&
    s.ledger.prosperity >= ECONOMY.zoneGrowthProsperityMin &&
    (zones.residential.length > 0 || zones.agro.length > 0)
  ) {
    const grown = s.worldHooks?.growZones?.(s.ledger.day, cloneZones(zones), {
      residential: ECONOMY.zoneGrowthMaxResidential,
      agro: ECONOMY.zoneGrowthMaxAgro,
      cold,
    });
    if (grown && (grown.houses > 0 || grown.agro > 0)) {
      emitNotice(s, {
        kind: 'zone_growth',
        day: s.ledger.day,
        detail: `${grown.houses},${grown.agro}`,
      });
    }
  }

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
    s.ledger.florins += ECONOMY.marketDayTaxFlorins;
    s.florinsInToday += ECONOMY.marketDayTaxFlorins;
    clampResources(s);
  }
}

function stepHarbourExports(s: State): void {
  const harbour = harbourOf(s.stage);
  if (!harbour) return;
  const caps = currentCaps(s);
  if (caps.provisions <= 0 || s.ledger.provisions < caps.provisions) return;

  for (const ship of harbour.ships) {
    if (ship.phase !== 'warp-out' && ship.phase !== 'leaving') continue;
    const voyageKey = `${ship.id}:${ship.visits}`;
    if (s.exportedVoyages.has(voyageKey)) continue;
    s.exportedVoyages.add(voyageKey);
    s.ledger.florins += ECONOMY.surplusExportFlorins;
    s.florinsInToday += ECONOMY.surplusExportFlorins;
    emitNotice(s, { kind: 'surplus_export', day: s.ledger.day });
  }
}

function currentMetrics(s: State): CharterMetrics {
  const summary = currentSummary(s);
  const cold = seasonOf(s.signals).cold;
  const isWinter = cold >= ECONOMY.winterColdThreshold;
  const provisionsOutTomorrow = computeDailyProvisionsConsumption(summary.population, cold);
  const recentFoodIn = s.provisionsInToday > 0 ? s.provisionsInToday : s.provisionsInPrevDay;
  const provisionsNet = recentFoodIn - provisionsOutTomorrow;
  const recentMatIn = s.materialsInToday > 0 ? s.materialsInToday : s.materialsInPrevDay;
  const materialsNet = recentMatIn - s.materialsOutToday;
  const keepUpkeepExpected = hasKeep(s.shape) ? ECONOMY.keepUpkeepFlorins : 0;
  const recentFlorinIn = s.florinsInToday > 0 ? s.florinsInToday : s.florinsInPrevDay;
  const florinsNet = recentFlorinIn - Math.max(s.florinsOutToday, keepUpkeepExpected);
  const daysToSeasonSupply = 3 - (((Math.max(1, s.ledger.day) - 1) % 3 + 3) % 3);
  const projected = computeProjectedOutput(s.shape, summary.population, isWinter);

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

  let level: CharterDefenseLevel = 'none';
  if (keepPaid && (lighthouse || watchtower)) {
    level = 'fortified';
  } else if (keepPaid) {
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

function stepRaidDefense(s: State, dt: number): void {
  const raids = raidsOf(s.stage);
  const raid = raids.current;

  if (raid) {
    const watch = hasLighthouse(s.shape) || hasWatchtower(s.shape);
    if (raid.n !== s.lastRaidN) {
      s.lastRaidN = raid.n;
      s.raidLitStructures.clear();
      s.ledger.raidedOnce = true;
      s.raidWarningActive = watch;
      if (s.raidWarningActive) {
        emitNotice(s, { kind: 'raid_warning', day: s.ledger.day });
      }
      if (hasKeep(s.shape) && s.keepUpkeepPaidToday) {
        const halfAllowance = Math.max(0, Math.floor(raid.burnWant * 0.5));
        raid.burnt = Math.max(raid.burnt, halfAllowance);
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
    }
    return;
  }

  if (s.raidWarningActive) s.raidWarningActive = false;
  if (s.raidLitStructures.size > 0) s.raidLitStructures.clear();

  // Autumn Day 8 fallback raid guarantee to prevent chapter 3 softlock
  if (
    !s.ledger.raidedOnce &&
    !s.autumnSummonAttempted &&
    s.ledger.day >= 8 &&
    s.signals.time.isDay
  ) {
    s.autumnSummonAttempted = true;
    raids.summon({ at: null, auto: true });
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
      shape: null,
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
      stewardLog: [],
      worldHooks: null,
      repelledRaids: new WeakSet(),
      raidLitStructures: new Set(),
      billedMending: new Set(),
      exportedVoyages: new Set(),
      noticeListeners: new Set(),
      unsubscribes: [],
      bridge: null as unknown as CharterBridge,
    };

    const bridge: CharterBridge = {
      getState: () => ({
        ...state.ledger,
        steward: { ...state.ledger.steward },
        zones: cloneZones(state.ledger.zones),
      }),
      getSummary: () => currentSummary(state),
      getCaps: () => currentCaps(state),
      getOutcome: () => checkOutcome(state.ledger, currentSummary(state)),
      getMetrics: () => currentMetrics(state),
      getProjectedOutput: () => currentMetrics(state).projected,
      getDefenseStatus: () => currentDefenseStatus(state),
      getDecreeStatus: () => currentDecreeStatus(state),
      getStewardStatus: () => currentStewardStatus(state),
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
        state.ledger.zones = sanitizeZones(zones);
        return true;
      },
      paintZones(cols: readonly number[], brush: ZoneBrush, terrain?: Terrain): boolean {
        if (state.ledger.mode !== 'charter') return false;
        const next = applyZoneBrush(state.ledger.zones, cols, brush, terrain);
        if (next === state.ledger.zones) return false;
        state.ledger.zones = next;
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
        return true;
      },
      setMode(mode: CharterMode) {
        if (state.ledger.mode === mode) return;
        state.ledger.mode = mode;
        state.lastPart = state.signals.time.part;
        state.festivalDecreeUsedToday = false;
        state.royalBuildersUsedToday = false;
        state.stewardFedToday = false;
        state.stewardRepairedToday = false;
        state.stewardLog = [];
        resetDailyFlows(state);
        if (mode === 'charter') {
          syncCrowdBehavior(state);
          reconcileRebuild(state);
        }
      },
      loadLedger(next: LedgerState) {
        const modeChanged = next.mode !== state.ledger.mode;
        const dayOrModeChanged = next.day !== state.ledger.day || modeChanged;
        state.ledger = {
          ...next,
          steward: next.steward ? { ...next.steward } : createDefaultStewardConfig(),
          zones: sanitizeZones(next.zones),
        };
        state.lastPart = state.signals.time.part;
        state.billedMending.clear();
        state.raidLitStructures.clear();
        if (dayOrModeChanged) {
          state.festivalDecreeUsedToday = false;
          state.royalBuildersUsedToday = false;
          state.stewardFedToday = false;
          state.stewardRepairedToday = false;
          resetDailyFlows(state);
        }
        if (modeChanged) {
          state.stewardLog = [];
        }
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
        state.ledger.florins -= ECONOMY.importMaterialsCostFlorins;
        state.ledger.materials = Math.min(
          caps.materials,
          state.ledger.materials + ECONOMY.importMaterialsAmount,
        );
        state.florinsOutToday += ECONOMY.importMaterialsCostFlorins;
        state.materialsInToday += ECONOMY.importMaterialsAmount;
        reconcileRebuild(state);
        return true;
      },
      importProvisions(): boolean {
        if (state.ledger.mode !== 'charter') return false;
        if (state.ledger.florins < ECONOMY.importProvisionsCostFlorins) return false;
        const caps = currentCaps(state);
        if (state.ledger.provisions >= caps.provisions) return false;
        state.ledger.florins -= ECONOMY.importProvisionsCostFlorins;
        state.ledger.provisions = Math.min(
          caps.provisions,
          state.ledger.provisions + ECONOMY.importProvisionsAmount,
        );
        state.florinsOutToday += ECONOMY.importProvisionsCostFlorins;
        state.provisionsInToday += ECONOMY.importProvisionsAmount;
        return true;
      },
      enactFestivalDecree(): boolean {
        if (state.ledger.mode !== 'charter' || state.festivalDecreeUsedToday) return false;
        if (state.ledger.florins < ECONOMY.festivalDecreeCostFlorins) return false;
        state.ledger.florins -= ECONOMY.festivalDecreeCostFlorins;
        state.florinsOutToday += ECONOMY.festivalDecreeCostFlorins;
        state.festivalDecreeUsedToday = true;
        addProsperity(state, ECONOMY.festivalDecreeProsperity);
        if (state.ledger.effectiveCap < ECONOMY.basePopCap) {
          state.ledger.effectiveCap = Math.min(
            ECONOMY.basePopCap,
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

    setCharterBridge(ctx.stage, bridge);
    (globalThis as { __lcCharter?: CharterBridge }).__lcCharter = bridge;
    return state;
  },

  sync(state: State, next: Town): void {
    state.shape = next.shape;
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

    reconcileRebuild(state);
    stepHarbourExports(state);
    stepRaidDefense(state, dt);
  },

  dispose(state: State): void {
    for (const off of state.unsubscribes) off();
    state.unsubscribes.length = 0;
    state.noticeListeners.clear();
    state.worldHooks = null;
    setCharterBridge(state.stage, null);
    const g = globalThis as { __lcCharter?: CharterBridge };
    if (g.__lcCharter === state.bridge) {
      delete g.__lcCharter;
    }
  },
});
