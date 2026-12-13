// Pure procedural infinite-fog Sea Chart generator and exploration state transitions.
// Strictly Layer 3 pure data/logic: uses @/core/rand and @/style/economy only
// (zero @/resolve/*, zero Math.random, zero DOM, zero clock/storage).

import { hash, pick, rand, randInt, randRange } from '@/core/rand';
import { ECONOMY } from '@/style/economy';
import { cloneZones, createEmptyZones, type ZonesState } from './zones';

export type SeaOuterNodeKind = 'pirate_lair' | 'city_state' | 'fertile_island';
export type SeaNodeKind = 'mother_island' | SeaOuterNodeKind;

export const MOTHER_ISLAND_NODE_ID = 'ring-0-0' as const;
export const SEA_NODE_NAME_VARIANTS = 6;

const OUTER_KINDS: readonly SeaOuterNodeKind[] = ['pirate_lair', 'city_state', 'fertile_island'];
const OUTER_KIND_WEIGHTS: readonly number[] = [0.34, 0.33, 0.33];
const TAU = Math.PI * 2;

export interface SeaNode {
  readonly id: string;
  readonly ring: number;
  readonly slot: number;
  readonly kind: SeaNodeKind;
  readonly parentId: string | null;
  readonly angleRad: number;
  readonly radiusOffset: number;
  readonly nameVariant: number;
  readonly richness: 1 | 2 | 3;
  readonly explored: boolean;
  readonly discoveredDay: number | null;
}

export interface ExplorationCost {
  readonly provisions: number;
  readonly florins: number;
}

export interface SeaChartState {
  readonly seed: number;
  readonly maxGeneratedRing: number;
  readonly exploredIds: readonly string[];
  readonly discoveredDays: Readonly<Record<string, number>>;
  readonly nodes: readonly SeaNode[];
}

export type SeaExploreRejectReason = 'not_found' | 'already_explored' | 'ring_locked';

export type SeaExploreCheck =
  | { readonly ok: true; readonly node: SeaNode; readonly cost: ExplorationCost }
  | { readonly ok: false; readonly reason: SeaExploreRejectReason };

export type SeaExploreOutcome =
  | {
      readonly ok: true;
      readonly chart: SeaChartState;
      readonly node: SeaNode;
      readonly cost: ExplorationCost;
      readonly expandedToRing: number | null;
    }
  | { readonly ok: false; readonly reason: SeaExploreRejectReason };

/** Build canonical deterministic node id for `(ring, slot)`. */
export function seaNodeId(ring: number, slot: number): string {
  return `ring-${ring}-${slot}`;
}

/** Parse a canonical node id (`ring-<r>-<s>`) into non-negative integers, or null. */
export function parseSeaNodeId(id: string): { readonly ring: number; readonly slot: number } | null {
  const m = /^ring-(\d+)-(\d+)$/.exec(id);
  if (!m) return null;
  const ring = Number(m[1]);
  const slot = Number(m[2]);
  if (!Number.isSafeInteger(ring) || !Number.isSafeInteger(slot)) return null;
  return { ring, slot };
}

/** Number of nodes generated in `ring` (1 at center ring 0, expanding and capped for readability). */
export function ringNodeCount(ring: number): number {
  if (ring <= 0) return 1;
  return Math.min(
    ECONOMY.seaChartMaxNodesPerRing,
    ECONOMY.seaChartNodesPerRingBase + (ring - 1) * ECONOMY.seaChartNodesPerRingStep,
  );
}

/** Compute provisions and florins required to explore any uncharted node in `ring`. */
export function explorationCostForRing(ring: number): ExplorationCost {
  if (ring < 1) return { provisions: 0, florins: 0 };
  const mult = 1 + (ring - 1) * ECONOMY.seaChartRingCostScale;
  return {
    provisions: Math.max(0, Math.round(ECONOMY.seaChartBaseProvisions * mult)),
    florins: Math.max(0, Math.round(ECONOMY.seaChartBaseFlorins * mult)),
  };
}

/** Check whether `(provisions, florins)` covers `cost`. */
export function canAffordSeaExploration(
  resources: { readonly provisions: number; readonly florins: number },
  cost: ExplorationCost,
): boolean {
  return resources.provisions >= cost.provisions && resources.florins >= cost.florins;
}

function normalizeAngle(rad: number): number {
  const mod = rad % TAU;
  return mod < 0 ? mod + TAU : mod;
}

function angularDistance(a: number, b: number): number {
  const diff = Math.abs(normalizeAngle(a) - normalizeAngle(b));
  return diff > Math.PI ? TAU - diff : diff;
}

function pickRingKinds(seed: number, ring: number, count: number): SeaOuterNodeKind[] {
  const kinds: SeaOuterNodeKind[] = [];
  if (count >= OUTER_KINDS.length) {
    kinds.push(...OUTER_KINDS);
  }
  while (kinds.length < count) {
    kinds.push(pick(OUTER_KINDS, OUTER_KIND_WEIGHTS, seed, 'sea-kind-fill', ring, kinds.length));
  }
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rand(seed, 'sea-kind-shuffle', ring, i) * (i + 1));
    const idx = Math.max(0, Math.min(i, j));
    const tmp = kinds[i]!;
    kinds[i] = kinds[idx]!;
    kinds[idx] = tmp;
  }
  return kinds;
}

function findNearestParentId(angleRad: number, prevRingNodes: readonly SeaNode[]): string | null {
  if (prevRingNodes.length === 0) return null;
  let best = prevRingNodes[0]!;
  let bestDist = angularDistance(angleRad, best.angleRad);
  for (let i = 1; i < prevRingNodes.length; i++) {
    const cand = prevRingNodes[i]!;
    const dist = angularDistance(angleRad, cand.angleRad);
    if (dist < bestDist) {
      best = cand;
      bestDist = dist;
    }
  }
  return best.id;
}

/** Deterministically generate all nodes for `ring` (`0` = Mother Island, `1+` = outer seas). */
export function generateSeaRing(
  seed: number,
  ring: number,
  prevRingNodes: readonly SeaNode[] = [],
  exploredSet?: ReadonlySet<string>,
  discoveredDays?: Readonly<Record<string, number>>,
): SeaNode[] {
  const normSeed = seed | 0;
  if (ring <= 0) {
    return [
      {
        id: MOTHER_ISLAND_NODE_ID,
        ring: 0,
        slot: 0,
        kind: 'mother_island',
        parentId: null,
        angleRad: 0,
        radiusOffset: 0,
        nameVariant: 0,
        richness: 3,
        explored: true,
        discoveredDay: discoveredDays?.[MOTHER_ISLAND_NODE_ID] ?? 1,
      },
    ];
  }

  const count = ringNodeCount(ring);
  const kinds = pickRingKinds(normSeed, ring, count);
  const step = TAU / count;
  const ringRot = randRange(0, TAU, normSeed, 'sea-ring-rot', ring);
  const out: SeaNode[] = [];

  for (let slot = 0; slot < count; slot++) {
    const id = seaNodeId(ring, slot);
    const jitter = randRange(-0.24, 0.24, normSeed, 'sea-slot-angle', ring, slot) * step;
    const angleRad = normalizeAngle(ringRot + slot * step + jitter);
    const radiusOffset = Number(
      randRange(-0.14, 0.14, normSeed, 'sea-slot-radius', ring, slot).toFixed(4),
    );
    const nameVariant = randInt(0, SEA_NODE_NAME_VARIANTS - 1, normSeed, 'sea-slot-name', ring, slot);
    const richness = randInt(1, 3, normSeed, 'sea-slot-rich', ring, slot) as 1 | 2 | 3;
    const explored = exploredSet?.has(id) ?? false;
    const rawDay = explored ? discoveredDays?.[id] : undefined;
    const discoveredDay =
      explored && typeof rawDay === 'number' && Number.isFinite(rawDay) && rawDay >= 1
        ? Math.floor(rawDay)
        : explored
          ? 1
          : null;

    out.push({
      id,
      ring,
      slot,
      kind: kinds[slot]!,
      parentId: findNearestParentId(angleRad, prevRingNodes),
      angleRad: Number(angleRad.toFixed(5)),
      radiusOffset,
      nameVariant,
      richness,
      explored,
      discoveredDay,
    });
  }
  return out;
}

/**
 * Rehydrate a deterministic SeaChartState from `(seed, maxGeneratedRing, exploredIds, discoveredDays)`.
 * Ensures Ring 0 (Mother Island) is always explored and every ring through `maxGeneratedRing` exists.
 */
export function rehydrateSeaChart(
  seed: number,
  maxGeneratedRing: number,
  exploredIds: readonly string[],
  discoveredDays: Readonly<Record<string, number>> = {},
): SeaChartState {
  const normSeed = seed | 0;
  const exploredSet = new Set<string>([MOTHER_ISLAND_NODE_ID]);
  let maxExploredR = 0;

  for (const rawId of exploredIds) {
    const parsed = parseSeaNodeId(rawId);
    if (!parsed) continue;
    if (parsed.slot < ringNodeCount(parsed.ring)) {
      exploredSet.add(rawId);
      if (parsed.ring > maxExploredR) maxExploredR = parsed.ring;
    }
  }

  const targetMaxRing = Math.max(
    1,
    ECONOMY.seaChartInitialMaxRing,
    Math.floor(maxGeneratedRing),
    maxExploredR + 1,
  );

  const nodes: SeaNode[] = [];
  const cleanDays: Record<string, number> = {
    [MOTHER_ISLAND_NODE_ID]:
      typeof discoveredDays[MOTHER_ISLAND_NODE_ID] === 'number' &&
      Number.isFinite(discoveredDays[MOTHER_ISLAND_NODE_ID]) &&
      discoveredDays[MOTHER_ISLAND_NODE_ID] >= 1
        ? Math.floor(discoveredDays[MOTHER_ISLAND_NODE_ID])
        : 1,
  };

  let prevRing: SeaNode[] = [];
  for (let r = 0; r <= targetMaxRing; r++) {
    const ringNodes = generateSeaRing(normSeed, r, prevRing, exploredSet, discoveredDays);
    nodes.push(...ringNodes);
    for (const node of ringNodes) {
      if (node.explored && node.discoveredDay !== null) {
        cleanDays[node.id] = node.discoveredDay;
      }
    }
    prevRing = ringNodes;
  }

  const orderedExplored = nodes.filter((n) => n.explored).map((n) => n.id);
  return {
    seed: normSeed,
    maxGeneratedRing: targetMaxRing,
    exploredIds: orderedExplored,
    discoveredDays: cleanDays,
    nodes,
  };
}

/** Create a fresh SeaChartState centered on the Mother Island with Ring 1 shrouded in fog. */
export function createSeaChart(
  seed: number,
  initialMaxRing: number = ECONOMY.seaChartInitialMaxRing,
): SeaChartState {
  return rehydrateSeaChart(seed, Math.max(1, Math.floor(initialMaxRing)), [MOTHER_ISLAND_NODE_ID], {
    [MOTHER_ISLAND_NODE_ID]: 1,
  });
}

/** Return an immutable deep copy of `chart`. */
export function cloneSeaChart(chart: SeaChartState): SeaChartState {
  return {
    seed: chart.seed,
    maxGeneratedRing: chart.maxGeneratedRing,
    exploredIds: [...chart.exploredIds],
    discoveredDays: { ...chart.discoveredDays },
    nodes: chart.nodes.map((n) => ({ ...n })),
  };
}

/** Return the highest ring index that currently has at least one explored node. */
export function maxExploredRing(chart: SeaChartState): number {
  let maxRing = 0;
  for (const node of chart.nodes) {
    if (node.explored && node.ring > maxRing) {
      maxRing = node.ring;
    }
  }
  return maxRing;
}

/** Validate whether `nodeId` exists, is unexplored, and lies within reachable fog range. */
export function canExploreSeaNode(chart: SeaChartState, nodeId: string): SeaExploreCheck {
  const node = chart.nodes.find((n) => n.id === nodeId);
  if (!node) return { ok: false, reason: 'not_found' };
  if (node.explored) return { ok: false, reason: 'already_explored' };
  const limit = maxExploredRing(chart) + 1;
  if (node.ring > limit) return { ok: false, reason: 'ring_locked' };
  return { ok: true, node, cost: explorationCostForRing(node.ring) };
}

/** Expand generated rings up to `targetMaxRing` purely without mutating `chart`. */
export function ensureSeaChartRing(chart: SeaChartState, targetMaxRing: number): SeaChartState {
  const goal = Math.floor(targetMaxRing);
  if (goal <= chart.maxGeneratedRing) return cloneSeaChart(chart);

  const nodes = chart.nodes.map((n) => ({ ...n }));
  let prevRing = nodes.filter((n) => n.ring === chart.maxGeneratedRing);
  for (let r = chart.maxGeneratedRing + 1; r <= goal; r++) {
    const generated = generateSeaRing(chart.seed, r, prevRing);
    nodes.push(...generated);
    prevRing = generated;
  }

  return {
    seed: chart.seed,
    maxGeneratedRing: goal,
    exploredIds: [...chart.exploredIds],
    discoveredDays: { ...chart.discoveredDays },
    nodes,
  };
}

/**
 * Purely explore `nodeId` on `day`, revealing its fog and dynamically generating
 * the next uncharted ring (`node.ring + 1`) whenever the outer frontier is breached.
 */
export function exploreSeaNode(
  chart: SeaChartState,
  nodeId: string,
  day: number,
): SeaExploreOutcome {
  const check = canExploreSeaNode(chart, nodeId);
  if (!check.ok) return check;

  const cleanDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const nextExploredIds = [...chart.exploredIds, nodeId];
  const nextDays: Record<string, number> = {
    ...chart.discoveredDays,
    [nodeId]: cleanDay,
  };

  let expandedToRing: number | null = null;
  let nextMaxRing = chart.maxGeneratedRing;
  if (check.node.ring >= chart.maxGeneratedRing) {
    nextMaxRing = check.node.ring + 1;
    expandedToRing = nextMaxRing;
  }

  const nextNodes = chart.nodes.map((n) =>
    n.id === nodeId ? { ...n, explored: true, discoveredDay: cleanDay } : { ...n },
  );

  if (expandedToRing !== null) {
    let prevRing = nextNodes.filter((n) => n.ring === nextMaxRing - 1);
    for (let r = chart.maxGeneratedRing + 1; r <= nextMaxRing; r++) {
      const generated = generateSeaRing(chart.seed, r, prevRing);
      nextNodes.push(...generated);
      prevRing = generated;
    }
  }

  const revealedNode = nextNodes.find((n) => n.id === nodeId)!;
  return {
    ok: true,
    chart: {
      seed: chart.seed,
      maxGeneratedRing: nextMaxRing,
      exploredIds: nextExploredIds,
      discoveredDays: nextDays,
      nodes: nextNodes,
    },
    node: revealedNode,
    cost: check.cost,
    expandedToRing,
  };
}

// ── Step 20: Strategic Node Actions, Fleet Power, Diplomacy & Multi-Island Empire ──

export type SeaNodeStrategicStatus = 'none' | 'pirate_cleared' | 'vassal' | 'allied' | 'colonized';

export interface IslandDailyNet {
  readonly foodNet: number;
  readonly timberNet: number;
  readonly florinsNet: number;
}

export interface IslandMonumentStats {
  readonly keepCount: number;
  readonly watchtowerCount: number;
  readonly marketCount: number;
  readonly castleMultiplier: number;
  readonly cathedralMultiplier: number;
  readonly marketMultiplier: number;
}

export interface IslandColonySnapshot {
  readonly nodeId: string;
  readonly seed: number;
  readonly nameVariant: number;
  readonly richness: 1 | 2 | 3;
  readonly townCode: string;
  readonly zones: ZonesState;
  readonly dailyNet: IslandDailyNet;
  readonly population: number;
  readonly monumentStats: IslandMonumentStats;
  readonly foundedDay: number;
}

export interface EmpireState {
  readonly chart: SeaChartState;
  readonly nodeStates: Readonly<Record<string, SeaNodeStrategicStatus>>;
  readonly activeIslandId: string;
  readonly islands: Readonly<Record<string, IslandColonySnapshot>>;
}

export interface PirateLairRequirement {
  readonly fleetPower: number;
  readonly cost: ExplorationCost;
  readonly loot: { readonly florins: number; readonly materials: number };
}

export interface CityStateConquestRequirement {
  readonly fleetPower: number;
  readonly cost: ExplorationCost;
  readonly dailyTribute: { readonly florins: number; readonly materials: number };
}

export interface CityStateAllyRequirement {
  readonly diplomacy: number;
  readonly cost: ExplorationCost;
  readonly dailyTrade: { readonly florins: number; readonly provisions: number };
}

export interface ColonyFoundCost {
  readonly provisions: number;
  readonly materials: number;
  readonly florins: number;
}

export interface EmpireBonuses {
  readonly clearedPirateLairs: number;
  readonly vassalCityStates: number;
  readonly alliedCityStates: number;
  readonly colonizedIslands: number;
  readonly raidSuppression: number;
  readonly allyEscortReduction: number;
  readonly dailyTribute: { readonly florins: number; readonly materials: number };
  readonly dailyAllianceTrade: { readonly florins: number; readonly provisions: number };
}

export interface EmpirePowerSummary {
  readonly fleetPower: number;
  readonly diplomacy: number;
}

export type SeaStrategyRejectReason =
  | 'not_found'
  | 'not_explored'
  | 'wrong_kind'
  | 'already_resolved'
  | 'insufficient_fleet_power'
  | 'insufficient_diplomacy'
  | 'colony_limit';

export type SeaPirateRaidOutcome =
  | {
      readonly ok: true;
      readonly empire: EmpireState;
      readonly node: SeaNode;
      readonly req: PirateLairRequirement;
    }
  | { readonly ok: false; readonly reason: SeaStrategyRejectReason };

export type SeaCityConquestOutcome =
  | {
      readonly ok: true;
      readonly empire: EmpireState;
      readonly node: SeaNode;
      readonly req: CityStateConquestRequirement;
    }
  | { readonly ok: false; readonly reason: SeaStrategyRejectReason };

export type SeaCityAllyOutcome =
  | {
      readonly ok: true;
      readonly empire: EmpireState;
      readonly node: SeaNode;
      readonly req: CityStateAllyRequirement;
    }
  | { readonly ok: false; readonly reason: SeaStrategyRejectReason };

export type SeaColonyFoundOutcome =
  | {
      readonly ok: true;
      readonly empire: EmpireState;
      readonly node: SeaNode;
      readonly cost: ColonyFoundCost;
      readonly colonySeed: number;
    }
  | { readonly ok: false; readonly reason: SeaStrategyRejectReason };

/** Zeroed IslandDailyNet helper. */
export function createEmptyIslandNet(): IslandDailyNet {
  return { foodNet: 0, timberNet: 0, florinsNet: 0 };
}

/** Zeroed IslandMonumentStats helper. */
export function createEmptyIslandMonumentStats(): IslandMonumentStats {
  return {
    keepCount: 0,
    watchtowerCount: 0,
    marketCount: 0,
    castleMultiplier: 1,
    cathedralMultiplier: 1,
    marketMultiplier: 1,
  };
}

/** Validate whether `status` is legal for `kind`. */
export function isValidNodeStatusForKind(
  kind: SeaNodeKind,
  status: SeaNodeStrategicStatus,
): boolean {
  if (status === 'none') return true;
  if (kind === 'pirate_lair') return status === 'pirate_cleared';
  if (kind === 'city_state') return status === 'vassal' || status === 'allied';
  if (kind === 'fertile_island') return status === 'colonized';
  return false;
}

/** Deterministically derive a fresh 48x48 island terrain seed for a colonized sea node. */
export function deriveColonyIslandSeed(
  chartSeed: number,
  node: Pick<SeaNode, 'ring' | 'slot'>,
): number {
  return hash(chartSeed | 0, 'colony-island', node.ring, node.slot) | 0;
}

/** Create a fresh EmpireState centered on the Mother Island. */
export function createInitialEmpireState(
  seed: number,
  initialMaxRing: number = ECONOMY.seaChartInitialMaxRing,
): EmpireState {
  return {
    chart: createSeaChart(seed, initialMaxRing),
    nodeStates: {},
    activeIslandId: MOTHER_ISLAND_NODE_ID,
    islands: {},
  };
}

/** Deep-clone an IslandColonySnapshot. */
export function cloneIslandSnapshot(snap: IslandColonySnapshot): IslandColonySnapshot {
  return {
    nodeId: snap.nodeId,
    seed: snap.seed | 0,
    nameVariant: snap.nameVariant,
    richness: snap.richness,
    townCode: snap.townCode,
    zones: cloneZones(snap.zones),
    dailyNet: { ...snap.dailyNet },
    population: Math.max(0, Math.floor(snap.population)),
    monumentStats: { ...snap.monumentStats },
    foundedDay: Math.max(1, Math.floor(snap.foundedDay)),
  };
}

/** Deep-clone an EmpireState. */
export function cloneEmpireState(empire: EmpireState): EmpireState {
  const islands: Record<string, IslandColonySnapshot> = {};
  for (const [id, snap] of Object.entries(empire.islands)) {
    islands[id] = cloneIslandSnapshot(snap);
  }
  return {
    chart: cloneSeaChart(empire.chart),
    nodeStates: { ...empire.nodeStates },
    activeIslandId: empire.activeIslandId,
    islands,
  };
}

/** Read strategic status of `nodeId` ('none' when unset). */
export function getSeaNodeStatus(empire: EmpireState, nodeId: string): SeaNodeStrategicStatus {
  return empire.nodeStates[nodeId] ?? 'none';
}

function ringCostMultiplier(ring: number): number {
  return 1 + Math.max(0, ring - 1) * ECONOMY.seaChartRingCostScale;
}

/** Compute fleet power requirement, expedition cost, and plunder loot for a Pirate Lair node. */
export function pirateLairRequirement(
  node: Pick<SeaNode, 'ring' | 'richness'>,
): PirateLairRequirement {
  const mult = ringCostMultiplier(node.ring);
  const lootMult = (1 + Math.max(0, node.ring - 1) * ECONOMY.pirateLairLootRingScale) * (0.8 + node.richness * 0.2);
  return {
    fleetPower: Math.round(
      ECONOMY.pirateLairBasePower +
        node.ring * ECONOMY.pirateLairPowerPerRing +
        node.richness * ECONOMY.pirateLairPowerPerRichness,
    ),
    cost: {
      provisions: Math.max(1, Math.round(ECONOMY.pirateLairExpeditionProvisions * mult)),
      florins: Math.max(1, Math.round(ECONOMY.pirateLairExpeditionFlorins * mult)),
    },
    loot: {
      florins: Math.round(ECONOMY.pirateLairLootFlorins * lootMult),
      materials: Math.round(ECONOMY.pirateLairLootMaterials * lootMult),
    },
  };
}

/** Compute fleet power requirement, cost, and daily tribute for conquering a City-State. */
export function cityStateConquestRequirement(
  node: Pick<SeaNode, 'ring' | 'richness'>,
): CityStateConquestRequirement {
  const mult = ringCostMultiplier(node.ring);
  return {
    fleetPower: Math.round(
      ECONOMY.cityStateConquestBasePower +
        node.ring * ECONOMY.cityStateConquestPowerPerRing +
        node.richness * ECONOMY.cityStateConquestPowerPerRichness,
    ),
    cost: {
      provisions: Math.max(1, Math.round(ECONOMY.cityStateConquestProvisions * mult)),
      florins: Math.max(1, Math.round(ECONOMY.cityStateConquestFlorins * mult)),
    },
    dailyTribute: {
      florins:
        ECONOMY.cityStateTributeBaseFlorins +
        node.richness * ECONOMY.cityStateTributePerRichness +
        Math.max(0, node.ring - 1) * 2,
      materials: ECONOMY.cityStateTributeBaseMaterials + node.richness,
    },
  };
}

/** Compute diplomacy requirement, treaty cost, and daily trade yield for allying a City-State. */
export function cityStateAllyRequirement(
  node: Pick<SeaNode, 'ring' | 'richness'>,
): CityStateAllyRequirement {
  const mult = ringCostMultiplier(node.ring);
  return {
    diplomacy: Math.round(
      ECONOMY.cityStateAllyBaseDiplomacy +
        node.ring * ECONOMY.cityStateAllyDiplomacyPerRing +
        node.richness * ECONOMY.cityStateAllyDiplomacyPerRichness,
    ),
    cost: {
      provisions: Math.max(1, Math.round(ECONOMY.cityStateAllyProvisions * mult)),
      florins: Math.max(1, Math.round(ECONOMY.cityStateAllyFlorins * mult)),
    },
    dailyTrade: {
      florins:
        ECONOMY.cityStateAllyTradeBaseFlorins +
        node.richness * ECONOMY.cityStateAllyTradePerRichness +
        Math.max(0, node.ring - 1) * 2,
      provisions: ECONOMY.cityStateAllyTradeBaseProvisions + node.richness,
    },
  };
}

/** Lookup resource cost to establish a playable 48x48 colony on an explored Fertile Island. */
export function colonyFoundCost(): ColonyFoundCost {
  return {
    provisions: ECONOMY.colonyFoundProvisions,
    materials: ECONOMY.colonyFoundMaterials,
    florins: ECONOMY.colonyFoundFlorins,
  };
}

/**
 * Compute aggregate Fleet Power and Wonder Diplomacy across the active island
 * and all cached off-screen islands, preventing drops when visiting resource colonies.
 */
export function computeEmpirePower(params: {
  readonly artilleryLevel: number;
  readonly citizenTier: number;
  readonly activeMonumentStats: IslandMonumentStats;
  readonly otherIslandStats: readonly IslandMonumentStats[];
  readonly colonizedCount: number;
}): EmpirePowerSummary {
  const allStats = [params.activeMonumentStats, ...params.otherIslandStats];
  let totalKeeps = 0;
  let totalTowers = 0;
  let totalMarkets = 0;
  let castleBonus = 0;
  let cathedralBonus = 0;
  let marketBonus = 0;

  for (const st of allStats) {
    totalKeeps += Math.max(0, st.keepCount);
    totalTowers += Math.max(0, st.watchtowerCount);
    totalMarkets += Math.max(0, st.marketCount);
    castleBonus += Math.max(0, st.castleMultiplier - 1);
    cathedralBonus += Math.max(0, st.cathedralMultiplier - 1);
    marketBonus += Math.max(0, st.marketMultiplier - 1);
  }

  const fleetPower = Math.round(
    ECONOMY.fleetBasePower +
      totalKeeps * ECONOMY.fleetPowerPerKeep +
      totalTowers * ECONOMY.fleetPowerPerTower +
      Math.max(0, params.artilleryLevel) * ECONOMY.fleetPowerPerArtilleryLevel +
      castleBonus * ECONOMY.fleetPowerCastleMultBonus,
  );

  const diplomacy = Math.round(
    ECONOMY.diplomacyBase +
      Math.max(0, params.citizenTier - 1) * ECONOMY.diplomacyPerTier +
      totalMarkets * ECONOMY.diplomacyPerMarket +
      cathedralBonus * ECONOMY.diplomacyCathedralMultBonus +
      marketBonus * ECONOMY.diplomacyMarketMultBonus +
      Math.max(0, params.colonizedCount) * ECONOMY.diplomacyPerColony,
  );

  return { fleetPower, diplomacy };
}

/** Aggregate raid suppression, ally escort damage reduction, daily tribute, and trade income. */
export function computeEmpireBonuses(empire: EmpireState): EmpireBonuses {
  let clearedPirateLairs = 0;
  let vassalCityStates = 0;
  let alliedCityStates = 0;
  let colonizedIslands = 0;
  let tributeFlorins = 0;
  let tributeMaterials = 0;
  let tradeFlorins = 0;
  let tradeProvisions = 0;

  for (const node of empire.chart.nodes) {
    if (!node.explored) continue;
    const status = getSeaNodeStatus(empire, node.id);
    if (status === 'pirate_cleared' && node.kind === 'pirate_lair') {
      clearedPirateLairs++;
    } else if (status === 'vassal' && node.kind === 'city_state') {
      vassalCityStates++;
      const req = cityStateConquestRequirement(node);
      tributeFlorins += req.dailyTribute.florins;
      tributeMaterials += req.dailyTribute.materials;
    } else if (status === 'allied' && node.kind === 'city_state') {
      alliedCityStates++;
      const req = cityStateAllyRequirement(node);
      tradeFlorins += req.dailyTrade.florins;
      tradeProvisions += req.dailyTrade.provisions;
    } else if (status === 'colonized' && node.kind === 'fertile_island') {
      colonizedIslands++;
    }
  }

  return {
    clearedPirateLairs,
    vassalCityStates,
    alliedCityStates,
    colonizedIslands,
    raidSuppression: Math.min(
      ECONOMY.pirateLairSuppressionCap,
      clearedPirateLairs * ECONOMY.pirateLairSuppressionPerCleared,
    ),
    allyEscortReduction: Math.min(
      ECONOMY.cityStateAllyEscortCap,
      alliedCityStates * ECONOMY.cityStateAllyEscortReductionPerAlly,
    ),
    dailyTribute: { florins: tributeFlorins, materials: tributeMaterials },
    dailyAllianceTrade: { florins: tradeFlorins, provisions: tradeProvisions },
  };
}

function validateStrategicNode(
  empire: EmpireState,
  nodeId: string,
  expectedKind: SeaOuterNodeKind,
): { readonly ok: true; readonly node: SeaNode } | { readonly ok: false; readonly reason: SeaStrategyRejectReason } {
  const node = empire.chart.nodes.find((n) => n.id === nodeId);
  if (!node) return { ok: false, reason: 'not_found' };
  if (!node.explored) return { ok: false, reason: 'not_explored' };
  if (node.kind !== expectedKind) return { ok: false, reason: 'wrong_kind' };
  if (getSeaNodeStatus(empire, nodeId) !== 'none') return { ok: false, reason: 'already_resolved' };
  return { ok: true, node };
}

/** Purely raid and clear an explored Pirate Lair if `fleetPower` meets requirement. */
export function raidPirateLair(
  empire: EmpireState,
  nodeId: string,
  fleetPower: number,
): SeaPirateRaidOutcome {
  const check = validateStrategicNode(empire, nodeId, 'pirate_lair');
  if (!check.ok) return check;
  const req = pirateLairRequirement(check.node);
  if (fleetPower < req.fleetPower) {
    return { ok: false, reason: 'insufficient_fleet_power' };
  }
  const next = cloneEmpireState(empire);
  return {
    ok: true,
    empire: {
      ...next,
      nodeStates: { ...next.nodeStates, [nodeId]: 'pirate_cleared' },
    },
    node: check.node,
    req,
  };
}

/** Purely conquer an explored City-State as a daily-tribute vassal. */
export function conquerCityState(
  empire: EmpireState,
  nodeId: string,
  fleetPower: number,
): SeaCityConquestOutcome {
  const check = validateStrategicNode(empire, nodeId, 'city_state');
  if (!check.ok) return check;
  const req = cityStateConquestRequirement(check.node);
  if (fleetPower < req.fleetPower) {
    return { ok: false, reason: 'insufficient_fleet_power' };
  }
  const next = cloneEmpireState(empire);
  return {
    ok: true,
    empire: {
      ...next,
      nodeStates: { ...next.nodeStates, [nodeId]: 'vassal' },
    },
    node: check.node,
    req,
  };
}

/** Purely ally with an explored City-State for high-margin trade & escort defense. */
export function allyCityState(
  empire: EmpireState,
  nodeId: string,
  diplomacy: number,
): SeaCityAllyOutcome {
  const check = validateStrategicNode(empire, nodeId, 'city_state');
  if (!check.ok) return check;
  const req = cityStateAllyRequirement(check.node);
  if (diplomacy < req.diplomacy) {
    return { ok: false, reason: 'insufficient_diplomacy' };
  }
  const next = cloneEmpireState(empire);
  return {
    ok: true,
    empire: {
      ...next,
      nodeStates: { ...next.nodeStates, [nodeId]: 'allied' },
    },
    node: check.node,
    req,
  };
}

/** Purely found a new playable 48x48 colony on an explored Fertile Island. */
export function foundColony(
  empire: EmpireState,
  nodeId: string,
  day: number,
  initialTownCode = '',
): SeaColonyFoundOutcome {
  const check = validateStrategicNode(empire, nodeId, 'fertile_island');
  if (!check.ok) return check;
  const bonuses = computeEmpireBonuses(empire);
  if (bonuses.colonizedIslands >= ECONOMY.colonyMaxCount) {
    return { ok: false, reason: 'colony_limit' };
  }
  const colonySeed = deriveColonyIslandSeed(empire.chart.seed, check.node);
  const cost = colonyFoundCost();
  const next = cloneEmpireState(empire);
  const snapshot: IslandColonySnapshot = {
    nodeId,
    seed: colonySeed,
    nameVariant: check.node.nameVariant,
    richness: check.node.richness,
    townCode: initialTownCode,
    zones: createEmptyZones(),
    dailyNet: createEmptyIslandNet(),
    population: 0,
    monumentStats: createEmptyIslandMonumentStats(),
    foundedDay: Math.max(1, Math.floor(day)),
  };
  return {
    ok: true,
    empire: {
      ...next,
      nodeStates: { ...next.nodeStates, [nodeId]: 'colonized' },
      islands: { ...next.islands, [nodeId]: snapshot },
    },
    node: check.node,
    cost,
    colonySeed,
  };
}

/** Sum local daily net production across the active island and all other colonized islands. */
export function computeCrossIslandDailyNet(
  empire: EmpireState,
  activeIslandNet: IslandDailyNet,
): IslandDailyNet {
  let foodNet = Math.round(activeIslandNet.foodNet);
  let timberNet = Math.round(activeIslandNet.timberNet);
  let florinsNet = Math.round(activeIslandNet.florinsNet);

  for (const [id, snap] of Object.entries(empire.islands)) {
    if (id === empire.activeIslandId) continue;
    foodNet += Math.round(snap.dailyNet.foodNet);
    timberNet += Math.round(snap.dailyNet.timberNet);
    florinsNet += Math.round(snap.dailyNet.florinsNet);
  }
  return { foodNet, timberNet, florinsNet };
}
