// Tower, heavy artillery, lighthouse, and keep 3D projectile defense system (order 27).
// Active only in 'charter' mode; completely passive in 'sandbox' mode.

import { CELL_H, SEA_Y, keyX, keyY, keyZ } from '@/core/grid';
import type { Mat4Like } from '@/core/mat4';
import { airborne } from '@/gen/airborne';
import { MeshBuilder, PATTERN, type MeshData } from '@/gen/mesh';
import {
  defineSystem,
  type InstanceHandle,
  type Signals,
  type SignalsDriver,
  type SystemContext,
  type Town,
} from '@/life/api';
import { ball } from '@/parts/actors/kit';
import type { StructureId } from '@/resolve/plan';
import { ECONOMY } from '@/style/economy';
import { PALETTE } from '@/style/palette';
import { computeBlessingEffects } from '@/world/blessings';
import { computeRaidLoot, getArtilleryDefenseBonus } from '@/world/ledger';
import { fxOf } from '../fx/fx';
import { clamp01 } from '../motion/ease';
import { fly, place } from '../motion/pose';
import type { Raid, Raider } from '../raid/raid';
import { raidsOf } from '../raid/raids';
import type { Vessel } from '../raid/vessel';
import { charterOf } from './bridge';
import './events';

const HIDDEN_M: Mat4Like = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -60, 0, 1];

type TurretKind = 'watchtower' | 'lighthouse' | 'keep';
type ProjectileKind = 'arrow' | 'cannon';

interface Turret {
  readonly sid: StructureId;
  readonly kind: TurretKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  arrowCooldown: number;
  cannonCooldown: number;
}

interface Projectile {
  readonly kind: ProjectileKind;
  readonly handle: InstanceHandle;
  readonly from: { readonly x: number; readonly y: number; readonly z: number };
  to: { x: number; y: number; z: number };
  readonly targetRaider: Raider | null;
  readonly targetVessel: Vessel | null;
  elapsed: number;
  readonly duration: number;
  readonly arcHeight: number;
  readonly damage: number;
  readonly splashRadius: number;
  readonly arrowVesselFactor: number;
  readonly lootFlorinsMult: number;
  readonly wave: number;
  readonly earlyBonus: boolean;
}

interface State {
  turrets: Turret[];
  projectiles: Projectile[];
}

let cachedArrowMesh: MeshData | null = null;
let cachedCannonballMesh: MeshData | null = null;

/** Golden war arrow oriented along +Z with glowing tip and tail fletching. */
export function defenseArrowMesh(): MeshData {
  if (cachedArrowMesh) return cachedArrowMesh;
  const b = new MeshBuilder({ ink: 'defense-arrow' });
  b.setColor(PALETTE.yellow).setPattern(airborne(PATTERN.glow)).setInk('shaft');
  b.box([-0.03, -0.03, -0.3], [0.03, 0.03, 0.24]);
  b.setColor('#fff5c0').setPattern(airborne(PATTERN.glow)).setInk('head');
  b.polygon([
    [0, 0.055, 0.22],
    [-0.075, 0, 0.22],
    [0, 0, 0.44],
  ]);
  b.polygon([
    [0.075, 0, 0.22],
    [0, 0.055, 0.22],
    [0, 0, 0.44],
  ]);
  b.polygon([
    [-0.075, 0, 0.22],
    [0, -0.055, 0.22],
    [0, 0, 0.44],
  ]);
  b.polygon([
    [0, -0.055, 0.22],
    [0.075, 0, 0.22],
    [0, 0, 0.44],
  ]);
  b.setColor(PALETTE.white).setPattern(airborne(PATTERN.glow)).setInk('fletch');
  b.box([-0.06, -0.01, -0.34], [0.06, 0.01, -0.22]);
  b.box([-0.01, -0.06, -0.34], [0.01, 0.06, -0.22]);
  cachedArrowMesh = b.build();
  return cachedArrowMesh;
}

/** Heavy iron cannonball with a glowing fiery band. */
export function defenseCannonballMesh(): MeshData {
  if (cachedCannonballMesh) return cachedCannonballMesh;
  const b = new MeshBuilder({ ink: 'defense-cannonball' });
  b.setColor(PALETTE.metal).setPattern(airborne(PATTERN.metal)).setInk('ball');
  ball(b, 0, 0, 0, 0.18, 0.18, 0.18, 12, 6);
  b.setColor('#ff9d3b').setPattern(airborne(PATTERN.glow)).setInk('ember');
  ball(b, 0, 0.05, 0.1, 0.11, 0.11, 0.11, 8, 4);
  cachedCannonballMesh = b.build();
  return cachedCannonballMesh;
}

function releaseAllProjectiles(state: State): void {
  for (const p of state.projectiles) {
    p.handle.release();
  }
  state.projectiles.length = 0;
}

function collectTurrets(town: Town): Turret[] {
  const turrets: Turret[] = [];
  const shape = town.shape;
  for (const [sid, s] of shape.structures) {
    if (s.cells.length === 0) continue;
    const role = shape.roles.get(sid)?.role ?? '';
    let kind: TurretKind | null = null;
    if (role === 'keep') kind = 'keep';
    else if (role === 'lighthouse' || s.kind === 'lighthouse') kind = 'lighthouse';
    else if (role === 'watchtower' || role === 'castle-turret' || s.kind === 'tower') {
      kind = 'watchtower';
    }
    if (!kind) continue;

    let maxY = -Infinity;
    for (const c of s.cells) {
      const y = keyY(c);
      if (y > maxY) maxY = y;
    }
    let sx = 0;
    let sz = 0;
    let n = 0;
    for (const c of s.cells) {
      if (keyY(c) !== maxY) continue;
      sx += keyX(c) + 0.5;
      sz += keyZ(c) + 0.5;
      n++;
    }
    if (n <= 0) continue;
    turrets.push({
      sid,
      kind,
      x: sx / n,
      y: (maxY + 1) * CELL_H + 0.28,
      z: sz / n,
      arrowCooldown: 0,
      cannonCooldown: 0,
    });
  }
  return turrets;
}

function pickNearestRaiders(
  raid: Raid,
  tx: number,
  tz: number,
  range: number,
  limit = 1,
): Array<{ readonly raider: Raider; readonly pos: { readonly x: number; readonly y: number; readonly z: number }; readonly score: number }> {
  const hits: Array<{ readonly raider: Raider; readonly pos: { readonly x: number; readonly y: number; readonly z: number }; readonly score: number }> = [];
  for (const r of raid.raiders) {
    const pos = raid.raiderPosition(r);
    if (!pos) continue;
    const d = Math.hypot(pos.x - tx, pos.z - tz);
    if (d > range) continue;
    const priorityPenalty = r.where === 'ashore' ? 0 : r.where === 'wade-in' || r.where === 'jump' ? 2 : 6;
    hits.push({ raider: r, pos, score: d + priorityPenalty });
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, Math.max(1, limit));
}

function pickNearestVessels(
  raid: Raid,
  tx: number,
  tz: number,
  range: number,
  limit = 1,
): Array<{ readonly vessel: Vessel; readonly pos: { readonly x: number; readonly y: number; readonly z: number }; readonly dist: number }> {
  const hits: Array<{ readonly vessel: Vessel; readonly pos: { readonly x: number; readonly y: number; readonly z: number }; readonly dist: number }> = [];
  for (const v of raid.vessels) {
    if (v.hurt >= 3 || v.edgeCut || v.aground !== null) continue;
    if (typeof raid.getVesselHp === 'function' && raid.getVesselHp(v).hp <= 0) continue;
    const d = Math.hypot(v.x - tx, v.z - tz);
    if (d > range) continue;
    hits.push({ vessel: v, pos: { x: v.x, y: SEA_Y + 0.3, z: v.z }, dist: d });
  }
  hits.sort((a, b) => a.dist - b.dist);
  return hits.slice(0, Math.max(1, limit));
}

function emitLoot(
  signals: Signals,
  kind: 'raider' | 'chief' | 'vessel',
  x: number,
  y: number,
  z: number,
  wave: number,
  earlyBonus: boolean,
  lootFlorinsMult = 1,
): void {
  const loot = computeRaidLoot(kind, earlyBonus, lootFlorinsMult);
  (signals as Partial<SignalsDriver>).emit?.('raidLootDropped', {
    kind,
    x,
    y,
    z,
    florins: loot.florins,
    materials: loot.materials,
    wave,
    earlyBonus,
  });
}

function spawnProjectile(
  state: State,
  ctx: SystemContext,
  turret: Turret,
  kind: ProjectileKind,
  to: { x: number; y: number; z: number },
  targetRaider: Raider | null,
  targetVessel: Vessel | null,
  damage: number,
  splashRadius: number,
  arrowVesselFactor: number,
  lootFlorinsMult: number,
  wave: number,
  earlyBonus: boolean,
  offsetX = 0,
): void {
  const mesh = kind === 'cannon' ? defenseCannonballMesh() : defenseArrowMesh();
  const handle = ctx.stage.spawnMesh(mesh, HIDDEN_M);
  const duration = kind === 'cannon' ? ECONOMY.defenseCannonFlightTime : ECONOMY.defenseArrowFlightTime;
  const arcHeight = kind === 'cannon' ? ECONOMY.defenseCannonArcHeight : ECONOMY.defenseArrowArcHeight;

  if (kind === 'cannon') {
    fxOf(ctx.stage).play({ actor: 'puff', variant: 'smoke' }, 0.65, (t, out) =>
      place(turret.x + offsetX, turret.y + 0.15 + t * 0.45, turret.z, 0, 0.14 + t * 0.25, 0.14 + t * 0.25, 0.14 + t * 0.25, out),
    );
  }

  state.projectiles.push({
    kind,
    handle,
    from: { x: turret.x + offsetX, y: turret.y, z: turret.z },
    to: { ...to },
    targetRaider,
    targetVessel,
    elapsed: 0,
    duration,
    arcHeight,
    damage,
    splashRadius,
    arrowVesselFactor,
    lootFlorinsMult,
    wave,
    earlyBonus,
  });
}

function resolveImpact(
  p: Projectile,
  raid: Raid,
  board: ReturnType<typeof raidsOf>['board'],
  signals: Signals,
  ctx: SystemContext,
): void {
  const tx = p.to.x;
  const ty = p.to.y;
  const tz = p.to.z;

  if (p.kind === 'cannon') {
    if (typeof raid.damageVessel === 'function') {
      if (p.targetVessel && p.targetVessel.hurt < 3) {
        const res = raid.damageVessel(p.targetVessel, p.damage);
        if (res.sunk) {
          emitLoot(signals, 'vessel', res.x, SEA_Y + 0.4, res.z, p.wave, p.earlyBonus, p.lootFlorinsMult);
        }
      }
      if (p.splashRadius > ECONOMY.defenseCannonSplashRadius) {
        for (const v of raid.vessels) {
          if (v === p.targetVessel || v.hurt >= 3 || v.edgeCut || v.aground !== null) continue;
          if (Math.hypot(v.x - tx, v.z - tz) > p.splashRadius) continue;
          const res = raid.damageVessel(v, p.damage);
          if (res.sunk) {
            emitLoot(signals, 'vessel', res.x, SEA_Y + 0.4, res.z, p.wave, p.earlyBonus, p.lootFlorinsMult);
          }
        }
      }
    }
    if (typeof raid.damageRaider === 'function') {
      for (const r of raid.raiders) {
        const pos = raid.raiderPosition(r);
        if (!pos) continue;
        if (Math.hypot(pos.x - tx, pos.z - tz) > p.splashRadius) continue;
        const res = raid.damageRaider(r, p.damage, board);
        if (res.killed) {
          emitLoot(
            signals,
            res.role === 'chief' ? 'chief' : 'raider',
            res.x,
            res.y,
            res.z,
            p.wave,
            p.earlyBonus,
            p.lootFlorinsMult,
          );
        }
      }
    }
    fxOf(ctx.stage).play({ actor: 'puff', variant: 'dust' }, 0.55, (t, out) =>
      place(tx, ty + t * 0.4, tz, 0, 0.22 + t * 0.35, 0.2 + t * 0.25, 0.22 + t * 0.35, out),
    );
    return;
  }

  if (p.targetRaider && typeof raid.damageRaider === 'function') {
    const res = raid.damageRaider(p.targetRaider, p.damage, board);
    if (res.killed) {
      emitLoot(
        signals,
        res.role === 'chief' ? 'chief' : 'raider',
        res.x,
        res.y,
        res.z,
        p.wave,
        p.earlyBonus,
        p.lootFlorinsMult,
      );
    }
  } else if (p.targetVessel && typeof raid.damageVessel === 'function') {
    const res = raid.damageVessel(p.targetVessel, p.damage * p.arrowVesselFactor);
    if (res.sunk) {
      emitLoot(signals, 'vessel', res.x, SEA_Y + 0.4, res.z, p.wave, p.earlyBonus, p.lootFlorinsMult);
    }
  }
  fxOf(ctx.stage).play({ actor: 'puff', variant: 'dust' }, 0.35, (t, out) =>
    place(tx, ty + t * 0.2, tz, 0, 0.08 + t * 0.14, 0.08 + t * 0.14, 0.08 + t * 0.14, out),
  );
}

export default defineSystem<State>({
  id: 'defense',
  order: 27,
  create(): State {
    return {
      turrets: [],
      projectiles: [],
    };
  },
  sync(state: State, next: Town): void {
    state.turrets = collectTurrets(next);
  },
  update(state: State, dt: number, signals: Signals, ctx: SystemContext): void {
    const bridge = charterOf(ctx.stage);
    if (!bridge || bridge.getState().mode !== 'charter') {
      if (state.projectiles.length > 0) releaseAllProjectiles(state);
      return;
    }

    const raids = raidsOf(ctx.stage);
    const raid = raids.current;
    const defense = bridge.getDefenseStatus();
    if (!raid || raid.beat === 'done' || raid.beat === 'away' || defense.raidRepelled) {
      if (state.projectiles.length > 0) releaseAllProjectiles(state);
      return;
    }

    const upgrades = bridge.getUpgradesStatus();
    const effects =
      bridge.getBlessingsStatus?.().effects ?? computeBlessingEffects(bridge.getState().blessings);
    const artilleryLv = upgrades.paidToday ? (defense.artilleryLevel ?? 0) : 0;
    const rateMult = 1 + getArtilleryDefenseBonus(artilleryLv);
    const castleMult = Math.max(1, defense.castleMultiplier ?? 1);
    const arrowDmg = Number(
      (
        ECONOMY.defenseArrowDamage *
        (1 + artilleryLv * 0.25) *
        castleMult *
        effects.arrowDamageMult
      ).toFixed(2),
    );
    const cannonDmg = Number(
      (
        ECONOMY.defenseCannonDamage *
        (1 + artilleryLv * 0.5) *
        castleMult *
        effects.cannonDamageMult
      ).toFixed(2),
    );
    const cannonSplashRadius = ECONOMY.defenseCannonSplashRadius * effects.cannonSplashMult;
    const arrowRateMult = rateMult * effects.arrowRateMult;
    const cannonRateMult = rateMult * effects.cannonRateMult;
    const arrowVolleyCount = 1 + effects.arrowVolleyExtra;
    const cannonVolleyCount = 1 + effects.cannonVolleyExtra;
    const wave = Math.max(1, defense.wave ?? 1);
    const earlyBonus = Boolean(defense.earlyBonusActive);

    const fireSalvo = (
      turret: Turret,
      kind: ProjectileKind,
      targets: ReadonlyArray<{
        readonly pos: { readonly x: number; readonly y: number; readonly z: number };
        readonly raider?: Raider;
        readonly vessel?: Vessel;
      }>,
      count: number,
      dmg: number,
      splash: number,
    ): void => {
      const step = kind === 'cannon' ? 0.28 : 0.22;
      for (let k = 0; k < count; k++) {
        const tgt = targets[k % targets.length]!;
        const offsetX = count > 1 ? (k - (count - 1) / 2) * step : 0;
        spawnProjectile(
          state,
          ctx,
          turret,
          kind,
          { ...tgt.pos },
          tgt.raider ?? null,
          tgt.vessel ?? null,
          dmg,
          splash,
          effects.arrowVesselFactor,
          effects.lootFlorinsMult,
          wave,
          earlyBonus,
          offsetX,
        );
      }
    };

    // 1. Advance existing projectiles & resolve impacts
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i]!;
      p.elapsed += dt;
      if (p.targetRaider && typeof raid.raiderPosition === 'function') {
        const cur = raid.raiderPosition(p.targetRaider);
        if (cur) p.to = { x: cur.x, y: cur.y, z: cur.z };
      } else if (p.targetVessel && p.targetVessel.hurt < 3) {
        p.to = { x: p.targetVessel.x, y: SEA_Y + 0.3, z: p.targetVessel.z };
      }
      const u = p.duration > 0 ? clamp01(p.elapsed / p.duration) : 1;
      const x = p.from.x + (p.to.x - p.from.x) * u;
      const z = p.from.z + (p.to.z - p.from.z) * u;
      const y = p.from.y + (p.to.y - p.from.y) * u + 4 * p.arcHeight * u * (1 - u);
      const vx = (p.to.x - p.from.x) / p.duration;
      const vz = (p.to.z - p.from.z) / p.duration;
      const vy = (p.to.y - p.from.y) / p.duration + (4 * p.arcHeight * (1 - 2 * u)) / p.duration;
      const horiz = Math.hypot(vx, vz) || 1e-4;
      const yaw = Math.atan2(vx, vz);
      const pitch = Math.atan2(vy, horiz);
      p.handle.setMatrix(fly(x, y, z, yaw, pitch, 0, 1));

      if (u >= 1) {
        p.handle.release();
        state.projectiles.splice(i, 1);
        resolveImpact(p, raid, raids.board, signals, ctx);
      }
    }

    // 2. Turret auto-targeting & firing
    for (const turret of state.turrets) {
      turret.arrowCooldown = Math.max(0, turret.arrowCooldown - dt);
      turret.cannonCooldown = Math.max(0, turret.cannonCooldown - dt);

      if (turret.kind === 'watchtower' || turret.kind === 'lighthouse') {
        const range =
          (turret.kind === 'lighthouse'
            ? ECONOMY.defenseLighthouseRange
            : ECONOMY.defenseArrowRange) * effects.arrowRangeMult;
        const baseInterval =
          turret.kind === 'lighthouse'
            ? ECONOMY.defenseLighthouseInterval
            : ECONOMY.defenseArrowInterval;
        const dmg =
          turret.kind === 'lighthouse'
            ? ECONOMY.defenseLighthouseDamage *
              (1 + artilleryLv * 0.25) *
              castleMult *
              effects.arrowDamageMult
            : arrowDmg;

        if (turret.arrowCooldown <= 0) {
          const targets = pickNearestRaiders(raid, turret.x, turret.z, range, arrowVolleyCount);
          if (targets.length > 0) {
            turret.arrowCooldown = baseInterval / arrowRateMult;
            fireSalvo(turret, 'arrow', targets, arrowVolleyCount, dmg, 0);
          } else if (turret.kind === 'lighthouse' || effects.arrowVesselFactor > 0.5) {
            const vTargets = pickNearestVessels(raid, turret.x, turret.z, range, arrowVolleyCount);
            if (vTargets.length > 0) {
              turret.arrowCooldown = baseInterval / arrowRateMult;
              fireSalvo(turret, 'arrow', vTargets, arrowVolleyCount, dmg, 0);
            }
          }
        }
      }

      const canFireCannon =
        turret.kind === 'keep' || (turret.kind === 'watchtower' && artilleryLv >= 1);
      if (canFireCannon && turret.cannonCooldown <= 0) {
        const range = turret.kind === 'keep' ? ECONOMY.defenseKeepRange : ECONOMY.defenseCannonRange;
        const interval =
          turret.kind === 'keep' ? ECONOMY.defenseKeepInterval : ECONOMY.defenseCannonInterval;
        const dmg =
          turret.kind === 'keep'
            ? ECONOMY.defenseKeepDamage *
              (1 + artilleryLv * 0.5) *
              castleMult *
              (defense.keepPaid ? 1.25 : 1) *
              effects.cannonDamageMult
            : cannonDmg;
        const vTargets = pickNearestVessels(raid, turret.x, turret.z, range, cannonVolleyCount);
        if (vTargets.length > 0) {
          turret.cannonCooldown = interval / cannonRateMult;
          fireSalvo(turret, 'cannon', vTargets, cannonVolleyCount, dmg, cannonSplashRadius);
        } else {
          const rTargets = pickNearestRaiders(raid, turret.x, turret.z, range, cannonVolleyCount);
          if (rTargets.length > 0) {
            turret.cannonCooldown = interval / cannonRateMult;
            fireSalvo(turret, 'cannon', rTargets, cannonVolleyCount, dmg, cannonSplashRadius);
          }
        }
      }
    }
  },
  dispose(state: State): void {
    releaseAllProjectiles(state);
    state.turrets = [];
  },
});
