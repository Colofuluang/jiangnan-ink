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

/**
 * Builds a single drooping weeping willow (青绿垂柳) with leaning gnarled trunk,
 * arching boughs, and layered cascading willow-frond curtains (strictly no sphere/cone blobs).
 */
export function buildWeepingWillow(
  spec: WillowSpec,
  barkMat: THREE.MeshStandardMaterial,
  frondMat: THREE.MeshStandardMaterial,
  swayItems: SwayItem[],
): THREE.Group {
  const rng = createRng(spec.seed);
  const tree = new THREE.Group();
  tree.position.set(spec.x, spec.y, spec.z);

  const s = spec.scale;

  // 1. Gently leaning curved willow trunk (微倾曲干)
  const trunkH = 3.55 * s;
  const p0 = new THREE.Vector3(0, -0.08, 0);
  const p1 = new THREE.Vector3(spec.leanX * 0.45 * s, trunkH * 0.48, spec.leanZ * 0.45 * s);
  const p2 = new THREE.Vector3(spec.leanX * 1.05 * s, trunkH, spec.leanZ * 1.05 * s);
  const trunkCurve = new THREE.CatmullRomCurve3([p0, p1, p2]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 10, 0.17 * s, 7, false);
  // Gently taper the trunk from root flare to crown fork
  const posAttr = trunkGeo.attributes.position;
  if (posAttr) {
    for (let i = 0; i < posAttr.count; i += 1) {
      const vy = posAttr.getY(i);
      const t = THREE.MathUtils.clamp(vy / trunkH, 0, 1);
      const center = trunkCurve.getPoint(t);
      const scaleRad = 1.28 - 0.55 * t;
      posAttr.setX(i, center.x + (posAttr.getX(i) - center.x) * scaleRad);
      posAttr.setZ(i, center.z + (posAttr.getZ(i) - center.z) * scaleRad);
    }
    posAttr.needsUpdate = true;
    trunkGeo.computeVertexNormals();
  }
  const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  tree.add(trunkMesh);

  // 2. 5 arching primary boughs radiating gracefully outward like a fountain
  const boughCount = 5;
  const frondGeo = new THREE.PlaneGeometry(0.68 * s, 2.55 * s);
  // Shift pivot to top of frond so curtains hang naturally from boughs and sway at tips
  frondGeo.translate(0, -1.275 * s, 0);

  for (let b = 0; b < boughCount; b += 1) {
    const baseAngle = (b / boughCount) * Math.PI * 2 + rng() * 0.45;
    const reach = (1.55 + rng() * 0.72) * s;
    const archPeak = (0.78 + rng() * 0.45) * s;
    const tipDrop = (0.18 + rng() * 0.28) * s;

    const dirX = Math.cos(baseAngle);
    const dirZ = Math.sin(baseAngle);

    const b0 = p2.clone();
    const b1 = new THREE.Vector3(
      p2.x + dirX * reach * 0.52 + spec.leanX * 0.25 * s,
      p2.y + archPeak,
      p2.z + dirZ * reach * 0.52 + spec.leanZ * 0.25 * s,
    );
    const b2 = new THREE.Vector3(
      p2.x + dirX * reach + spec.leanX * 0.45 * s,
      p2.y + archPeak - tipDrop,
      p2.z + dirZ * reach + spec.leanZ * 0.45 * s,
    );

    const boughCurve = new THREE.CatmullRomCurve3([b0, b1, b2]);
    const boughMesh = new THREE.Mesh(
      new THREE.TubeGeometry(boughCurve, 7, 0.055 * s, 5, false),
      barkMat,
    );
    boughMesh.castShadow = true;
    tree.add(boughMesh);

    // 3. Cascading willow-frond curtains hung along each arching bough
    const curtainsPerBough = 6;
    for (let c = 0; c < curtainsPerBough; c += 1) {
      const ct = 0.28 + (c / (curtainsPerBough - 1)) * 0.72;
      const anchor = boughCurve.getPoint(ct);
      const jitterX = (rng() - 0.5) * 0.34 * s;
      const jitterZ = (rng() - 0.5) * 0.34 * s;

      const curtainPivot = new THREE.Group();
      curtainPivot.name = 'willow-curtain';
      curtainPivot.position.set(
        anchor.x + jitterX,
        anchor.y + 0.06 * s,
        anchor.z + jitterZ,
      );

      // Crossed pair of slender drooping frond cards so willow reads airy from any angle
      const lenScale = 0.72 + rng() * 0.52;
      const cardA = new THREE.Mesh(frondGeo, frondMat);
      cardA.rotation.y = rng() * Math.PI;
      cardA.scale.set(0.85 + rng() * 0.3, lenScale, 1);
      curtainPivot.add(cardA);

      const cardB = new THREE.Mesh(frondGeo, frondMat);
      cardB.rotation.y = cardA.rotation.y + Math.PI * 0.52;
      cardB.scale.set(0.8 + rng() * 0.3, lenScale * 0.94, 1);
      curtainPivot.add(cardB);

      const baseRotX = (rng() - 0.5) * 0.08;
      const baseRotZ = (rng() - 0.5) * 0.08;
      curtainPivot.rotation.set(baseRotX, 0, baseRotZ);
      tree.add(curtainPivot);

      swayItems.push({
        object: curtainPivot,
        baseRotX,
        baseRotZ,
        phase: rng() * Math.PI * 2,
        amp: 0.035 + rng() * 0.032,
      });
    }
  }

  // Central upper crown sprigs to crown the fork gently without turning into a sphere
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    const pivot = new THREE.Group();
    pivot.name = 'willow-curtain';
    pivot.position.set(
      p2.x + Math.cos(a) * 0.42 * s,
      p2.y + 0.72 * s,
      p2.z + Math.sin(a) * 0.42 * s,
    );
    const card = new THREE.Mesh(frondGeo, frondMat);
    card.rotation.y = a;
    card.scale.set(0.9, 0.76, 1);
    pivot.add(card);
    tree.add(pivot);
    swayItems.push({
      object: pivot,
      baseRotX: 0,
      baseRotZ: 0,
      phase: rng() * Math.PI * 2,
      amp: 0.025,
    });
  }

  return tree;
}

/**
 * Builds a restrained Jiangnan pale-pink peach blossom tree (淡粉桃花树)
 * with gnarled dark twigs and sparse airy blossom sprigs.
 */
export function buildPeachBlossomTree(
  spec: PeachSpec,
  barkMat: THREE.MeshStandardMaterial,
  blossomMat: THREE.MeshStandardMaterial,
  swayItems: SwayItem[],
  blossomClusters: THREE.Group[],
): THREE.Group {
  const rng = createRng(spec.seed);
  const tree = new THREE.Group();
  tree.position.set(spec.x, spec.y, spec.z);
  tree.rotation.y = spec.rotY;

  const s = spec.scale;

  // Slender curving trunk
  const trunkH = 2.15 * s;
  const p0 = new THREE.Vector3(0, -0.06, 0);
  const p1 = new THREE.Vector3(0.18 * s, trunkH * 0.52, -0.08 * s);
  const p2 = new THREE.Vector3(0.32 * s, trunkH, 0.06 * s);
  const trunkCurve = new THREE.CatmullRomCurve3([p0, p1, p2]);
  const trunk = new THREE.Mesh(
    new THREE.TubeGeometry(trunkCurve, 8, 0.1 * s, 6, false),
    barkMat,
  );
  trunk.castShadow = true;
  tree.add(trunk);

  const sprigGeo = new THREE.PlaneGeometry(1.15 * s, 1.15 * s);

  // 4 slender spreading branches with sparse blossom clusters
  const branches = [
    { dx: 1.05, dy: 0.85, dz: 0.45 },
    { dx: -0.92, dy: 0.96, dz: 0.55 },
    { dx: 0.25, dy: 1.08, dz: -0.95 },
    { dx: -0.58, dy: 0.65, dz: -0.68 },
  ];

  for (const br of branches) {
    const mid = new THREE.Vector3(
      p2.x + br.dx * 0.5 * s,
      p2.y + br.dy * 0.55 * s,
      p2.z + br.dz * 0.5 * s,
    );
    const tip = new THREE.Vector3(
      p2.x + br.dx * s,
      p2.y + br.dy * s,
      p2.z + br.dz * s,
    );
    const branchCurve = new THREE.CatmullRomCurve3([p2, mid, tip]);
    const branchMesh = new THREE.Mesh(
      new THREE.TubeGeometry(branchCurve, 6, 0.042 * s, 5, false),
      barkMat,
    );
    branchMesh.castShadow = true;
    tree.add(branchMesh);

    // 2 airy crossed blossom sprig cards along the outer branch
    for (const t of [0.62, 1.0] as const) {
      const anchor = branchCurve.getPoint(t);
      const cluster = new THREE.Group();
      cluster.position.copy(anchor);

      const cardA = new THREE.Mesh(sprigGeo, blossomMat);
      cardA.rotation.set(
        (rng() - 0.5) * 0.35,
        rng() * Math.PI,
        (rng() - 0.5) * 0.35,
      );
      cluster.add(cardA);

      const cardB = new THREE.Mesh(sprigGeo, blossomMat);
      cardB.rotation.set(
        (rng() - 0.5) * 0.35,
        cardA.rotation.y + Math.PI * 0.48,
        (rng() - 0.5) * 0.35,
      );
      cluster.add(cardB);

      tree.add(cluster);
      blossomClusters.push(cluster);
      swayItems.push({
        object: cluster,
        baseRotX: cluster.rotation.x,
        baseRotZ: cluster.rotation.z,
        phase: rng() * Math.PI * 2,
        amp: 0.018,
      });
    }
  }

  return tree;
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
    const tree = buildWeepingWillow(spec, barkMat, willowFrondMat, swayItems);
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
