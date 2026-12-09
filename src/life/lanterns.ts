import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import { TimeOfDay } from '../style/palette';
import { createSoftGlowTexture } from '../style/step3Textures';

export interface RiverLanternsController {
  group: THREE.Group;
  spawnLantern: () => number;
  seedInitialLanterns: (count: number) => void;
  clearLanterns: () => void;
  getCount: () => number;
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setFestivalBoost: (active: boolean) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

interface LanternItem {
  group: THREE.Group;
  x: number;
  z: number;
  driftSpeed: number;
  swayAmp: number;
  phase: number;
}

const MAX_LANTERNS = 24;

// Curated deterministic river positions for ?lanterns=6 night verification
// Carefully kept clear of the painted boat at (0.75, 10.4) and awning boats while visibly framing the canal
const PRESET_LANTERN_SPOTS: Array<[number, number]> = [
  [2.5, 11.4],
  [2.1, 7.6],
  [0.2, 4.4],
  [1.4, 0.4],
  [-0.7, -4.6],
  [1.1, -9.2],
  [-2.3, 6.2],
  [-1.9, -13.6],
  [2.6, -16.2],
  [-1.2, 16.5],
];

export function createRiverLanternSystem(
  scene: THREE.Scene,
  initialTime: TimeOfDay,
): RiverLanternsController {
  const group = new THREE.Group();
  group.name = 'jiangnan-river-lanterns';

  const baseGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.04, 8);
  const outerPetalGeo = new THREE.ConeGeometry(0.085, 0.2, 4);
  const innerPetalGeo = new THREE.ConeGeometry(0.065, 0.16, 4);
  const coreGeo = new THREE.SphereGeometry(0.055, 8, 8);
  const glowGeo = new THREE.PlaneGeometry(1.55, 1.55);

  const baseMat = createMatteMaterial({
    color: '#4f6853',
    roughness: 0.9,
  });
  const outerPetalMat = createMatteMaterial({
    color: '#f2d3cf',
    emissive: '#f4a962',
    emissiveIntensity: 0.45,
    roughness: 0.72,
  });
  const innerPetalMat = createMatteMaterial({
    color: '#faebd4',
    emissive: '#ffd07f',
    emissiveIntensity: 0.65,
    roughness: 0.65,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#ffe5a3',
  });
  const glowTex = createSoftGlowTexture();
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: '#f8be6a',
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const candleHaloMat = new THREE.SpriteMaterial({
    map: glowTex, color: '#ffc27a', transparent: true, opacity: 0,
    depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lanterns: LanternItem[] = [];
  let spawnCounter = 0;

  const buildLanternMesh = (): THREE.Group => {
    const item = new THREE.Group();

    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 0.025;
    item.add(base);

    // Outer lotus petals
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const petal = new THREE.Mesh(outerPetalGeo, outerPetalMat);
      petal.position.set(Math.cos(a) * 0.14, 0.085, Math.sin(a) * 0.14);
      petal.rotation.y = -a;
      petal.rotation.z = -0.82;
      item.add(petal);
    }

    // Inner lotus petals
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      const petal = new THREE.Mesh(innerPetalGeo, innerPetalMat);
      petal.position.set(Math.cos(a) * 0.085, 0.115, Math.sin(a) * 0.085);
      petal.rotation.y = -a;
      petal.rotation.z = -0.45;
      item.add(petal);
    }

    // Warm candle core
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 0.11;
    item.add(core);
    const candleHalo = new THREE.Sprite(candleHaloMat);
    candleHalo.userData.inkOutlineExclude = true;
    candleHalo.position.y = 0.16;
    candleHalo.scale.set(0.92, 0.92, 1);
    item.add(candleHalo);

    // Soft glowing reflection halo resting on the canal surface
    const halo = new THREE.Mesh(glowGeo, glowMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.018;
    item.add(halo);

    return item;
  };

  const addLanternAt = (x: number, z: number, phaseSeed: number): void => {
    if (lanterns.length >= MAX_LANTERNS) {
      const oldest = lanterns.shift();
      if (oldest) {
        group.remove(oldest.group);
      }
    }

    const meshGroup = buildLanternMesh();
    meshGroup.position.set(x, STAGE_LAYOUT.waterY, z);
    group.add(meshGroup);

    lanterns.push({
      group: meshGroup,
      x,
      z,
      driftSpeed: 0.28 + (phaseSeed % 5) * 0.045,
      swayAmp: 0.14 + (phaseSeed % 3) * 0.05,
      phase: phaseSeed * 1.37,
    });
  };

  const spawnLantern = (): number => {
    spawnCounter += 1;
    // Release near the bridge-south viewing zone, gently staggered across the canal
    const spread = ((spawnCounter * 1.618) % 1) * 5.2 - 2.6;
    const x = Math.abs(spread - 0.75) < 1.1 ? spread - 1.6 : spread;
    const z = 5.4 + ((spawnCounter * 0.73) % 1) * 7.8;
    addLanternAt(THREE.MathUtils.clamp(x, -3.2, 3.2), z, spawnCounter + 10);
    return lanterns.length;
  };

  const seedInitialLanterns = (count: number): void => {
    const safeCount = Math.max(0, Math.min(MAX_LANTERNS, Math.floor(count)));
    for (let i = 0; i < safeCount; i += 1) {
      const preset = PRESET_LANTERN_SPOTS[i];
      if (preset) {
        addLanternAt(preset[0], preset[1], i + 1);
      } else {
        const x = ((i * 1.9) % 5.6) - 2.8;
        const z = -16 + i * 3.1;
        addLanternAt(x, z, i + 1);
      }
    }
  };

  const clearLanterns = (): void => {
    for (const item of lanterns) {
      group.remove(item.group);
    }
    lanterns.length = 0;
  };

  let currentTime: TimeOfDay = initialTime;
  let festivalBoost = false;

  const applyGlowState = (): void => {
    const boost = festivalBoost ? 1 : 0;
    outerPetalMat.color.set(festivalBoost ? '#f4b5a6' : '#f2d3cf');
    innerPetalMat.color.set(festivalBoost ? '#ffe0a8' : '#faebd4');
    glowMat.color.set(festivalBoost ? '#ffa654' : '#f8be6a');
    candleHaloMat.color.set(festivalBoost ? '#ffaa58' : '#ffc27a');

    if (currentTime === 'day') {
      outerPetalMat.emissiveIntensity = 0.22 + boost * 0.16;
      innerPetalMat.emissiveIntensity = 0.38 + boost * 0.2;
      glowMat.opacity = 0.14 + boost * 0.08;
      candleHaloMat.opacity = 0;
    } else if (currentTime === 'dusk') {
      outerPetalMat.emissiveIntensity = 0.58 + boost * 0.22;
      innerPetalMat.emissiveIntensity = 0.82 + boost * 0.24;
      glowMat.opacity = 0.36 + boost * 0.12;
      candleHaloMat.opacity = 0.22 + boost * 0.1;
    } else {
      outerPetalMat.emissiveIntensity = 0.92 + boost * 0.32;
      innerPetalMat.emissiveIntensity = 1.25 + boost * 0.34;
      glowMat.opacity = 0.58 + boost * 0.16;
      candleHaloMat.opacity = 0.36 + boost * 0.14;
    }
  };

  const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
    currentTime = timeOfDay;
    applyGlowState();
  };

  const setFestivalBoost = (active: boolean): void => {
    festivalBoost = active;
    applyGlowState();
  };

  const update = (dt: number, elapsed: number): void => {
    for (const item of lanterns) {
      item.z -= item.driftSpeed * dt;
      if (item.z < -34) {
        item.z = 24;
      }
      const swayX = Math.sin(elapsed * 0.8 + item.phase) * item.swayAmp;
      const bobY = Math.sin(elapsed * 2.1 + item.phase) * 0.018;
      item.group.position.set(
        item.x + swayX,
        STAGE_LAYOUT.waterY + bobY,
        item.z,
      );
      item.group.rotation.y = elapsed * 0.22 + item.phase;
    }
  };

  const dispose = (): void => {
    baseGeo.dispose();
    outerPetalGeo.dispose();
    innerPetalGeo.dispose();
    coreGeo.dispose();
    glowGeo.dispose();
    baseMat.dispose();
    outerPetalMat.dispose();
    innerPetalMat.dispose();
    coreMat.dispose();
    glowMat.dispose();
    candleHaloMat.dispose();
    glowTex.dispose();
  };

  setTimeOfDay(initialTime);
  scene.add(group);

  return {
    group,
    spawnLantern,
    seedInitialLanterns,
    clearLanterns,
    getCount: () => lanterns.length,
    setTimeOfDay,
    setFestivalBoost,
    update,
    dispose,
  };
}
