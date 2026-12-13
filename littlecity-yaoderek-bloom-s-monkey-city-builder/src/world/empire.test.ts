import { describe, expect, test } from 'vitest';
import {
  MOTHER_ISLAND_NODE_ID,
  allyCityState,
  canAffordSeaExploration,
  canExploreSeaNode,
  cityStateAllyRequirement,
  cityStateConquestRequirement,
  colonyFoundCost,
  computeCrossIslandDailyNet,
  computeEmpireBonuses,
  computeEmpirePower,
  conquerCityState,
  createEmptyIslandMonumentStats,
  createInitialEmpireState,
  createSeaChart,
  deriveColonyIslandSeed,
  ensureSeaChartRing,
  explorationCostForRing,
  exploreSeaNode,
  foundColony,
  maxExploredRing,
  pirateLairRequirement,
  raidPirateLair,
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

  test('computes fleet power & diplomacy across islands and validates pirate lair, city-state conquest/alliance, and colony founding', () => {
    let empire = createInitialEmpireState(2026);
    // Explore all Ring 1 nodes so we have at least one pirate_lair, city_state, and fertile_island
    for (const node of empire.chart.nodes.filter((n) => n.ring === 1)) {
      const res = exploreSeaNode(empire.chart, node.id, 2);
      expect(res.ok).toBe(true);
      if (res.ok) empire = { ...empire, chart: res.chart };
    }

    const pirateNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'pirate_lair')!;
    const cityNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'city_state')!;
    const fertileNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'fertile_island')!;

    // Compute power with cached Mother Island stats so visiting an empty colony never drops power
    const motherStats = {
      keepCount: 1,
      watchtowerCount: 3,
      marketCount: 3,
      castleMultiplier: 1.5,
      cathedralMultiplier: 1.4,
      marketMultiplier: 1.3,
    };
    const powerOnMother = computeEmpirePower({
      artilleryLevel: 2,
      citizenTier: 3,
      activeMonumentStats: motherStats,
      otherIslandStats: [],
      colonizedCount: 0,
    });
    const powerOnEmptyColony = computeEmpirePower({
      artilleryLevel: 2,
      citizenTier: 3,
      activeMonumentStats: createEmptyIslandMonumentStats(),
      otherIslandStats: [motherStats],
      colonizedCount: 0,
    });
    expect(powerOnEmptyColony).toEqual(powerOnMother);
    expect(powerOnMother.fleetPower).toBeGreaterThanOrEqual(50);
    expect(powerOnMother.diplomacy).toBeGreaterThanOrEqual(25);

    // Pirate Lair: fails if fleetPower too low, succeeds when high enough, cannot repeat
    const pReq = pirateLairRequirement(pirateNode);
    expect(raidPirateLair(empire, pirateNode.id, pReq.fleetPower - 1)).toEqual({
      ok: false,
      reason: 'insufficient_fleet_power',
    });
    expect(raidPirateLair(empire, cityNode.id, 999)).toEqual({
      ok: false,
      reason: 'wrong_kind',
    });
    const raidOk = raidPirateLair(empire, pirateNode.id, powerOnMother.fleetPower);
    expect(raidOk.ok).toBe(true);
    if (!raidOk.ok) return;
    empire = raidOk.empire;
    expect(empire.nodeStates[pirateNode.id]).toBe('pirate_cleared');
    expect(raidPirateLair(empire, pirateNode.id, powerOnMother.fleetPower)).toEqual({
      ok: false,
      reason: 'already_resolved',
    });

    // City-State: either conquer (vassal) OR ally (allied), mutually exclusive
    const cReq = cityStateConquestRequirement(cityNode);
    const aReq = cityStateAllyRequirement(cityNode);
    expect(conquerCityState(empire, cityNode.id, cReq.fleetPower - 1)).toEqual({
      ok: false,
      reason: 'insufficient_fleet_power',
    });
    expect(allyCityState(empire, cityNode.id, aReq.diplomacy - 1)).toEqual({
      ok: false,
      reason: 'insufficient_diplomacy',
    });

    const allyOk = allyCityState(empire, cityNode.id, powerOnMother.diplomacy + 50);
    expect(allyOk.ok).toBe(true);
    if (!allyOk.ok) return;
    expect(allyOk.empire.nodeStates[cityNode.id]).toBe('allied');
    expect(conquerCityState(allyOk.empire, cityNode.id, 999)).toEqual({
      ok: false,
      reason: 'already_resolved',
    });

    const conquerOk = conquerCityState(empire, cityNode.id, powerOnMother.fleetPower + 50);
    expect(conquerOk.ok).toBe(true);
    if (!conquerOk.ok) return;
    expect(conquerOk.empire.nodeStates[cityNode.id]).toBe('vassal');

    // Found Colony on Fertile Island -> deterministic seed & cross-island net aggregation
    const colCost = colonyFoundCost();
    expect(colCost.provisions).toBeGreaterThan(0);
    expect(colCost.materials).toBeGreaterThan(0);
    expect(colCost.florins).toBeGreaterThan(0);

    const colRes = foundColony(allyOk.empire, fertileNode.id, 4, 'LC-TEST');
    expect(colRes.ok).toBe(true);
    if (!colRes.ok) return;
    expect(colRes.colonySeed).toBe(deriveColonyIslandSeed(empire.chart.seed, fertileNode));
    expect(colRes.empire.nodeStates[fertileNode.id]).toBe('colonized');

    const bonuses = computeEmpireBonuses(colRes.empire);
    expect(bonuses.clearedPirateLairs).toBe(1);
    expect(bonuses.raidSuppression).toBeGreaterThan(0);
    expect(bonuses.alliedCityStates).toBe(1);
    expect(bonuses.allyEscortReduction).toBeGreaterThan(0);
    expect(bonuses.dailyAllianceTrade.florins).toBeGreaterThan(0);
    expect(bonuses.colonizedIslands).toBe(1);

    const withColonyNet = {
      ...colRes.empire,
      islands: {
        ...colRes.empire.islands,
        [fertileNode.id]: {
          ...colRes.empire.islands[fertileNode.id]!,
          dailyNet: { foodNet: 6, timberNet: 4, florinsNet: -1 },
        },
      },
    };
    expect(computeCrossIslandDailyNet(withColonyNet, { foodNet: 2, timberNet: 3, florinsNet: 8 })).toEqual({
      foodNet: 8,
      timberNet: 7,
      florinsNet: 7,
    });
  });
});
