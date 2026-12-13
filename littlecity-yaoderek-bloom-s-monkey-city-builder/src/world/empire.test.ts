import { describe, expect, test } from 'vitest';
import {
  MOTHER_ISLAND_NODE_ID,
  canAffordSeaExploration,
  canExploreSeaNode,
  createSeaChart,
  ensureSeaChartRing,
  explorationCostForRing,
  exploreSeaNode,
  maxExploredRing,
  rehydrateSeaChart,
  ringNodeCount,
} from '@/world/empire';

describe('world/empire procedural infinite sea chart', () => {
  test('same seed produces identical deterministic rings, mother island, and all three outer node kinds', () => {
    const a = createSeaChart(4242);
    const b = createSeaChart(4242);
    const c = createSeaChart(9999);

    expect(a).toEqual(b);
    expect(a.nodes).not.toEqual(c.nodes);

    const mother = a.nodes.find((n) => n.id === MOTHER_ISLAND_NODE_ID)!;
    expect(mother.ring).toBe(0);
    expect(mother.kind).toBe('mother_island');
    expect(mother.explored).toBe(true);
    expect(mother.parentId).toBeNull();

    const ring1 = a.nodes.filter((n) => n.ring === 1);
    expect(ring1).toHaveLength(ringNodeCount(1));
    expect(ring1.every((n) => !n.explored && n.parentId === MOTHER_ISLAND_NODE_ID)).toBe(true);
    const kinds = new Set(ring1.map((n) => n.kind));
    expect(kinds.has('pirate_lair')).toBe(true);
    expect(kinds.has('city_state')).toBe(true);
    expect(kinds.has('fertile_island')).toBe(true);
  });

  test('exploring outermost ring reveals fog purely and dynamically expands ring + 1 infinitely', () => {
    const chart0 = createSeaChart(777);
    expect(chart0.maxGeneratedRing).toBe(1);
    expect(maxExploredRing(chart0)).toBe(0);

    let current = chart0;
    for (let ring = 1; ring <= 6; ring++) {
      const target = current.nodes.find((n) => n.ring === ring && !n.explored)!;
      expect(target).toBeDefined();
      const res = exploreSeaNode(current, target.id, ring + 1);
      expect(res.ok).toBe(true);
      if (!res.ok) break;

      // Pure: original chart0 remains unchanged
      expect(chart0.maxGeneratedRing).toBe(1);
      expect(chart0.exploredIds).toEqual([MOTHER_ISLAND_NODE_ID]);

      expect(res.node.explored).toBe(true);
      expect(res.node.discoveredDay).toBe(ring + 1);
      expect(res.expandedToRing).toBe(ring + 1);
      expect(res.chart.maxGeneratedRing).toBe(ring + 1);
      expect(maxExploredRing(res.chart)).toBe(ring);

      const nextRingNodes = res.chart.nodes.filter((n) => n.ring === ring + 1);
      expect(nextRingNodes).toHaveLength(ringNodeCount(ring + 1));
      expect(nextRingNodes.every((n) => !n.explored && n.parentId !== null)).toBe(true);
      const nextKinds = new Set(nextRingNodes.map((n) => n.kind));
      expect(nextKinds.has('pirate_lair')).toBe(true);
      expect(nextKinds.has('city_state')).toBe(true);
      expect(nextKinds.has('fertile_island')).toBe(true);

      current = res.chart;
    }

    expect(current.maxGeneratedRing).toBe(7);
    expect(current.exploredIds).toHaveLength(7);
  });

  test('validates exploration boundary cases: not_found, already_explored, ring_locked, and costs', () => {
    const base = ensureSeaChartRing(createSeaChart(1234), 3);
    expect(canExploreSeaNode(base, 'ring-99-0')).toEqual({ ok: false, reason: 'not_found' });
    expect(canExploreSeaNode(base, MOTHER_ISLAND_NODE_ID)).toEqual({
      ok: false,
      reason: 'already_explored',
    });

    // Cannot skip Ring 1 and explore Ring 2 or Ring 3 directly
    const ring2Node = base.nodes.find((n) => n.ring === 2)!;
    expect(canExploreSeaNode(base, ring2Node.id)).toEqual({ ok: false, reason: 'ring_locked' });
    expect(exploreSeaNode(base, ring2Node.id, 1)).toEqual({ ok: false, reason: 'ring_locked' });

    // Explore Ring 1 node -> Ring 2 becomes explorable, Ring 1 same node cannot be explored twice
    const ring1Node = base.nodes.find((n) => n.ring === 1)!;
    const r1Check = canExploreSeaNode(base, ring1Node.id);
    expect(r1Check.ok).toBe(true);
    const r1Res = exploreSeaNode(base, ring1Node.id, 3);
    expect(r1Res.ok).toBe(true);
    if (r1Res.ok) {
      expect(exploreSeaNode(r1Res.chart, ring1Node.id, 4)).toEqual({
        ok: false,
        reason: 'already_explored',
      });
      expect(canExploreSeaNode(r1Res.chart, ring2Node.id).ok).toBe(true);
    }

    // Ring costs scale monotonically with ring index
    const c1 = explorationCostForRing(1);
    const c2 = explorationCostForRing(2);
    const c3 = explorationCostForRing(3);
    expect(c1.provisions).toBeGreaterThan(0);
    expect(c1.florins).toBeGreaterThan(0);
    expect(c2.provisions).toBeGreaterThan(c1.provisions);
    expect(c2.florins).toBeGreaterThan(c1.florins);
    expect(c3.provisions).toBeGreaterThan(c2.provisions);
    expect(c3.florins).toBeGreaterThan(c2.florins);

    expect(canAffordSeaExploration({ provisions: c1.provisions, florins: c1.florins }, c1)).toBe(true);
    expect(canAffordSeaExploration({ provisions: c1.provisions - 1, florins: c1.florins }, c1)).toBe(false);
    expect(canAffordSeaExploration({ provisions: c1.provisions, florins: c1.florins - 1 }, c1)).toBe(false);
  });

  test('rehydrateSeaChart reproduces exact chart snapshot from seed, maxRing, and exploredIds', () => {
    let chart = createSeaChart(555);
    const r1 = chart.nodes.find((n) => n.ring === 1)!;
    const res1 = exploreSeaNode(chart, r1.id, 2);
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    chart = res1.chart;

    const r2 = chart.nodes.find((n) => n.ring === 2)!;
    const res2 = exploreSeaNode(chart, r2.id, 5);
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    chart = res2.chart;

    const rehydrated = rehydrateSeaChart(
      chart.seed,
      chart.maxGeneratedRing,
      chart.exploredIds,
      chart.discoveredDays,
    );
    expect(rehydrated).toEqual(chart);
  });
});
