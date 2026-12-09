import * as THREE from 'three';
import { Season, TimeOfDay } from '../style/palette';
import { CELL_SIZE, GRID_COLS, GRID_ROWS } from '../world/grid';

export interface SeasonalParticlesStats {
  readonly season: Season;
  readonly activeKind: 'none' | 'leaves' | 'snow';
  readonly activeCount: number;
  readonly visible: boolean;
}

export interface SeasonalParticlesController {
  group: THREE.Group;
  setState: (season: Season, timeOfDay: TimeOfDay) => void;
  setFocusState: (focusActive: boolean, progress: number) => void;
  update: (dt: number, elapsed: number) => void;
  getStats: () => SeasonalParticlesStats;
  dispose: () => void;
}

interface LeafSeed {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  driftX: number;
  driftZ: number;
  swayAmp: number;
  swayFreq: number;
  spinSpeedX: number;
  spinSpeedY: number;
  spinSpeedZ: number;
  phase: number;
  scale: number;
}

interface SnowSeed {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  driftX: number;
  driftZ: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  scale: number;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a slender pointed autumn maple/willow leaf silhouette (~0.24m x 0.13m).
 */
function createLeafGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0.0, 0.0, -0.14,   // tip
    -0.075, 0.014, -0.02, // left upper lobe
    0.075, 0.014, -0.02,  // right upper lobe
    -0.055, -0.008, 0.08, // left lower lobe
    0.055, -0.008, 0.08,  // right lower lobe
    0.0, 0.0, 0.14,    // stem base
  ]);
  const indices = [
    0, 1, 2,
    1, 3, 2,
    2, 3, 4,
    3, 5, 4,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Low-overhead single-batch InstancedMesh seasonal particles:
 * - Autumn: restrained drifting maple/ochre leaves (<= 110 instances, 1 draw call)
 * - Winter: restrained gentle snow flurries (<= 220 instances, 1 draw call)
 * - Spring / Summer: hidden (0 draw calls)
 * Added directly to `scene` (never townBuilder.rootGroup) so staticBakes stays 1.
 */
export function createSeasonalParticles(
  scene: THREE.Scene,
  initialSeason: Season,
  initialTime: TimeOfDay,
): SeasonalParticlesController {
  const group = new THREE.Group();
  group.name = 'jiangnan-seasonal-particles';
  group.userData.inkOutlineExclude = true;

  const rng = createRng(262026);
  const worldSpanX = GRID_COLS * CELL_SIZE;
  const worldSpanZ = GRID_ROWS * CELL_SIZE;
  // Cover active built core + canal sightlines without obscuring distant sky or UI
  const xHalf = Math.min(48, worldSpanX * 0.25);
  const zMin = -Math.min(54, worldSpanZ * 0.29);
  const zMax = Math.min(34, worldSpanZ * 0.19);
  const yMax = 21.5;
  const yMin = 0.28;

  // --- 1. Autumn Falling Leaves (Single InstancedMesh) ---
  const LEAF_COUNT = 145;
  const leafGeo = createLeafGeometry();
  // Base color is #ffffff so instanceColor multiplies cleanly without darkening
  const leafMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: true,
  });
  const leavesMesh = new THREE.InstancedMesh(leafGeo, leafMat, LEAF_COUNT);
  leavesMesh.name = 'autumn-leaves-instanced';
  leavesMesh.frustumCulled = false;

  const leafPalette = [
    new THREE.Color('#9e4939'), // 国画枫红
    new THREE.Color('#bc7e42'), // 暖赭杏黄
    new THREE.Color('#8a4b38'), // 深赭枫叶
    new THREE.Color('#c89c58'), // 枯金秋叶
  ];
  const leafSeeds: LeafSeed[] = [];
  const leafBaseColors: THREE.Color[] = [];

  for (let i = 0; i < LEAF_COUNT; i += 1) {
    const inForeground = i < 52;
    leafSeeds.push({
      x: inForeground ? (rng() - 0.5) * 30 : (rng() - 0.5) * xHalf * 2,
      y: inForeground ? 1.0 + rng() * 13.5 : yMin + rng() * (yMax - yMin),
      z: inForeground ? -14 + rng() * 32 : zMin + rng() * (zMax - zMin),
      fallSpeed: 0.72 + rng() * 0.58,
      driftX: 0.35 + rng() * 0.42,
      driftZ: -0.14 + rng() * 0.28,
      swayAmp: 0.45 + rng() * 0.55,
      swayFreq: 0.95 + rng() * 0.8,
      spinSpeedX: 0.9 + rng() * 1.4,
      spinSpeedY: 0.7 + rng() * 1.1,
      spinSpeedZ: 0.8 + rng() * 1.2,
      phase: rng() * Math.PI * 2,
      scale: 0.86 + rng() * 0.58,
    });
    const baseColor = leafPalette[i % leafPalette.length]!.clone();
    leafBaseColors.push(baseColor);
    leavesMesh.setColorAt(i, baseColor);
  }
  if (leavesMesh.instanceColor) {
    leavesMesh.instanceColor.needsUpdate = true;
  }
  group.add(leavesMesh);

  // --- 2. Winter Gentle Snow Flurries (Single InstancedMesh) ---
  const SNOW_COUNT = 270;
  const snowGeo = new THREE.OctahedronGeometry(0.092, 0);
  const snowMat = new THREE.MeshBasicMaterial({
    color: '#eef4f7',
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    fog: true,
  });
  const snowMesh = new THREE.InstancedMesh(snowGeo, snowMat, SNOW_COUNT);
  snowMesh.name = 'winter-snow-instanced';
  snowMesh.frustumCulled = false;

  const snowSeeds: SnowSeed[] = [];
  for (let i = 0; i < SNOW_COUNT; i += 1) {
    const inForeground = i < 95;
    snowSeeds.push({
      x: inForeground ? (rng() - 0.5) * 30 : (rng() - 0.5) * xHalf * 2,
      y: inForeground ? 0.9 + rng() * 14.0 : yMin + rng() * (yMax - yMin),
      z: inForeground ? -14 + rng() * 32 : zMin + rng() * (zMax - zMin),
      fallSpeed: 1.05 + rng() * 0.75,
      driftX: 0.22 + rng() * 0.26,
      driftZ: -0.1 + rng() * 0.2,
      swayAmp: 0.32 + rng() * 0.42,
      swayFreq: 0.7 + rng() * 0.65,
      phase: rng() * Math.PI * 2,
      scale: 0.68 + rng() * 0.7,
    });
  }
  group.add(snowMesh);

  const dummy = new THREE.Object3D();
  const tintedColor = new THREE.Color();
  const timeTint = new THREE.Color();

  let currentSeason: Season = initialSeason;
  let currentTime: TimeOfDay = initialTime;
  let focusVisibilityScale = 1;
  let lastElapsed = 0;

  const applyTimePalette = (): void => {
    if (currentTime === 'day') {
      timeTint.set('#ffffff');
      leafMat.opacity = 0.88 * focusVisibilityScale;
      snowMat.color.set('#f2f6f8');
      snowMat.opacity = 0.74 * focusVisibilityScale;
    } else if (currentTime === 'dusk') {
      timeTint.set('#e8c4a8');
      leafMat.opacity = 0.84 * focusVisibilityScale;
      snowMat.color.set('#e8dcd4');
      snowMat.opacity = 0.66 * focusVisibilityScale;
    } else {
      // Restrained cool indigo-tinted leaves & pale moonlit snow at night
      timeTint.set('#6c7f92');
      leafMat.opacity = 0.74 * focusVisibilityScale;
      snowMat.color.set('#bfd3e4');
      snowMat.opacity = 0.62 * focusVisibilityScale;
    }

    for (let i = 0; i < LEAF_COUNT; i += 1) {
      tintedColor.copy(leafBaseColors[i]!).multiply(timeTint);
      leavesMesh.setColorAt(i, tintedColor);
    }
    if (leavesMesh.instanceColor) {
      leavesMesh.instanceColor.needsUpdate = true;
    }
  };

  const syncVisibility = (): void => {
    const allowed = focusVisibilityScale > 0.02;
    leavesMesh.visible = allowed && currentSeason === 'autumn';
    snowMesh.visible = allowed && currentSeason === 'winter';
    group.visible = leavesMesh.visible || snowMesh.visible;
  };

  const updateMatrices = (dt: number, elapsed: number): void => {
    if (leavesMesh.visible) {
      for (let i = 0; i < LEAF_COUNT; i += 1) {
        const s = leafSeeds[i]!;
        if (dt > 0) {
          s.y -= s.fallSpeed * dt;
          s.x += s.driftX * dt;
          s.z += s.driftZ * dt;
          if (s.y < yMin) {
            s.y = yMax - (i % 7) * 0.25;
            s.x = ((i * 37.17 + elapsed * 1.9) % (xHalf * 2)) - xHalf;
          }
          if (s.x > xHalf) s.x -= xHalf * 2;
          if (s.x < -xHalf) s.x += xHalf * 2;
          if (s.z > zMax) s.z = zMin;
          if (s.z < zMin) s.z = zMax;
        }
        const swayX = Math.sin(elapsed * s.swayFreq + s.phase) * s.swayAmp;
        const swayZ = Math.cos(elapsed * s.swayFreq * 0.8 + s.phase) * s.swayAmp * 0.45;
        dummy.position.set(s.x + swayX, s.y, s.z + swayZ);
        dummy.rotation.set(
          elapsed * s.spinSpeedX + s.phase,
          elapsed * s.spinSpeedY + s.phase * 0.7,
          elapsed * s.spinSpeedZ,
        );
        const sc = s.scale * focusVisibilityScale;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        leavesMesh.setMatrixAt(i, dummy.matrix);
      }
      leavesMesh.instanceMatrix.needsUpdate = true;
    }

    if (snowMesh.visible) {
      for (let i = 0; i < SNOW_COUNT; i += 1) {
        const s = snowSeeds[i]!;
        if (dt > 0) {
          s.y -= s.fallSpeed * dt;
          s.x += s.driftX * dt;
          s.z += s.driftZ * dt;
          if (s.y < yMin) {
            s.y = yMax - (i % 9) * 0.2;
            s.x = ((i * 53.31 + elapsed * 1.3) % (xHalf * 2)) - xHalf;
          }
          if (s.x > xHalf) s.x -= xHalf * 2;
          if (s.x < -xHalf) s.x += xHalf * 2;
          if (s.z > zMax) s.z = zMin;
          if (s.z < zMin) s.z = zMax;
        }
        const swayX = Math.sin(elapsed * s.swayFreq + s.phase) * s.swayAmp;
        const swayZ = Math.cos(elapsed * s.swayFreq * 0.75 + s.phase) * s.swayAmp * 0.4;
        dummy.position.set(s.x + swayX, s.y, s.z + swayZ);
        dummy.rotation.set(elapsed * 0.5 + s.phase, elapsed * 0.4, 0);
        const sc = s.scale * focusVisibilityScale;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        snowMesh.setMatrixAt(i, dummy.matrix);
      }
      snowMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const setState = (season: Season, timeOfDay: TimeOfDay): void => {
    currentSeason = season;
    currentTime = timeOfDay;
    applyTimePalette();
    syncVisibility();
    updateMatrices(0, lastElapsed);
  };

  const setFocusState = (focusActive: boolean, progress: number): void => {
    if (!focusActive) {
      focusVisibilityScale = 1;
    } else if (progress < 0.16) {
      // Tranquil focus start: completely hidden so scene stays serene
      focusVisibilityScale = 0;
    } else {
      focusVisibilityScale = Math.min(1, (progress - 0.16) / 0.36);
    }
    applyTimePalette();
    syncVisibility();
    updateMatrices(0, lastElapsed);
  };

  const update = (dt: number, elapsed: number): void => {
    lastElapsed = elapsed;
    if (!group.visible) {
      return;
    }
    updateMatrices(dt, elapsed);
  };

  const getStats = (): SeasonalParticlesStats => ({
    season: currentSeason,
    activeKind: leavesMesh.visible
      ? 'leaves'
      : snowMesh.visible
        ? 'snow'
        : 'none',
    activeCount: leavesMesh.visible
      ? LEAF_COUNT
      : snowMesh.visible
        ? SNOW_COUNT
        : 0,
    visible: group.visible,
  });

  const dispose = (): void => {
    leavesMesh.visible = false;
    snowMesh.visible = false;
    group.visible = false;
    leafGeo.dispose();
    leafMat.dispose();
    snowGeo.dispose();
    snowMat.dispose();
    group.removeFromParent();
  };

  setState(initialSeason, initialTime);
  scene.add(group);

  return {
    group,
    setState,
    setFocusState,
    update,
    getStats,
    dispose,
  };
}
