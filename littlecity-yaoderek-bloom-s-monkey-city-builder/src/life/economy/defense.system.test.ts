import { describe, expect, test } from 'vitest';
import { SEA_Y, key } from '@/core/grid';
import type { InstanceHandle, LifeStage } from '@/life/api';
import { charterOf } from '@/life/economy/bridge';
import defenseSystem from '@/life/economy/defense.system';
import economySystem from '@/life/economy/economy.system';
import type { RaidLootDroppedEvent } from '@/life/economy/events';
import { townOf } from '@/life/people/testing';
import type { Raid, Raider } from '@/life/raid/raid';
import { raidsOf } from '@/life/raid/raids';
import type { Vessel } from '@/life/raid/vessel';
import { createSignals } from '@/life/signals';
import { createInitialLedger } from '@/world/ledger';
import { buildScenario } from '@/scenario';
import { findScenario } from '@/scenario/discover';
import { createTurmoil } from '../../../tests/helpers/turmoil';

function makeTrackingStage() {
  let spawned = 0;
  let released = 0;
  const matrices: number[][] = [];
  const makeNoopHandle = (): InstanceHandle => ({
    base: new Float32Array(16),
    setMatrix() {},
    setVisible() {},
    setParams() {},
    release() {},
  });
  const makeMeshHandle = (): InstanceHandle => {
    let isReleased = false;
    spawned++;
    return {
      base: new Float32Array(16),
      setMatrix(m) {
        matrices.push(Array.from(m));
      },
      setVisible() {},
      setParams() {},
      release() {
        if (!isReleased) {
          isReleased = true;
          released++;
        }
      },
    };
  };
  const stage: LifeStage = {
    instance: () => null,
    spawn: () => makeNoopHandle(),
    spawnMesh: () => makeMeshHandle(),
    liftStructure: () => null,
    socket: () => null,
  };
  return {
    stage,
    counts: () => ({ spawned, released, active: spawned - released }),
    matrices,
  };
}

function makeFakeRaid(opts: {
  raiderHp?: number;
  vesselHp?: number;
  raiderPos?: { x: number; y: number; z: number };
  vesselPos?: { x: number; z: number };
  beat?: Raid['beat'];
} = {}) {
  const raiderPos = opts.raiderPos ?? { x: 14, y: 0.8, z: 10 };
  const vesselPos = opts.vesselPos ?? { x: 20, z: 10 };
  let rHp = opts.raiderHp ?? 2;
  let vHp = opts.vesselHp ?? 6;
  const vessel = {
    kind: 'ship' as const,
    x: vesselPos.x,
    z: vesselPos.z,
    hurt: 0 as 0 | 1 | 2 | 3,
    edgeCut: false,
    aground: null,
  } as unknown as Vessel;

  const raider = {
    i: 0,
    role: 'chief',
    where: 'ashore',
    person: { x: raiderPos.x, y: raiderPos.y, z: raiderPos.z, mode: 'walk', visible: true },
    hp: rHp,
    maxHp: rHp,
  } as unknown as Raider;

  const raid = {
    n: 1,
    beat: opts.beat ?? 'ashore',
    t: 0,
    burnWant: 4,
    burnt: 0,
    lead: vessel,
    vessels: [vessel],
    raiders: [raider],
    focus: () => raiderPos,
    raiderPosition(r: Raider) {
      return r.where === 'lost' ? null : raiderPos;
    },
    damageRaider(r: Raider, dmg: number) {
      if (r.where === 'lost') return { hit: false, killed: false, role: r.role, ...raiderPos };
      rHp = Math.max(0, rHp - dmg);
      r.hp = rHp;
      if (rHp <= 0) {
        r.where = 'lost';
        return { hit: true, killed: true, role: r.role, ...raiderPos };
      }
      return { hit: true, killed: false, role: r.role, ...raiderPos };
    },
    getVesselHp() {
      return { hp: vHp, maxHp: opts.vesselHp ?? 6 };
    },
    damageVessel(v: Vessel, dmg: number) {
      if (v.hurt >= 3) return { hit: false, sunk: false, x: v.x, y: SEA_Y, z: v.z };
      vHp = Math.max(0, vHp - dmg);
      if (vHp <= 0) {
        v.hurt = 3;
        return { hit: true, sunk: true, x: v.x, y: SEA_Y, z: v.z };
      }
      return { hit: true, sunk: false, x: v.x, y: SEA_Y, z: v.z };
    },
  } as unknown as Raid;

  return { raid, raider, vessel, getRaiderHp: () => rHp, getVesselHp: () => vHp };
}

function makeTowerTown() {
  const base = townOf((b) => {
    b.house(10, 10, { floors: 2 });
    b.put('tower', 12, 10);
    b.put('lighthouse', 16, 10);
    b.path(9, 12, 18, 12);
  });
  const roles = new Map(base.shape.roles);
  const sids = [...base.shape.structures.keys()];
  const towerSid = sids.find((id) => base.shape.structures.get(id)?.kind === 'tower');
  const lightSid = sids.find((id) => base.shape.structures.get(id)?.kind === 'lighthouse');
  if (towerSid !== undefined) roles.set(towerSid, { role: 'watchtower', rule: 'test' });
  if (lightSid !== undefined) roles.set(lightSid, { role: 'lighthouse', rule: 'test' });
  return { ...base, shape: { ...base.shape, roles } };
}

describe('defense.system 3D ballistics, loot, and handle lifecycle', () => {
  test('stays 100% passive in sandbox mode with zero spawned meshes', () => {
    const tracker = makeTrackingStage();
    const signals = createSignals(7);
    const town = makeTowerTown();
    const ecoState = economySystem.create({ stage: tracker.stage, signals, seed: 7 });
    const defState = defenseSystem.create({ stage: tracker.stage, signals, seed: 7 });

    economySystem.sync?.(ecoState, { shape: town.shape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 7,
    });
    defenseSystem.sync?.(defState, { shape: town.shape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 7,
    });

    const fake = makeFakeRaid();
    raidsOf(tracker.stage).current = fake.raid;

    for (let i = 0; i < 10; i++) {
      signals.advance(0.1);
      economySystem.update(ecoState, 0.1, signals, { stage: tracker.stage, signals, seed: 7 });
      defenseSystem.update(defState, 0.1, signals, { stage: tracker.stage, signals, seed: 7 });
    }

    expect(tracker.counts().spawned).toBe(0);
    expect(fake.getRaiderHp()).toBe(2);

    raidsOf(tracker.stage).current = null;
    defenseSystem.dispose?.(defState, { stage: tracker.stage, signals, seed: 7 });
    economySystem.dispose?.(ecoState, { stage: tracker.stage, signals, seed: 7 });
  });

  test('fires parabolic arrows & heavy cannonballs, credits +50% early-bell kill loot, and respects artillery/castle multipliers', () => {
    const tracker = makeTrackingStage();
    const signals = createSignals(19);
    const town = makeTowerTown();
    const lootEvents: RaidLootDroppedEvent[] = [];
    signals.on('raidLootDropped', (ev) => lootEvents.push(ev));

    const ecoState = economySystem.create({ stage: tracker.stage, signals, seed: 19 });
    const defState = defenseSystem.create({ stage: tracker.stage, signals, seed: 19 });
    const bridge = charterOf(tracker.stage)!;

    // Enable Charter mode with Heavy Artillery Lv.2, Castle Monument, and early-bell bonus active
    bridge.loadLedger({
      ...createInitialLedger('charter'),
      florins: 20,
      materials: 20,
      raidWave: 1,
      raidEarlyBonusActive: true,
      upgrades: { district: 0, workshop: 0, artillery: 2 },
    });
    // Inject a keep structure alongside tower & lighthouse so Castle multiplier + Keep cannon fire too
    const keepBlocks = new Map(town.shape.world.blocks);
    keepBlocks.set(key(14, 1, 10), { kind: 'marble', color: 0, rot: 0, seq: 99 });
    keepBlocks.set(key(14, 2, 10), { kind: 'marble', color: 0, rot: 0, seq: 100 });
    const keepStructures = new Map(town.shape.structures);
    keepStructures.set(999, {
      id: 999,
      kind: 'marble',
      color: 0,
      seed: 1,
      cells: [key(14, 1, 10), key(14, 2, 10)],
      edges: [],
      hash: 1,
    });
    const keepRoles = new Map(town.shape.roles);
    keepRoles.set(999, { role: 'keep', rule: 'test' });
    const fortifiedShape = {
      ...town.shape,
      world: { ...town.shape.world, blocks: keepBlocks },
      structures: keepStructures,
      roles: keepRoles,
    };

    economySystem.sync?.(ecoState, { shape: fortifiedShape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 19,
    });
    defenseSystem.sync?.(defState, { shape: fortifiedShape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 19,
    });

    const fake = makeFakeRaid({ raiderHp: 3, vesselHp: 5 });
    raidsOf(tracker.stage).current = fake.raid;

    // Step simulation until projectiles spawn, fly along parabolic arc, and defeat raider + sink vessel
    for (let i = 0; i < 20; i++) {
      signals.advance(0.1);
      economySystem.update(ecoState, 0.1, signals, { stage: tracker.stage, signals, seed: 19 });
      defenseSystem.update(defState, 0.1, signals, { stage: tracker.stage, signals, seed: 19 });
    }

    expect(tracker.counts().spawned).toBeGreaterThan(0);
    expect(tracker.matrices.length).toBeGreaterThan(0);
    expect(fake.raider.where).toBe('lost');
    expect(fake.vessel.hurt).toBe(3);
    expect(lootEvents.some((e) => e.kind === 'chief' && e.earlyBonus)).toBe(true);
    expect(lootEvents.some((e) => e.kind === 'vessel' && e.earlyBonus)).toBe(true);

    // Real-time ledger credits (+50% early bell bounty applied: chief 15F + vessel 23F -> > 20F)
    const after = bridge.getState();
    expect(after.florins).toBeGreaterThan(20 + 15);
    expect(after.materials).toBeGreaterThan(20 + 8);
    expect(after.raidKillsTotal).toBeGreaterThanOrEqual(1);
    expect(after.raidSunkTotal).toBeGreaterThanOrEqual(1);

    // All impacted handles were released cleanly
    expect(tracker.counts().active).toBe(0);

    raidsOf(tracker.stage).current = null;
    defenseSystem.dispose?.(defState, { stage: tracker.stage, signals, seed: 19 });
    economySystem.dispose?.(ecoState, { stage: tracker.stage, signals, seed: 19 });
  });

  test('releases 100% of temporary InstanceHandles on raid retreat and dispose()', () => {
    const tracker = makeTrackingStage();
    const signals = createSignals(29);
    const town = makeTowerTown();

    const ecoState = economySystem.create({ stage: tracker.stage, signals, seed: 29 });
    const defState = defenseSystem.create({ stage: tracker.stage, signals, seed: 29 });
    const bridge = charterOf(tracker.stage)!;
    bridge.loadLedger({ ...createInitialLedger('charter'), florins: 30 });

    economySystem.sync?.(ecoState, { shape: town.shape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 29,
    });
    defenseSystem.sync?.(defState, { shape: town.shape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 29,
    });

    const fake = makeFakeRaid({ raiderHp: 99, vesselHp: 99 });
    raidsOf(tracker.stage).current = fake.raid;

    // Fire projectiles mid-flight (0.1s < 0.42s flight time)
    signals.advance(0.1);
    economySystem.update(ecoState, 0.1, signals, { stage: tracker.stage, signals, seed: 29 });
    defenseSystem.update(defState, 0.1, signals, { stage: tracker.stage, signals, seed: 29 });
    expect(tracker.counts().active).toBeGreaterThan(0);

    // Repel raid -> retreat immediately releases every in-flight projectile handle
    expect(bridge.repelRaid()).toBe(true);
    defenseSystem.update(defState, 0.05, signals, { stage: tracker.stage, signals, seed: 29 });
    expect(tracker.counts().active).toBe(0);

    // Start another raid and advance past cooldown so projectiles are mid-flight, then call dispose() -> zero leaked handles
    const fake2 = makeFakeRaid({ raiderHp: 99 });
    (fake2.raid as { n: number }).n = 2;
    raidsOf(tracker.stage).current = fake2.raid;
    for (let i = 0; i < 20 && tracker.counts().active === 0; i++) {
      signals.advance(0.1);
      economySystem.update(ecoState, 0.1, signals, { stage: tracker.stage, signals, seed: 29 });
      defenseSystem.update(defState, 0.1, signals, { stage: tracker.stage, signals, seed: 29 });
    }
    expect(tracker.counts().active).toBeGreaterThan(0);

    defenseSystem.dispose?.(defState, { stage: tracker.stage, signals, seed: 29 });
    expect(tracker.counts().active).toBe(0);
    expect(tracker.counts().released).toBe(tracker.counts().spawned);

    raidsOf(tracker.stage).current = null;
    economySystem.dispose?.(ecoState, { stage: tracker.stage, signals, seed: 29 });
  });

  test('applies twin_volley, tempered_hullbreaker, heavy_blast_cannon, and blood_bounty blessings to 3D ballistics and loot', () => {
    const tracker = makeTrackingStage();
    const signals = createSignals(41);
    const town = makeTowerTown();
    const lootEvents: RaidLootDroppedEvent[] = [];
    signals.on('raidLootDropped', (ev) => lootEvents.push(ev));

    const ecoState = economySystem.create({ stage: tracker.stage, signals, seed: 41 });
    const defState = defenseSystem.create({ stage: tracker.stage, signals, seed: 41 });
    const bridge = charterOf(tracker.stage)!;

    // Watchtower only (no keep/artillery): Twin Volley + Tempered Hullbreaker + Double Bounty
    const towerOnlyShape = {
      ...town.shape,
      roles: new Map(
        [...town.shape.roles.entries()].filter(([, v]) => v.role === 'watchtower'),
      ),
    };
    bridge.loadLedger({
      ...createInitialLedger('charter'),
      florins: 10,
      materials: 10,
      blessings: ['twin_volley', 'tempered_hullbreaker', 'blood_bounty'],
    });
    economySystem.sync?.(ecoState, { shape: towerOnlyShape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 41,
    });
    defenseSystem.sync?.(defState, { shape: towerOnlyShape, dressing: town.dressing }, null, {
      stage: tracker.stage,
      signals,
      seed: 41,
    });

    // Place vessel within watchtower arrow range (no raiders ashore -> watchtower shoots hullbreaker arrows at vessel)
    const fake = makeFakeRaid({ vesselHp: 5, vesselPos: { x: 15, z: 10 }, raiderHp: 99 });
    (fake.raider as { where: string }).where = 'lost';
    raidsOf(tracker.stage).current = fake.raid;

    // 1 salvo fires 2 arrows from watchtower -> both impact at ~0.52s, dealing 2 * (1 * 1.35 * 2.0) = 5.4 dmg -> sinks 5 HP vessel!
    for (let i = 0; i < 7; i++) {
      signals.advance(0.1);
      economySystem.update(ecoState, 0.1, signals, { stage: tracker.stage, signals, seed: 41 });
      defenseSystem.update(defState, 0.1, signals, { stage: tracker.stage, signals, seed: 41 });
    }

    expect(fake.vessel.hurt).toBe(3);
    const vesselLoot = lootEvents.find((e) => e.kind === 'vessel');
    expect(vesselLoot).toBeDefined();
    // Base vessel sink florins = 15, doubled to 30 by blood_bounty
    expect(vesselLoot!.florins).toBe(30);

    // Now test Heavy Blast Cannon (2x splash radius = 4.0) with Artillery Lv.1 watchtower hitting a distant raider 3.4 tiles from primary target
    const fakeSplash = makeFakeRaid({ raiderPos: { x: 14, y: 0.8, z: 10 }, raiderHp: 3 });
    let farHp = 3;
    const farRaider = {
      i: 1,
      role: 'brand',
      where: 'ashore',
      hp: farHp,
      maxHp: 3,
    } as unknown as Raider;
    const farPos = { x: 17.4, y: 0.8, z: 10 }; // 3.4 tiles from primary target (> 2.0 base, <= 4.0 boosted splash!)
    (fakeSplash.raid.raiders as Raider[]).push(farRaider);
    const origPos = fakeSplash.raid.raiderPosition.bind(fakeSplash.raid);
    fakeSplash.raid.raiderPosition = (r: Raider) =>
      r === farRaider ? (r.where === 'lost' ? null : farPos) : origPos(r);
    const origDmg = fakeSplash.raid.damageRaider.bind(fakeSplash.raid);
    fakeSplash.raid.damageRaider = (r: Raider, dmg: number, board: never) => {
      if (r === farRaider) {
        if (r.where === 'lost') return { hit: false, killed: false, role: r.role, ...farPos };
        farHp = Math.max(0, farHp - dmg);
        r.hp = farHp;
        if (farHp <= 0) {
          r.where = 'lost';
          return { hit: true, killed: true, role: r.role, ...farPos };
        }
        return { hit: true, killed: false, role: r.role, ...farPos };
      }
      return origDmg(r, dmg, board);
    };
    (fakeSplash.raid.vessels[0] as { hurt: number }).hurt = 3; // force cannon to target raiders

    bridge.loadLedger({
      ...createInitialLedger('charter'),
      upgrades: { district: 0, workshop: 0, artillery: 1 },
      blessings: ['heavy_blast_cannon'],
    });
    raidsOf(tracker.stage).current = fakeSplash.raid;
    for (let i = 0; i < 10; i++) {
      signals.advance(0.1);
      economySystem.update(ecoState, 0.1, signals, { stage: tracker.stage, signals, seed: 41 });
      defenseSystem.update(defState, 0.1, signals, { stage: tracker.stage, signals, seed: 41 });
    }
    expect(farRaider.where).toBe('lost');

    raidsOf(tracker.stage).current = null;
    defenseSystem.dispose?.(defState, { stage: tracker.stage, signals, seed: 41 });
    economySystem.dispose?.(ecoState, { stage: tracker.stage, signals, seed: 41 });
  });

  test('real Raid instance supports applyWaveConfig, damageRaider, and damageVessel cleanly', () => {
    const built = buildScenario(findScenario('grown-harbour')!);
    const t = createTurmoil({ world: built.world, terrain: built.terrain });
    try {
      t.run(2);
      const raids = raidsOf(t.stage);
      expect(raids.summon({ at: null, kind: 'landing' })).toBeNull();
      const raid = raids.current!;
      raid.applyWaveConfig({ wave: 4, raiderCount: 14, raiderHp: 4, vesselHp: 8 });
      expect(raid.wave).toBe(4);
      expect(raid.raiders).toHaveLength(14);
      expect(raid.raiders[0]!.hp).toBe(4);
      expect(raid.getVesselHp(raid.ship!).hp).toBe(8);

      // Step until ship enters map
      for (let i = 0; i < 15 && raid.ship!.edgeCut; i++) t.run(1);
      expect(raid.ship!.edgeCut).toBe(false);

      // Damage ship partially -> scorched/burning, then sink at 0 HP
      const hit1 = raid.damageVessel(raid.ship!, 4);
      expect(hit1.hit).toBe(true);
      expect(hit1.sunk).toBe(false);
      expect(raid.ship!.hurt).toBe(2);

      const hit2 = raid.damageVessel(raid.ship!, 4);
      expect(hit2.hit).toBe(true);
      expect(hit2.sunk).toBe(true);
      expect(raid.ship!.hurt).toBe(3);

      // Damage individual raider to defeat -> removed cleanly
      const target = raid.raiders[1]!;
      const rHit1 = raid.damageRaider(target, 2, raids.board);
      expect(rHit1.hit).toBe(true);
      expect(rHit1.killed).toBe(false);
      const rHit2 = raid.damageRaider(target, 2, raids.board);
      expect(rHit2.hit).toBe(true);
      expect(rHit2.killed).toBe(true);
      expect(target.where).toBe('lost');
    } finally {
      t.mischief.cancel();
      t.life.dispose();
    }
  });
});
