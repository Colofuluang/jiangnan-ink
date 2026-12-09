import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import {
  createPeachBlossomTexture,
  createWillowFrondTexture,
} from '../style/step3Textures';

export interface FoliageController {
  group: THREE.Group;
  willows: THREE.Group[];
  peaches: THREE.Group[];
  lotusPatches: THREE.Group[];
  setPeachBlossom: (amount: number, immediate?: boolean) => void;
  update: (elapsed: number, dt?: number) => void;
}

export interface WillowSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  leanX: number;
  leanZ: number;
  seed: number;
}

export interface PeachSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  seed: number;
}

export interface LotusPatchSpec {
  x: number;
  z: number;
  radius: number;
  padCount: number;
  flowerCount: number;
  seed: number;
}

export interface SwayItem {
  object: THREE.Object3D;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
  amp: number;
}

export interface SharedFoliageMaterials {
  barkMat: THREE.MeshStandardMaterial;
  willowTex: THREE.CanvasTexture;
  willowFrondMat: THREE.MeshStandardMaterial;
  willowCrownMat: THREE.MeshStandardMaterial;
  peachCrownMat: THREE.MeshStandardMaterial;
  gardenCrownMat: THREE.MeshStandardMaterial;
  peachTex: THREE.CanvasTexture;
  peachBlossomMat: THREE.MeshStandardMaterial;
  lotusPadMats: THREE.MeshStandardMaterial[];
  lotusOuterMat: THREE.MeshStandardMaterial;
  lotusInnerMat: THREE.MeshStandardMaterial;
  lotusPodMat: THREE.MeshStandardMaterial;
}

export function createSharedFoliageMaterials(): SharedFoliageMaterials {
  const willowTex = createWillowFrondTexture();
  const peachTex = createPeachBlossomTexture();
  return {
    barkMat: createMatteMaterial({
      color: '#52453b',
      roughness: 0.96,
    }),
    willowTex,
    willowFrondMat: createMatteMaterial({
      map: willowTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.92,
      seasonalRole: 'willow',
    }),
    willowCrownMat: createMatteMaterial({ color: '#678455', seasonalRole: 'willowCrown' }),
    peachCrownMat: createMatteMaterial({ color: '#d8aaa9', seasonalRole: 'peachCrown' }),
    gardenCrownMat: createMatteMaterial({ color: '#526e48', seasonalRole: 'gardenCrown' }),
    peachTex,
    peachBlossomMat: createMatteMaterial({
      map: peachTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.9,
      seasonalRole: 'peach',
    }),
    lotusPadMats: [
      createMatteMaterial({ color: '#58745c', roughness: 0.92, side: THREE.DoubleSide, seasonalRole: 'lotusPad' }),
      createMatteMaterial({ color: '#648166', roughness: 0.92, side: THREE.DoubleSide, seasonalRole: 'lotusPad' }),
      createMatteMaterial({ color: '#4f6954', roughness: 0.94, side: THREE.DoubleSide, seasonalRole: 'lotusPad' }),
    ],
    lotusOuterMat: createMatteMaterial({ color: '#e6b2bc', roughness: 0.85, seasonalRole: 'lotusFlower' }),
    lotusInnerMat: createMatteMaterial({ color: '#f3d2d8', roughness: 0.85, seasonalRole: 'lotusFlower' }),
    lotusPodMat: createMatteMaterial({ color: '#cbb168', roughness: 0.9, seasonalRole: 'lotusFlower' }),
  };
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

/** Canonical spheres and cylinders are collected by the town-wide instance batches. */
function cloud(root: THREE.Group, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), material);
  mesh.name = 'cloud-crown-lobe'; mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
  mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
}

function timber(root: THREE.Group, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, radius: number): void {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1, 1, 7), mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(radius, a.distanceTo(b), radius);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
}

export function buildWeepingWillow(
  spec: WillowSpec, barkMat: THREE.MeshStandardMaterial, frondMat: THREE.MeshStandardMaterial,
  swayItems: SwayItem[], crownMat: THREE.MeshStandardMaterial = barkMat,
): THREE.Group {
  const rng = createRng(spec.seed), s = spec.scale;
  const tree = new THREE.Group(); tree.position.set(spec.x, spec.y, spec.z);
  const fork = new THREE.Vector3(spec.leanX * s, 3.25 * s, spec.leanZ * s);
  timber(tree, barkMat, new THREE.Vector3(0, -0.05, 0), fork, 0.19 * s);
  const crown = new THREE.Group(); crown.name = 'willow-cloud-crown'; tree.add(crown);
  const frondGeo = new THREE.PlaneGeometry(0.64 * s, 2.10 * s); frondGeo.translate(0, -1.05 * s, 0);
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 0.4 + 0.2;
    const tip = new THREE.Vector3(fork.x + Math.cos(angle) * 1.23 * s, fork.y + (i % 2 ? 0.35 : 0.65) * s, fork.z + Math.sin(angle) * 1.23 * s);
    timber(tree, barkMat, fork, tip, 0.07 * s);
    cloud(crown, crownMat, tip.x, tip.y, tip.z, 1.28 * s, 0.94 * s, 1.20 * s);
    for (let j = 0; j < 4; j++) {
      const a = angle + (j - 1.5) * 0.48;
      const pivot = new THREE.Group(); pivot.name = 'willow-curtain';
      pivot.position.set(tip.x + Math.cos(a) * 0.72 * s, tip.y - 0.18 * s, tip.z + Math.sin(a) * 0.72 * s);
      for (const turn of [0, Math.PI / 2]) {
        const card = new THREE.Mesh(frondGeo, frondMat); card.rotation.y = a + turn;
        card.scale.set(1, 0.8 + rng() * 0.45, 1); pivot.add(card);
      }
      tree.add(pivot); swayItems.push({ object: pivot, baseRotX: 0, baseRotZ: 0, phase: rng() * 6.28, amp: 0.025 });
    }
  }
  return tree;
}

export function buildPeachBlossomTree(
  spec: PeachSpec, barkMat: THREE.MeshStandardMaterial, blossomMat: THREE.MeshStandardMaterial,
  swayItems: SwayItem[], blossomClusters: THREE.Group[], crownMat: THREE.MeshStandardMaterial = blossomMat,
): THREE.Group {
  const s = spec.scale, rng = createRng(spec.seed);
  const tree = new THREE.Group(); tree.position.set(spec.x, spec.y, spec.z); tree.rotation.y = spec.rotY;
  const fork = new THREE.Vector3(0.22 * s, 2.4 * s, 0);
  timber(tree, barkMat, new THREE.Vector3(0, -0.05, 0), fork, 0.15 * s);
  const crown = new THREE.Group(); crown.name = 'peach-cloud-crown'; tree.add(crown);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4, reach = i === 4 ? 0.35 : 1.0;
    const x = Math.cos(a) * reach * s, z = Math.sin(a) * reach * s, y = (3.15 + (i % 2) * 0.45) * s;
    timber(tree, barkMat, fork, new THREE.Vector3(x, y, z), 0.055 * s);
    cloud(crown, crownMat, x, y, z, 1.12 * s, 0.96 * s, 1.06 * s);
    const cluster = new THREE.Group(); cluster.position.set(x, y + 0.50 * s, z); tree.add(cluster);
    for (let j = 0; j < 4; j++) {
      const floret = new THREE.Mesh(new THREE.PlaneGeometry(0.66 * s, 0.66 * s), blossomMat);
      floret.position.set((rng() - 0.5) * s, rng() * 0.4 * s, (rng() - 0.5) * s);
      floret.rotation.set(-0.4, rng() * Math.PI, 0); cluster.add(floret);
    }
    blossomClusters.push(cluster); swayItems.push({ object: cluster, baseRotX: 0, baseRotZ: 0, phase: rng() * 6.28, amp: 0.012 });
  }
  return tree;
}

/** 香樟/乌桕, rounded bank shrubs and clipped courtyard hedges, without new save types. */
export function buildCloudGarden(kind: 'tree' | 'shrub' | 'hedge', bark: THREE.MeshStandardMaterial, leaf: THREE.MeshStandardMaterial, seed: number): THREE.Group {
  const root = new THREE.Group(); root.name = `cloud-garden-${kind}`;
  const rng = createRng(seed);
  if (kind === 'tree') {
    timber(root, bark, new THREE.Vector3(0, -0.08, 0), new THREE.Vector3(0.15, 3.5, 0), 0.18);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      cloud(root, leaf, Math.cos(a) * 0.82, 3.8 + (i % 2) * 0.45, Math.sin(a) * 0.82, 1.17, 1.14, 1.12);
    }
  } else if (kind === 'shrub') {
    for (let i = 0; i < 3; i++) cloud(root, leaf, (i - 1) * 0.66, 0.58 + rng() * 0.16, (rng() - 0.5) * 0.42, 0.82, 0.68, 0.74);
  } else {
    // Low rectangular core with rounded shoulders reads as a gardener's clipped hedge.
    const core = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.68, 0.72), leaf); core.position.y = 0.36; root.add(core);
    for (let i = 0; i < 5; i++) cloud(root, leaf, (i - 2) * 0.78, 0.70, 0, 0.56, 0.28, 0.48);
  }
  return root;
}

/**
 * Builds a notched circular lotus pad + optional pink lotus flower cluster (荷叶与粉荷).
 */
export function buildLotusPatch(
  spec: LotusPatchSpec,
  padMats: THREE.MeshStandardMaterial[],
  petalOuterMat: THREE.MeshStandardMaterial,
  petalInnerMat: THREE.MeshStandardMaterial,
  podMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const rng = createRng(spec.seed);
  const patch = new THREE.Group();
  patch.position.set(spec.x, STAGE_LAYOUT.waterY + 0.028, spec.z);

  for (let i = 0; i < spec.padCount; i += 1) {
    const a = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * spec.radius;
    const px = Math.cos(a) * dist;
    const pz = Math.sin(a) * dist;
    const padR = 0.24 + rng() * 0.24;

    // Notched circle lotus leaf (thetaLength leaves a crisp natural V-notch)
    const padGeo = new THREE.CircleGeometry(padR, 14, 0, Math.PI * 1.9);
    const padMat = padMats[i % padMats.length] ?? padMats[0];
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.name = 'lotus-pad';
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = rng() * Math.PI * 2;
    pad.position.set(px, (rng() - 0.5) * 0.01, pz);
    pad.receiveShadow = true;
    patch.add(pad);
  }

  // Delicate pink lotus blooms rising slightly above the pads
  const outerPetalGeo = new THREE.ConeGeometry(0.055, 0.16, 4);
  const innerPetalGeo = new THREE.ConeGeometry(0.042, 0.13, 4);

  for (let f = 0; f < spec.flowerCount; f += 1) {
    const a = rng() * Math.PI * 2;
    const dist = rng() * spec.radius * 0.72;
    const flower = new THREE.Group();
    flower.name = 'lotus-flower';
    flower.position.set(Math.cos(a) * dist, 0.09, Math.sin(a) * dist);

    // Outer ring of 6 pale-pink petals
    for (let p = 0; p < 6; p += 1) {
      const pa = (p / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(outerPetalGeo, petalOuterMat);
      petal.position.set(Math.cos(pa) * 0.065, 0.02, Math.sin(pa) * 0.065);
      petal.rotation.y = -pa;
      petal.rotation.z = -0.72;
      flower.add(petal);
    }

    // Inner ring of 5 softer blush petals
    for (let p = 0; p < 5; p += 1) {
      const pa = (p / 5) * Math.PI * 2 + 0.3;
      const petal = new THREE.Mesh(innerPetalGeo, petalInnerMat);
      petal.position.set(Math.cos(pa) * 0.04, 0.05, Math.sin(pa) * 0.04);
      petal.rotation.y = -pa;
      petal.rotation.z = -0.38;
      flower.add(petal);
    }

    // Tiny golden-ochre lotus seed pod center
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.02, 0.05, 7),
      podMat,
    );
    pod.position.y = 0.045;
    flower.add(pod);

    patch.add(flower);
  }

  return patch;
}

const WILLOW_SPECS: WillowSpec[] = [
  // West bank promenade: framing bridge & waterside without blocking bridge arch
  { x: -6.8, y: STAGE_LAYOUT.bankTopY, z: -7.8, scale: 1.05, leanX: 0.75, leanZ: 0.15, seed: 101 },
  { x: -6.8, y: STAGE_LAYOUT.bankTopY, z: 6.4, scale: 0.96, leanX: 0.72, leanZ: -0.1, seed: 102 },
  { x: -6.8, y: STAGE_LAYOUT.bankTopY, z: -22.2, scale: 1.08, leanX: 0.68, leanZ: 0.2, seed: 103 },
  { x: -6.8, y: STAGE_LAYOUT.bankTopY, z: 21.2, scale: 0.95, leanX: 0.62, leanZ: -0.15, seed: 104 },

  // East bank promenade: keeping bridge & boat camera sightlines clean
  { x: 6.8, y: STAGE_LAYOUT.bankTopY, z: -7.4, scale: 1.02, leanX: -0.74, leanZ: 0.12, seed: 201 },
  { x: 6.8, y: STAGE_LAYOUT.bankTopY, z: -22.8, scale: 1.06, leanX: -0.68, leanZ: -0.18, seed: 202 },
  { x: 7.4, y: STAGE_LAYOUT.bankTopY, z: 23.6, scale: 0.98, leanX: -0.65, leanZ: 0.15, seed: 203 },

  // Pagoda islet edge accents (softening the stone terrace without obscuring pedestal stairs or pagoda)
  {
    x: STAGE_LAYOUT.pagodaIslet.x - 6.6,
    y: STAGE_LAYOUT.pagodaIslet.topY,
    z: STAGE_LAYOUT.pagodaIslet.z - 3.4,
    scale: 1.04,
    leanX: -0.45,
    leanZ: -0.25,
    seed: 301,
  },
  {
    x: STAGE_LAYOUT.pagodaIslet.x + 6.7,
    y: STAGE_LAYOUT.pagodaIslet.topY,
    z: STAGE_LAYOUT.pagodaIslet.z + 2.9,
    scale: 0.96,
    leanX: 0.48,
    leanZ: 0.2,
    seed: 302,
  },
];

const PEACH_SPECS: PeachSpec[] = [
  // Restrained pale-pink accents beside courtyard walls & bridge approaches
  { x: -10.3, y: STAGE_LAYOUT.bankTopY, z: -5.8, scale: 0.92, rotY: 0.4, seed: 401 },
  { x: -10.2, y: STAGE_LAYOUT.bankTopY, z: 19.6, scale: 0.88, rotY: 1.9, seed: 402 },
  { x: 10.3, y: STAGE_LAYOUT.bankTopY, z: -5.6, scale: 0.9, rotY: -1.1, seed: 403 },
  { x: 13.4, y: STAGE_LAYOUT.houseTerraceY, z: 18.8, scale: 0.94, rotY: 2.3, seed: 404 },
  // Delicate peach accent on far-left edge of pagoda islet
  {
    x: STAGE_LAYOUT.pagodaIslet.x - 6.3,
    y: STAGE_LAYOUT.pagodaIslet.topY,
    z: STAGE_LAYOUT.pagodaIslet.z + 4.4,
    scale: 0.9,
    rotY: 0.8,
    seed: 405,
  },
];

const LOTUS_PATCH_SPECS: LotusPatchSpec[] = [
  // Strictly hugging the canal embankments (|x| ∈ [4.4, 5.2]), leaving center boat lane & stairs clear
  { x: -4.75, z: -15.5, radius: 1.2, padCount: 11, flowerCount: 3, seed: 501 },
  { x: -4.7, z: -26.2, radius: 1.25, padCount: 12, flowerCount: 3, seed: 502 },
  { x: 4.75, z: -21.2, radius: 1.2, padCount: 10, flowerCount: 3, seed: 503 },
  { x: 4.7, z: -5.4, radius: 1.05, padCount: 9, flowerCount: 2, seed: 504 },
  { x: -4.75, z: 17.6, radius: 1.25, padCount: 12, flowerCount: 3, seed: 505 },
  { x: 4.75, z: 12.6, radius: 1.15, padCount: 10, flowerCount: 3, seed: 506 },
  { x: 4.7, z: 22.8, radius: 1.2, padCount: 11, flowerCount: 2, seed: 507 },
  // Near pagoda islet shore
  {
    x: STAGE_LAYOUT.pagodaIslet.x - 8.2,
    z: STAGE_LAYOUT.pagodaIslet.z + 6.4,
    radius: 1.5,
    padCount: 12,
    flowerCount: 3,
    seed: 508,
  },
];

export function createJiangnanFoliage(scene: THREE.Scene): FoliageController {
  const group = new THREE.Group();
  group.name = 'jiangnan-foliage';

  const {
    barkMat,
    willowFrondMat,
    peachBlossomMat,
    willowCrownMat,
    peachCrownMat,
    lotusPadMats,
    lotusOuterMat,
    lotusInnerMat,
    lotusPodMat,
  } = createSharedFoliageMaterials();

  const swayItems: SwayItem[] = [];
  const blossomClusters: THREE.Group[] = [];
  const willows: THREE.Group[] = [];
  const peaches: THREE.Group[] = [];
  const lotusPatches: THREE.Group[] = [];

  for (const spec of WILLOW_SPECS) {
    const tree = buildWeepingWillow(spec, barkMat, willowFrondMat, swayItems, willowCrownMat);
    willows.push(tree);
    group.add(tree);
  }

  for (const spec of PEACH_SPECS) {
    const tree = buildPeachBlossomTree(
      spec,
      barkMat,
      peachBlossomMat,
      swayItems,
      blossomClusters,
      peachCrownMat,
    );
    peaches.push(tree);
    group.add(tree);
  }

  for (const spec of LOTUS_PATCH_SPECS) {
    const patch = buildLotusPatch(
      spec,
      lotusPadMats,
      lotusOuterMat,
      lotusInnerMat,
      lotusPodMat,
    );
    lotusPatches.push(patch);
    group.add(patch);
  }

  scene.add(group);

  let targetPeachAmount = 0.65;
  let currentPeachAmount = 0.65;

  const applyPeachClusters = (amount: number): void => {
    const clamped = THREE.MathUtils.clamp(amount, 0, 1);
    const clusterScale = 0.28 + clamped * 0.98;
    for (let i = 0; i < blossomClusters.length; i += 1) {
      const cluster = blossomClusters[i];
      if (!cluster) {
        continue;
      }
      const threshold = ((i * 37) % 10) / 10;
      const show = clamped > 0.06 && (clamped >= 0.45 || threshold <= clamped * 2.1);
      cluster.visible = show;
      if (show) {
        cluster.scale.setScalar(clusterScale);
      }
    }
  };

  const setPeachBlossom = (amount: number, immediate = false): void => {
    targetPeachAmount = THREE.MathUtils.clamp(amount, 0, 1);
    if (immediate) {
      currentPeachAmount = targetPeachAmount;
      applyPeachClusters(currentPeachAmount);
    }
  };

  applyPeachClusters(currentPeachAmount);

  const update = (elapsed: number, dt = 0.016): void => {
    if (Math.abs(targetPeachAmount - currentPeachAmount) > 0.002) {
      const rate = 1 - Math.exp(-dt * 3.5);
      currentPeachAmount += (targetPeachAmount - currentPeachAmount) * rate;
      applyPeachClusters(currentPeachAmount);
    }
    for (const item of swayItems) {
      item.object.rotation.z =
        item.baseRotZ + Math.sin(elapsed * 1.15 + item.phase) * item.amp;
      item.object.rotation.x =
        item.baseRotX + Math.cos(elapsed * 0.85 + item.phase * 1.3) * item.amp * 0.65;
    }
  };

  return { group, willows, peaches, lotusPatches, setPeachBlossom, update };
}
