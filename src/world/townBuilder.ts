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
import { JiangnanWorld } from './grid';
import {
  GridCoord,
  ResolvedJiangnanTown,
  ResolvedWatersideStair,
  resolveJiangnanTown,
} from './resolver';

export interface TownBuilderController {
  rootGroup: THREE.Group;
  rebuild: (
    world: JiangnanWorld,
    highlightCell?: { col: number; row: number },
  ) => void;
  getWorld: () => JiangnanWorld;
  getResolvedTown: () => ResolvedJiangnanTown;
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

/**
 * Builds bluestone waterside pier steps descending from the bank edge into the water
 * along any of the 4 cardinal directions (dirX, dirZ points from bank into water).
 */
function createWatersideStairs(
  stair: ResolvedWatersideStair,
  stoneMat: THREE.Material,
  capMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const steps = 5;
  const stairWidth = 3.4;
  const stepDepth = 0.34;
  const startY = STAGE_LAYOUT.bankTopY - 0.14;
  const endY = STAGE_LAYOUT.waterY + 0.06;

  // Build in local space descending toward +X (water direction), then orient to (dirX, dirZ)
  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    const topY = startY + (endY - startY) * t;
    const height = topY - STAGE_LAYOUT.riverBedY;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(stepDepth, height, stairWidth),
      stoneMat,
    );
    mesh.position.set(
      (i + 0.5) * stepDepth,
      STAGE_LAYOUT.riverBedY + height * 0.5,
      0,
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
      steps * stepDepth * 0.5,
      STAGE_LAYOUT.riverBedY + cheekHeight * 0.5,
      dz * (stairWidth * 0.5 + 0.12),
    );
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    attachInkEdges(cheek, 30, 0.34);
    group.add(cheek);
  }

  group.position.set(stair.edgeX, 0, stair.edgeZ);
  // Local +X rotated around Y by rotY maps to (cos(rotY), 0, -sin(rotY))
  group.rotation.y = Math.atan2(-stair.dirZ, stair.dirX);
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

export function createTownBuilder(
  scene: THREE.Scene,
  initialWorld: JiangnanWorld,
  initialTime: TimeOfDay,
  onAfterRebuild?: (resolved: ResolvedJiangnanTown) => void,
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
  let currentResolved: ResolvedJiangnanTown = resolveJiangnanTown(initialWorld);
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
    const resolved = resolveJiangnanTown(world);
    currentResolved = resolved;

    bankReflectionSpots = [];
    warmLights = [];
    swayItems = [];
    blossomClusters = [];
    popAnimations = [];
    pagodaControllers = [];
    bridgeCount = 0;

    const registerPopForCells = (
      cells: readonly GridCoord[],
      obj: THREE.Object3D,
    ): void => {
      if (!highlightCell) {
        return;
      }
      const hit = cells.some(
        (c) => c.col === highlightCell.col && c.row === highlightCell.row,
      );
      if (hit) {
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

    // 1. Bluestone bank slabs, masonry embankments, coping stones & curbs
    for (const bank of resolved.banks) {
      const topY = bank.isWaterfront ? bankTopY : houseTerraceY;
      const height = bank.isWaterfront ? bankHeight : plotHeight;
      const slabMat = bank.isWaterfront
        ? terrainMats.promenadeMat
        : terrainMats.housePlotMat;

      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(cellSize, height, cellSize),
        slabMat,
      );
      slab.position.set(bank.x, riverBedY + height * 0.5, bank.z);
      slab.receiveShadow = true;
      terrainGroup.add(slab);

      for (const dir of bank.waterEdges) {
        const wallThick = 0.44;
        const wallGeo = dir.horizontal
          ? new THREE.BoxGeometry(cellSize + 0.04, height, wallThick)
          : new THREE.BoxGeometry(wallThick, height, cellSize + 0.04);
        const wall = new THREE.Mesh(wallGeo, terrainMats.embankmentWallMat);
        wall.position.set(
          bank.x + dir.dc * (cellSize * 0.5 - wallThick * 0.35),
          riverBedY + height * 0.5,
          bank.z + dir.dr * (cellSize * 0.5 - wallThick * 0.35),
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
          bank.x + dir.dc * (cellSize * 0.5 - 0.14),
          topY - 0.04,
          bank.z + dir.dr * (cellSize * 0.5 - 0.14),
        );
        coping.castShadow = true;
        coping.receiveShadow = true;
        attachInkEdges(coping, 30, 0.34);
        terrainGroup.add(coping);
      }

      for (const dir of bank.curbEdges) {
        const curbGeo = dir.horizontal
          ? new THREE.BoxGeometry(cellSize, 0.12, 0.24)
          : new THREE.BoxGeometry(0.24, 0.12, cellSize);
        const curb = new THREE.Mesh(curbGeo, terrainMats.copingMat);
        curb.position.set(
          bank.x + dir.dc * (cellSize * 0.5),
          houseTerraceY - 0.04,
          bank.z + dir.dr * (cellSize * 0.5),
        );
        curb.castShadow = true;
        curb.receiveShadow = true;
        attachInkEdges(curb, 35, 0.26);
        terrainGroup.add(curb);
      }
    }

    // 2. Context-aware waterside stone pier steps (河埠头)
    for (const stair of resolved.stairs) {
      terrainGroup.add(
        createWatersideStairs(
          stair,
          terrainMats.embankmentWallMat,
          terrainMats.copingMat,
        ),
      );
    }

    // 3. River islet clusters & octagonal pagoda pads
    for (const cluster of resolved.islets) {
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

    // 4. Adaptive centered single-arch bridges (1-cell or 2-cell clear span)
    for (const b of resolved.bridges) {
      const bridge = buildArchBridgeGroup(bridgeMats, b.spanCells);
      bridge.position.set(b.x, 0, b.z);
      bridge.rotation.y = b.rotY;
      bridgeCount += 1;
      registerPopForCells(b.cells, bridge);
      bridgesGroup.add(bridge);

      const reflLen = b.spanCells === 1 ? 6.4 : 11.4;
      const reflWidth = b.spanCells === 1 ? 4.4 : 5.2;
      const reflection = new THREE.Mesh(
        new THREE.PlaneGeometry(reflLen, reflWidth),
        terrainMats.reflectionMat,
      );
      reflection.rotation.x = -Math.PI / 2;
      reflection.rotation.z = -b.rotY;
      reflection.position.set(b.x, waterY + 0.014, b.z);
      bridgesGroup.add(reflection);
    }

    // 5. Merged longhouses & waterfront residences
    const glowGeo = new THREE.PlaneGeometry(1, 1);
    const frontHouseCandidates: Array<{ x: number; z: number; stories: 1 | 2 }> =
      [];

    for (const h of resolved.houses) {
      const house = buildJiangnanHouse(h.spec, houseMats);
      registerPopForCells(h.cells, house);
      houseItems.push(house);
      housesGroup.add(house);

      if (h.isFrontRow) {
        frontHouseCandidates.push({
          x: h.spec.x,
          z: h.spec.z,
          stories: h.spec.stories,
        });
        const canalSideX = h.spec.x < 0 ? -4.3 : 4.3;
        const spotMesh = new THREE.Mesh(glowGeo, terrainMats.bankGlowMat);
        spotMesh.rotation.x = -Math.PI / 2;
        spotMesh.position.set(canalSideX, waterY + 0.016, h.spec.z);
        const sx = 2.8;
        const sz = Math.min(12.0, h.spec.span * 0.72);
        spotMesh.scale.set(sx, sz, 1);
        terrainGroup.add(spotMesh);
        bankReflectionSpots.push({
          mesh: spotMesh,
          phase: bankReflectionSpots.length * 1.15,
          baseScaleX: sx,
        });
      }
    }

    // 6. Explicit & auto-completed corner courtyard walls with lattice windows
    for (const cw of resolved.courtyardWalls) {
      const wall = buildCourtyardWall(cw.spec, houseMats);
      registerPopForCells(cw.cells, wall);
      courtyardWallItems.push(wall);
      housesGroup.add(wall);
    }

    // 7. Seven-story octagonal pagodas (including house-on-islet auto-promotions)
    for (const p of resolved.pagodas) {
      const pagodaGroup = buildOctagonalPagodaGroup(pagodaMats);
      pagodaGroup.position.set(p.x, pagodaIslet.topY + 0.22, p.z);
      registerPopForCells([{ col: p.col, row: p.row }], pagodaGroup);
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
    }

    // 8. Ecological foliage (willows, peach blossoms, lotus patches)
    for (const f of resolved.foliage) {
      if (f.kind === 'willow') {
        const willow = buildWeepingWillow(
          {
            x: f.x,
            y: f.y,
            z: f.z,
            scale: f.scale,
            leanX: f.leanX,
            leanZ: f.leanZ,
            seed: f.seed,
          },
          foliageMats.barkMat,
          foliageMats.willowFrondMat,
          swayItems,
        );
        registerPopForCells([{ col: f.col, row: f.row }], willow);
        willows.push(willow);
        foliageGroup.add(willow);
      } else if (f.kind === 'peach') {
        const peach = buildPeachBlossomTree(
          {
            x: f.x,
            y: f.y,
            z: f.z,
            scale: f.scale,
            rotY: f.rotY,
            seed: f.seed,
          },
          foliageMats.barkMat,
          foliageMats.peachBlossomMat,
          swayItems,
          blossomClusters,
        );
        registerPopForCells([{ col: f.col, row: f.row }], peach);
        peaches.push(peach);
        foliageGroup.add(peach);
      } else {
        const lotus = buildLotusPatch(
          {
            x: f.x,
            z: f.z,
            radius: f.radius,
            padCount: f.padCount,
            flowerCount: f.flowerCount,
            seed: f.seed,
          },
          foliageMats.lotusPadMats,
          foliageMats.lotusOuterMat,
          foliageMats.lotusInnerMat,
          foliageMats.lotusPodMat,
        );
        registerPopForCells([{ col: f.col, row: f.row }], lotus);
        lotusPatches.push(lotus);
        foliageGroup.add(lotus);
      }
    }

    // Restrained warm waterfront point lights derived from waterfront houses (capped at 6)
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

    onAfterRebuild?.(resolved);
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
    getResolvedTown: () => currentResolved,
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
