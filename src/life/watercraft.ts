import * as THREE from 'three';
import {
  AwningBoatHandle,
  createAwningBoat,
  createYangzhouPaintedBoat,
  PaintedBoatHandle,
} from '../models/boats';
import { STAGE_LAYOUT } from '../scene/layout';
import { TimeOfDay } from '../style/palette';
import {
  ResolvedAwningRoute,
  ResolvedPaintedBoatRoute,
  ResolvedWaterRoutes,
  RoutePoint2D,
} from '../world/resolver';

export interface WatercraftController {
  group: THREE.Group;
  setRoutes: (routes: ResolvedWaterRoutes) => void;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setGrowthFactor: (factor: number) => void;
  setFocusGlowBoost: (boost: number) => void;
  update: (elapsed: number) => void;
}

interface CompiledPolyline {
  points: readonly RoutePoint2D[];
  cumLen: readonly number[];
  totalLength: number;
}

interface ActiveAwningCruise {
  handle: AwningBoatHandle;
  route: ResolvedAwningRoute | null;
  polyline: CompiledPolyline | null;
}

function compilePolyline(points: readonly RoutePoint2D[]): CompiledPolyline | null {
  if (points.length < 2) {
    return null;
  }
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    total += Math.hypot(b.x - a.x, b.z - a.z);
    cumLen.push(total);
  }
  if (total < 1.0) {
    return null;
  }
  return { points, cumLen, totalLength: total };
}

function samplePolyline(
  poly: CompiledPolyline,
  distance: number,
): { x: number; z: number; tx: number; tz: number } {
  const d = Math.max(0, Math.min(poly.totalLength, distance));
  const { points, cumLen } = poly;

  let segIdx = 0;
  for (let i = 1; i < cumLen.length; i += 1) {
    if ((cumLen[i] ?? 0) >= d || i === cumLen.length - 1) {
      segIdx = i - 1;
      break;
    }
  }

  const p0 = points[segIdx]!;
  const p1 = points[segIdx + 1] ?? p0;
  const d0 = cumLen[segIdx] ?? 0;
  const d1 = cumLen[segIdx + 1] ?? d0;
  const segLen = Math.max(0.0001, d1 - d0);
  const t = Math.max(0, Math.min(1, (d - d0) / segLen));

  const x = p0.x + (p1.x - p0.x) * t;
  const z = p0.z + (p1.z - p0.z) * t;
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const len = Math.max(0.0001, Math.hypot(dx, dz));

  return { x, z, tx: dx / len, tz: dz / len };
}

export function createWatercraftSystem(
  scene: THREE.Scene,
  initialTime: TimeOfDay,
  initialRoutes?: ResolvedWaterRoutes,
): WatercraftController {
  const group = new THREE.Group();
  group.name = 'jiangnan-watercraft';

  // Two low-profile awning boats (乌篷船, height ~1.40m) cruising cleanly through arch bridges
  const wupengA = createAwningBoat(initialTime);
  const wupengB = createAwningBoat(initialTime);
  group.add(wupengA.group);
  group.add(wupengB.group);

  // Hero Yangzhou painted pleasure boat (扬州画舫游船) strictly on wide bridge-free open water
  const paintedBoat: PaintedBoatHandle = createYangzhouPaintedBoat(initialTime);
  group.add(paintedBoat.group);

  const awningCruises: ActiveAwningCruise[] = [
    { handle: wupengA, route: null, polyline: null },
    { handle: wupengB, route: null, polyline: null },
  ];

  let currentTimeOfDay: TimeOfDay = initialTime;
  let currentGlowBoost = 0;
  let paintedRoute: ResolvedPaintedBoatRoute | null = null;
  let growthFactor = 1;
  let lastElapsed = 0;

  const applyVisibilityAndScale = (): void => {
    const clamped = Math.max(0, Math.min(1, growthFactor));
    const allowShow = clamped > 0.005;
    const s = Math.max(0.001, clamped);

    for (const cruise of awningCruises) {
      const active = allowShow && cruise.route !== null && cruise.polyline !== null;
      cruise.handle.group.visible = active;
      cruise.handle.group.scale.set(s, s, s);
    }

    const paintedActive = allowShow && paintedRoute !== null;
    paintedBoat.group.visible = paintedActive;
    paintedBoat.group.scale.set(s, s, s);
  };

  const update = (elapsed: number): void => {
    lastElapsed = elapsed;

    // 1. Update low-profile awning boats along their dynamic canal centerlines
    for (const cruise of awningCruises) {
      if (!cruise.route || !cruise.polyline) {
        cruise.handle.group.visible = false;
        continue;
      }

      const { route, polyline } = cruise;
      let dist: number;
      let dirSign = 1;

      if (route.mode === 'wrap') {
        const raw =
          route.startFraction * polyline.totalLength + elapsed * route.speed;
        dist =
          ((raw % polyline.totalLength) + polyline.totalLength) %
          polyline.totalLength;
      } else {
        // Smooth cosine-eased ping-pong turnaround for branch/dead-end canals
        const clampedStart = Math.max(0.05, Math.min(0.95, route.startFraction));
        const startAngle = Math.acos(1 - 2 * clampedStart);
        const angularSpeed = (route.speed / Math.max(4, polyline.totalLength)) * Math.PI;
        const cycle = startAngle + elapsed * angularSpeed;
        const progress = (1 - Math.cos(cycle)) * 0.5;
        dist = progress * polyline.totalLength;
        dirSign = Math.sin(cycle) >= 0 ? 1 : -1;
      }

      const sample = samplePolyline(polyline, dist);
      const tx = sample.tx * dirSign;
      const tz = sample.tz * dirSign;

      // Subtle mooring slowdown & calmer oar motion when passing alongside a dock berth
      let nearDock = false;
      if (route.dockStops && route.dockStops.length > 0) {
        for (const stop of route.dockStops) {
          if (Math.hypot(sample.x - stop.x, sample.z - stop.z) < 2.8) {
            nearDock = true;
            break;
          }
        }
      }

      // Subtle lateral water drift perpendicular to travel direction (kept small to respect bank margin)
      const perpX = -tz;
      const perpZ = tx;
      const sway = Math.sin(elapsed * 0.65 + route.phase) * (nearDock ? 0.05 : 0.12);
      const bobY = Math.sin(elapsed * 1.85 + route.phase) * 0.025;
      const rollZ = Math.sin(elapsed * 1.4 + route.phase) * 0.025;
      const pitchX = Math.cos(elapsed * 1.15 + route.phase) * 0.014;

      cruise.handle.group.position.set(
        sample.x + perpX * sway,
        STAGE_LAYOUT.waterY + bobY,
        sample.z + perpZ * sway,
      );

      // Local bow is -Z: heading (tx, tz) maps to rotY = atan2(-tx, -tz)
      const baseHeading = Math.atan2(-tx, -tz);
      const yawDrift = Math.cos(elapsed * 0.65 + route.phase) * (nearDock ? 0.014 : 0.032);
      cruise.handle.group.rotation.set(pitchX, baseHeading + yawDrift, rollZ);

      // Gentle sculling oar motion (calmer while gliding past a dock)
      const oarAmp = nearDock ? 0.08 : 0.24;
      cruise.handle.oarPivot.rotation.y =
        Math.sin(elapsed * 2.4 + route.phase) * oarAmp;
      cruise.handle.oarPivot.rotation.z =
        Math.cos(elapsed * 2.4 + route.phase) * (nearDock ? 0.03 : 0.08);
    }

    // 2. Update Yangzhou painted pleasure boat strictly on wide bridge-free water
    if (paintedRoute) {
      const cruiseCycle = elapsed * 0.095;
      const progress = (1 - Math.cos(cruiseCycle)) * 0.5;
      const boatX =
        paintedRoute.startX +
        (paintedRoute.endX - paintedRoute.startX) * progress +
        Math.sin(cruiseCycle) * paintedRoute.swayX;
      const boatZ =
        paintedRoute.startZ +
        (paintedRoute.endZ - paintedRoute.startZ) * progress +
        Math.sin(cruiseCycle) * paintedRoute.swayZ;
      const bobY = Math.sin(elapsed * 1.35) * 0.028;
      const rollZ = Math.sin(elapsed * 1.05) * 0.018;
      const pitchX = Math.cos(elapsed * 0.9) * 0.01;
      const headingYaw =
        paintedRoute.baseHeading + Math.sin(cruiseCycle * 0.5) * 0.06;

      paintedBoat.group.position.set(boatX, STAGE_LAYOUT.waterY + bobY, boatZ);
      paintedBoat.group.rotation.set(pitchX, headingYaw, rollZ);
      paintedBoat.oarPivot.rotation.y = Math.sin(elapsed * 1.75) * 0.22;
    }
  };

  const setRoutes = (routes: ResolvedWaterRoutes): void => {
    const needed = Math.min(4, Math.max(2, routes.awningRoutes.length));
    while (awningCruises.length < needed) {
      const extra = createAwningBoat(currentTimeOfDay);
      extra.setFocusGlowBoost(currentGlowBoost);
      group.add(extra.group);
      awningCruises.push({ handle: extra, route: null, polyline: null });
    }
    for (let i = 0; i < awningCruises.length; i += 1) {
      const slot = awningCruises[i];
      if (!slot) {
        continue;
      }
      const nextRoute = routes.awningRoutes[i] ?? null;
      const compiled = nextRoute ? compilePolyline(nextRoute.points) : null;
      slot.route = compiled ? nextRoute : null;
      slot.polyline = compiled;
    }

    paintedRoute = routes.paintedBoatRoute;
    applyVisibilityAndScale();
    update(lastElapsed);
  };

  const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
    currentTimeOfDay = timeOfDay;
    for (const cruise of awningCruises) {
      cruise.handle.setTimeOfDay(timeOfDay);
    }
    paintedBoat.setTimeOfDay(timeOfDay);
  };

  const setGrowthFactor = (factor: number): void => {
    growthFactor = Math.max(0, Math.min(1, factor));
    applyVisibilityAndScale();
  };

  const setFocusGlowBoost = (boost: number): void => {
    currentGlowBoost = boost;
    for (const cruise of awningCruises) {
      cruise.handle.setFocusGlowBoost(boost);
    }
    paintedBoat.setFocusGlowBoost(boost);
  };

  if (initialRoutes) {
    setRoutes(initialRoutes);
  } else {
    applyVisibilityAndScale();
  }

  scene.add(group);

  return {
    group,
    setRoutes,
    setTimeOfDay,
    setGrowthFactor,
    setFocusGlowBoost,
    update,
  };
}
