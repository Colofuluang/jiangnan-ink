import { describe, expect, test } from 'vitest';
import { key } from '@/core/grid';
import type { InstanceHandle, LifeStage } from '@/life/api';
import type { ErrandStepDoneEvent } from '@/life/economy/events';
import { createCrowd, type Person } from '@/life/people/crowd';
import peopleSystem from '@/life/people/people.system';
import { clock, townOf } from '@/life/people/testing';
import { createSignals } from '@/life/signals';
import { createBoard, type Chain, type Plan, type PlanStep } from '@/life/town/board';
import { createLivingTown } from '@/life/town/index';

function makeHousesTown(count = 4) {
  return townOf((b) => {
    for (let i = 0; i < count; i++) {
      b.house(10 + i * 3, 10, { floors: 2 });
    }
    b.path(9, 12, 10 + count * 3, 12);
  });
}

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

function makeStubPerson(id: string): Person {
  return {
    id,
    home: 0,
    index: 0,
    look: 0,
    child: false,
    seed: 1,
    rank: 0.5,
    speed: 1,
    owl: false,
    shutIn: false,
    work: null,
    station: 0,
    round: 0,
    part: 'day',
    carrying: false,
    load: null,
    brisk: false,
    mode: 'walk',
    visible: true,
    fade: 1,
    edgeX: 0,
    edgeZ: 0,
    fadeTime: 1,
    x: 10,
    y: 0.8,
    z: 10,
    heading: 0,
    pose: 'walk',
    poseTime: 0,
    stride: 0,
    seat: -1,
    node: 0,
    cell: key(10, 1, 10),
    walk: null,
    at: 0,
    t: 0,
    goal: null,
    want: null,
    timer: 0,
    held: -1,
    trips: 0,
    stuck: 0,
    slow: 1,
    queued: false,
    inside: null,
    hop: null,
    leaving: false,
    startled: 0,
    startledFace: 0,
    jumpy: false,
    jump: 0,
    lift: 0,
    chat: 0,
    chatFace: 0,
    lastMet: null,
    chatWith: null,
    bubble: false,
    chatRest: 0,
    react: null,
    flying: false,
    dodge: 0,
    dodgeTo: 0,
    dodgeV: 0,
    offX: 0,
    offZ: 0,
    rethought: false,
    scuffle: null,
    inCloud: false,
    party: false,
    costume: null,
  };
}

describe('board onStepDone signal bridge', () => {
  test('emits for succeeded errand steps, tracks planHasBreadLift, and ignores false returns', () => {
    const events: ErrandStepDoneEvent[] = [];
    const crowd = createCrowd();
    const chain: Chain = { id: 'bread', sync() {}, offer: () => null };
    const board = createBoard({
      crowd,
      seed: 1,
      chains: [chain],
      stage: null,
      onStepDone: (ev) => events.push(ev),
    });

    const p = makeStubPerson('p1');
    const c1 = key(10, 1, 10);

    // 1) Milled bread plan (includes bread:lift + bread:deliver)
    const liftStep: PlanStep = board.stepAt(c1, { tag: 'bread:lift', done: () => true });
    const deliverMilled: PlanStep = board.stepAt(c1, { tag: 'bread:deliver', done: () => {} });
    const milledPlan: Plan = { chain, at: 0, steps: [liftStep, deliverMilled] };
    board.assign(p, milledPlan);
    board.host.arrived(p, liftStep);
    board.host.arrived(p, deliverMilled);

    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({
      chainId: 'bread',
      tag: 'bread:deliver',
      personId: 'p1',
      planHasBreadLift: true,
      unloadedCount: 0,
    });

    // 2) Fallback bread plan (no bread:lift) + full-store failure on retail tags
    const deliverFallback: PlanStep = board.stepAt(c1, { tag: 'bread:deliver', done: () => {} });
    const failFish: PlanStep = board.stepAt(c1, { tag: 'fish:deliver', done: () => false });
    const okTags: PlanStep[] = ['fish:deliver', 'pick:basket', 'bread:buy', 'market:buy', 'vend:browse'].map(
      (tag) => board.stepAt(c1, { tag, done: () => {} }),
    );
    board.assign(p, { chain, at: 0, steps: [deliverFallback] });
    board.host.arrived(p, deliverFallback);
    expect(events).toHaveLength(3);
    expect(events[2]!.planHasBreadLift).toBe(false);

    board.assign(p, { chain, at: 0, steps: [failFish] });
    board.host.arrived(p, failFish);
    expect(events).toHaveLength(3); // failed step must NOT emit

    board.assign(p, { chain, at: 0, steps: okTags });
    for (const s of okTags) board.host.arrived(p, s);
    expect(events.slice(3).map((e) => e.tag)).toEqual([
      'fish:deliver',
      'pick:basket',
      'bread:buy',
      'market:buy',
      'vend:browse',
    ]);
  });

  test('computes trade:unload item delta from p.load and suppresses 0-item unloads', () => {
    const events: ErrandStepDoneEvent[] = [];
    const crowd = createCrowd();
    const chain: Chain = { id: 'trade', sync() {}, offer: () => null };
    const board = createBoard({
      crowd,
      seed: 1,
      chains: [chain],
      stage: null,
      onStepDone: (ev) => events.push(ev),
    });

    const p = makeStubPerson('carter-1');
    const c1 = key(12, 1, 10);

    // Unload 3 -> 0 ('cart-3' -> 'cart') => unloadedCount: 3
    p.load = 'cart-3';
    const u3 = board.stepAt(c1, {
      tag: 'trade:unload',
      done: (who) => {
        who.load = 'cart';
      },
    });
    board.assign(p, { chain, at: 0, steps: [u3] });
    board.host.arrived(p, u3);

    // Partial unload 3 -> 1 ('cart-3' -> 'cart-1') => unloadedCount: 2
    p.load = 'cart-3';
    const u2 = board.stepAt(c1, {
      tag: 'trade:unload',
      done: (who) => {
        who.load = 'cart-1';
      },
    });
    board.assign(p, { chain, at: 0, steps: [u2] });
    board.host.arrived(p, u2);

    // Unload 0 items ('cart-2' -> 'cart-2') => suppressed
    p.load = 'cart-2';
    const u0 = board.stepAt(c1, {
      tag: 'trade:unload',
      done: () => {},
    });
    board.assign(p, { chain, at: 0, steps: [u0] });
    board.host.arrived(p, u0);

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ tag: 'trade:unload', unloadedCount: 3, loadBefore: 'cart-3', loadAfter: 'cart' });
    expect(events[1]).toMatchObject({ tag: 'trade:unload', unloadedCount: 2, loadBefore: 'cart-3', loadAfter: 'cart-1' });
  });
});

describe('crowd effectiveCap and townBrisk controls', () => {
  test('setEffectiveCap deterministically marks excess residents leaving and persists across sync', () => {
    const town = makeHousesTown(4);
    const c = clock(town.world.seed, 'day');
    const crowd = createCrowd({ cap: 10 });
    crowd.sync(town.shape, town.dressing, c.time);

    const initialActive = crowd.people.filter((p) => p.mode !== 'gone' && !p.leaving && !p.shutIn);
    expect(initialActive.length).toBeGreaterThanOrEqual(4);
    expect(crowd.effectiveCap).toBe(10);

    crowd.setEffectiveCap(2);
    expect(crowd.effectiveCap).toBe(2);
    const remainingActive = crowd.people.filter((p) => p.mode !== 'gone' && !p.leaving && !p.shutIn);
    const leavingNow = crowd.people.filter((p) => p.leaving);
    expect(remainingActive).toHaveLength(2);
    expect(leavingNow).toHaveLength(initialActive.length - 2);

    // Re-syncing must NOT resurrect residents above effectiveCap
    crowd.sync(town.shape, town.dressing, c.time);
    const afterSyncActive = crowd.people.filter((p) => p.mode !== 'gone' && !p.leaving && !p.shutIn);
    expect(afterSyncActive).toHaveLength(2);
  });

  test('setTownBrisk toggles p.brisk on errand walks and defaults to false', () => {
    const town = makeHousesTown(2);
    const c = clock(town.world.seed, 'day');
    const crowd = createCrowd();
    crowd.sync(town.shape, town.dressing, c.time);
    expect(crowd.townBrisk).toBe(false);

    const p = crowd.people.find((who) => !who.shutIn)!;
    p.mode = 'walk';
    p.brisk = false;
    p.goal = {
      kind: 'errand',
      node: 0,
      haunt: null,
      door: null,
      spot: null,
      face: Number.NaN,
      pose: 'stand',
      linger: 1,
      seat: -1,
      errand: {
        cell: key(10, 1, 10),
        spot: null,
        face: Number.NaN,
        door: null,
        pose: 'stand',
        linger: 1,
        load: null,
        tag: 'bread:deliver',
      },
    };

    crowd.setTownBrisk(true);
    expect(crowd.townBrisk).toBe(true);
    expect(p.brisk).toBe(true);

    crowd.setTownBrisk(false);
    expect(crowd.townBrisk).toBe(false);
    expect(p.brisk).toBe(false);
  });
});

describe('people.system and living town integration', () => {
  test('forwards LivingTown onStepDone through Signals.on("errandStepDone")', () => {
    const town = makeHousesTown(2);
    const signals = createSignals(town.world.seed);
    const received: ErrandStepDoneEvent[] = [];
    const off = signals.on('errandStepDone', (ev) => received.push(ev));

    const state = peopleSystem.create({ stage: makeFakeStage(), signals, seed: town.world.seed });
    peopleSystem.sync?.(state, { shape: town.shape, dressing: town.dressing }, null, {
      stage: makeFakeStage(),
      signals,
      seed: town.world.seed,
    });

    const p = state.town.crowd.people[0]!;
    const step = state.town.board.stepAt(p.cell, { tag: 'pick:basket', done: () => {} });
    state.town.board.assign(p, { chain: state.town.board.chains[0]!, at: 0, steps: [step] });
    state.town.board.host.arrived(p, step);

    expect(received).toHaveLength(1);
    expect(received[0]!.tag).toBe('pick:basket');

    // Also verify createLivingTown forwards onStepDone directly
    const direct: ErrandStepDoneEvent[] = [];
    const living = createLivingTown({ seed: 1, onStepDone: (ev) => direct.push(ev) });
    living.sync(town.shape, town.dressing, signals.time);
    const q = living.crowd.people[0]!;
    const s2 = living.board.stepAt(q.cell, { tag: 'bread:buy', done: () => {} });
    living.board.assign(q, { chain: living.board.chains[0]!, at: 0, steps: [s2] });
    living.board.host.arrived(q, s2);
    expect(direct).toHaveLength(1);
    expect(direct[0]!.tag).toBe('bread:buy');

    off();
    living.dispose();
    peopleSystem.dispose?.(state, { stage: makeFakeStage(), signals, seed: town.world.seed });
  });
});
