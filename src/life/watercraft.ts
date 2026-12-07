import * as THREE from 'three';
import {
  AwningBoatHandle,
  createAwningBoat,
  createYangzhouPaintedBoat,
  PaintedBoatHandle,
} from '../models/boats';
import { STAGE_LAYOUT } from '../scene/layout';
import { TimeOfDay } from '../style/palette';

export interface WatercraftController {
  group: THREE.Group;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setGrowthFactor: (factor: number) => void;
  setFocusGlowBoost: (boost: number) => void;
  update: (elapsed: number) => void;
}

interface AwningCruise {
  handle: AwningBoatHandle;
  laneX: number;
  startZ: number;
  zMin: number;
  zMax: number;
  speed: number; // positive = southbound (+Z), negative = northbound (-Z)
  phase: number;
}

export function createWatercraftSystem(
  scene: THREE.Scene,
  initialTime: TimeOfDay,
): WatercraftController {
  const group = new THREE.Group();
  group.name = 'jiangnan-watercraft';

  // 1. Two low-profile awning boats (乌篷船, height ~1.40m) cruising cleanly through the arch bridge (3.3m+ headroom)
  const wupengSouth = createAwningBoat(initialTime);
  const wupengNorth = createAwningBoat(initialTime);
  group.add(wupengSouth.group);
  group.add(wupengNorth.group);

  const awningCruises: AwningCruise[] = [
    {
      handle: wupengSouth,
      laneX: -2.05,
      startZ: 2.2, // At t=0, gracefully emerging south of the stone bridge arch
      zMin: -34,
      zMax: 34,
      speed: 0.72,
      phase: 0.3,
    },
    {
      handle: wupengNorth,
      laneX: 1.95,
      startZ: -14.5, // At t=0, gliding northward toward the distant pagoda lake
      zMin: -36,
      zMax: 32,
      speed: -0.64,
      phase: 2.1,
    },
  ];

  // 2. Hero Yangzhou painted pleasure boat (扬州画舫游船) cruising strictly on the wide south open canal
  // Never crosses under the arch bridge (northmost prow stays >= 4.0m south of bridge face z = 2.0)
  const paintedBoat: PaintedBoatHandle = createYangzhouPaintedBoat(initialTime);
  group.add(paintedBoat.group);

  const update = (elapsed: number): void => {
    // Update low-profile awning boats gliding through the arch bridge
    for (const cruise of awningCruises) {
      const span = cruise.zMax - cruise.zMin;
      const rawOffset = cruise.startZ - cruise.zMin + elapsed * cruise.speed;
      const wrapped = ((rawOffset % span) + span) % span;
      const z = cruise.zMin + wrapped;

      const swayX = Math.sin(elapsed * 0.65 + cruise.phase) * 0.14;
      const bobY = Math.sin(elapsed * 1.85 + cruise.phase) * 0.025;
      const rollZ = Math.sin(elapsed * 1.4 + cruise.phase) * 0.025;
      const pitchX = Math.cos(elapsed * 1.15 + cruise.phase) * 0.014;

      cruise.handle.group.position.set(
        cruise.laneX + swayX,
        STAGE_LAYOUT.waterY + bobY,
        z,
      );
      // Local bow is -Z: heading +Z needs rotY = Math.PI, heading -Z needs rotY = 0
      const baseHeading = cruise.speed > 0 ? Math.PI : 0;
      const yawDrift = Math.cos(elapsed * 0.65 + cruise.phase) * 0.035;
      cruise.handle.group.rotation.set(pitchX, baseHeading + yawDrift, rollZ);

      // Gentle sculling oar motion
      cruise.handle.oarPivot.rotation.y =
        Math.sin(elapsed * 2.4 + cruise.phase) * 0.24;
      cruise.handle.oarPivot.rotation.z =
        Math.cos(elapsed * 2.4 + cruise.phase) * 0.08;
    }

    // Update hero Yangzhou painted pleasure boat on the open south canal (z ∈ [10.4, 25.4])
    // At t=0: cos(0) = 1 -> z = 10.4, x = 0.75, facing north-west-ish (rotY = 0.08) for crisp framing
    const cruiseCycle = elapsed * 0.095;
    const zProgress = (1 - Math.cos(cruiseCycle)) * 0.5; // 0 at t=0 -> 1 -> 0
    const boatZ = 10.4 + zProgress * 15.0;
    const boatX = 0.75 - Math.sin(cruiseCycle) * 0.62;
    const bobY = Math.sin(elapsed * 1.35) * 0.028;
    const rollZ = Math.sin(elapsed * 1.05) * 0.018;
    const pitchX = Math.cos(elapsed * 0.9) * 0.01;
    const headingYaw = 0.08 + Math.sin(cruiseCycle * 0.5) * 0.06;

    paintedBoat.group.position.set(boatX, STAGE_LAYOUT.waterY + bobY, boatZ);
    paintedBoat.group.rotation.set(pitchX, headingYaw, rollZ);
    paintedBoat.oarPivot.rotation.y = Math.sin(elapsed * 1.75) * 0.22;
  };

  const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
    wupengSouth.setTimeOfDay(timeOfDay);
    wupengNorth.setTimeOfDay(timeOfDay);
    paintedBoat.setTimeOfDay(timeOfDay);
  };

  const setGrowthFactor = (factor: number): void => {
    const clamped = Math.max(0, Math.min(1, factor));
    const visible = clamped > 0.005;
    const s = Math.max(0.001, clamped);
    for (const boatHandle of [wupengSouth, wupengNorth, paintedBoat]) {
      boatHandle.group.visible = visible;
      boatHandle.group.scale.set(s, s, s);
    }
  };

  const setFocusGlowBoost = (boost: number): void => {
    wupengSouth.setFocusGlowBoost(boost);
    wupengNorth.setFocusGlowBoost(boost);
    paintedBoat.setFocusGlowBoost(boost);
  };

  // Evaluate deterministic t=0 pose immediately for first-frame screenshot consistency
  update(0);
  scene.add(group);

  return { group, setTimeOfDay, setGrowthFactor, setFocusGlowBoost, update };
}
