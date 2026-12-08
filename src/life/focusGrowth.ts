import * as THREE from 'three';
import { RiverLanternsController } from './lanterns';
import { WatercraftController } from './watercraft';
import { FoliageController } from '../models/foliage';
import { HousesController } from '../models/houses';
import { PagodaController } from '../models/pagoda';

export interface FocusGrowthTargets {
  houses: HousesController;
  pagodas: PagodaController[];
  foliage: FoliageController;
  bridgeDocks?: THREE.Group[];
  props?: THREE.Group[];
  watercraft: WatercraftController;
  lanterns: RiverLanternsController;
  onVisualsApplied?: () => void;
  onFocusStateApplied?: (focusActive: boolean, displayProgress: number) => void;
}

export interface FocusGrowthController {
  /**
   * Sets whether focus-driven growth mode is active.
   * When active=false (free roam), the town smoothly restores to full completeness.
   */
  setFocusMode: (
    active: boolean,
    initialProgress?: number,
    immediate?: boolean,
  ) => void;
  /** Updates target focus progress in [0, 1] while focus mode is active. */
  setProgress: (progress: number, immediate?: boolean) => void;
  /** Rebinds growth targets after townBuilder.rebuild(world) regenerates meshes. */
  rebind: (nextTargets: FocusGrowthTargets) => void;
  /** Advances smooth visual interpolation each frame. */
  update: (dt: number) => void;
  /** Returns current stage poem-style label for the top incense bar. */
  getStageLabel: (progress: number) => string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function stageRange(value: number, start: number, end: number): number {
  if (end <= start) {
    return value >= end ? 1 : 0;
  }
  return clamp01((value - start) / (end - start));
}

/**
 * Applies ground-anchored emergence scaling around an object's local (0, 0, 0) base.
 * Because every house, wall, pagoda, tree, and lotus patch has its local origin at the
 * ground/terrace/water plane, scaling from y=0 prevents any mid-growth floating.
 */
function applyGroundedScale(
  obj: THREE.Object3D,
  rawT: number,
  minXZ = 0.86,
): void {
  if (rawT <= 0.004) {
    obj.visible = false;
    obj.scale.set(minXZ, 0.001, minXZ);
    return;
  }
  obj.visible = true;
  const e = easeOutCubic(rawT);
  const xz = minXZ + (1 - minXZ) * e;
  obj.scale.set(xz, Math.max(0.001, e), xz);
}

/**
 * Orchestrates focus-driven progressive growth of the Jiangnan water town (0% -> 100%):
 * - 0.00 - 0.16: Tranquil canal & stone arch bridge (清寂态, boats & extra lanterns cleared)
 * - 0.16 - 0.48: Waterside white-wall grey-tile houses & courtyard walls rise from plinths
 * - 0.42 - 0.64: Distant 7-story octagonal pagoda rises from its Sumeru stone pad
 * - 0.54 - 0.78: Weeping willows, pale-pink peach blossoms & lotus patches unfurl
 * - 0.72 - 0.88: Awning boats & Yangzhou painted pleasure boat set sail
 * - 0.84 - 1.00: Warm town-wide illumination + automatic celebratory river lanterns at 100%
 */
export function createFocusGrowthController(
  initialTargets: FocusGrowthTargets,
): FocusGrowthController {
  let focusMode = false;
  let targetProgress = 1;
  let displayProgress = 1;
  let targetGlowBoost = 0;
  let displayGlowBoost = 0;
  let celebratoryLanternsSpawned = false;

  let currentTargets = initialTargets;
  let sortedHouses: THREE.Group[] = [];
  let sortedWalls: THREE.Group[] = [];
  let sortedBridgeDocks: THREE.Group[] = [];
  let sortedProps: THREE.Group[] = [];

  const syncSortedLists = (): void => {
    sortedHouses = [...currentTargets.houses.houseItems].sort(
      (a, b) =>
        Math.hypot(a.position.x, a.position.z) -
        Math.hypot(b.position.x, b.position.z),
    );
    sortedWalls = [...currentTargets.houses.courtyardWallItems].sort(
      (a, b) =>
        Math.hypot(a.position.x, a.position.z) -
        Math.hypot(b.position.x, b.position.z),
    );
    sortedBridgeDocks = [...(currentTargets.bridgeDocks ?? [])].sort(
      (a, b) =>
        Math.hypot(a.position.x, a.position.z) -
        Math.hypot(b.position.x, b.position.z),
    );
    sortedProps = [...(currentTargets.props ?? [])].sort(
      (a, b) =>
        Math.hypot(a.position.x, a.position.z) -
        Math.hypot(b.position.x, b.position.z),
    );
  };
  syncSortedLists();

  const applyVisuals = (p: number, glow: number): void => {
    const { houses, pagodas, foliage, watercraft } = currentTargets;

    // 0. Zigzag bridges, flat bridges & docks (0.14 -> 0.32)
    const bdCount = Math.max(1, sortedBridgeDocks.length);
    for (let i = 0; i < sortedBridgeDocks.length; i += 1) {
      const item = sortedBridgeDocks[i];
      if (!item) {
        continue;
      }
      const start = 0.14 + (i / bdCount) * 0.10;
      const t = stageRange(p, start, start + 0.08);
      applyGroundedScale(item, t, 0.9);
    }

    // 1. Courtyard walls & waterfront houses (0.16 -> 0.48)
    const wallCount = Math.max(1, sortedWalls.length);
    for (let i = 0; i < sortedWalls.length; i += 1) {
      const wall = sortedWalls[i];
      if (!wall) {
        continue;
      }
      const start = 0.16 + (i / wallCount) * 0.14;
      const t = stageRange(p, start, start + 0.12);
      applyGroundedScale(wall, t, 0.9);
    }

    const houseCount = Math.max(1, sortedHouses.length);
    for (let i = 0; i < sortedHouses.length; i += 1) {
      const house = sortedHouses[i];
      if (!house) {
        continue;
      }
      const start = 0.18 + (i / houseCount) * 0.18;
      const t = stageRange(p, start, start + 0.12);
      applyGroundedScale(house, t, 0.9);
    }

    // 2. Distant octagonal pagoda(s) (0.42 -> 0.64)
    const pagodaT = stageRange(p, 0.42, 0.64);
    for (const pagoda of pagodas) {
      applyGroundedScale(pagoda.group, pagodaT, 0.88);
    }

    // 2b. Everyday courtyard/lane life props (0.48 -> 0.72, hidden in tranquil focus state)
    const propCount = Math.max(1, sortedProps.length);
    for (let i = 0; i < sortedProps.length; i += 1) {
      const prop = sortedProps[i];
      if (!prop) {
        continue;
      }
      const start = 0.48 + (i / propCount) * 0.14;
      const t = stageRange(p, start, start + 0.1);
      applyGroundedScale(prop, t, 0.75);
    }

    // 3. Weeping willows, peach blossoms & lotus patches (0.54 -> 0.78)
    const willowCount = Math.max(1, foliage.willows.length);
    for (let i = 0; i < foliage.willows.length; i += 1) {
      const tree = foliage.willows[i];
      if (!tree) {
        continue;
      }
      const start = 0.54 + (i / willowCount) * 0.12;
      const t = stageRange(p, start, start + 0.11);
      applyGroundedScale(tree, t, 0.25);
    }

    const peachCount = Math.max(1, foliage.peaches.length);
    for (let i = 0; i < foliage.peaches.length; i += 1) {
      const tree = foliage.peaches[i];
      if (!tree) {
        continue;
      }
      const start = 0.60 + (i / peachCount) * 0.08;
      const t = stageRange(p, start, start + 0.1);
      applyGroundedScale(tree, t, 0.25);
    }

    const lotusCount = Math.max(1, foliage.lotusPatches.length);
    for (let i = 0; i < foliage.lotusPatches.length; i += 1) {
      const patch = foliage.lotusPatches[i];
      if (!patch) {
        continue;
      }
      const start = 0.62 + (i / lotusCount) * 0.08;
      const t = stageRange(p, start, start + 0.09);
      applyGroundedScale(patch, t, 0.15);
    }

    // 4. Awning boats & Yangzhou painted boat (0.72 -> 0.88)
    const boatT = stageRange(p, 0.72, 0.88);
    watercraft.setGrowthFactor(easeOutCubic(boatT));

    // 5. Warm town-wide lighting boost in final stage (0.84 -> 1.00)
    houses.setFocusGlowBoost(glow);
    for (const pagoda of pagodas) {
      pagoda.setFocusGlowBoost(glow);
    }
    watercraft.setFocusGlowBoost(glow);
    currentTargets.onVisualsApplied?.();
    currentTargets.onFocusStateApplied?.(focusMode, p);
  };

  const rebind = (nextTargets: FocusGrowthTargets): void => {
    currentTargets = nextTargets;
    syncSortedLists();
    applyVisuals(displayProgress, displayGlowBoost);
  };

  const maybeTriggerCelebration = (p: number): void => {
    if (focusMode && p >= 0.999 && !celebratoryLanternsSpawned) {
      celebratoryLanternsSpawned = true;
      if (currentTargets.lanterns.getCount() < 6) {
        currentTargets.lanterns.seedInitialLanterns(
          6 - currentTargets.lanterns.getCount(),
        );
      }
    }
  };

  const setFocusMode = (
    active: boolean,
    initialProgress = 0,
    immediate = false,
  ): void => {
    focusMode = active;
    if (active) {
      const clamped = clamp01(initialProgress);
      targetProgress = clamped;
      targetGlowBoost = stageRange(clamped, 0.84, 1.0);
      celebratoryLanternsSpawned = false;

      // Clear existing river lanterns when entering a tranquil early focus state
      if (clamped < 0.999) {
        currentTargets.lanterns.clearLanterns();
      } else {
        maybeTriggerCelebration(clamped);
      }

      if (immediate) {
        displayProgress = targetProgress;
        displayGlowBoost = targetGlowBoost;
        applyVisuals(displayProgress, displayGlowBoost);
      }
    } else {
      // Smoothly restore complete water town when exiting/resetting focus
      targetProgress = 1;
      targetGlowBoost = 0;
      celebratoryLanternsSpawned = false;
      if (immediate) {
        displayProgress = 1;
        displayGlowBoost = 0;
        applyVisuals(1, 0);
      }
    }
  };

  const setProgress = (progress: number, immediate = false): void => {
    if (!focusMode) {
      return;
    }
    const clamped = clamp01(progress);
    targetProgress = clamped;
    targetGlowBoost = stageRange(clamped, 0.84, 1.0);
    maybeTriggerCelebration(clamped);

    if (immediate) {
      displayProgress = targetProgress;
      displayGlowBoost = targetGlowBoost;
      applyVisuals(displayProgress, displayGlowBoost);
    }
  };

  const update = (dt: number): void => {
    const smoothRate = 1 - Math.exp(-dt * 4.5);
    const prevP = displayProgress;
    const prevG = displayGlowBoost;

    displayProgress += (targetProgress - displayProgress) * smoothRate;
    displayGlowBoost += (targetGlowBoost - displayGlowBoost) * smoothRate;

    if (Math.abs(targetProgress - displayProgress) < 0.0005) {
      displayProgress = targetProgress;
    }
    if (Math.abs(targetGlowBoost - displayGlowBoost) < 0.0005) {
      displayGlowBoost = targetGlowBoost;
    }

    if (
      Math.abs(displayProgress - prevP) > 0.0001 ||
      Math.abs(displayGlowBoost - prevG) > 0.0001
    ) {
      applyVisuals(displayProgress, displayGlowBoost);
    }
  };

  const getStageLabel = (progress: number): string => {
    if (progress < 0.16) {
      return '烟波清寂';
    }
    if (progress < 0.44) {
      return '粉墙起屋';
    }
    if (progress < 0.62) {
      return '远岸立塔';
    }
    if (progress < 0.76) {
      return '垂柳抽花';
    }
    if (progress < 0.92) {
      return '画舫启航';
    }
    return '满城灯明';
  };

  return {
    setFocusMode,
    setProgress,
    rebind,
    update,
    getStageLabel,
  };
}
