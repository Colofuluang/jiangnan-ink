// Pure procedural infinite-fog Sea Chart generator and exploration state transitions.
// Strictly Layer 3 pure data/logic: uses @/core/rand and @/style/economy only
// (zero @/resolve/*, zero Math.random, zero DOM, zero clock/storage).

import { pick, rand, randInt, randRange } from '@/core/rand';
import { ECONOMY } from '@/style/economy';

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
