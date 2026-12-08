import * as THREE from 'three';
import { createDragonBoat, DragonBoatHandle } from '../models/dragonBoat';
import { STAGE_LAYOUT } from '../scene/layout';
import { FestivalId } from '../style/festival';
import { TimeOfDay } from '../style/palette';
import { ResolvedPaintedBoatRoute, ResolvedWaterRoutes } from '../world/resolver';
import { RiverLanternsController } from './lanterns';

export interface FestivalRuntimeStats {
  readonly festival: FestivalId;
  readonly dragonBoatVisible: boolean;
  readonly moonVisible: boolean;
  readonly moonReflectionVisible: boolean;
  readonly lanternWarmBoost: boolean;
}

export interface FestivalController {
  group: THREE.Group;
  setFestival: (festival: FestivalId) => void;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setRoutes: (routes: ResolvedWaterRoutes) => void;
  setFocusState: (focusActive: boolean, progress: number) => void;
  update: (dt: number, elapsed: number, camera: THREE.Camera) => void;
  getStats: () => FestivalRuntimeStats;
  dispose: () => void;
}

/**
 * Procedural soft ink-wash full moon CanvasTexture (淡墨中秋满月).
 * Restrained warm ivory disc with subtle lunar maria wash & gentle halo.
 */
function createInkMoonTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Outer gentle atmospheric halo
    const halo = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.5);
    halo.addColorStop(0, 'rgba(246, 237, 214, 0.36)');
    halo.addColorStop(0.5, 'rgba(220, 224, 218, 0.14)');
    halo.addColorStop(1, 'rgba(220, 224, 218, 0.0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // Crisp-soft moon disc
    const discRadius = size * 0.24;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, discRadius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    const discGrad = ctx.createRadialGradient(
      cx - discRadius * 0.18,
      cy - discRadius * 0.18,
      discRadius * 0.08,
      cx,
      cy,
      discRadius,
    );
    discGrad.addColorStop(0, '#fbf5e6');
    discGrad.addColorStop(0.75, '#f0e5cc');
    discGrad.addColorStop(1, '#dfd2b8');
    ctx.fillStyle = discGrad;
    ctx.fillRect(cx - discRadius, cy - discRadius, discRadius * 2, discRadius * 2);

    // Subtle ink-wash lunar maria (淡墨桂影) using soft radial gradients
    const drawMaria = (mx: number, my: number, r: number, alpha: number): void => {
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, r);
      mg.addColorStop(0, `rgba(128, 124, 114, ${alpha.toFixed(3)})`);
      mg.addColorStop(0.55, `rgba(136, 132, 122, ${(alpha * 0.45).toFixed(3)})`);
      mg.addColorStop(1, 'rgba(136, 132, 122, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    };
    drawMaria(cx - 12, cy - 8, 26, 0.22);
    drawMaria(cx + 15, cy + 10, 22, 0.18);
    drawMaria(cx + 5, cy - 16, 18, 0.14);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural shimmering horizontal water moon reflection texture (水面柔月影).
 */
function createMoonReflectionTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    const cx = width * 0.5;
    for (let i = 0; i < 18; i += 1) {
      const t = i / 17;
      const y = 22 + t * (height - 44);
      const envelope = Math.sin(t * Math.PI);
      const bandW = (14 + envelope * 30) * (0.85 + 0.15 * Math.sin(i * 2.1));
      const bandH = 4.2 + envelope * 3.5;
      const alpha = (0.08 + envelope * 0.28) * (i % 2 === 0 ? 1 : 0.72);
      const grad = ctx.createLinearGradient(cx - bandW, y, cx + bandW, y);
      grad.addColorStop(0, 'rgba(244, 234, 206, 0)');
      grad.addColorStop(0.5, `rgba(244, 234, 206, ${alpha.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(244, 234, 206, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - bandW, y - bandH * 0.5, bandW * 2, bandH);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface FestivalControllerDeps {
  readonly scene: THREE.Scene;
  readonly lanterns: RiverLanternsController;
  readonly onLanternWarmBoostChange: (boost: number) => void;
  readonly onLanternCountChanged: () => void;
  readonly initialFestival: FestivalId;
  readonly initialTime: TimeOfDay;
}

/**
 * Orchestrates lightweight, restrained Jiangnan festival easter eggs:
 * - Lantern Festival (元宵灯会): extra river lanterns + warmer eaves/lantern glow
 * - Dragon Boat Festival (端午竞渡): original painted dragon boat strictly on wide bridge-free open water,
 *   offset laterally & phase-shifted from the Yangzhou painted boat; gracefully hidden if no wide open water exists.
 * - Mid-Autumn Festival (中秋望月): night-only soft ink-wash full moon (clear of pagoda finial) + water moon reflection.
 */
export function createFestivalSystem(deps: FestivalControllerDeps): FestivalController {
  const group = new THREE.Group();
  group.name = 'jiangnan-festivals';

  let currentFestival: FestivalId = deps.initialFestival;
  let currentTime: TimeOfDay = deps.initialTime;
  let openWaterRoute: ResolvedPaintedBoatRoute | null = null;
  let focusActive = false;
  let focusProgress = 1;
  let lastElapsed = 0;

  // --- 1. Dragon Boat (lazy-created only if needed or created lightweight and toggled) ---
  const dragonBoat: DragonBoatHandle = createDragonBoat(currentTime);
  dragonBoat.group.visible = false;
  group.add(dragonBoat.group);

  // --- 2. Mid-Autumn Moon + Water Reflection ---
  const moonTex = createInkMoonTexture();
  const moonGeo = new THREE.PlaneGeometry(24, 24);
  const moonMat = new THREE.MeshBasicMaterial({
    map: moonTex,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.name = 'midautumn-ink-moon';
  // Positioned in upper-left sky from bridge cam (10.2, 5.6, 20.4) -> (0.8, 4.3, -4.0),
  // cleanly away from the right-side distant pagoda finial at (11, 11.6, -54) and top-right inscription.
  moonMesh.position.set(-22, 24.5, -104);
  moonMesh.renderOrder = -0.5;
  moonMesh.visible = false;
  group.add(moonMesh);

  const reflTex = createMoonReflectionTexture();
  const reflGeo = new THREE.PlaneGeometry(3.4, 9.2);
  const reflMat = new THREE.MeshBasicMaterial({
    map: reflTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: true,
    blending: THREE.AdditiveBlending,
  });
  const moonReflMesh = new THREE.Mesh(reflGeo, reflMat);
  moonReflMesh.name = 'midautumn-moon-reflection';
  moonReflMesh.rotation.x = -Math.PI / 2;
  moonReflMesh.position.set(-1.35, STAGE_LAYOUT.waterY + 0.016, 11.2);
  moonReflMesh.visible = false;
  group.add(moonReflMesh);

  const hasWideOpenWater = (): boolean => {
    if (!openWaterRoute) {
      return false;
    }
    const span = Math.hypot(
      openWaterRoute.endX - openWaterRoute.startX,
      openWaterRoute.endZ - openWaterRoute.startZ,
    );
    return span >= 6.0;
  };

  const applyFestivalEffects = (): void => {
    const isLantern = currentFestival === 'lantern';
    const isDragon = currentFestival === 'dragonboat';
    const isMidAutumn = currentFestival === 'midautumn';
    const isTranquilFocus = focusActive && focusProgress < 0.72;

    // 1. Lantern Festival: warmer eaves glow + extra festive river lanterns (unless tranquil focus)
    deps.lanterns.setFestivalBoost(isLantern);
    deps.onLanternWarmBoostChange(isLantern && !isTranquilFocus ? 1 : 0);
    if (isLantern && !isTranquilFocus && deps.lanterns.getCount() < 12) {
      deps.lanterns.seedInitialLanterns(12 - deps.lanterns.getCount());
      deps.onLanternCountChanged();
    }

    // 2. Dragon Boat: strictly on wide bridge-free open water & hidden during early focus
    dragonBoat.group.visible = isDragon && hasWideOpenWater() && !isTranquilFocus;

    // 3. Mid-Autumn Moon: strictly visible ONLY at night (hidden in day & dusk)
    const showMoon = isMidAutumn && currentTime === 'night';
    moonMesh.visible = showMoon;
    moonReflMesh.visible = showMoon && hasWideOpenWater();
    if (openWaterRoute) {
      const isNS =
        Math.abs(openWaterRoute.endZ - openWaterRoute.startZ) >=
        Math.abs(openWaterRoute.endX - openWaterRoute.startX);
      // Place moon reflection near the visible open-water head directly under the moon sightline
      const reflX = isNS
        ? openWaterRoute.startX - 1.15
        : openWaterRoute.startX + (openWaterRoute.endX - openWaterRoute.startX) * 0.35;
      const reflZ = isNS
        ? openWaterRoute.startZ - 4.2
        : openWaterRoute.startZ - 1.2;
      moonReflMesh.position.set(reflX, STAGE_LAYOUT.waterY + 0.016, reflZ);
      moonReflMesh.rotation.z = isNS ? 0 : Math.PI * 0.5;
    }
  };

  const updateDragonBoatTransform = (elapsed: number): void => {
    if (!dragonBoat.group.visible || !openWaterRoute) {
      return;
    }
    const route = openWaterRoute;
    const dx = route.endX - route.startX;
    const dz = route.endZ - route.startZ;
    const isNS = Math.abs(dz) >= Math.abs(dx);

    // Phase-shifted (+0.36*PI) & laterally offset to the opposite side of the 12m wide channel
    // so the dragon boat cruises visibly on open water without overlapping the Yangzhou painted boat or banks.
    const cycle = elapsed * 0.115 + Math.PI * 0.36;
    const progress = (1 - Math.cos(cycle)) * 0.5;
    const dirSign = Math.sin(cycle) >= 0 ? 1 : -1;

    const lateralX = isNS ? -2.65 : 0;
    const lateralZ = isNS ? 0 : -2.1;

    const x = route.startX + dx * progress + lateralX + Math.sin(cycle) * (isNS ? 0.18 : 0);
    const z = route.startZ + dz * progress + lateralZ + Math.sin(cycle) * (isNS ? 0 : 0.16);
    const bobY = Math.sin(elapsed * 2.1 + 1.2) * 0.024;
    const rollZ = Math.sin(elapsed * 1.6) * 0.02;
    const pitchX = Math.cos(elapsed * 1.35) * 0.012;

    // Local bow is -Z: heading (tx, tz) maps to atan2(-tx, -tz)
    const len = Math.max(0.001, Math.hypot(dx, dz));
    const tx = (dx / len) * dirSign;
    const tz = (dz / len) * dirSign;
    const heading = Math.atan2(-tx, -tz);

    dragonBoat.group.position.set(x, STAGE_LAYOUT.waterY + bobY, z);
    dragonBoat.group.rotation.set(pitchX, heading, rollZ);
    dragonBoat.update(elapsed);
  };

  const setFestival = (festival: FestivalId): void => {
    currentFestival = festival;
    applyFestivalEffects();
    updateDragonBoatTransform(lastElapsed);
  };

  const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
    currentTime = timeOfDay;
    dragonBoat.setTimeOfDay(timeOfDay);
    applyFestivalEffects();
  };

  const setRoutes = (routes: ResolvedWaterRoutes): void => {
    openWaterRoute = routes.paintedBoatRoute;
    applyFestivalEffects();
    updateDragonBoatTransform(lastElapsed);
  };

  const setFocusState = (active: boolean, progress: number): void => {
    focusActive = active;
    focusProgress = progress;
    applyFestivalEffects();
  };

  const update = (_dt: number, elapsed: number, camera: THREE.Camera): void => {
    lastElapsed = elapsed;
    updateDragonBoatTransform(elapsed);

    if (moonMesh.visible) {
      moonMesh.quaternion.copy(camera.quaternion);
    }
    if (moonReflMesh.visible) {
      const shimmer = 1 + Math.sin(elapsed * 1.7) * 0.06;
      moonReflMesh.scale.set(shimmer, 1, 1);
      reflMat.opacity = 0.64 + Math.sin(elapsed * 1.3 + 0.5) * 0.08;
    }
  };

  const getStats = (): FestivalRuntimeStats => ({
    festival: currentFestival,
    dragonBoatVisible: dragonBoat.group.visible,
    moonVisible: moonMesh.visible,
    moonReflectionVisible: moonReflMesh.visible,
    lanternWarmBoost:
      currentFestival === 'lantern' && !(focusActive && focusProgress < 0.72),
  });

  const dispose = (): void => {
    deps.lanterns.setFestivalBoost(false);
    deps.onLanternWarmBoostChange(0);
    dragonBoat.dispose();
    moonGeo.dispose();
    moonMat.dispose();
    moonTex.dispose();
    reflGeo.dispose();
    reflMat.dispose();
    reflTex.dispose();
    group.removeFromParent();
  };

  applyFestivalEffects();
  deps.scene.add(group);

  return {
    group,
    setFestival,
    setTimeOfDay,
    setRoutes,
    setFocusState,
    update,
    getStats,
    dispose,
  };
}
