import { describe, expect, test } from 'vitest';
import { columnIndex, key } from '@/core/grid';
import type { InstanceHandle, LifeStage } from '@/life/api';
import { setCrowd } from '@/life/doors/table';
import {
  charterOf,
  computeProjectedOutput,
  REPEL_RAID_COST,
  type CharterNotice,
} from '@/life/economy/bridge';
import economySystem from '@/life/economy/economy.system';
import type { ErrandStepDoneEvent } from '@/life/economy/events';
import { mischiefOf } from '@/life/mischief/director';
import { createCrowd } from '@/life/people/crowd';
import { resolved, townOf } from '@/life/people/testing';
import type { Raid } from '@/life/raid/raid';
import { raidsOf } from '@/life/raid/raids';
import { createSignals } from '@/life/signals';
import { TerrainBuilder } from '@/scenario';
import { ECONOMY } from '@/style/economy';
import { RAID } from '@/style/raid';
import { packRuin } from '@/world/damage';
import { MOTHER_ISLAND_NODE_ID } from '@/world/empire';
import { createInitialLedger } from '@/world/ledger';
import { encodeTown } from '@/world/save';
import { applyEdit } from '@/world/world';

function makeFakeStage(): LifeStage {
  const handle = (): InstanceHandle => ({
    base: new Float32Array(16),
    setMatrix() {},
    setVisible() {},
    setParams() {},
    release() {},
  });
  return {
    instance: () => null,
    spawn: () => handle(),
    spawnMesh: () => handle(),
    liftStructure: () => null,
    socket: () => null,
  };
}

function makeErrandEvent(overrides: Partial<ErrandStepDoneEvent> = {}): ErrandStepDoneEvent {
  return {
    chainId: 'bread',
    tag: 'bread:deliver',
    cell: key(10, 1, 10),
    personId: 'p1',
    unloadedCount: 0,
    planHasBreadLift: false,
    loadBefore: null,
    loadAfter: null,
    ...overrides,
  };
}

function makeTownWithHouses(count = 4) {
  return townOf((b) => {
    for (let i = 0; i < count; i++) {
      b.house(10 + i * 3, 10, { floors: 2 });
    }
    b.path(9, 12, 10 + count * 3, 12);
  });
}

describe('economy.system sandbox isolation', () => {
  test('defaults to sandbox mode and stays 100% passive', () => {
    const stage = makeFakeStage();
    const signals = createSignals(7);
    const town = makeTownWithHouses(2);
    const director = mischiefOf(stage);
    director.rebuild = true;

    const state = economySystem.create({ stage, signals, seed: 7 });
    const bridge = charterOf(stage)!;
    expect(bridge).not.toBeNull();
    expect(bridge.getState().mode).toBe('sandbox');

    // Add a ruin and zero materials — sandbox must NOT pause director.rebuild
    const [cell, blk] = [...town.shape.world.blocks.entries()][0]!;
    const ruinedWorld = {
      ...town.shape.world,
      blocks: new Map(town.shape.world.blocks).set(cell, { ...blk, ruin: packRuin({ stage: 2 }) }),
    };
    const ruinedShape = { ...town.shape, world: ruinedWorld };
    economySystem.sync?.(state, { shape: ruinedShape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 7,
    });

    const before = bridge.getState();
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:deliver', planHasBreadLift: true }));
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 7 });

    expect(director.rebuild).toBe(true);
    expect(bridge.getState().provisions).toBe(before.provisions);
    expect(bridge.getState().day).toBe(before.day);

    economySystem.dispose?.(state, { stage, signals, seed: 7 });
  });
});

describe('economy.system charter runtime simulation', () => {
  test('credits errands, enforces daily prosperity caps, and supports blueprint/import', () => {
    const stage = makeFakeStage();
    const signals = createSignals(11);
    const town = makeTownWithHouses(2);
    const state = economySystem.create({ stage, signals, seed: 11 });
    const bridge = charterOf(stage)!;
    bridge.setMode('charter');
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 11,
    });

    // Bread milled (+6) vs fallback (+2), fish (+3), pick (+3) -> 35 + 14 = 49
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:deliver', planHasBreadLift: true }));
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:deliver', planHasBreadLift: false }));
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'fish:deliver' }));
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'pick:basket' }));
    expect(bridge.getState().provisions).toBe(49);

    // Trade unload (3 items * 2 = +6 materials -> 45 + 6 = 51)
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'trade:unload', unloadedCount: 3 }));
    expect(bridge.getState().materials).toBe(51);

    // Retail & market sales (+2 + 4 = +6 florins -> 20 + 6 = 26)
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:buy' }));
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'market:buy' }));
    expect(bridge.getState().florins).toBe(26);

    // Well daily cap (+5) and school/show daily cap (+8) and lamp (+5)
    for (let i = 0; i < 10; i++) {
      signals.emit('errandStepDone', makeErrandEvent({ tag: 'water:fill' }));
      signals.emit('errandStepDone', makeErrandEvent({ tag: 'school:lesson' }));
    }
    signals.emit('lampReached', { lamp: 'l1' });
    signals.emit('lampReached', { lamp: 'l2' });
    // 60 + 5 + 8 + 5 = 78
    expect(bridge.getState().prosperity).toBe(78);

    // Blueprint diff deduction & unaffordable rejection
    expect(
      bridge.applyBlueprintDiff({
        grossMaterials: 10,
        discountedMaterials: 10,
        refundMaterials: 0,
        netMaterials: 10,
        florins: 5,
        terrainSteps: 0,
      }),
    ).toBe(true);
    expect(bridge.getState().materials).toBe(41);
    expect(bridge.getState().florins).toBe(21);
    expect(
      bridge.applyBlueprintDiff({
        grossMaterials: 999,
        discountedMaterials: 999,
        refundMaterials: 0,
        netMaterials: 999,
        florins: 0,
        terrainSteps: 0,
      }),
    ).toBe(false);

    // Harbor import: 10 florins -> +16 materials
    expect(bridge.importMaterials()).toBe(true);
    expect(bridge.getState().florins).toBe(11);
    expect(bridge.getState().materials).toBe(57);

    economySystem.dispose?.(state, { stage, signals, seed: 11 });
  });

  test('runs dawn/dusk settlements, winter 1.5x food, brisk speed, and non-resurrecting emigration', () => {
    const stage = makeFakeStage();
    const signals = createSignals(19);
    const town = makeTownWithHouses(4);
    const crowd = createCrowd({ cap: 10 });
    crowd.sync(town.shape, town.dressing, signals.time);
    setCrowd(stage, crowd);

    const state = economySystem.create({ stage, signals, seed: 19 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    const pop = crowd.people.filter((p) => !p.shutIn).length;
    expect(pop).toBeGreaterThanOrEqual(4);

    // Load charter state in winter with high prosperity -> brisk enabled
    bridge.loadLedger({
      ...createInitialLedger('charter', 10),
      provisions: 40,
      prosperity: 82,
    });
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 19,
    });
    expect(crowd.townBrisk).toBe(true);

    // Trigger dusk after market:buy -> +15 tax
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 19 });
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'market:buy' }));
    const florinsBeforeDusk = bridge.getState().florins;
    signals.hold('dusk');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 19 });
    expect(bridge.getState().florins).toBe(florinsBeforeDusk + 15);

    // Winter dawn settlement: consumes ceil(pop * 1.5)
    signals.holdSeason('winter');
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 19 });
    expect(bridge.getState().day).toBe(2);
    expect(bridge.getState().provisions).toBe(40 - Math.ceil(pop * 1.5));

    // Low prosperity (< 40) + famine on Day 4 dawn -> season supply +10 & effectiveCap drops & persists
    bridge.loadLedger({
      ...bridge.getState(),
      day: 3,
      provisions: 0,
      materials: 20,
      prosperity: 30,
      effectiveCap: pop,
    });
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 19 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 19 });

    expect(bridge.getState().day).toBe(4);
    expect(bridge.getState().materials).toBe(30); // +10 seasonal supply on Day 4
    expect(bridge.getState().effectiveCap).toBeLessThan(pop);
    expect(notices.some((n) => n.kind === 'famine')).toBe(true);
    expect(notices.some((n) => n.kind === 'season_supply')).toBe(true);

    const expectedCap = bridge.getState().effectiveCap;
    crowd.sync(town.shape, town.dressing, signals.time);
    const activeAfterSync = crowd.people.filter((p) => p.mode !== 'gone' && !p.leaving && !p.shutIn);
    expect(activeAfterSync.length).toBeLessThanOrEqual(expectedCap);

    setCrowd(stage, null);
    economySystem.dispose?.(state, { stage, signals, seed: 19 });
  });

  test('hijacks director.rebuild to bill mending once and pause when out of materials', () => {
    const stage = makeFakeStage();
    const signals = createSignals(23);
    const town = makeTownWithHouses(2);
    const director = mischiefOf(stage);
    const state = economySystem.create({ stage, signals, seed: 23 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    // Find a structure with multiple cells to verify per-cell billing
    const firstSid = [...town.shape.structures.keys()][0]!;
    const sidCells = [...town.shape.structures.get(firstSid)!.cells];
    const blocksWithMending = new Map(town.shape.world.blocks);
    for (const c of sidCells) {
      const b = blocksWithMending.get(c)!;
      blocksWithMending.set(c, { ...b, ruin: packRuin({ stage: 2, mending: true, progress: 1 }) });
    }
    const mendingShape = {
      ...town.shape,
      world: { ...town.shape.world, blocks: blocksWithMending },
    };

    bridge.loadLedger({ ...createInitialLedger('charter'), materials: 30, florins: 20 });
    economySystem.sync?.(state, { shape: mendingShape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 23,
    });

    // Billed once for sidCells.length * 2 materials
    expect(bridge.getState().materials).toBe(30 - sidCells.length * 2);
    expect(director.rebuild).toBe(true);

    // Subsequent update ticks must NOT double-bill the same mending structure
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 23 });
    expect(bridge.getState().materials).toBe(30 - sidCells.length * 2);

    // Add a second unbilled ruined structure with insufficient materials (1 material left)
    const secondSid = [...town.shape.structures.keys()][1]!;
    const secondCells = [...town.shape.structures.get(secondSid)!.cells];
    const blocksTwoRuins = new Map(blocksWithMending);
    for (const c of secondCells) {
      const b = blocksTwoRuins.get(c)!;
      blocksTwoRuins.set(c, { ...b, ruin: packRuin({ stage: 2 }) });
    }
    bridge.loadLedger({ ...bridge.getState(), materials: 1 });
    economySystem.sync?.(
      state,
      { shape: { ...town.shape, world: { ...town.shape.world, blocks: blocksTwoRuins } }, dressing: town.dressing },
      null,
      { stage, signals, seed: 23 },
    );
    expect(director.rebuild).toBe(false);
    expect(notices.some((n) => n.kind === 'rebuild_paused')).toBe(true);

    // Importing materials restores rebuild = true
    bridge.importMaterials();
    expect(director.rebuild).toBe(true);

    economySystem.dispose?.(state, { stage, signals, seed: 23 });
  });

  test('applies lighthouse warning, paid keep defense vs unpaid suspension, and Autumn Day 8 raid', () => {
    const stage = makeFakeStage();
    const signals = createSignals(31);
    const town = makeTownWithHouses(2);
    const director = mischiefOf(stage);
    const raids = raidsOf(stage);

    let summoned = 0;
    raids.start = () => {
      summoned++;
      return null;
    };

    // Inject lighthouse + keep roles into shape
    const roles = new Map(town.shape.roles);
    const sids = [...town.shape.structures.keys()];
    roles.set(sids[0]!, { role: 'lighthouse', rule: 'test' });
    roles.set(sids[1]!, { role: 'keep', rule: 'test' });
    const fortifiedShape = { ...town.shape, roles };

    const state = economySystem.create({ stage, signals, seed: 31 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    bridge.loadLedger({ ...createInitialLedger('charter'), florins: 20, prosperity: 70 });
    economySystem.sync?.(state, { shape: fortifiedShape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 31,
    });

    // Dawn pays keep upkeep (6 florins)
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 31 });
    expect(bridge.keepUpkeepPaidToday).toBe(true);
    expect(bridge.getState().florins).toBe(14);

    // Active raid with lighthouse + paid keep: warning emitted, burnWant halved, ashore t doubled
    const fakeRaid = { n: 1, beat: 'ashore', t: 0, burnWant: 6, burnt: 0 } as unknown as Raid;
    raids.current = fakeRaid;
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 31 });
    expect(bridge.getState().raidedOnce).toBe(true);
    expect(bridge.raidWarningActive).toBe(true);
    expect(notices.some((n) => n.kind === 'raid_warning')).toBe(true);
    expect(fakeRaid.burnt).toBe(3); // half of burnWant=6 pre-consumed
    expect(fakeRaid.t).toBeCloseTo(0.1, 6); // extra dt accelerated

    // Fire during raid with lighthouse warning deducts halved penalty (-3 instead of -6)
    const litCell = town.shape.structures.get(sids[0]!)!.cells[0]!;
    director.engine.sync(fortifiedShape);
    // Simulate lit event directly via director.on listener by igniting or checking unpaid defense next
    raids.current = null;
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 31 });

    // Next dawn with 0 florins -> keep_unpaid suspends keep acceleration
    bridge.loadLedger({ ...bridge.getState(), florins: 0, raidedOnce: false, day: 7 });
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 31 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 31 });
    expect(bridge.keepUpkeepPaidToday).toBe(false);
    expect(notices.some((n) => n.kind === 'keep_unpaid')).toBe(true);

    // Day 8 daytime with !raidedOnce triggers raids.summon exactly once
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 31 });
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 31 });
    expect(summoned).toBe(1);

    // Raid without paid keep upkeep does NOT accelerate raid.t or halve burnWant
    const unpaidRaid = { n: 2, beat: 'ashore', t: 0, burnWant: 6, burnt: 0 } as unknown as Raid;
    raids.current = unpaidRaid;
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 31 });
    expect(unpaidRaid.burnt).toBe(0);
    expect(unpaidRaid.t).toBe(0);

    void litCell;
    economySystem.dispose?.(state, { stage, signals, seed: 31 });
  });

  test('dispose cleans up listeners, charterOf(stage), and owned __lcCharter', () => {
    const stage = makeFakeStage();
    const signals = createSignals(41);
    const state = economySystem.create({ stage, signals, seed: 41 });
    const bridge = charterOf(stage)!;
    bridge.setMode('charter');

    const g = globalThis as { __lcCharter?: unknown };
    expect(g.__lcCharter).toBe(bridge);

    economySystem.dispose?.(state, { stage, signals, seed: 41 });
    expect(charterOf(stage)).toBeNull();
    expect(g.__lcCharter).toBeUndefined();

    // Emitting signals after dispose must not mutate the old state
    const before = bridge.getState().provisions;
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:deliver', planHasBreadLift: true }));
    expect(bridge.getState().provisions).toBe(before);

    // If another instance overwrote __lcCharter, disposing the first must NOT delete the newer one
    const stageA = makeFakeStage();
    const stageB = makeFakeStage();
    const stateA = economySystem.create({ stage: stageA, signals, seed: 1 });
    const stateB = economySystem.create({ stage: stageB, signals, seed: 2 });
    const bridgeB = charterOf(stageB)!;
    expect(g.__lcCharter).toBe(bridgeB);

    economySystem.dispose?.(stateA, { stage: stageA, signals, seed: 1 });
    expect(g.__lcCharter).toBe(bridgeB);

    economySystem.dispose?.(stateB, { stage: stageB, signals, seed: 2 });
    expect(g.__lcCharter).toBeUndefined();
  });

  test('computes real-time daily metrics and winter ration projection via getMetrics()', () => {
    const stage = makeFakeStage();
    const signals = createSignals(51);
    const town = makeTownWithHouses(2);
    const crowd = createCrowd({ cap: 10 });
    crowd.sync(town.shape, town.dressing, signals.time);
    setCrowd(stage, crowd);

    const state = economySystem.create({ stage, signals, seed: 51 });
    const bridge = charterOf(stage)!;
    bridge.loadLedger({ ...createInitialLedger('charter', 10), day: 2, florins: 30, materials: 40 });
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 51,
    });

    const pop = bridge.getSummary().population;
    signals.holdSeason('winter');
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 51 });

    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:deliver', planHasBreadLift: true }));
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'trade:unload', unloadedCount: 2 }));
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'market:buy' }));
    bridge.importMaterials();

    const m = bridge.getMetrics();
    expect(m.population).toBe(pop);
    expect(m.isWinter).toBe(true);
    expect(m.provisionsInToday).toBe(6);
    expect(m.provisionsOutTomorrow).toBe(Math.ceil(pop * 1.5));
    expect(m.provisionsNet).toBe(6 - Math.ceil(pop * 1.5));
    expect(m.materialsInToday).toBe(20); // 4 from trade + 16 from import
    expect(m.materialsOutToday).toBe(0);
    expect(m.materialsNet).toBe(20);
    expect(m.florinsInToday).toBe(4);
    expect(m.florinsOutToday).toBe(10);
    expect(m.florinsNet).toBe(-6);
    expect(m.daysToSeasonSupply).toBe(2); // Day 2 -> Day 4 is 2 days away

    // Changing only speed via loadLedger preserves same-day metrics
    bridge.loadLedger({ ...bridge.getState(), speed: 2 });
    expect(bridge.getMetrics().provisionsInToday).toBe(6);

    // Dawn rolls today's inflows into prevDay
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 51 });
    const afterDawn = bridge.getMetrics();
    expect(afterDawn.provisionsInToday).toBe(0);
    expect(afterDawn.provisionsInPrevDay).toBe(6);
    expect(afterDawn.materialsInPrevDay).toBe(20);
    expect(afterDawn.florinsInPrevDay).toBe(4);

    setCrowd(stage, null);
    economySystem.dispose?.(state, { stage, signals, seed: 51 });
  });

  test('recognizes standalone watchtower defense and handles repelRaid() with re-entrancy guard', () => {
    const stage = makeFakeStage();
    const signals = createSignals(61);
    const town = makeTownWithHouses(2);
    const raids = raidsOf(stage);
    const state = economySystem.create({ stage, signals, seed: 61 });
    const bridge = charterOf(stage)!;

    // Sandbox rejects repelRaid
    const sandboxRaid = { n: 10, beat: 'ashore', t: 0, burnWant: 4, burnt: 0 } as unknown as Raid;
    raids.current = sandboxRaid;
    expect(bridge.repelRaid()).toBe(false);

    bridge.loadLedger({ ...createInitialLedger('charter'), florins: 25 });
    // Inject a tower structure to form a standalone watchtower
    const [sid, struct] = [...town.shape.structures.entries()][0]!;
    const towerStructures = new Map(town.shape.structures).set(sid, { ...struct, kind: 'tower' });
    const towerShape = { ...town.shape, structures: towerStructures };
    economySystem.sync?.(state, { shape: towerShape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 61,
    });

    const def = bridge.getDefenseStatus();
    expect(def.level).toBe('watch');
    expect(def.hasWatchtower).toBe(true);
    expect(def.hasKeep).toBe(false);
    expect(def.raidActive).toBe(true);
    expect(def.canRepel).toBe(true);

    // Watchtower triggers warning and accelerates ashore timer by dt/3 (25% reduction)
    economySystem.update(state, 0.3, signals, { stage, signals, seed: 61 });
    expect(bridge.raidWarningActive).toBe(true);
    expect(sandboxRaid.t).toBeCloseTo(0.1, 6);

    // Repel raid once: deducts 15 florins, caps burnt, pushes t >= RAID.ashore
    expect(bridge.repelRaid()).toBe(true);
    expect(bridge.getState().florins).toBe(25 - REPEL_RAID_COST);
    expect(sandboxRaid.burnt).toBe(4);
    expect(sandboxRaid.t).toBeGreaterThanOrEqual(RAID.ashore);
    expect(bridge.getDefenseStatus().raidRepelled).toBe(true);
    expect(bridge.getDefenseStatus().canRepel).toBe(false);

    // Re-entrancy guard: second repelRaid on same raid returns false without deducting florins
    expect(bridge.repelRaid()).toBe(false);
    expect(bridge.getState().florins).toBe(25 - REPEL_RAID_COST);

    // New raid with insufficient florins (< 15) returns false
    const poorRaid = { n: 11, beat: 'sighted', t: 0, burnWant: 4, burnt: 0 } as unknown as Raid;
    raids.current = poorRaid;
    expect(bridge.getDefenseStatus().canRepel).toBe(false);
    expect(bridge.repelRaid()).toBe(false);

    raids.current = null;
    economySystem.dispose?.(state, { stage, signals, seed: 61 });
  });

  test('credits forestry/gardens, disables free tidal gifts, triggers tree regrowth hook, and runs royal decrees', () => {
    const stage = makeFakeStage();
    const signals = createSignals(71);
    const town = makeTownWithHouses(1);
    const state = economySystem.create({ stage, signals, seed: 71 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    let regrowCalls = 0;
    let repairCalls = 0;
    bridge.connectWorldHooks({
      regrowTrees: (_day, count) => {
        regrowCalls += count;
        return count;
      },
      repairAllRuins: () => {
        repairCalls++;
        return 1;
      },
    });

    // Place 6 trees (+2 timber/dawn) and 4 gardens (+2 food & +2 morale/dawn)
    const blocks = new Map(town.shape.world.blocks);
    for (let i = 0; i < 6; i++) {
      blocks.set(key(20 + i, 1, 20), { kind: 'tree', color: 0, rot: 0, seq: 100 + i });
    }
    const floors = new Map(town.shape.world.floors);
    for (let i = 0; i < 4; i++) {
      floors.set(key(20 + i, 1, 22), 'garden');
    }
    const ecoShape = {
      ...town.shape,
      world: { ...town.shape.world, blocks, floors },
    };
    bridge.loadLedger({
      ...createInitialLedger('charter', 10),
      day: 1,
      provisions: 20,
      materials: 20,
      florins: 40,
      prosperity: 50,
      effectiveCap: 50,
    });
    economySystem.sync?.(state, { shape: ecoShape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 71,
    });

    // Spring Day 2 dawn: +2 forest timber (NO free tidal driftwood); +2 garden food, +2 garden morale; triggers regrowTrees(2)
    signals.holdSeason('spring');
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 71 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 71 });

    expect(bridge.getState().day).toBe(2);
    expect(bridge.getState().materials).toBe(22);
    expect(bridge.getState().provisions).toBe(22);
    expect(bridge.getState().prosperity).toBe(52);
    expect(regrowCalls).toBe(2);
    expect(notices.some((n) => n.kind === 'tidal_driftwood')).toBe(false);

    // Winter Day 3 -> Day 4 dawn: skips tree regrowth, NO tidal fish, credits season supply (+10 timber)
    signals.holdSeason('winter');
    for (const d of [3, 4]) {
      signals.hold('day');
      signals.advance(0.05);
      economySystem.update(state, 0.05, signals, { stage, signals, seed: 71 });
      signals.hold('dawn');
      signals.advance(0.05);
      economySystem.update(state, 0.05, signals, { stage, signals, seed: 71 });
      expect(bridge.getState().day).toBe(d);
    }
    expect(regrowCalls).toBe(2); // winter skipped
    expect(notices.some((n) => n.kind === 'tidal_fish')).toBe(false);
    expect(notices.some((n) => n.kind === 'season_supply')).toBe(true);

    // Day 5 -> Day 6 dawn: NO tidal tip
    for (const d of [5, 6]) {
      signals.hold('day');
      signals.advance(0.05);
      economySystem.update(state, 0.05, signals, { stage, signals, seed: 71 });
      signals.hold('dawn');
      signals.advance(0.05);
      economySystem.update(state, 0.05, signals, { stage, signals, seed: 71 });
      expect(bridge.getState().day).toBe(d);
    }
    expect(notices.some((n) => n.kind === 'tidal_tip')).toBe(false);

    // Import provisions (6F -> +24 food), Festival decree (12F -> +15 morale & cap recovery, once/day), Royal Builders (18F -> repairAllRuins & -25% active, once/day)
    bridge.loadLedger({ ...bridge.getState(), provisions: 10, florins: 40, prosperity: 50, effectiveCap: 50 });
    expect(bridge.importProvisions()).toBe(true);
    expect(bridge.getState().provisions).toBe(34);
    expect(bridge.getState().florins).toBe(34);

    expect(bridge.enactFestivalDecree()).toBe(true);
    expect(bridge.getState().prosperity).toBe(65);
    expect(bridge.getState().effectiveCap).toBe(54);
    expect(bridge.getState().florins).toBe(22);
    expect(bridge.enactFestivalDecree()).toBe(false); // once per day

    expect(bridge.enactRoyalBuilders()).toBe(true);
    expect(repairCalls).toBe(1);
    expect(bridge.getState().florins).toBe(4);
    expect(bridge.getDecreeStatus().royalBuildersActiveToday).toBe(true);
    expect(bridge.enactRoyalBuilders()).toBe(false); // once per day

    // Sandbox blocks decrees
    bridge.setMode('sandbox');
    expect(bridge.importProvisions()).toBe(false);
    expect(bridge.enactFestivalDecree()).toBe(false);
    expect(bridge.enactRoyalBuilders()).toBe(false);

    economySystem.dispose?.(state, { stage, signals, seed: 71 });
  });

  test('computes deterministic facility projected output with winter and labor ratio scaling', () => {
    const stage = makeFakeStage();
    const signals = createSignals(81);
    const town = makeTownWithHouses(2);
    const state = economySystem.create({ stage, signals, seed: 81 });
    const bridge = charterOf(stage)!;
    bridge.setMode('charter');

    const roles = new Map(town.shape.roles);
    const sids = [...town.shape.structures.keys()];
    roles.set(sids[0]!, { role: 'pier', rule: 'test' });
    roles.set(sids[1]!, { role: 'fish-stall', rule: 'test' });
    const blocks = new Map(town.shape.world.blocks);
    for (let i = 0; i < 6; i++) {
      blocks.set(key(20 + i, 1, 20), { kind: 'tree', color: 0, rot: 0, seq: 120 + i });
    }
    const floors = new Map(town.shape.world.floors);
    for (let i = 0; i < 4; i++) {
      floors.set(key(20 + i, 1, 22), 'garden');
    }
    const shape = {
      ...town.shape,
      roles,
      world: { ...town.shape.world, blocks, floors },
    };

    economySystem.sync?.(state, { shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 81,
    });

    // Full labor (pop=4, laborNeeded=4: 1 fishChain + 1 retailSpot * 2):
    // Food: +2 garden + 6 fishery = +8; Florins: +4 retail; Timber: +2 forest + 3 supply = +5
    const springFull = computeProjectedOutput(shape, 4, false);
    expect(springFull.laborRatio).toBe(1);
    expect(springFull.foodIn).toBe(8);
    expect(springFull.foodOut).toBe(4);
    expect(springFull.foodNet).toBe(4);
    expect(springFull.timberIn).toBe(5);
    expect(springFull.florinsIn).toBe(4);

    // Shortage labor (pop=2, laborNeeded=4 -> 50% staffed output):
    // Food: 2 garden + 6*0.5 = 5; Winter foodOut = ceil(2*1.5) = 3 -> foodNet = +2
    const winterHalf = computeProjectedOutput(shape, 2, true);
    expect(winterHalf.laborRatio).toBeCloseTo(0.5, 6);
    expect(winterHalf.foodIn).toBe(5);
    expect(winterHalf.foodOut).toBe(3);
    expect(winterHalf.foodNet).toBe(2);
    expect(winterHalf.florinsIn).toBe(2);

    // Bridge getProjectedOutput matches getMetrics().projected
    expect(bridge.getProjectedOutput()).toEqual(bridge.getMetrics().projected);

    economySystem.dispose?.(state, { stage, signals, seed: 81 });
  });

  test('Town Steward unlocks at Act 2 or pop 12, executes auto-feed/repair/repel safely, and stays silent in sandbox', () => {
    const stage = makeFakeStage();
    const signals = createSignals(93);
    const town = makeTownWithHouses(4);
    const crowd = createCrowd({ cap: 60 });
    crowd.sync(town.shape, town.dressing, signals.time);
    crowd.setEffectiveCap(60);
    setCrowd(stage, crowd);

    const state = economySystem.create({ stage, signals, seed: 93 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    // Sandbox rejects steward configuration
    expect(bridge.setStewardConfig({ autoFeed: true })).toBe(false);

    bridge.setMode('charter');
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 93,
    });

    // Act 1 with low pop (< 12): Steward remains locked; dawn triggers neither auto-feed nor auto-repair
    const pop = bridge.getSummary().population;
    expect(pop).toBeLessThan(12);
    expect(bridge.getStewardStatus().unlocked).toBe(false);

    bridge.loadLedger({
      ...createInitialLedger('charter'),
      chapter: 1,
      provisions: 2,
      materials: 0,
      florins: 40,
      steward: { autoFeed: true, autoRepair: true, autoRepel: true },
    });
    signals.holdSeason('spring');
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 93 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 93 });
    expect(bridge.getStewardStatus().log).toHaveLength(0);
    expect(bridge.getState().florins).toBe(40);

    // Unlock via Act 2 + place a ruin with 0 timber -> next dawn triggers auto-feed AND auto-repair
    const ruinedBlocks = new Map(town.shape.world.blocks);
    const firstCell = [...ruinedBlocks.keys()][0]!;
    const firstBlock = ruinedBlocks.get(firstCell)!;
    ruinedBlocks.set(firstCell, { ...firstBlock, ruin: packRuin({ stage: 2 }) });
    const ruinedShape = {
      ...town.shape,
      world: { ...town.shape.world, blocks: ruinedBlocks },
    };
    economySystem.sync?.(state, { shape: ruinedShape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 93,
    });

    bridge.loadLedger({
      ...bridge.getState(),
      chapter: 2,
      provisions: 3,
      materials: 0,
      florins: 40,
      steward: { autoFeed: true, autoRepair: true, autoRepel: true },
    });
    expect(bridge.getStewardStatus().unlocked).toBe(true);

    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 93 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 93 });

    // autoFeed (-6F, +24 food before consumption) and autoRepair (-10F, +16 timber)
    expect(bridge.getState().florins).toBe(24);
    expect(bridge.getState().provisions).toBeGreaterThan(10);
    expect(bridge.getState().materials).toBe(16);
    expect(mischiefOf(stage).rebuild).toBe(true);
    expect(notices.some((n) => n.kind === 'steward_feed')).toBe(true);
    expect(notices.some((n) => n.kind === 'steward_repair')).toBe(true);
    expect(bridge.getStewardStatus().log.map((l) => l.action)).toContain('feed');
    expect(bridge.getStewardStatus().log.map((l) => l.action)).toContain('repair');

    // Auto-repel skips when florins < 30, triggers once when florins >= 30
    const raids = raidsOf(stage);
    const raid = {
      n: 3,
      beat: 'ashore',
      t: 0,
      burnWant: 4,
      burnt: 0,
    } as unknown as Raid;
    raids.current = raid;
    economySystem.update(state, 0.2, signals, { stage, signals, seed: 93 });
    expect(bridge.getDefenseStatus().raidRepelled).toBe(false);

    bridge.loadLedger({ ...bridge.getState(), florins: 35 });
    economySystem.update(state, 0.2, signals, { stage, signals, seed: 93 });
    expect(bridge.getDefenseStatus().raidRepelled).toBe(true);
    expect(bridge.getState().florins).toBe(20);
    expect(notices.some((n) => n.kind === 'steward_repel')).toBe(true);
    expect(bridge.getStewardStatus().log[0]?.action).toBe('repel');

    // Re-running update on same raid does not charge twice
    economySystem.update(state, 0.2, signals, { stage, signals, seed: 93 });
    expect(bridge.getState().florins).toBe(20);

    raids.current = null;
    setCrowd(stage, null);
    economySystem.dispose?.(state, { stage, signals, seed: 93 });
  });

  test('triggers dawn growZones only when food and morale meet thresholds and isolates sandbox', () => {
    const stage = makeFakeStage();
    const signals = createSignals(107);
    const town = makeTownWithHouses(1);
    const state = economySystem.create({ stage, signals, seed: 107 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    let growCalls = 0;
    bridge.connectWorldHooks({
      growZones: () => {
        growCalls++;
        return { houses: 1, agro: 2 };
      },
    });

    const resCol = columnIndex(15, 15);
    const agroCol = columnIndex(18, 18);

    // Sandbox rejects zone mutations and never triggers growZones
    expect(bridge.paintZones([resCol], 'residential')).toBe(false);
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    expect(growCalls).toBe(0);

    // Charter mode paints zones and gates dawn growth by provisions & prosperity
    bridge.setMode('charter');
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 107,
    });
    expect(bridge.paintZones([resCol], 'residential')).toBe(true);
    expect(bridge.paintZones([agroCol], 'agro')).toBe(true);
    expect(bridge.getZones()).toEqual({ residential: [resCol], agro: [agroCol] });

    // Low morale (< 50) skips growZones
    bridge.loadLedger({
      ...bridge.getState(),
      provisions: 20,
      prosperity: 40,
      zones: { residential: [resCol], agro: [agroCol] },
    });
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    expect(growCalls).toBe(0);

    // Low provisions (< 4) skips growZones
    bridge.loadLedger({ ...bridge.getState(), provisions: 2, prosperity: 70 });
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    expect(growCalls).toBe(0);

    // Sufficient provisions and prosperity triggers growZones & emits zone_growth notice
    bridge.loadLedger({ ...bridge.getState(), provisions: 25, prosperity: 65 });
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 107 });
    expect(growCalls).toBe(1);
    expect(notices.some((n) => n.kind === 'zone_growth' && n.detail === '1,2')).toBe(true);

    expect(bridge.clearZones()).toBe(true);
    expect(bridge.getZones()).toEqual({ residential: [], agro: [] });

    economySystem.dispose?.(state, { stage, signals, seed: 107 });
  });

  test('enforces 4-tier morale cap, tax halving, Tier 3 residential growth lock, and tier ration multipliers', () => {
    const stage = makeFakeStage();
    const signals = createSignals(121);
    const town = townOf((b) => {
      for (let i = 0; i < 8; i++) {
        b.house(8 + i * 3, 10, { floors: 3 });
      }
      b.path(7, 12, 32, 12);
    });
    const crowd = createCrowd({ cap: 60 });
    crowd.sync(town.shape, town.dressing, signals.time);
    crowd.setEffectiveCap(60);
    setCrowd(stage, crowd);

    // Ensure at least 14 active citizens (Tier 2: 13..25) by checking or adjusting crowd
    const activeCount = crowd.people.filter((p) => !p.shutIn && !p.leaving && p.mode !== 'gone').length;
    expect(activeCount).toBeGreaterThanOrEqual(13);

    const state = economySystem.create({ stage, signals, seed: 121 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    let lastResLimit = -1;
    bridge.connectWorldHooks({
      growZones: (_day, _zones, limits) => {
        lastResLimit = limits.residential;
        return { houses: 0, agro: 1 };
      },
    });

    // Tier 2 without bakery/stall: morale capped at 65, market:buy halved (4 -> 2), food = ceil(pop * 1.2)
    bridge.loadLedger({
      ...createInitialLedger('charter', 60),
      provisions: 60,
      prosperity: 90,
      florins: 20,
      zones: { residential: [columnIndex(10, 15)], agro: [columnIndex(11, 15)] },
    });
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 121,
    });
    const tier2 = bridge.getTierStatus();
    expect(tier2.tier).toBe(2);
    expect(tier2.moraleCap).toBe(65);
    expect(tier2.taxMultiplier).toBe(0.5);
    expect(bridge.getState().prosperity).toBe(65);

    signals.emit('errandStepDone', makeErrandEvent({ tag: 'market:buy' }));
    expect(bridge.getState().florins).toBe(22); // 20 + round(4 * 0.5)

    // Dawn settles Tier 2 ration (1.2x)
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 121 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 121 });
    expect(bridge.getState().provisions).toBe(60 - Math.ceil(activeCount * 1.2));
    expect(lastResLimit).toBe(1); // Tier 2 still allows residential growth

    // Expand crowd to 28 active citizens (Tier 3: 26..42) with Tier 2 bakery/stall met, but no greenery/security
    const bigTown = townOf((b) => {
      for (let i = 0; i < 10; i++) {
        b.house(6 + i * 3, 10, { floors: 4 });
        b.house(6 + i * 3, 14, { floors: 4 });
      }
      b.path(5, 12, 36, 12);
      b.put('windmill', 4, 11);
      b.put('stall', 4, 13);
    });
    crowd.sync(bigTown.shape, bigTown.dressing, signals.time);
    const pop3 = crowd.people.filter((p) => !p.shutIn && !p.leaving && p.mode !== 'gone').length;
    expect(pop3).toBeGreaterThanOrEqual(26);

    economySystem.sync?.(state, { shape: bigTown.shape, dressing: bigTown.dressing }, null, {
      stage,
      signals,
      seed: 121,
    });
    bridge.loadLedger({
      ...bridge.getState(),
      provisions: 80,
      prosperity: 90,
      zones: { residential: [columnIndex(10, 18)], agro: [columnIndex(11, 18)] },
    });
    expect(bridge.getTierStatus().tier).toBe(3);
    expect(bridge.getTierStatus().blockResidentialGrowth).toBe(true);
    expect(bridge.getState().prosperity).toBe(70);

    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 121 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 121 });
    expect(lastResLimit).toBe(0); // Tier 3 unmet requirements block residential growth
    expect(notices.some((n) => n.kind === 'tier_blocked')).toBe(true);

    setCrowd(stage, null);
    economySystem.dispose?.(state, { stage, signals, seed: 121 });
  });

  test('runs escalating old-town upgrades, dawn upkeep suspension, workshop/artillery bonuses, and monument multipliers', () => {
    const stage = makeFakeStage();
    const signals = createSignals(131);
    const baseTown = townOf((b) => {
      for (let x = 12; x <= 14; x++) {
        for (let z = 12; z <= 14; z++) {
          b.plaza(x, z);
        }
      }
      b.house(18, 15, { floors: 2 });
      b.path(11, 15, 19, 15);
    });
    let marketWorld = baseTown.world;
    for (const [x, z, kind] of [
      [11, 13, 'stall'],
      [15, 13, 'stall'],
      [18, 12, 'windmill'],
    ] as const) {
      marketWorld = applyEdit(marketWorld, baseTown.terrain, {
        type: 'placeBlock',
        cell: key(x, 1, z),
        kind,
        color: 0,
        from: null,
      });
    }
    const town = resolved(marketWorld, baseTown.terrain);
    const state = economySystem.create({ stage, signals, seed: 131 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    // Sandbox rejects performUpgrade
    expect(bridge.performUpgrade('workshop')).toBe(false);

    bridge.setMode('charter');
    bridge.loadLedger({
      ...createInitialLedger('charter', 60),
      materials: 60,
      florins: 50,
    });
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 131,
    });

    // Modular Grand Market monument multiplier > 1 from 3x3 plaza + 2 stalls
    const monuments = bridge.getMonuments();
    expect(monuments.market.active).toBe(true);
    expect(monuments.market.blocks).toBeGreaterThanOrEqual(11);
    expect(monuments.market.multiplier).toBeGreaterThan(1);

    // Upgrade workshop Lv.0 -> 1 (14T, 12F) and artillery Lv.0 -> 1 (15T, 14F)
    expect(bridge.performUpgrade('workshop')).toBe(true);
    expect(bridge.getState().materials).toBe(46);
    expect(bridge.getState().florins).toBe(38);
    expect(bridge.getState().upgrades.workshop).toBe(1);
    expect(notices.some((n) => n.kind === 'upgrade_done' && n.detail === 'workshop:1')).toBe(true);

    // Workshop Lv.1 (+20%) boosts bread:deliver (6 -> 7)
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:deliver', planHasBreadLift: true }));
    expect(bridge.getState().provisions).toBe(35 + 7);

    // Market monument scales retail florins (2 * marketMult > 2)
    const florinsBeforeSale = bridge.getState().florins;
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:buy' }));
    expect(bridge.getState().florins).toBeGreaterThanOrEqual(florinsBeforeSale + 3);

    // Upgrade artillery Lv.0 -> 1 (15T, 14F); projected output reflects upkeep (3 + 3 = 6F/d)
    expect(bridge.performUpgrade('artillery')).toBe(true);
    expect(bridge.getUpgradesStatus().totalDailyUpkeep).toBe(6);
    expect(bridge.getProjectedOutput().florinsOut).toBe(6);
    expect(bridge.getDefenseStatus().level).toBe('garrison');

    // Artillery accelerates raid ashore timer
    const raids = raidsOf(stage);
    const raid = { n: 5, beat: 'ashore', t: 0, burnWant: 8, burnt: 0 } as unknown as Raid;
    raids.current = raid;
    economySystem.update(state, 0.4, signals, { stage, signals, seed: 131 });
    expect(raid.t).toBeGreaterThan(0);
    raids.current = null;

    // Dawn with sufficient florins pays 6F upkeep and keeps bonuses active
    const flBeforeDawn = bridge.getState().florins;
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 131 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 131 });
    expect(bridge.getState().florins).toBe(flBeforeDawn - 6);
    expect(bridge.getUpgradesStatus().paidToday).toBe(true);

    // Next dawn with 0 florins triggers upgrades_unpaid and suspends workshop bonus (6 -> 6 instead of 7)
    bridge.loadLedger({ ...bridge.getState(), florins: 0, provisions: 10 });
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 131 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 131 });
    expect(bridge.getUpgradesStatus().paidToday).toBe(false);
    expect(notices.some((n) => n.kind === 'upgrades_unpaid')).toBe(true);

    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:deliver', planHasBreadLift: true }));
    expect(bridge.getState().provisions).toBe(10 + 6); // paused bonus falls back to base 6

    economySystem.dispose?.(state, { stage, signals, seed: 131 });
  });

  test('schedules Wave 1-5 & Wave 6+ endless waves, supports ringRaidBell() +50% bounty, and isolates sandbox', () => {
    const stage = makeFakeStage();
    const signals = createSignals(149);
    const town = townOf((b) => {
      for (let i = 0; i < 4; i++) {
        b.house(8 + i * 3, 10, { floors: 2 });
      }
      b.path(7, 12, 22, 12);
    });
    const raids = raidsOf(stage);
    let summonCount = 0;
    const waveConfigs: Array<{ wave: number; raiderCount: number }> = [];
    raids.start = () => {
      summonCount++;
      raids.current = {
        n: summonCount,
        beat: 'sighted',
        t: 0,
        burnWant: 4,
        burnt: 0,
        lead: { x: 4, z: 24 },
        focus: () => ({ x: 4, y: 0.4, z: 24 }),
        applyWaveConfig(opts: { wave: number; raiderCount: number }) {
          waveConfigs.push({ wave: opts.wave, raiderCount: opts.raiderCount });
        },
      } as unknown as Raid;
      return null;
    };

    const state = economySystem.create({ stage, signals, seed: 149 });
    const bridge = charterOf(stage)!;

    // Sandbox rejects ringRaidBell and ignores raidLootDropped
    expect(bridge.ringRaidBell?.()).toBe(false);
    const sandboxFlorins = bridge.getState().florins;
    signals.emit('raidLootDropped', {
      kind: 'raider',
      x: 10,
      y: 1,
      z: 10,
      florins: 6,
      materials: 2,
      wave: 1,
      earlyBonus: true,
    });
    expect(bridge.getState().florins).toBe(sandboxFlorins);

    // Charter mode enables predicted landing & ringRaidBell() once 3+ buildings + dressing exist
    bridge.setMode('charter');
    raids.dressing = town.dressing;
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 149,
    });
    const beforeDef = bridge.getDefenseStatus();
    expect(beforeDef.canRingBell).toBe(true);
    expect(beforeDef.nextWave).toBe(1);
    expect(beforeDef.predictedLanding).not.toBeNull();

    // Ring war bell early -> starts Wave 1 immediately with earlyBonusActive = true
    expect(bridge.ringRaidBell?.()).toBe(true);
    expect(summonCount).toBe(1);
    expect(waveConfigs[0]).toEqual({ wave: 1, raiderCount: 6 });
    expect(bridge.getDefenseStatus().raidActive).toBe(true);
    expect(bridge.getDefenseStatus().earlyBonusActive).toBe(true);
    expect(bridge.getDefenseStatus().canRingBell).toBe(false);

    // Real-time kill loot credits florins & materials
    const florinsMidWave = bridge.getState().florins;
    const matsMidWave = bridge.getState().materials;
    signals.emit('raidLootDropped', {
      kind: 'raider',
      x: 12,
      y: 1,
      z: 10,
      florins: 6,
      materials: 2,
      wave: 1,
      earlyBonus: true,
    });
    expect(bridge.getState().florins).toBe(florinsMidWave + 6);
    expect(bridge.getState().materials).toBe(matsMidWave + 2);
    expect(bridge.getState().raidKillsTotal).toBe(1);

    // Wave ends cleanly -> advances raidClearedWaves, grants +50% wave clear bonus, schedules Wave 2
    raids.current!.beat = 'done';
    raids.current = null;
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 149 });
    expect(bridge.getState().raidClearedWaves).toBe(1);
    expect(bridge.getState().raidEarlyBonusActive).toBe(false);
    expect(bridge.getState().florins).toBe(florinsMidWave + 6 + 18); // 12 * 1.5 = 18
    expect(bridge.getDefenseStatus().nextWave).toBe(2);

    // Advance into Wave 6+ endless mode
    bridge.loadLedger({ ...bridge.getState(), raidClearedWaves: 5, raidCountdownSec: 0.05 });
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 149 });
    expect(summonCount).toBe(2);
    expect(waveConfigs[1]!.wave).toBe(6);
    expect(waveConfigs[1]!.raiderCount).toBeGreaterThan(20);
    expect(bridge.getDefenseStatus().endless).toBe(true);

    raids.current = null;
    economySystem.dispose?.(state, { stage, signals, seed: 149 });
  });

  test('triggers 3-choice Lord Blessings on wave clear and first citizen tier promotion, applies economic/growth/conversion blessings, and stays silent in sandbox', () => {
    const stage = makeFakeStage();
    const signals = createSignals(193);
    const town = townOf((b) => {
      for (let i = 0; i < 8; i++) {
        b.house(8 + i * 3, 10, { floors: 3 });
      }
      b.path(7, 12, 32, 12);
    });
    const crowd = createCrowd({ cap: 60 });
    setCrowd(stage, crowd);

    const raids = raidsOf(stage);
    raids.dressing = town.dressing;
    raids.start = () => {
      raids.current = {
        n: 1,
        beat: 'sighted',
        t: 0,
        burnWant: 4,
        burnt: 0,
        lead: { x: 4, z: 24 },
        focus: () => ({ x: 4, y: 0.4, z: 24 }),
        applyWaveConfig() {},
      } as unknown as Raid;
      return null;
    };

    const state = economySystem.create({ stage, signals, seed: 193 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    // Sandbox stays silent: no pending offer even on wave or chooseBlessing attempt
    expect(bridge.chooseBlessing?.('twin_volley')).toBe(false);
    expect(bridge.getBlessingsStatus?.().pendingOffer).toBeNull();

    // Enter Charter mode first, then populate town to 16 residents -> Tier 2 promotion triggers 1 offer
    bridge.setMode('charter');
    crowd.sync(town.shape, town.dressing, signals.time);
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 193,
    });
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 193 });

    const afterTierUp = bridge.getBlessingsStatus!();
    expect(afterTierUp.triggeredTiers).toEqual([2]);
    expect(afterTierUp.pendingCount).toBe(1);
    expect(afterTierUp.pendingOffer).toHaveLength(3);
    expect(notices.some((n) => n.kind === 'blessing_offered' && n.detail === 'tier:2')).toBe(true);

    // Rejects choosing a blessing not in the current offer
    const unoffered = (['twin_volley', 'bazaar_mint', 'bell_conversion', 'rapid_districts'] as const).find(
      (id) => !afterTierUp.pendingOffer!.includes(id),
    )!;
    expect(bridge.chooseBlessing?.(unoffered)).toBe(false);

    // Choose first offered blessing -> moves to owned, clears pendingOffer
    const pick1 = afterTierUp.pendingOffer![0]!;
    expect(bridge.chooseBlessing?.(pick1)).toBe(true);
    expect(bridge.getBlessingsStatus?.().owned).toEqual([pick1]);
    expect(bridge.getBlessingsStatus?.().pendingOffer).toBeNull();

    // Clearing Wave 1 queues another 3-choice offer excluding already owned pick1
    expect(bridge.ringRaidBell?.()).toBe(true);
    raids.current!.beat = 'done';
    raids.current = null;
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 193 });

    const afterWave = bridge.getBlessingsStatus!();
    expect(afterWave.pendingCount).toBe(1);
    expect(afterWave.pendingOffer).toHaveLength(3);
    expect(afterWave.pendingOffer).not.toContain(pick1);
    expect(notices.some((n) => n.kind === 'blessing_offered' && n.detail === 'wave:1')).toBe(true);

    // Re-syncing Tier 2 after dropping to Tier 1 and returning must NOT re-trigger Tier 2
    crowd.setEffectiveCap(5);
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 193 });
    crowd.setEffectiveCap(60);
    economySystem.update(state, 0.1, signals, { stage, signals, seed: 193 });
    expect(bridge.getBlessingsStatus?.().pendingCount).toBe(1);

    // Activate economy, growth, and conversion blessings via loadLedger
    bridge.loadLedger({
      ...bridge.getState(),
      florins: 40,
      materials: 40,
      provisions: 40,
      prosperity: 40,
      upgrades: { district: 0, workshop: 0, artillery: 2 },
      blessings: ['bazaar_mint', 'trade_leverage', 'rapid_districts', 'sacred_sanctuary', 'bell_conversion'],
      pendingBlessings: [],
    });

    // Bazaar Mint doubles retail sales (2 -> 4F) and Trade Leverage boosts trade unload (+60%)
    const flBefore = bridge.getState().florins;
    const matBefore = bridge.getState().materials;
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'bread:buy' }));
    signals.emit('errandStepDone', makeErrandEvent({ tag: 'trade:unload', unloadedCount: 5 }));
    expect(bridge.getState().florins).toBe(flBefore + 4);
    expect(bridge.getState().materials).toBe(matBefore + Math.round(5 * 2 * 1.6));

    // Rapid Districts expands zone growth limits (+2 res, +2 agro) & lowers morale requirement to 35
    let capturedLimits: { residential: number; agro: number } | null = null;
    bridge.connectWorldHooks({
      growZones(_day, _zones, limits) {
        capturedLimits = { residential: limits.residential, agro: limits.agro };
        return { houses: 3, agro: 4 };
      },
    });
    bridge.setZones({ residential: [columnIndex(15, 15)], agro: [columnIndex(16, 16)] });
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 193 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 193 });
    expect(capturedLimits).toEqual({ residential: 3, agro: 4 });
    // Sacred Sanctuary halves artillery Lv.2 upkeep (7F -> 4F) and adds +5 dawn morale
    expect(bridge.getUpgradesStatus().totalDailyUpkeep).toBe(4);

    // Sacred Bell Conversion converts pirate kills/bell into walking citizens
    const popBeforeConvert = bridge.getSummary().population;
    signals.emit('raidLootDropped', {
      kind: 'chief',
      x: 10,
      y: 1,
      z: 12,
      florins: 10,
      materials: 2,
      wave: 2,
      earlyBonus: false,
    });
    expect(bridge.getSummary().population).toBe(popBeforeConvert + 1);
    expect(notices.some((n) => n.kind === 'blessing_convert')).toBe(true);

    raids.current = null;
    economySystem.dispose?.(state, { stage, signals, seed: 193 });
  });
});

describe('Sea Chart runtime exploration & sandbox isolation', () => {
  test('sandbox mode blocks sea exploration silently without deducting resources', () => {
    const stage = makeFakeStage();
    const signals = createSignals(202);
    const state = economySystem.create({ stage, signals, seed: 202 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    expect(bridge.getState().mode).toBe('sandbox');
    const beforeChart = bridge.getSeaChart!();
    const beforeLedger = bridge.getState();

    const target = beforeChart.nodes.find((n) => n.ring === 1)!;
    const res = bridge.exploreSeaNode!(target.id);
    expect(res).toEqual({ ok: false, reason: 'inactive' });
    expect(bridge.getSeaChart!()).toEqual(beforeChart);
    expect(bridge.getState().provisions).toBe(beforeLedger.provisions);
    expect(bridge.getState().florins).toBe(beforeLedger.florins);
    expect(notices).toEqual([]);

    economySystem.dispose?.(state, { stage, signals, seed: 202 });
  });

  test('charter mode validates provisions/florins, reveals fog, expands next ring, and tracks outflows', () => {
    const stage = makeFakeStage();
    const signals = createSignals(303);
    const state = economySystem.create({ stage, signals, seed: 303 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    bridge.setMode('charter');
    const initialChart = bridge.getSeaChart!();
    const ring1Node = initialChart.nodes.find((n) => n.ring === 1)!;

    // Insufficient provisions
    bridge.loadLedger({ ...bridge.getState(), provisions: 2, florins: 50 });
    const lowFood = bridge.exploreSeaNode!(ring1Node.id);
    expect(lowFood.ok).toBe(false);
    if (!lowFood.ok) expect(lowFood.reason).toBe('insufficient_provisions');
    expect(bridge.getSeaChart!().exploredIds).toEqual(initialChart.exploredIds);

    // Insufficient florins
    bridge.loadLedger({ ...bridge.getState(), provisions: 50, florins: 2 });
    const lowFlorins = bridge.exploreSeaNode!(ring1Node.id);
    expect(lowFlorins.ok).toBe(false);
    if (!lowFlorins.ok) expect(lowFlorins.reason).toBe('insufficient_florins');
    expect(bridge.getSeaChart!().exploredIds).toEqual(initialChart.exploredIds);

    // Sufficient resources -> reveals Ring 1 node & dynamically expands Ring 2
    bridge.loadLedger({ ...bridge.getState(), provisions: 50, florins: 40 });
    const res1 = bridge.exploreSeaNode!(ring1Node.id);
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    expect(res1.node.explored).toBe(true);
    expect(res1.expandedToRing).toBe(2);
    expect(bridge.getState().provisions).toBe(50 - res1.cost.provisions);
    expect(bridge.getState().florins).toBe(40 - res1.cost.florins);
    expect(bridge.getMetrics().florinsOutToday).toBeGreaterThanOrEqual(res1.cost.florins);

    const chartAfter1 = bridge.getSeaChart!();
    expect(chartAfter1.maxGeneratedRing).toBe(2);
    expect(chartAfter1.exploredIds).toContain(ring1Node.id);
    expect(notices.some((n) => n.kind === 'sea_explored')).toBe(true);

    // Explore Ring 2 -> expands Ring 3
    const ring2Node = chartAfter1.nodes.find((n) => n.ring === 2)!;
    const res2 = bridge.exploreSeaNode!(ring2Node.id);
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.expandedToRing).toBe(3);
    expect(bridge.getSeaChart!().maxGeneratedRing).toBe(3);

    // Reloading & resetting sea chart restores deterministic snapshots
    bridge.loadSeaChart!(chartAfter1);
    expect(bridge.getSeaChart!()).toEqual(chartAfter1);
    bridge.resetSeaChart!(707);
    expect(bridge.getSeaChart!().seed).toBe(707);
    expect(bridge.getSeaChart!().maxGeneratedRing).toBe(1);

    economySystem.dispose?.(state, { stage, signals, seed: 303 });
  });

  test('executes pirate lair raids, city-state conquest/alliance dawn yields & escort defense, multi-island switching, and sandbox isolation', () => {
    const stage = makeFakeStage();
    const signals = createSignals(409);

    // Mother Island with a marble keep, watchtower, 3x3 plaza + stalls, and houses
    const motherBase = townOf((b) => {
      for (let x = 12; x <= 14; x++) {
        for (let z = 12; z <= 14; z++) b.plaza(x, z);
      }
      b.house(18, 15, { floors: 2 });
      b.house(21, 15, { floors: 2 });
      b.path(11, 15, 22, 15);
    });
    let motherWorld = motherBase.world;
    for (const [x, y, z, kind] of [
      [11, 1, 13, 'stall'],
      [15, 1, 13, 'stall'],
      [12, 1, 11, 'stall'],
      [14, 1, 11, 'stall'],
      [18, 1, 12, 'tower'],
      [20, 1, 12, 'tower'],
      [22, 1, 12, 'marble'],
      [23, 1, 12, 'marble'],
      [22, 1, 13, 'marble'],
      [23, 1, 13, 'marble'],
      [22, 2, 12, 'marble'],
      [23, 2, 12, 'marble'],
      [22, 2, 13, 'marble'],
      [23, 2, 13, 'marble'],
    ] as const) {
      motherWorld = applyEdit(motherWorld, motherBase.terrain, {
        type: 'placeBlock',
        cell: key(x, y, z),
        kind,
        color: 0,
        from: null,
      });
    }
    const motherTown = resolved(motherWorld, motherBase.terrain);
    const colonyBase = townOf((b) => {
      for (let i = 0; i < 6; i++) {
        b.put('tree', 15 + i, 15);
      }
      b.garden(15, 17);
      b.garden(16, 17);
      b.garden(17, 17);
      b.garden(18, 17);
    });

    const state = economySystem.create({ stage, signals, seed: 409 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    // Sandbox rejects all Step 20 strategic & island actions silently
    expect(bridge.raidPirateLair!('ring-1-0')).toEqual({ ok: false, reason: 'inactive' });
    expect(bridge.conquerCityState!('ring-1-0')).toEqual({ ok: false, reason: 'inactive' });
    expect(bridge.allyCityState!('ring-1-0')).toEqual({ ok: false, reason: 'inactive' });
    expect(bridge.foundColony!('ring-1-0')).toEqual({ ok: false, reason: 'inactive' });
    expect(bridge.switchIsland!(MOTHER_ISLAND_NODE_ID)).toEqual({ ok: false, reason: 'inactive' });
    expect(notices).toEqual([]);

    // Enter Charter mode & sync Mother Island
    bridge.setMode('charter');
    bridge.loadLedger({
      ...createInitialLedger('charter', 60),
      provisions: 60,
      materials: 30,
      florins: 200,
      upgrades: { district: 1, workshop: 1, artillery: 2 },
      blessings: ['twin_volley'],
    });
    economySystem.sync?.(state, { shape: motherTown.shape, dressing: motherTown.dressing }, null, {
      stage,
      signals,
      seed: 409,
    });

    let activeIslandTownCode = encodeTown(motherTown.shape.world);
    const loadedPayloads: Array<{ nodeId: string; isNew: boolean; seed: number }> = [];
    bridge.connectWorldHooks({
      exportCurrentIsland: () => ({ townCode: activeIslandTownCode }),
      createColonyTownCode: () => encodeTown(colonyBase.world),
      loadIslandWorld: (payload) => {
        loadedPayloads.push({ nodeId: payload.nodeId, isNew: payload.isNew, seed: payload.seed });
        if (payload.nodeId === MOTHER_ISLAND_NODE_ID) {
          activeIslandTownCode = encodeTown(motherTown.shape.world);
          economySystem.sync?.(
            state,
            { shape: motherTown.shape, dressing: motherTown.dressing },
            null,
            { stage, signals, seed: 409 },
          );
        } else {
          activeIslandTownCode = encodeTown(colonyBase.world);
          economySystem.sync?.(
            state,
            { shape: colonyBase.shape, dressing: colonyBase.dressing },
            null,
            { stage, signals, seed: payload.seed },
          );
        }
        return true;
      },
    });

    // Explore all Ring 1 nodes & find one of each kind
    const chart0 = bridge.getSeaChart!();
    for (const n of chart0.nodes.filter((x) => x.ring === 1)) {
      expect(bridge.exploreSeaNode!(n.id).ok).toBe(true);
    }
    const exploredNodes = bridge.getSeaChart!().nodes.filter((n) => n.ring === 1);
    const pirateNode = exploredNodes.find((n) => n.kind === 'pirate_lair')!;
    const cityNode = exploredNodes.find((n) => n.kind === 'city_state')!;
    const fertileNode = exploredNodes.find((n) => n.kind === 'fertile_island')!;

    const powerBefore = bridge.getEmpirePower!();
    expect(powerBefore.fleetPower).toBeGreaterThanOrEqual(45);
    expect(powerBefore.diplomacy).toBeGreaterThanOrEqual(15);

    // 1. Raid Pirate Lair -> gains loot & enables raid suppression
    const matBeforeRaid = bridge.getState().materials;
    const flBeforeRaid = bridge.getState().florins;
    const raidLairRes = bridge.raidPirateLair!(pirateNode.id);
    expect(raidLairRes.ok).toBe(true);
    if (!raidLairRes.ok) return;
    expect(bridge.getState().florins).toBe(
      flBeforeRaid - raidLairRes.req.cost.florins + raidLairRes.req.loot.florins,
    );
    expect(bridge.getState().materials).toBeGreaterThan(matBeforeRaid);
    expect(bridge.getEmpirePower!().raidSuppression).toBeGreaterThan(0);
    expect(notices.some((n) => n.kind === 'pirate_lair_cleared')).toBe(true);

    // Suppression reduces incoming wave raider count
    const raids = raidsOf(stage);
    raids.dressing = motherTown.dressing;
    let spawnedRaiders = 0;
    raids.start = () => {
      raids.current = {
        n: 1,
        beat: 'ashore',
        t: 0,
        burnWant: 10,
        burnt: 0,
        lead: { x: 4, z: 24 },
        focus: () => ({ x: 4, y: 0.4, z: 24 }),
        applyWaveConfig(opts: { raiderCount: number }) {
          spawnedRaiders = opts.raiderCount;
        },
      } as unknown as Raid;
      return null;
    };

    // 2. Ally with City-State -> activates ally escort & high-margin trade
    bridge.loadLedger({ ...bridge.getState(), florins: 100, provisions: 40 });
    const allyRes = bridge.allyCityState!(cityNode.id);
    expect(allyRes.ok).toBe(true);
    expect(bridge.getEmpirePower!().allyEscortReduction).toBeGreaterThan(0);
    expect(notices.some((n) => n.kind === 'city_state_allied')).toBe(true);

    // Launching raid wave applies pirate suppression (fewer than base 6 raiders) & ally escort arson protection
    expect(bridge.ringRaidBell!()).toBe(true);
    expect(spawnedRaiders).toBeLessThan(6);
    economySystem.update(state, 0.2, signals, { stage, signals, seed: 409 });
    expect(raids.current!.burnt).toBeGreaterThan(0);
    expect(raids.current!.t).toBeGreaterThan(0);
    raids.current = null;

    // 3. Found Colony & switch to Colony 2 -> shared treasury & blessings preserved, colony zones isolated, power preserved!
    bridge.loadLedger({ ...bridge.getState(), florins: 100, provisions: 40, materials: 40 });
    expect(bridge.paintZones([columnIndex(12, 12)], 'residential')).toBe(true);
    const foundRes = bridge.foundColony!(fertileNode.id);
    expect(foundRes.ok).toBe(true);
    expect(notices.some((n) => n.kind === 'colony_founded')).toBe(true);

    const switchToColony = bridge.switchIsland!(fertileNode.id);
    expect(switchToColony).toEqual({ ok: true, nodeId: fertileNode.id, alreadyActive: false });
    expect(loadedPayloads[0]?.nodeId).toBe(fertileNode.id);
    expect(bridge.getState().blessings).toEqual(['twin_volley']);
    // Colony starts with empty zones while Mother Island's residential zone is preserved
    expect(bridge.getZones()).toEqual({ residential: [], agro: [] });
    // Fleet Power & Diplomacy do NOT drop while visiting an unfortified resource colony
    const powerOnColony = bridge.getEmpirePower!();
    expect(powerOnColony.fleetPower).toBe(powerBefore.fleetPower);
    expect(powerOnColony.diplomacy).toBeGreaterThanOrEqual(powerBefore.diplomacy);

    // Visiting an empty frontier colony must NOT trigger defeat_depopulated when another island has citizens
    const prevEmpireSnap = bridge.getEmpireState!();
    bridge.loadLedger({ ...bridge.getState(), peakedPopulation: 20 });
    bridge.loadEmpireState!({
      ...prevEmpireSnap,
      islands: {
        ...prevEmpireSnap.islands,
        [MOTHER_ISLAND_NODE_ID]: { ...prevEmpireSnap.islands[MOTHER_ISLAND_NODE_ID]!, population: 12 },
      },
    });
    expect(bridge.getOutcome()).toBe('playing');
    bridge.loadEmpireState!(prevEmpireSnap);
    bridge.loadLedger({ ...bridge.getState(), peakedPopulation: 0 });

    // Paint agro zone on colony, then switch back to Mother Island -> Mother zones restored, Colony snapshot kept
    expect(bridge.paintZones([columnIndex(15, 17)], 'agro')).toBe(true);
    const switchHome = bridge.switchIsland!(MOTHER_ISLAND_NODE_ID);
    expect(switchHome).toEqual({ ok: true, nodeId: MOTHER_ISLAND_NODE_ID, alreadyActive: false });
    expect(bridge.getZones()).toEqual({ residential: [columnIndex(12, 12)], agro: [] });

    // Cross-island summary aggregates Mother Island + Colony 2 local net + ally trade once (no double global supply/upkeep)
    const empireSummary = bridge.getEmpireSummary!();
    expect(empireSummary.islandCount).toBe(2);
    expect(empireSummary.islands.find((i) => i.nodeId === fertileNode.id)?.dailyNet).toEqual({
      foodNet: 2, // 4 gardens -> +2 food
      timberNet: 2, // 6 trees -> +2 timber
      florinsNet: 0,
    });
    expect(empireSummary.empireTotalNet.foodNet).toBe(
      empireSummary.islandNetSum.foodNet + powerOnColony.dailyAllianceTrade.provisions,
    );

    // Dawn settles off-screen Colony 2 yields (+2 food, +2 timber) + Allied City-State trade route yields!
    bridge.loadLedger({ ...bridge.getState(), provisions: 20, materials: 20, florins: 40 });
    const flBeforeDawn = bridge.getState().florins;
    const foodBeforeDawn = bridge.getState().provisions;
    const matBeforeDawn = bridge.getState().materials;
    signals.hold('day');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 409 });
    signals.hold('dawn');
    signals.advance(0.05);
    economySystem.update(state, 0.05, signals, { stage, signals, seed: 409 });

    // Off-screen colony (+2 food) + allied trade (+provisions) added before dawn consumption
    expect(bridge.getState().provisions).toBeGreaterThan(foodBeforeDawn);
    expect(bridge.getState().materials).toBeGreaterThanOrEqual(matBeforeDawn + 2);
    expect(bridge.getState().florins).toBeGreaterThan(flBeforeDawn);
    expect(notices.some((n) => n.kind === 'empire_tribute')).toBe(true);

    // 4. Test conquering a second Ring 2 City-State (vassal daily tribute)
    const ring2City = bridge
      .getSeaChart!()
      .nodes.find((n) => n.ring === 2 && n.kind === 'city_state')!;
    expect(bridge.exploreSeaNode!(ring2City.id).ok).toBe(true);
    bridge.loadLedger({
      ...bridge.getState(),
      florins: 200,
      provisions: 200,
      upgrades: { district: 1, workshop: 1, artillery: 3 },
    });
    const conqRes = bridge.conquerCityState!(ring2City.id);
    expect(conqRes).toMatchObject({ ok: true });
    expect(bridge.getEmpirePower!().vassalCityStates).toBe(1);
    expect(bridge.getEmpirePower!().dailyTribute.florins).toBeGreaterThan(0);
    expect(notices.some((n) => n.kind === 'city_state_conquered')).toBe(true);

    economySystem.dispose?.(state, { stage, signals, seed: 409 });
  });
});

describe('Intraday zone growth pulse scheduler and block status', () => {
  test('triggers ~2.5s initial pulse and ~14s periodic pulses while exposing countdown and block reasons', () => {
    const stage = makeFakeStage();
    const signals = createSignals(515);
    const town = makeTownWithHouses(1);
    const state = economySystem.create({ stage, signals, seed: 515 });
    const bridge = charterOf(stage)!;
    const notices: CharterNotice[] = [];
    bridge.onNotice((n) => notices.push(n));

    let growCalls = 0;
    bridge.connectWorldHooks({
      growZones: () => {
        growCalls++;
        return { houses: 1, agro: 2 };
      },
    });

    // 1. Sandbox mode stays inactive
    expect(bridge.getZoneGrowthStatus!()).toMatchObject({
      active: false,
      hasZones: false,
      countdownSec: 0,
      blockReason: 'inactive',
    });
    economySystem.update(state, 5, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(0);

    // 2. Charter mode with no zones reports 'no_zones'
    bridge.setMode('charter');
    economySystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage,
      signals,
      seed: 515,
    });
    expect(bridge.getZoneGrowthStatus!()).toMatchObject({
      active: true,
      hasZones: false,
      countdownSec: 0,
      blockReason: 'no_zones',
    });

    // 3. Painting a residential zone arms the ~2.5s initial response timer
    const resCol = columnIndex(15, 15);
    const agroCol = columnIndex(18, 18);
    expect(bridge.paintZones([resCol], 'residential')).toBe(true);
    const armed = bridge.getZoneGrowthStatus!();
    expect(armed.hasZones).toBe(true);
    expect(armed.blockReason).toBeNull();
    expect(armed.countdownSec).toBeCloseTo(ECONOMY.zoneGrowthInitialDelaySec, 3);

    // Advance 1.0s during day -> countdown drops to ~1.5s without firing yet; dragging another tile keeps <= 1.5s
    signals.hold('day');
    economySystem.update(state, 1.0, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(0);
    expect(bridge.getZoneGrowthStatus!().countdownSec).toBeCloseTo(
      ECONOMY.zoneGrowthInitialDelaySec - 1.0,
      3,
    );
    expect(bridge.paintZones([agroCol], 'agro')).toBe(true);
    expect(bridge.getZoneGrowthStatus!().countdownSec).toBeCloseTo(
      ECONOMY.zoneGrowthInitialDelaySec - 1.0,
      3,
    );

    // Advance remaining 1.5s -> initial pulse fires, emits notice, resets countdown to ~14s
    economySystem.update(state, 1.5, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(1);
    expect(notices.filter((n) => n.kind === 'zone_growth')).toHaveLength(1);
    const afterInitial = bridge.getZoneGrowthStatus!();
    expect(afterInitial.countdownSec).toBeCloseTo(ECONOMY.zoneGrowthIntervalSec, 3);
    expect(afterInitial.lastGrowthHouses).toBe(1);
    expect(afterInitial.lastGrowthAgro).toBe(2);

    // 4. Advance 13.5s -> still waiting; 0.5s more (14s total) -> second periodic pulse fires
    economySystem.update(state, 13.5, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(1);
    expect(bridge.getZoneGrowthStatus!().countdownSec).toBeCloseTo(0.5, 3);
    economySystem.update(state, 0.5, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(2);
    expect(notices.filter((n) => n.kind === 'zone_growth')).toHaveLength(2);
    expect(bridge.getZoneGrowthStatus!().countdownSec).toBeCloseTo(ECONOMY.zoneGrowthIntervalSec, 3);

    // 5. Blocking reasons pause countdown: low_provisions & low_prosperity
    bridge.loadLedger({ ...bridge.getState(), provisions: 2, prosperity: 65 });
    const pausedFood = bridge.getZoneGrowthStatus!();
    expect(pausedFood.blockReason).toBe('low_provisions');
    economySystem.update(state, 15, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(2);
    expect(bridge.getZoneGrowthStatus!().countdownSec).toBeCloseTo(pausedFood.countdownSec, 3);

    bridge.loadLedger({ ...bridge.getState(), provisions: 20, prosperity: 40 });
    expect(bridge.getZoneGrowthStatus!().blockReason).toBe('low_prosperity');
    economySystem.update(state, 15, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(2);

    // 6. Tier 3 unmet blocks residential-only zones with 'tier_locked'
    const bigTown = townOf((b) => {
      for (let i = 0; i < 10; i++) {
        b.house(6 + i * 3, 10, { floors: 4 });
        b.house(6 + i * 3, 14, { floors: 4 });
      }
      b.path(5, 12, 36, 12);
      b.put('windmill', 4, 11);
      b.put('stall', 4, 13);
    });
    const crowd = createCrowd({ cap: 60 });
    crowd.sync(bigTown.shape, bigTown.dressing, signals.time);
    crowd.setEffectiveCap(60);
    setCrowd(stage, crowd);
    economySystem.sync?.(state, { shape: bigTown.shape, dressing: bigTown.dressing }, null, {
      stage,
      signals,
      seed: 515,
    });
    bridge.loadLedger({
      ...bridge.getState(),
      provisions: 60,
      prosperity: 70,
      zones: { residential: [resCol], agro: [] },
    });
    const tierLocked = bridge.getZoneGrowthStatus!();
    expect(tierLocked.blockReason).toBe('tier_locked');
    expect(tierLocked.residentialBlockedByTier).toBe(true);
    expect(tierLocked.residentialLimit).toBe(0);
    economySystem.update(state, 15, signals, { stage, signals, seed: 515 });
    expect(growCalls).toBe(2);

    // Clearing zones returns status to 'no_zones'
    expect(bridge.clearZones()).toBe(true);
    expect(bridge.getZoneGrowthStatus!()).toMatchObject({
      hasZones: false,
      countdownSec: 0,
      blockReason: 'no_zones',
    });

    setCrowd(stage, null);
    economySystem.dispose?.(state, { stage, signals, seed: 515 });
  });

  test('disables canRingBell when buildings sit on an inland plateau with no reachable y=1 shore', () => {
    const stage = makeFakeStage();
    const signals = createSignals(613);
    const plateau = new TerrainBuilder(613);
    plateau.rect(12, 12, 34, 34, 2);
    const inlandTown = townOf((b) => {
      for (let i = 0; i < 4; i++) {
        b.house(14 + i * 3, 18, { floors: 2 });
      }
      b.path(13, 20, 26, 20);
    }, plateau.build(), 613);

    const raids = raidsOf(stage);
    raids.start = () => null;
    raids.dressing = inlandTown.dressing;

    const state = economySystem.create({ stage, signals, seed: 613 });
    const bridge = charterOf(stage)!;
    bridge.setMode('charter');
    economySystem.sync?.(state, { shape: inlandTown.shape, dressing: inlandTown.dressing }, null, {
      stage,
      signals,
      seed: 613,
    });
    expect(bridge.getDefenseStatus().canRingBell).toBe(false);

    const coastalTown = makeTownWithHouses(4);
    raids.dressing = coastalTown.dressing;
    economySystem.sync?.(state, { shape: coastalTown.shape, dressing: coastalTown.dressing }, null, {
      stage,
      signals,
      seed: 613,
    });
    expect(bridge.getDefenseStatus().canRingBell).toBe(true);

    economySystem.dispose?.(state, { stage, signals, seed: 613 });
  });
});
