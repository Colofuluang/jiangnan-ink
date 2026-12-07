import * as THREE from 'three';
import {
  ArchBridgeMaterials,
  buildArchBridgeGroup,
  createArchBridgeMaterials,
} from '../models/archBridge';
import {
  buildLotusPatch,
  buildPeachBlossomTree,
  buildWeepingWillow,
  createSharedFoliageMaterials,
  FoliageController,
  SharedFoliageMaterials,
  SwayItem,
} from '../models/foliage';
import {
  buildCourtyardWall,
  buildJiangnanHouse,
  createSharedHouseMaterials,
  HousesController,
  HouseSpec,
  SharedHouseMaterials,
} from '../models/houses';
import {
  buildOctagonalPagodaGroup,
  createPagodaMaterials,
  PagodaController,
  PagodaMaterials,
} from '../models/pagoda';
import { attachInkEdges, createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import { INK_PALETTE, TIME_PRESETS, TimeOfDay } from '../style/palette';
import { createSoftGlowTexture } from '../style/step3Textures';
import {
  createBluestoneFlagstoneTexture,
  createCanalWaterTexture,
  createStoneMasonryTexture,
} from '../style/textures';
import {
  facingToRadians,
  getCell,
  gridToWorld,
  JiangnanCell,
  JiangnanWorld,
} from './grid';

export interface TownBuilderController {
  rootGroup: THREE.Group;
  rebuild: (
    world: JiangnanWorld,
    highlightCell?: { col: number; row: number },
  ) => void;
  getWorld: () => JiangnanWorld;
  getBridgeCount: () => number;
  getHousesController: () => HousesController;
  getPagodaControllers: () => PagodaController[];
  getFoliageController: () => FoliageController;
  applyTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setPeachBlossom: (amount: number, immediate?: boolean) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

interface SharedTerrainMaterials {
  bedMat: THREE.MeshStandardMaterial;
  waterTex: THREE.CanvasTexture;
  waterMat: THREE.MeshStandardMaterial;
  reflectionMat: THREE.MeshBasicMaterial;
  glowTex: THREE.CanvasTexture;
  bankGlowMat: THREE.MeshBasicMaterial;
  embankmentWallTex: THREE.CanvasTexture;
  embankmentWallMat: THREE.MeshStandardMaterial;
  copingMat: THREE.MeshStandardMaterial;
  promenadeTex: THREE.CanvasTexture;
  promenadeMat: THREE.MeshStandardMaterial;
  housePlotTex: THREE.CanvasTexture;
  housePlotMat: THREE.MeshStandardMaterial;
  isletWallTex: THREE.CanvasTexture;
  isletWallMat: THREE.MeshStandardMaterial;
  isletTopTex: THREE.CanvasTexture;
  isletTopMat: THREE.MeshStandardMaterial;
}

interface BankReflectionSpot {
  mesh: THREE.Mesh;
  phase: number;
  baseScaleX: number;
}

interface PopAnimation {
  object: THREE.Object3D;
  elapsed: number;
  duration: number;
}

function easeOutBack(t: number): number {
  const c1 = 1.55;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function cellHash(col: number, row: number): number {
  let h = (col * 374761393 + row * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function createWatersideStairs(
  side: -1 | 1,
  edgeX: number,
  zCenter: number,
  stoneMat: THREE.Material,
  capMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const steps = 5;
  const stairWidth = 3.4;
  const stepDepth = 0.34;
  const startY = STAGE_LAYOUT.bankTopY - 0.14;
  const endY = STAGE_LAYOUT.waterY + 0.06;

  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    const topY = startY + (endY - startY) * t;
    const height = topY - STAGE_LAYOUT.riverBedY;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(stepDepth, height, stairWidth),
      stoneMat,
    );
    mesh.position.set(
      edgeX - side * (i + 0.5) * stepDepth,
      STAGE_LAYOUT.riverBedY + height * 0.5,
      zCenter,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    attachInkEdges(mesh, 35, 0.32);
    group.add(mesh);
  }

  const cheekHeight = STAGE_LAYOUT.bankTopY - STAGE_LAYOUT.riverBedY - 0.14;
  for (const dz of [-1, 1] as const) {
    const cheek = new THREE.Mesh(
      new THREE.BoxGeometry(steps * stepDepth + 0.16, cheekHeight, 0.24),
      capMat,
    );
    cheek.position.set(
      edgeX - side * (steps * stepDepth * 0.5),
      STAGE_LAYOUT.riverBedY + cheekHeight * 0.5,
      zCenter + dz * (stairWidth * 0.5 + 0.12),
    );
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    attachInkEdges(cheek, 30, 0.34);
    group.add(cheek);
  }

  return group;
}

function createSharedTerrainMaterials(
  initialTime: TimeOfDay,
): SharedTerrainMaterials {
  const waterTex = createCanalWaterTexture();
  const glowTex = createSoftGlowTexture();
  const embankmentWallTex = createStoneMasonryTexture(2, 1, true);
  const promenadeTex = createBluestoneFlagstoneTexture(2, 2);
  const housePlotTex = createBluestoneFlagstoneTexture(2, 2);
  const isletWallTex = createStoneMasonryTexture(8, 1, true);
  const isletTopTex = createBluestoneFlagstoneTexture(3, 3);

  return {
    bedMat: createMatteMaterial({
      color: INK_PALETTE.canalBed,
      roughness: 0.98,
    }),
    waterTex,
    waterMat: createMatteMaterial({
      color: TIME_PRESETS[initialTime].waterColor,
      map: waterTex,
      roughness: 0.78,
      metalness: 0.06,
      transparent: true,
      opacity: 0.9,
    }),
    reflectionMat: new THREE.MeshBasicMaterial({
      color: '#465d5b',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
    glowTex,
    bankGlowMat: new THREE.MeshBasicMaterial({
      map: glowTex,
      color: '#f2b86d',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    embankmentWallTex,
    embankmentWallMat: createMatteMaterial({
      map: embankmentWallTex,
      roughness: 0.94,
    }),
    copingMat: createMatteMaterial({
      color: '#9aa2a4',
      roughness: 0.92,
    }),
    promenadeTex,
    promenadeMat: createMatteMaterial({
      map: promenadeTex,
      roughness: 0.93,
    }),
    housePlotTex,
    housePlotMat: createMatteMaterial({
      color: '#e8e5dd',
      map: housePlotTex,
      roughness: 0.95,
    }),
    isletWallTex,
    isletWallMat: createMatteMaterial({
      map: isletWallTex,
      roughness: 0.94,
    }),
    isletTopTex,
    isletTopMat: createMatteMaterial({
      color: '#e5e3dc',
      map: isletTopTex,
      roughness: 0.94,
    }),
  };
}

function collectSharedResources(
  terrain: SharedTerrainMaterials,
  bridge: ArchBridgeMaterials,
  house: SharedHouseMaterials,
  pagoda: PagodaMaterials,
  foliage: SharedFoliageMaterials,
): {
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
} {
  const materials = new Set<THREE.Material>([
    terrain.bedMat,
    terrain.waterMat,
    terrain.reflectionMat,
    terrain.bankGlowMat,
    terrain.embankmentWallMat,
    terrain.copingMat,
    terrain.promenadeMat,
    terrain.housePlotMat,
    terrain.isletWallMat,
    terrain.isletTopMat,
    bridge.bodyMat,
    bridge.lightStoneMat,
    bridge.midStoneMat,
    bridge.trimStoneMat,
    house.wallMat,
    house.plinthMat,
    house.ridgeWhiteMat,
    house.slateCapMat,
    house.darkWoodMat,
    house.woodTrimMat,
    house.doorMat,
    house.windowMat,
    house.lanternRedMat,
    house.lanternGoldMat,
    house.courtyardVoidMat,
    pagoda.stoneLightMat,
    pagoda.stoneMidMat,
    pagoda.stoneDarkMat,
    pagoda.wallMat,
    pagoda.darkWoodMat,
    pagoda.bracketWoodMat,
    pagoda.windowMat,
    pagoda.ridgeWhiteMat,
    pagoda.slateMat,
    pagoda.goldMat,
    foliage.barkMat,
    foliage.willowFrondMat,
    foliage.peachBlossomMat,
    ...foliage.lotusPadMats,
    foliage.lotusOuterMat,
    foliage.lotusInnerMat,
    foliage.lotusPodMat,
  ]);

  const textures = new Set<THREE.Texture>([
    terrain.waterTex,
    terrain.glowTex,
    terrain.embankmentWallTex,
    terrain.promenadeTex,
    terrain.housePlotTex,
    terrain.isletWallTex,
    terrain.isletTopTex,
    bridge.masonryTex,
    house.baseTileTex,
    pagoda.baseTileTex,
    foliage.willowTex,
    foliage.peachTex,
  ]);

  for (const mat of materials) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map) {
      textures.add(std.map);
    }
    if (std.emissiveMap) {
      textures.add(std.emissiveMap);
    }
  }

  return { materials, textures };
}

function disposeObjectTree(
  root: THREE.Object3D,
  sharedMaterials: Set<THREE.Material>,
  sharedTextures: Set<THREE.Texture>,
): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const nonSharedMaterials = new Set<THREE.Material>();
  const nonSharedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh | THREE.LineSegments;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (!mesh.material) {
      return;
    }
    const matList = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];
    for (const mat of matList) {
      if (!sharedMaterials.has(mat)) {
        nonSharedMaterials.add(mat);
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map && !sharedTextures.has(std.map)) {
          nonSharedTextures.add(std.map);
        }
        if (std.emissiveMap && !sharedTextures.has(std.emissiveMap)) {
          nonSharedTextures.add(std.emissiveMap);
        }
      }
    }
  });

  for (const geo of geometries) {
    geo.dispose();
  }
  for (const tex of nonSharedTextures) {
    tex.dispose();
  }
  for (const mat of nonSharedMaterials) {
    mat.dispose();
  }
}

interface IsletCluster {
  cells: JiangnanCell[];
  centerX: number;
  centerZ: number;
  radius: number;
  hasPagoda: boolean;
}

function extractIsletClusters(world: JiangnanWorld): IsletCluster[] {
  const visited = new Set<number>();
  const clusters: IsletCluster[] = [];

  for (const cell of world.cells) {
    const idx = cell.row * world.cols + cell.col;
    if (cell.terrain !== 'islet' || visited.has(idx)) {
      continue;
    }

    const queue: JiangnanCell[] = [cell];
    visited.add(idx);
    const groupCells: JiangnanCell[] = [];

    while (queue.length > 0) {
      const curr = queue.shift();
      if (!curr) {
        continue;
      }
      groupCells.push(curr);
      const neighbors: ReadonlyArray<readonly [number, number]> = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dc, dr] of neighbors) {
        const nb = getCell(world, curr.col + dc, curr.row + dr);
        if (!nb || nb.terrain !== 'islet') {
          continue;
        }
        const nIdx = nb.row * world.cols + nb.col;
        if (!visited.has(nIdx)) {
          visited.add(nIdx);
          queue.push(nb);
        }
      }
    }

    const pagodaCell = groupCells.find((c) => c.structure.type === 'pagoda');
    let centerX = 0;
    let centerZ = 0;
    if (pagodaCell) {
      const pos = gridToWorld(world, pagodaCell.col, pagodaCell.row);
      centerX = pos.x + (pagodaCell.structure.offsetX ?? 0);
      centerZ = pos.z + (pagodaCell.structure.offsetZ ?? 0);
    } else {
      for (const c of groupCells) {
        const pos = gridToWorld(world, c.col, c.row);
        centerX += pos.x;
        centerZ += pos.z;
      }
      centerX /= groupCells.length;
      centerZ /= groupCells.length;
    }

    let maxDist = 0;
    for (const c of groupCells) {
      const pos = gridToWorld(world, c.col, c.row);
      const dist = Math.hypot(pos.x - centerX, pos.z - centerZ);
      if (dist > maxDist) {
        maxDist = dist;
      }
    }

    const radius = pagodaCell
      ? Math.max(STAGE_LAYOUT.pagodaIslet.radius, Math.min(10.5, maxDist + 2.4))
      : Math.max(4.4, maxDist + world.cellSize * 0.48);

    clusters.push({
      cells: groupCells,
      centerX,
      centerZ,
      radius,
      hasPagoda: Boolean(pagodaCell),
    });
  }

  return clusters;
}

function isWatersideBankCell(world: JiangnanWorld, cell: JiangnanCell): boolean {
  if (cell.terrain !== 'stoneBank') {
    return false;
  }
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dc, dr] of offsets) {
    const nb = getCell(world, cell.col + dc, cell.row + dr);
    if (!nb || nb.terrain === 'water') {
      return true;
    }
  }
  return false;
}

function buildHouseSpecForCell(
  world: JiangnanWorld,
  cell: JiangnanCell,
): HouseSpec {
  const { x: cx, z: cz } = gridToWorld(world, cell.col, cell.row);
  const { structure } = cell;
  const x = cx + (structure.offsetX ?? 0);
  const z = cz + (structure.offsetZ ?? 0);
  const facing = structure.facing ?? (x < 0 ? 'E' : 'W');
  const spanCells = structure.spanCells ?? 1;
  const variant = structure.houseVariant ?? 'front2F';
  const r = cellHash(cell.col, cell.row);

  if (variant === 'teahouse1F') {
    return {
      bank: facing === 'W' ? 'east' : 'west',
      rotY: facingToRadians(facing),
      x,
      z,
      span: spanCells === 2 ? 9.2 : 5.4,
      depth: 5.4,
      eaveY: 3.95,
      roofRise: 1.65,
      stories: 1,
      horseHead: true,
      lanternCount: spanCells === 2 ? 3 : 2,
      hasCanopy: false,
    };
  }

  if (variant === 'back2F') {
    const hasFrontGlow = cell.row === 10 || cell.row === 13;
    return {
      bank: facing === 'W' ? 'east' : 'west',
      rotY: facingToRadians(facing),
      x,
      z,
      span: spanCells === 2 ? 10.8 + r * 0.8 : 5.6,
      depth: 6.0,
      eaveY: 5.85 + r * 0.3,
      roofRise: 1.95 + r * 0.1,
      stories: 2,
      horseHead: true,
      lanternCount: hasFrontGlow ? 3 : 0,
      hasCanopy: hasFrontGlow,
    };
  }

  return {
    bank: facing === 'W' ? 'east' : 'west',
    rotY: facingToRadians(facing),
    x,
    z,
    span: spanCells === 2 ? 10.4 + r * 0.9 : 5.5,
    depth: 5.6 + (r > 0.5 ? 0.2 : 0),
    eaveY: 4.88 + r * 0.28,
    roofRise: 1.76 + r * 0.1,
    stories: 2,
    horseHead: true,
    lanternCount: spanCells === 2 ? (cell.col === 6 && cell.row === 12 ? 5 : 4) : 2,
    hasCanopy: true,
  };
}

export function createTownBuilder(
  scene: THREE.Scene,
  initialWorld: JiangnanWorld,
  initialTime: TimeOfDay,
  onAfterRebuild?: () => void,
): TownBuilderController {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'jiangnan-world-root';
  scene.add(rootGroup);

  // Shared procedural textures & materials reused across every rebuild(world)
  const terrainMats = createSharedTerrainMaterials(initialTime);
  const bridgeMats = createArchBridgeMaterials();
  const houseMats = createSharedHouseMaterials();
  const pagodaMats = createPagodaMaterials();
  const foliageMats = createSharedFoliageMaterials();
  const sharedResources = collectSharedResources(
    terrainMats,
    bridgeMats,
    houseMats,
    pagodaMats,
    foliageMats,
  );

  // Persistent water bed & animated celadon water surface
  const staticWaterGroup = new THREE.Group();
  staticWaterGroup.name = 'jiangnan-water-plane';

  const riverBed = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    terrainMats.bedMat,
  );
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.y = STAGE_LAYOUT.riverBedY;
  staticWaterGroup.add(riverBed);

  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    terrainMats.waterMat,
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = STAGE_LAYOUT.waterY;
  waterMesh.receiveShadow = true;
  staticWaterGroup.add(waterMesh);
  rootGroup.add(staticWaterGroup);

  // Dynamic world-driven state
  let currentWorld = initialWorld;
  let currentTime: TimeOfDay = initialTime;
  let houseGlowBoost = 0;
  let pagodaGlowBoost = 0;
  let targetPeachAmount = 0.65;
  let currentPeachAmount = 0.65;

  let dynamicGroup: THREE.Group | null = null;
  let bankReflectionSpots: BankReflectionSpot[] = [];
  let warmLights: THREE.PointLight[] = [];
  let swayItems: SwayItem[] = [];
  let blossomClusters: THREE.Group[] = [];
  let popAnimations: PopAnimation[] = [];
  let bridgeCount = 0;

  let housesController: HousesController;
  let pagodaControllers: PagodaController[] = [];
  let foliageController: FoliageController;

  const applyHouseGlow = (): void => {
    const baseWin =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.45 : 0.96;
    const baseLantern =
      currentTime === 'day' ? 0.04 : currentTime === 'dusk' ? 0.55 : 1.08;
    const baseLight =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.75 : 2.15;

    houseMats.windowMat.emissiveIntensity =
      baseWin + houseGlowBoost * (currentTime === 'day' ? 0.62 : 0.32);
    houseMats.lanternRedMat.emissiveIntensity =
      baseLantern + houseGlowBoost * 0.65;
    const finalLight =
      baseLight + houseGlowBoost * (currentTime === 'day' ? 1.1 : 0.75);
    for (const light of warmLights) {
      light.intensity = finalLight;
    }
  };

  const applyPagodaGlow = (): void => {
    const base =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.35 : 0.72;
    pagodaMats.windowMat.emissiveIntensity = base + pagodaGlowBoost * 0.55;
  };

  const applyWaterTheme = (): void => {
    const preset = TIME_PRESETS[currentTime];
    terrainMats.waterMat.color.set(preset.waterColor);
    terrainMats.waterMat.roughness = currentTime === 'night' ? 0.56 : 0.78;
    terrainMats.waterMat.metalness = currentTime === 'night' ? 0.16 : 0.06;

    if (currentTime === 'day') {
      terrainMats.bankGlowMat.opacity = 0;
      terrainMats.reflectionMat.color.set('#465d5b');
      terrainMats.reflectionMat.opacity = 0.24;
    } else if (currentTime === 'dusk') {
      terrainMats.bankGlowMat.opacity = 0.2;
      terrainMats.reflectionMat.color.set('#37494c');
      terrainMats.reflectionMat.opacity = 0.3;
    } else {
      terrainMats.bankGlowMat.opacity = 0.42;
      terrainMats.reflectionMat.color.set('#1a272f');
      terrainMats.reflectionMat.opacity = 0.42;
    }
  };

  const applyPeachClusters = (amount: number): void => {
    const clamped = THREE.MathUtils.clamp(amount, 0, 1);
    const clusterScale = 0.28 + clamped * 0.98;
    for (let i = 0; i < blossomClusters.length; i += 1) {
      const cluster = blossomClusters[i];
      if (!cluster) {
        continue;
      }
      const threshold = ((i * 37) % 10) / 10;
      const show =
        clamped > 0.06 && (clamped >= 0.45 || threshold <= clamped * 2.1);
      cluster.visible = show;
      if (show) {
        cluster.scale.setScalar(clusterScale);
      }
    }
  };

  const applyTimeOfDay = (timeOfDay: TimeOfDay): void => {
    currentTime = timeOfDay;
    applyWaterTheme();
    applyHouseGlow();
    applyPagodaGlow();
  };

  const setPeachBlossom = (amount: number, immediate = false): void => {
    targetPeachAmount = THREE.MathUtils.clamp(amount, 0, 1);
    if (immediate) {
      currentPeachAmount = targetPeachAmount;
      applyPeachClusters(currentPeachAmount);
    }
  };

  const rebuild = (
    world: JiangnanWorld,
    highlightCell?: { col: number; row: number },
  ): void => {
    if (dynamicGroup) {
      rootGroup.remove(dynamicGroup);
      disposeObjectTree(
        dynamicGroup,
        sharedResources.materials,
        sharedResources.textures,
      );
      dynamicGroup = null;
    }

    currentWorld = world;
    bankReflectionSpots = [];
    warmLights = [];
    swayItems = [];
    blossomClusters = [];
    popAnimations = [];
    pagodaControllers = [];
    bridgeCount = 0;

    const registerPop = (
      col: number,
      row: number,
      obj: THREE.Object3D,
    ): void => {
      if (
        highlightCell &&
        highlightCell.col === col &&
        highlightCell.row === row
      ) {
        obj.scale.set(0.86, 0.14, 0.86);
        popAnimations.push({ object: obj, elapsed: 0, duration: 0.34 });
      }
    };

    const nextDynamic = new THREE.Group();
    nextDynamic.name = 'jiangnan-dynamic-town';

    const terrainGroup = new THREE.Group();
    terrainGroup.name = 'jiangnan-terrain-cells';
    const bridgesGroup = new THREE.Group();
    bridgesGroup.name = 'jiangnan-bridges';
    const housesGroup = new THREE.Group();
    housesGroup.name = 'jiangnan-waterfront-houses';
    const pagodasGroup = new THREE.Group();
    pagodasGroup.name = 'jiangnan-pagodas';
    const foliageGroup = new THREE.Group();
    foliageGroup.name = 'jiangnan-foliage';

    const houseItems: THREE.Group[] = [];
    const courtyardWallItems: THREE.Group[] = [];
    const willows: THREE.Group[] = [];
    const peaches: THREE.Group[] = [];
    const lotusPatches: THREE.Group[] = [];

    const { riverBedY, bankTopY, houseTerraceY, waterY, pagodaIslet } =
      STAGE_LAYOUT;
    const cellSize = world.cellSize;
    const bankHeight = bankTopY - riverBedY;
    const plotHeight = houseTerraceY - riverBedY;

    // 1. Build stoneBank cells, masonry embankments, coping stones & curbs from grid data
    for (const cell of world.cells) {
      if (cell.terrain !== 'stoneBank') {
        continue;
      }

      const { x, z } = gridToWorld(world, cell.col, cell.row);
      const isWaterfront = isWatersideBankCell(world, cell);
      const topY = isWaterfront ? bankTopY : houseTerraceY;
      const height = isWaterfront ? bankHeight : plotHeight;
      const slabMat = isWaterfront
        ? terrainMats.promenadeMat
        : terrainMats.housePlotMat;

      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(cellSize, height, cellSize),
        slabMat,
      );
      slab.position.set(x, riverBedY + height * 0.5, z);
      slab.receiveShadow = true;
      terrainGroup.add(slab);

      // Dress each edge bordering water with a bluestone masonry embankment & coping stone
      const edgeDirs: ReadonlyArray<{
        dc: number;
        dr: number;
        horizontal: boolean;
      }> = [
        { dc: 1, dr: 0, horizontal: false },
        { dc: -1, dr: 0, horizontal: false },
        { dc: 0, dr: 1, horizontal: true },
        { dc: 0, dr: -1, horizontal: true },
      ];

      for (const dir of edgeDirs) {
        const nb = getCell(world, cell.col + dir.dc, cell.row + dir.dr);
        if (!nb || nb.terrain === 'water') {
          const wallThick = 0.44;
          const wallGeo = dir.horizontal
            ? new THREE.BoxGeometry(cellSize + 0.04, height, wallThick)
            : new THREE.BoxGeometry(wallThick, height, cellSize + 0.04);
          const wall = new THREE.Mesh(wallGeo, terrainMats.embankmentWallMat);
          wall.position.set(
            x + dir.dc * (cellSize * 0.5 - wallThick * 0.35),
            riverBedY + height * 0.5,
            z + dir.dr * (cellSize * 0.5 - wallThick * 0.35),
          );
          wall.castShadow = true;
          wall.receiveShadow = true;
          attachInkEdges(wall, 32, 0.32);
          terrainGroup.add(wall);

          const copingGeo = dir.horizontal
            ? new THREE.BoxGeometry(cellSize + 0.1, 0.16, 0.56)
            : new THREE.BoxGeometry(0.56, 0.16, cellSize + 0.1);
          const coping = new THREE.Mesh(copingGeo, terrainMats.copingMat);
          coping.position.set(
            x + dir.dc * (cellSize * 0.5 - 0.14),
            topY - 0.04,
            z + dir.dr * (cellSize * 0.5 - 0.14),
          );
          coping.castShadow = true;
          coping.receiveShadow = true;
          attachInkEdges(coping, 30, 0.34);
          terrainGroup.add(coping);
        } else if (!isWaterfront && isWatersideBankCell(world, nb)) {
          // Low dressed curb separating raised house terrace from waterside promenade
          const curbGeo = dir.horizontal
            ? new THREE.BoxGeometry(cellSize, 0.12, 0.24)
            : new THREE.BoxGeometry(0.24, 0.12, cellSize);
          const curb = new THREE.Mesh(curbGeo, terrainMats.copingMat);
          curb.position.set(
            x + dir.dc * (cellSize * 0.5),
            houseTerraceY - 0.04,
            z + dir.dr * (cellSize * 0.5),
          );
          curb.castShadow = true;
          curb.receiveShadow = true;
          attachInkEdges(curb, 35, 0.26);
          terrainGroup.add(curb);
        }
      }
    }

    // Classic waterside stone pier steps (河埠头) when the corresponding canal-edge cells are stoneBank
    const westPier = getCell(world, 7, 12);
    const westPierWater = getCell(world, 8, 12);
    if (
      westPier?.terrain === 'stoneBank' &&
      westPierWater?.terrain === 'water' &&
      westPierWater.structure.type === 'none'
    ) {
      terrainGroup.add(
        createWatersideStairs(
          -1,
          -STAGE_LAYOUT.canalHalfWidth,
          10.5,
          terrainMats.embankmentWallMat,
          terrainMats.copingMat,
        ),
      );
    }

    const eastPier = getCell(world, 10, 8);
    const eastPierWater = getCell(world, 9, 8);
    if (
      eastPier?.terrain === 'stoneBank' &&
      eastPierWater?.terrain === 'water' &&
      eastPierWater.structure.type === 'none'
    ) {
      terrainGroup.add(
        createWatersideStairs(
          1,
          STAGE_LAYOUT.canalHalfWidth,
          -12.0,
          terrainMats.embankmentWallMat,
          terrainMats.copingMat,
        ),
      );
    }

    // 2. Build river islet clusters from 'islet' cells
    const isletClusters = extractIsletClusters(world);
    const isletByCellKey = new Map<string, IsletCluster>();
    for (const cluster of isletClusters) {
      for (const c of cluster.cells) {
        isletByCellKey.set(`${c.col},${c.row}`, cluster);
      }

      const isletGroup = new THREE.Group();
      isletGroup.name = 'pagoda-islet';
      isletGroup.position.set(cluster.centerX, 0, cluster.centerZ);

      const isletHeight = pagodaIslet.topY - riverBedY;
      const isletBody = new THREE.Mesh(
        new THREE.CylinderGeometry(
          cluster.radius,
          cluster.radius + 0.5,
          isletHeight,
          16,
        ),
        [terrainMats.isletWallMat, terrainMats.isletTopMat, terrainMats.bedMat],
      );
      isletBody.position.y = riverBedY + isletHeight * 0.5;
      isletBody.castShadow = true;
      isletBody.receiveShadow = true;
      attachInkEdges(isletBody, 28, 0.3);
      isletGroup.add(isletBody);

      const isletRim = new THREE.Mesh(
        new THREE.CylinderGeometry(
          cluster.radius + 0.24,
          cluster.radius + 0.24,
          0.16,
          16,
        ),
        terrainMats.copingMat,
      );
      isletRim.position.y = pagodaIslet.topY - 0.06;
      isletRim.castShadow = true;
      isletRim.receiveShadow = true;
      attachInkEdges(isletRim, 28, 0.34);
      isletGroup.add(isletRim);

      if (cluster.hasPagoda) {
        const padMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(4.8, 5.1, 0.22, 8),
          terrainMats.copingMat,
        );
        padMesh.position.y = pagodaIslet.topY + 0.11;
        padMesh.castShadow = true;
        padMesh.receiveShadow = true;
        attachInkEdges(padMesh, 22, 0.34);
        isletGroup.add(padMesh);
      }

      terrainGroup.add(isletGroup);
    }

    // 3. Build all structures & ecological items purely from world.cells
    const glowGeo = new THREE.PlaneGeometry(1, 1);
    const frontHouseCandidates: Array<{ x: number; z: number; stories: 1 | 2 }> =
      [];

    for (const cell of world.cells) {
      const { structure } = cell;
      if (structure.type === 'none') {
        continue;
      }

      const center = gridToWorld(world, cell.col, cell.row);
      const wx = center.x + (structure.offsetX ?? 0);
      const wz = center.z + (structure.offsetZ ?? 0);
      const seed = (cell.row * 97 + cell.col * 31 + 101) >>> 0;

      switch (structure.type) {
        case 'archBridge': {
          const bridge = buildArchBridgeGroup(bridgeMats);
          bridge.position.set(wx, 0, wz);
          const rotY =
            structure.facing === 'N' || structure.facing === 'S'
              ? Math.PI / 2
              : 0;
          bridge.rotation.y = rotY;
          bridgeCount += 1;
          registerPop(cell.col, cell.row, bridge);
          bridgesGroup.add(bridge);

          const reflection = new THREE.Mesh(
            new THREE.PlaneGeometry(11.4, 5.2),
            terrainMats.reflectionMat,
          );
          reflection.rotation.x = -Math.PI / 2;
          reflection.rotation.z = -rotY;
          reflection.position.set(wx, waterY + 0.014, wz);
          bridgesGroup.add(reflection);
          break;
        }

        case 'house': {
          const spec = buildHouseSpecForCell(world, cell);
          const house = buildJiangnanHouse(spec, houseMats);
          registerPop(cell.col, cell.row, house);
          houseItems.push(house);
          housesGroup.add(house);

          if (structure.houseVariant !== 'back2F') {
            frontHouseCandidates.push({
              x: spec.x,
              z: spec.z,
              stories: spec.stories,
            });
            // Warm dusk/night water glow reflection ribbon along the adjacent canal edge
            const canalSideX = spec.x < 0 ? -4.3 : 4.3;
            const spotMesh = new THREE.Mesh(glowGeo, terrainMats.bankGlowMat);
            spotMesh.rotation.x = -Math.PI / 2;
            spotMesh.position.set(canalSideX, waterY + 0.016, spec.z);
            const sx = 2.8;
            const sz = Math.min(8.4, spec.span * 0.72);
            spotMesh.scale.set(sx, sz, 1);
            terrainGroup.add(spotMesh);
            bankReflectionSpots.push({
              mesh: spotMesh,
              phase: bankReflectionSpots.length * 1.15,
              baseScaleX: sx,
            });
          }
          break;
        }

        case 'courtyardWall': {
          const isShortConnector =
            structure.wallWindow === 'none' ||
            (cell.row === 6 && (cell.col === 6 || cell.col === 11));
          const isNorthCorner = cell.row === 4;
          const length =
            structure.spanCells === 2
              ? 8.6
              : isNorthCorner
                ? 7.2
                : isShortConnector
                  ? structure.wallWindow === 'none'
                    ? 1.5
                    : 2.4
                  : 5.0;
          const rotY =
            structure.facing === 'N' || structure.facing === 'S'
              ? 0
              : Math.PI / 2;
          const wall = buildCourtyardWall(
            {
              x: wx,
              z: wz,
              length,
              height: isShortConnector ? 2.12 : 2.08,
              rotY,
              windowStyle: structure.wallWindow ?? 'octagon',
            },
            houseMats,
          );
          registerPop(cell.col, cell.row, wall);
          courtyardWallItems.push(wall);
          housesGroup.add(wall);
          break;
        }

        case 'pagoda': {
          const pagodaGroup = buildOctagonalPagodaGroup(pagodaMats);
          pagodaGroup.position.set(wx, pagodaIslet.topY + 0.22, wz);
          registerPop(cell.col, cell.row, pagodaGroup);
          pagodasGroup.add(pagodaGroup);
          pagodaControllers.push({
            group: pagodaGroup,
            setTimeOfDay: (t) => {
              currentTime = t;
              applyPagodaGlow();
            },
            setFocusGlowBoost: (boost) => {
              pagodaGlowBoost = Math.max(0, Math.min(1, boost));
              applyPagodaGlow();
            },
          });
          break;
        }

        case 'willow': {
          let tx = wx;
          let tz = wz;
          let ty: number = bankTopY;
          let leanX = structure.facing === 'W' ? -0.72 : 0.72;
          let leanZ = (cellHash(cell.col + 3, cell.row) - 0.5) * 0.3;

          if (cell.terrain === 'islet') {
            ty = pagodaIslet.topY;
            const cluster = isletByCellKey.get(`${cell.col},${cell.row}`);
            if (cluster) {
              const dx = tx - cluster.centerX;
              const dz = tz - cluster.centerZ;
              const dist = Math.hypot(dx, dz);
              const maxR = Math.max(2.5, cluster.radius - 1.35);
              if (dist > maxR && dist > 0.001) {
                tx = cluster.centerX + (dx / dist) * maxR;
                tz = cluster.centerZ + (dz / dist) * maxR;
              }
              leanX = dx >= 0 ? 0.46 : -0.46;
              leanZ = dz >= 0 ? 0.2 : -0.22;
            }
          }

          const willow = buildWeepingWillow(
            {
              x: tx,
              y: ty,
              z: tz,
              scale: 0.96 + cellHash(cell.col, cell.row + 7) * 0.12,
              leanX,
              leanZ,
              seed,
            },
            foliageMats.barkMat,
            foliageMats.willowFrondMat,
            swayItems,
          );
          registerPop(cell.col, cell.row, willow);
          willows.push(willow);
          foliageGroup.add(willow);
          break;
        }

        case 'peach': {
          let tx = wx;
          let tz = wz;
          let ty: number = isWatersideBankCell(world, cell)
            ? bankTopY
            : houseTerraceY;
          if (cell.terrain === 'islet') {
            ty = pagodaIslet.topY;
            const cluster = isletByCellKey.get(`${cell.col},${cell.row}`);
            if (cluster) {
              const dx = tx - cluster.centerX;
              const dz = tz - cluster.centerZ;
              const dist = Math.hypot(dx, dz);
              const maxR = Math.max(2.5, cluster.radius - 1.35);
              if (dist > maxR && dist > 0.001) {
                tx = cluster.centerX + (dx / dist) * maxR;
                tz = cluster.centerZ + (dz / dist) * maxR;
              }
            }
          }

          const peach = buildPeachBlossomTree(
            {
              x: tx,
              y: ty,
              z: tz,
              scale: 0.88 + cellHash(cell.col + 5, cell.row) * 0.08,
              rotY: cellHash(cell.col, cell.row + 11) * Math.PI * 2,
              seed,
            },
            foliageMats.barkMat,
            foliageMats.peachBlossomMat,
            swayItems,
            blossomClusters,
          );
          registerPop(cell.col, cell.row, peach);
          peaches.push(peach);
          foliageGroup.add(peach);
          break;
        }

        case 'lotus': {
          const lotus = buildLotusPatch(
            {
              x: wx,
              z: wz,
              radius: 1.15 + cellHash(cell.col + 9, cell.row) * 0.25,
              padCount: 10 + (seed % 3),
              flowerCount: 2 + (seed % 2),
              seed,
            },
            foliageMats.lotusPadMats,
            foliageMats.lotusOuterMat,
            foliageMats.lotusInnerMat,
            foliageMats.lotusPodMat,
          );
          registerPop(cell.col, cell.row, lotus);
          lotusPatches.push(lotus);
          foliageGroup.add(lotus);
          break;
        }
      }
    }

    // Restrained warm waterfront point lights derived from waterfront houses (capped at 6 for performance)
    const maxWarmLights = 6;
    const stride = Math.max(
      1,
      Math.floor(frontHouseCandidates.length / maxWarmLights),
    );
    for (
      let i = 0;
      i < frontHouseCandidates.length && warmLights.length < maxWarmLights;
      i += stride
    ) {
      const h = frontHouseCandidates[i];
      if (!h) {
        continue;
      }
      const lx = h.x < 0 ? h.x + 4.2 : h.x - 4.2;
      const ly = h.stories === 1 ? 3.8 : 4.4;
      const light = new THREE.PointLight('#f5b567', 0, 16, 1.8);
      light.position.set(lx, ly, h.z);
      housesGroup.add(light);
      warmLights.push(light);
    }

    nextDynamic.add(terrainGroup);
    nextDynamic.add(bridgesGroup);
    nextDynamic.add(housesGroup);
    nextDynamic.add(pagodasGroup);
    nextDynamic.add(foliageGroup);

    dynamicGroup = nextDynamic;
    rootGroup.add(dynamicGroup);

    housesController = {
      group: housesGroup,
      houseItems,
      courtyardWallItems,
      setTimeOfDay: (t) => {
        currentTime = t;
        applyHouseGlow();
      },
      setFocusGlowBoost: (boost) => {
        houseGlowBoost = Math.max(0, Math.min(1, boost));
        applyHouseGlow();
      },
    };

    foliageController = {
      group: foliageGroup,
      willows,
      peaches,
      lotusPatches,
      setPeachBlossom,
      update: () => {
        // Driven centrally by townBuilder.update(dt, elapsed)
      },
    };

    applyWaterTheme();
    applyHouseGlow();
    applyPagodaGlow();
    applyPeachClusters(currentPeachAmount);

    onAfterRebuild?.();
  };

  // Initial synchronous build
  housesController = {
    group: new THREE.Group(),
    houseItems: [],
    courtyardWallItems: [],
    setTimeOfDay: () => undefined,
    setFocusGlowBoost: () => undefined,
  };
  foliageController = {
    group: new THREE.Group(),
    willows: [],
    peaches: [],
    lotusPatches: [],
    setPeachBlossom,
    update: () => undefined,
  };
  rebuild(initialWorld);

  const update = (dt: number, elapsed: number): void => {
    terrainMats.waterTex.offset.y -= dt * 0.016;

    if (popAnimations.length > 0) {
      const remaining: PopAnimation[] = [];
      for (const anim of popAnimations) {
        anim.elapsed += dt;
        const t = Math.min(1, anim.elapsed / anim.duration);
        const eased = easeOutBack(t);
        const sy = Math.max(0.14, eased);
        const sxz = 0.88 + 0.12 * eased;
        anim.object.scale.set(sxz, sy, sxz);
        if (t < 1) {
          remaining.push(anim);
        } else {
          anim.object.scale.set(1, 1, 1);
        }
      }
      popAnimations = remaining;
    }

    if (terrainMats.bankGlowMat.opacity > 0.005) {
      for (const spot of bankReflectionSpots) {
        spot.mesh.scale.x =
          spot.baseScaleX *
          (0.94 + 0.08 * Math.sin(elapsed * 1.4 + spot.phase));
      }
    }

    if (Math.abs(targetPeachAmount - currentPeachAmount) > 0.002) {
      const rate = 1 - Math.exp(-dt * 3.5);
      currentPeachAmount += (targetPeachAmount - currentPeachAmount) * rate;
      applyPeachClusters(currentPeachAmount);
    }

    for (const item of swayItems) {
      item.object.rotation.z =
        item.baseRotZ + Math.sin(elapsed * 1.15 + item.phase) * item.amp;
      item.object.rotation.x =
        item.baseRotX +
        Math.cos(elapsed * 0.85 + item.phase * 1.3) * item.amp * 0.65;
    }
  };

  const dispose = (): void => {
    if (dynamicGroup) {
      rootGroup.remove(dynamicGroup);
      disposeObjectTree(
        dynamicGroup,
        sharedResources.materials,
        sharedResources.textures,
      );
      dynamicGroup = null;
    }

    rootGroup.remove(staticWaterGroup);
    disposeObjectTree(
      staticWaterGroup,
      sharedResources.materials,
      sharedResources.textures,
    );

    for (const tex of sharedResources.textures) {
      tex.dispose();
    }
    for (const mat of sharedResources.materials) {
      mat.dispose();
    }

    scene.remove(rootGroup);
  };

  return {
    rootGroup,
    rebuild,
    getWorld: () => currentWorld,
    getBridgeCount: () => bridgeCount,
    getHousesController: () => housesController,
    getPagodaControllers: () => pagodaControllers,
    getFoliageController: () => foliageController,
    applyTimeOfDay,
    setPeachBlossom,
    update,
    dispose,
  };
}
