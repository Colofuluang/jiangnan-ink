import * as THREE from 'three';
import { buildJiangnanBuilding } from '../models/jiangnanBuildings';
import {
  buildBridgeGardenItem,
  createSharedBridgeGardenMaterials,
  SharedBridgeGardenMaterials,
} from '../models/bridgesAndGarden';
import {
  ArchBridgeMaterials,
  buildArchBridgeGroup,
  createArchBridgeMaterials,
} from '../models/archBridge';
import {
  buildCloudGarden,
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
import { createMatteMaterial } from '../scene/inkHelper';
import { createChimneySmoke } from '../life/chimneySmoke';
import { createIllustratedWater } from '../scene/illustratedWater';
import { createLightHalos } from '../scene/lightHalos';
import { WORLD_FOOTPRINT, STAGE_LAYOUT } from '../scene/layout';
import { INK_PALETTE, Season, SEASON_PRESETS, TimeOfDay, WeatherType, windowGlowIntensity } from '../style/palette';
import { createSoftGlowTexture } from '../style/step3Textures';
import {
  createBluestoneFlagstoneTexture,
  createGravelPathTexture,
  createStoneMasonryTexture,
  createMossTexture,
} from '../style/textures';
import { JiangnanWorld, LEGACY_GRID_OFFSET } from './grid';
import { createInstanceBatches } from './instanceBatches';
import {
  GridCoord,
  ResolvedJiangnanTown,
  ResolvedLifeProp,
  ResolvedWatersideStair,
  resolveJiangnanTown,
} from './resolver';

export interface TownBuilderController {
  rootGroup: THREE.Group;
  rebuild: (
    world: JiangnanWorld,
    highlightCell?: { col: number; row: number },
  ) => void;
  setPickupHidden: (cells: readonly GridCoord[]) => void;
  getPickupHiddenCount: () => number;
  getWorld: () => JiangnanWorld;
  getHaloCount: () => number;
  isAnimating: () => boolean;
  isWaterOpaque: () => boolean;
  getBatchStats: () => { batches: number; instances: number; owners: number; rebuilt: number; reused: number; lastRebuildMs: number };
  getShoreStats: () => { updates: number; lastUpdateMs: number; segmentChecks: number };
  getResolvedTown: () => ResolvedJiangnanTown;
  getBridgeCount: () => number;
  getHousesController: () => HousesController;
  getPagodaControllers: () => PagodaController[];
  getFoliageController: () => FoliageController;
  getGrowthBridgeDocks: () => THREE.Group[];
  getGrowthProps: () => THREE.Group[];
  syncVisibilityAndEffects: () => void;
  applyTimeOfDay: (timeOfDay: TimeOfDay) => void;
  applySeason: (season: Season) => void;
  applyWeather: (weather: WeatherType) => void;
  setFestivalWarmth: (boost: number) => void;
  setPeachBlossom: (amount: number, immediate?: boolean) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

interface SharedTerrainMaterials {
  grassTex: THREE.CanvasTexture;
  grassMat: THREE.MeshStandardMaterial;
  grassVariantMats: readonly THREE.MeshStandardMaterial[];
  stoneStripMat: THREE.MeshStandardMaterial;
  gravelPathTex: THREE.CanvasTexture;
  gravelPathMat: THREE.MeshStandardMaterial;
  propCeramicMat: THREE.MeshStandardMaterial;
  propCeramicRimMat: THREE.MeshStandardMaterial;
  propWaterSurfaceMat: THREE.MeshStandardMaterial;
  propBambooMat: THREE.MeshStandardMaterial;
  propBambooDarkMat: THREE.MeshStandardMaterial;
  propClothCreamMat: THREE.MeshStandardMaterial;
  propClothIndigoMat: THREE.MeshStandardMaterial;
  propClothOchreMat: THREE.MeshStandardMaterial;
  propStoneBenchMat: THREE.MeshStandardMaterial;
  bedMat: THREE.MeshStandardMaterial;
  waterMat: THREE.ShaderMaterial;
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
    group.add(cheek);
  }

  group.position.set(stair.edgeX, 0, stair.edgeZ);
  // Local +X rotated around Y by rotY maps to (cos(rotY), 0, -sin(rotY))
  group.rotation.y = Math.atan2(-stair.dirZ, stair.dirX);
  return group;
}

function createSharedTerrainMaterials(
  waterMat: THREE.ShaderMaterial,
): SharedTerrainMaterials {
  const glowTex = createSoftGlowTexture();
  const grassTex = createMossTexture();
  const gravelPathTex = createGravelPathTexture(1, 1);
  const embankmentWallTex = createStoneMasonryTexture(2, 1, true);
  const promenadeTex = createBluestoneFlagstoneTexture(2, 2);
  const housePlotTex = createBluestoneFlagstoneTexture(2, 2);
  const isletWallTex = createStoneMasonryTexture(8, 1, true);
  const isletTopTex = createBluestoneFlagstoneTexture(3, 3);

  const grassMat = createMatteMaterial({ map: grassTex, roughness: 0.98, seasonalRole: 'grass' });
  const grassVariantTints = ['#ffffff', '#f4f7ec', '#eaeed9', '#eef3e6'] as const;
  const grassVariantMats = grassVariantTints.map((tint) =>
    createMatteMaterial({ map: grassTex, color: tint, roughness: 0.98, seasonalRole: 'grass' }),
  );

  const stoneStripMat = createMatteMaterial({
    map: promenadeTex,
    color: '#e5e7e2',
    roughness: 0.93,
  });
  stoneStripMat.polygonOffset = true;
  stoneStripMat.polygonOffsetFactor = -2;
  stoneStripMat.polygonOffsetUnits = -2;

  const gravelPathMat = createMatteMaterial({
    map: gravelPathTex,
    color: '#ebe6da',
    roughness: 0.97,
  });
  gravelPathMat.polygonOffset = true;
  gravelPathMat.polygonOffsetFactor = -1;
  gravelPathMat.polygonOffsetUnits = -1;

  return {
    grassTex,
    grassMat,
    grassVariantMats,
    stoneStripMat,
    gravelPathTex,
    gravelPathMat,
    propCeramicMat: createMatteMaterial({ color: '#6b4d3e', roughness: 0.88 }),
    propCeramicRimMat: createMatteMaterial({ color: '#4d372c', roughness: 0.9 }),
    propWaterSurfaceMat: createMatteMaterial({ color: '#5f8782', roughness: 0.72 }),
    propBambooMat: createMatteMaterial({ color: '#788965', roughness: 0.93 }),
    propBambooDarkMat: createMatteMaterial({ color: '#5b694e', roughness: 0.94 }),
    propClothCreamMat: createMatteMaterial({ color: '#ece5d6', roughness: 0.95 }),
    propClothIndigoMat: createMatteMaterial({ color: '#587182', roughness: 0.94 }),
    propClothOchreMat: createMatteMaterial({ color: '#a57958', roughness: 0.94 }),
    propStoneBenchMat: createMatteMaterial({ color: '#8f9799', roughness: 0.94 }),
    bedMat: createMatteMaterial({
      color: INK_PALETTE.canalBed,
      roughness: 0.98,
    }),
    waterMat,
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

function pickCanonicalAnchorCell(cells: readonly GridCoord[]): GridCoord {
  let best = cells[0] ?? { col: 0, row: 0 };
  for (let i = 1; i < cells.length; i += 1) {
    const c = cells[i];
    if (c && (c.row < best.row || (c.row === best.row && c.col < best.col))) {
      best = c;
    }
  }
  return { col: best.col - LEGACY_GRID_OFFSET, row: best.row - LEGACY_GRID_OFFSET };
}

function collectSharedResources(
  terrain: SharedTerrainMaterials,
  bridge: ArchBridgeMaterials,
  house: SharedHouseMaterials,
  pagoda: PagodaMaterials,
  foliage: SharedFoliageMaterials,
  bridgeGarden: SharedBridgeGardenMaterials,
): {
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
} {
  const materials = new Set<THREE.Material>([
    terrain.grassMat,
    ...terrain.grassVariantMats,
    terrain.stoneStripMat,
    terrain.gravelPathMat,
    terrain.propCeramicMat,
    terrain.propCeramicRimMat,
    terrain.propWaterSurfaceMat,
    terrain.propBambooMat,
    terrain.propBambooDarkMat,
    terrain.propClothCreamMat,
    terrain.propClothIndigoMat,
    terrain.propClothOchreMat,
    terrain.propStoneBenchMat,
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
    ...house.wallVariants,
    house.plinthMat,
    house.ridgeWhiteMat,
    house.slateCapMat,
    ...house.slateCapVariants,
    house.darkWoodMat,
    ...house.darkWoodVariants,
    house.woodTrimMat,
    ...house.woodTrimVariants,
    house.doorMat,
    ...house.doorVariants,
    house.windowMat,
    house.lanternRedMat,
    house.lanternGoldMat,
    house.courtyardVoidMat,
    house.lacquerRedMat,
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
    foliage.willowCrownMat,
    foliage.peachCrownMat,
    foliage.gardenCrownMat,
    ...foliage.lotusPadMats,
    foliage.lotusOuterMat,
    foliage.lotusInnerMat,
    foliage.lotusPodMat,
    ...bridgeGarden.bambooCulmMats,
    bridgeGarden.bambooNodeMat,
    bridgeGarden.bambooLeafMat,
    bridgeGarden.taihuRockMat,
    bridgeGarden.taihuCreviceMat,
    bridgeGarden.taihuMossMat,
    bridgeGarden.paifangPlaqueMat,
    bridgeGarden.paifangMalachiteMat,
    bridgeGarden.paifangOchreMat,
    bridgeGarden.dockTimberMat,
    bridgeGarden.dockRopeMat,
    bridgeGarden.stoneLanternStoneMat,
    bridgeGarden.stoneLanternDarkMat,
    bridgeGarden.stoneLanternRoofMat,
    bridgeGarden.stoneLanternChamberMat,
  ]);

  const textures = new Set<THREE.Texture>([
    terrain.grassTex,
    terrain.gravelPathTex,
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
    bridgeGarden.bambooLeafTex,
    bridgeGarden.paifangPlaqueTex,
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
  const water = createIllustratedWater(initialTime);
  const halos = createLightHalos();
  const terrainMats = createSharedTerrainMaterials(water.material);
  terrainMats.grassMat.map = terrainMats.grassTex;
  const batches = createInstanceBatches(rootGroup);
  const smoke = createChimneySmoke(scene);
  let lastSmokeElapsed = 0;
  const rebuildStats = { rebuilt: 0, reused: 0, lastRebuildMs: 0 };
  const cache = new Map<string, { signature: string; object: THREE.Object3D; sway: SwayItem[]; blossoms: THREE.Group[] }>();
  const movableObjects = new Map<THREE.Object3D, readonly GridCoord[]>();
  const pickupMasks: Array<{ object: THREE.Object3D; parent: THREE.Object3D; mask: THREE.Group }> = [];
  const visibleInTown = (object: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = object; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  const setPickupHidden = (cells: readonly GridCoord[]): void => {
    for (const { object, parent, mask } of pickupMasks) {
      parent.add(object);
      mask.removeFromParent();
    }
    pickupMasks.length = 0;
    for (const [object, covered] of movableObjects) {
      if (!covered.some(c => cells.some(p => p.col === c.col && p.row === c.row)) || !object.parent) continue;
      const parent = object.parent;
      const mask = new THREE.Group();
      mask.name = 'move-pickup-mask';
      mask.userData.movePickupMask = true;
      mask.visible = false;
      parent.add(mask);
      mask.add(object);
      pickupMasks.push({ object, parent, mask });
    }
    // Ancestor masks hide original geometry, batch instances and child halos without a rebuild.
    batches.sync();
    smoke.update(lastSmokeElapsed);
    for (const light of warmLights) light.visible = visibleInTown(light.userData.emitter as THREE.Object3D);
    for (const spot of bankReflectionSpots) spot.mesh.visible = visibleInTown(spot.mesh.userData.emitter as THREE.Object3D);
  };
  const bridgeMats = createArchBridgeMaterials();
  const houseMats = createSharedHouseMaterials();
  const pagodaMats = createPagodaMaterials();
  const foliageMats = createSharedFoliageMaterials();
  const bridgeGardenMats = createSharedBridgeGardenMaterials();
  const sharedResources = collectSharedResources(
    terrainMats,
    bridgeMats,
    houseMats,
    pagodaMats,
    foliageMats,
    bridgeGardenMats,
  );

  // Persistent water bed & animated celadon water surface
  const staticWaterGroup = new THREE.Group();
  staticWaterGroup.name = 'jiangnan-water-plane';

  const riverBed = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_FOOTPRINT.width, WORLD_FOOTPRINT.depth),
    terrainMats.bedMat,
  );
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.set(WORLD_FOOTPRINT.centerX, STAGE_LAYOUT.riverBedY, WORLD_FOOTPRINT.centerZ);
  riverBed.userData.groundingExclude = true;
  staticWaterGroup.add(riverBed);

  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_FOOTPRINT.width, WORLD_FOOTPRINT.depth),
    terrainMats.waterMat,
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(WORLD_FOOTPRINT.centerX, STAGE_LAYOUT.waterY, WORLD_FOOTPRINT.centerZ);
  waterMesh.receiveShadow = true;
  waterMesh.userData.groundingExclude = true;
  staticWaterGroup.add(waterMesh);
  rootGroup.add(staticWaterGroup);

  // Dynamic world-driven state
  let currentWorld = initialWorld;
  let currentResolved: ResolvedJiangnanTown = resolveJiangnanTown(initialWorld);
  let currentTime: TimeOfDay = initialTime;
  let currentSeason: Season = 'spring';
  let currentWeather: WeatherType = 'clear';
  let houseGlowBoost = 0;
  let pagodaGlowBoost = 0;
  let targetPeachAmount = 0.65;
  let currentPeachAmount = 0.65;

  const dynamicGroup = new THREE.Group();
  dynamicGroup.name = 'jiangnan-dynamic-town';
  const terrainGroup = new THREE.Group(); terrainGroup.name = 'jiangnan-terrain-cells';
  const bridgesGroup = new THREE.Group(); bridgesGroup.name = 'jiangnan-bridges';
  const housesGroup = new THREE.Group(); housesGroup.name = 'jiangnan-waterfront-houses';
  const pagodasGroup = new THREE.Group(); pagodasGroup.name = 'jiangnan-pagodas';
  const foliageGroup = new THREE.Group(); foliageGroup.name = 'jiangnan-foliage';
  const propsGroup = new THREE.Group(); propsGroup.name = 'jiangnan-life-props';
  dynamicGroup.add(terrainGroup, bridgesGroup, housesGroup, pagodasGroup, foliageGroup, propsGroup);
  rootGroup.add(dynamicGroup);
  let bankReflectionSpots: BankReflectionSpot[] = [];
  let warmLights: THREE.PointLight[] = [];
  let swayItems: SwayItem[] = [];
  let blossomClusters: THREE.Group[] = [];
  let popAnimations: PopAnimation[] = [];
  let bridgeCount = 0;

  let housesController: HousesController;
  let pagodaControllers: PagodaController[] = [];
  let foliageController: FoliageController;
  let growthBridgeDocks: THREE.Group[] = [];
  let growthProps: THREE.Group[] = [];

  const applyHouseGlow = (): void => {
    const baseLantern =
      currentTime === 'day' ? 0.04 : currentTime === 'dusk' ? 0.78 : 1.32;
    const baseLight =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.88 : 2.25;

    houseMats.windowMat.emissiveIntensity =
      windowGlowIntensity(currentTime, currentWeather, houseGlowBoost);
    houseMats.lanternRedMat.emissiveIntensity =
      baseLantern + houseGlowBoost * 0.65;
    const baseStoneLantern =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.92 : 1.55;
    bridgeGardenMats.stoneLanternChamberMat.emissiveIntensity =
      baseStoneLantern + houseGlowBoost * (currentTime === 'day' ? 0.72 : 0.35);
    const finalLight =
      baseLight + houseGlowBoost * (currentTime === 'day' ? 1.1 : 0.75);
    for (const light of warmLights) {
      light.intensity = finalLight;
    }
  };

  const applyPagodaGlow = (): void => {
    pagodaMats.windowMat.emissiveIntensity = windowGlowIntensity(currentTime, currentWeather, pagodaGlowBoost);
  };

  const applyWaterTheme = (): void => {
    water.setTimeOfDay(currentTime, currentSeason);

    if (currentTime === 'day') {
      terrainMats.bankGlowMat.opacity = 0;
      terrainMats.reflectionMat.color.set('#46605e');
      terrainMats.reflectionMat.opacity = 0.22;
    } else if (currentTime === 'dusk') {
      terrainMats.bankGlowMat.opacity = 0.24;
      terrainMats.reflectionMat.color.set('#37515a');
      terrainMats.reflectionMat.opacity = 0.28;
    } else {
      terrainMats.bankGlowMat.opacity = 0.46;
      terrainMats.reflectionMat.color.set('#142a3b');
      terrainMats.reflectionMat.opacity = 0.38;
    }
  };

  const applyPeachClusters = (amount: number): void => {
    const clamped = THREE.MathUtils.clamp(amount, 0, 1);
    const morph = SEASON_PRESETS[currentSeason].morphology;
    const clusterScale = (0.28 + clamped * 0.98) * morph.peachClusterScale;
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

  const applySeasonalMorphology = (): void => {
    const morph = SEASON_PRESETS[currentSeason].morphology;
    applyPeachClusters(currentPeachAmount);

    for (const willow of foliageController.willows) {
      willow.traverse((obj) => {
        if (obj.name === 'willow-curtain') {
          obj.scale.set(morph.willowCurtainScaleX, morph.willowCurtainScaleY, morph.willowCurtainScaleX);
        }
      });
    }

    for (const patch of foliageController.lotusPatches) {
      patch.traverse((obj) => {
        if (obj.name === 'lotus-pad') {
          obj.scale.setScalar(morph.lotusPadScale);
          obj.updateMatrix();
        } else if (obj.name === 'lotus-flower') {
          obj.scale.setScalar(morph.lotusFlowerScale);
        }
      });
      batches.invalidate(patch);
    }
  };

  const applyTimeOfDay = (timeOfDay: TimeOfDay): void => {
    currentTime = timeOfDay;
    smoke.setTime(timeOfDay);
    applyWaterTheme();
    applyHouseGlow();
    applyPagodaGlow();
  };

  const applySeason = (season: Season): void => {
    currentSeason = season;
    applyWaterTheme();
    applySeasonalMorphology();
    batches.sync();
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
    setPickupHidden([]);
    movableObjects.clear();
    const started = performance.now();
    rebuildStats.rebuilt = rebuildStats.reused = 0;
    const retained = new Set<string>();
    for (const anim of popAnimations) anim.object.scale.set(1, 1, 1);
    for (const light of warmLights) light.removeFromParent();
    const reuse = <T extends THREE.Object3D>(key: string, data: unknown, build: () => T): T => {
      retained.add(key);
      const signature = JSON.stringify(data);
      const old = cache.get(key);
      if (old?.signature === signature) {
        swayItems.push(...old.sway);
        blossomClusters.push(...old.blossoms);
        rebuildStats.reused++;
        return old.object as T;
      }
      if (old) {
        halos.detach(old.object);
        batches.remove(old.object);
        old.object.removeFromParent();
        disposeObjectTree(old.object, sharedResources.materials, sharedResources.textures);
      }
      const swayStart = swayItems.length, blossomStart = blossomClusters.length;
      const object = build();
      cache.set(key, { signature, object, sway: swayItems.slice(swayStart), blossoms: blossomClusters.slice(blossomStart) });
      batches.add(object, swayItems.length > swayStart || blossomClusters.length > blossomStart);
      rebuildStats.rebuilt++;
      return object;
    };

    currentWorld = world;
    const resolved = resolveJiangnanTown(world);
    currentResolved = resolved;
    water.setWorld(world, resolved.islets);

    bankReflectionSpots = [];
    warmLights = [];
    swayItems = [];
    blossomClusters = [];
    popAnimations = [];
    pagodaControllers = [];
    growthBridgeDocks = [];
    growthProps = [];
    bridgeCount = 0;

    const registerPopForCells = (
      cells: readonly GridCoord[],
      obj: THREE.Object3D,
    ): void => {
      movableObjects.set(obj, cells);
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

    // 1. Mottled moss/grass bank slabs + narrow bluestone lane strips & gravel footpaths (Step 19 R4)
    for (const bank of resolved.banks) {
      const bankGroup = reuse(`bank:${bank.col},${bank.row}`, bank, () => {
        const bankGroup = new THREE.Group();
        const topY = bank.isWaterfront ? bankTopY : houseTerraceY;
        const height = bank.isWaterfront ? bankHeight : plotHeight;
        // Every bank cell rests on seamless mottled mugwort/moss grass (zero checkerboard cell seams)
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(cellSize, height, cellSize),
          terrainMats.grassMat,
        );
        slab.position.set(bank.x, riverBedY + height * 0.5, bank.z);
        slab.receiveShadow = true;
        bankGroup.add(slab);

        // Flush narrow bluestone lane bands & crushed-gravel footpaths (raised slightly + polygonOffset -> zero Z-fighting)
        for (const strip of bank.pavingStrips) {
          const isStone = strip.kind === 'stone';
          const stripThick = isStone ? 0.042 : 0.028;
          const stripMesh = new THREE.Mesh(
            new THREE.BoxGeometry(strip.width, stripThick, strip.depth),
            isStone ? terrainMats.stoneStripMat : terrainMats.gravelPathMat,
          );
          stripMesh.name = isStone ? 'lane-bluestone-strip' : 'garden-gravel-path';
          stripMesh.position.set(
            bank.x + strip.offsetX,
            topY + (isStone ? 0.008 : 0.004),
            bank.z + strip.offsetZ,
          );
          stripMesh.receiveShadow = true;
          bankGroup.add(stripMesh);
        }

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
          bankGroup.add(wall);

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
          bankGroup.add(coping);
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
          bankGroup.add(curb);
        }
        return bankGroup;
      });
      terrainGroup.add(bankGroup);
    }

    // 2. Context-aware waterside stone pier steps (河埠头)
    for (const stair of resolved.stairs) {
      terrainGroup.add(reuse(`stairs:${stair.col},${stair.row}`, stair, () => createWatersideStairs(stair, terrainMats.embankmentWallMat, terrainMats.copingMat)));
    }

    // 3. River islet clusters & octagonal pagoda pads
    for (const cluster of resolved.islets) {
      const isletGroup = reuse(`islet:${cluster.cells.map(c => `${c.col},${c.row}`).sort().join(';')}`, { x: cluster.centerX, z: cluster.centerZ, r: cluster.radius, pagoda: cluster.hasPagoda }, () => {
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
          [terrainMats.isletWallMat, terrainMats.grassMat, terrainMats.bedMat],
        );
        isletBody.position.y = riverBedY + isletHeight * 0.5;
        isletBody.castShadow = true;
        isletBody.receiveShadow = true;
        isletGroup.add(isletBody);

        const isletRim = new THREE.Mesh(
          new THREE.CylinderGeometry(
            cluster.radius + 0.24,
            cluster.radius + 0.24,
            0.16,
            16,
            1,
            true,
          ),
          terrainMats.copingMat,
        );
        isletRim.position.y = pagodaIslet.topY - 0.06;
        isletRim.castShadow = true;
        isletRim.receiveShadow = true;
        isletGroup.add(isletRim);
        const rimTop = new THREE.Mesh(new THREE.RingGeometry(Math.max(0, cluster.radius - 0.14), cluster.radius + 0.24, 16), terrainMats.copingMat);
        rimTop.rotation.x = -Math.PI / 2;
        rimTop.position.y = pagodaIslet.topY + 0.02;
        rimTop.receiveShadow = true;
        isletGroup.add(rimTop);

        if (cluster.hasPagoda) {
          const padMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(4.8, 5.1, 0.22, 8),
            terrainMats.copingMat,
          );
          padMesh.position.y = pagodaIslet.topY + 0.11;
          padMesh.castShadow = true;
          padMesh.receiveShadow = true;
          isletGroup.add(padMesh);
        }

        return isletGroup;
      });
      terrainGroup.add(isletGroup);
    }

    // 4. Adaptive centered single-arch bridges (1-cell or 2-cell clear span)
    for (const b of resolved.bridges) {
      const bridge = reuse(`bridge:${b.x},${b.z}:${b.rotY}`, b, () => {
        const bridge = buildArchBridgeGroup(bridgeMats, b.spanCells);
        bridge.position.set(b.x, 0, b.z); bridge.rotation.y = b.rotY;
        const reflection = new THREE.Mesh(new THREE.PlaneGeometry(b.spanCells === 1 ? 6.4 : 11.4, b.spanCells === 1 ? 4.4 : 5.2), terrainMats.reflectionMat);
        reflection.rotation.x = -Math.PI / 2;
        reflection.position.y = waterY + 0.014;
        bridge.add(reflection);
        return bridge;
      });
      bridgeCount++;
      registerPopForCells(b.cells, bridge);
      bridgesGroup.add(bridge);
    }

    // 5. Merged longhouses & waterfront residences
    const frontHouseCandidates: Array<{ x: number; z: number; stories: 1 | 2; object: THREE.Group }> =
      [];

    for (const h of resolved.houses) {
      const anchor = pickCanonicalAnchorCell(h.cells);
      const house = reuse(`house:${anchor.col},${anchor.row}`, h, () => {
        const house = buildJiangnanHouse(h.spec, houseMats, anchor);
        halos.attach(house, [houseMats.windowMat, houseMats.lanternRedMat]);
        return house;
      });
      registerPopForCells(h.cells, house);
      houseItems.push(house);
      housesGroup.add(house);

      if (h.isFrontRow) {
        frontHouseCandidates.push({
          x: h.spec.x,
          z: h.spec.z,
          stories: h.spec.stories,
          object: house,
        });
        const canalSideX = h.spec.x < 0 ? -4.3 : 4.3;
        const spotMesh = reuse(`reflection:${anchor.col},${anchor.row}`, h, () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), terrainMats.bankGlowMat));
        spotMesh.userData.emitter = house;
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

    for (const building of resolved.buildings) {
      const anchor = pickCanonicalAnchorCell([building]);
      const object = reuse(`building:${building.col},${building.row}`, building, () => {
        const group = buildJiangnanBuilding(building, houseMats, anchor);
        halos.attach(group, [houseMats.windowMat, houseMats.lanternRedMat]);
        return group;
      });
      registerPopForCells([building], object);
      houseItems.push(object);
      housesGroup.add(object);
    }

    // 5b. Step 15 bridges, paifang, dock & garden features
    for (const item of resolved.bridgeGarden) {
      const coveredCells = item.cells ?? [item];
      const anchor = pickCanonicalAnchorCell(coveredCells);
      const reuseKey = `bg:${item.col},${item.row}:${item.spanCells ?? 1}`;
      const object = reuse(reuseKey, item, () => {
        const group = buildBridgeGardenItem(
          item,
          bridgeMats,
          houseMats,
          bridgeGardenMats,
          anchor,
          swayItems,
        );
        if (item.kind === 'stoneLantern') {
          halos.attach(group, [bridgeGardenMats.stoneLanternChamberMat]);
        }
        return group;
      });
      registerPopForCells(coveredCells, object);
      if (item.kind === 'zigzagBridge' || item.kind === 'flatBridge') {
        bridgeCount++;
        growthBridgeDocks.push(object);
        bridgesGroup.add(object);
      } else if (item.kind === 'dock') {
        growthBridgeDocks.push(object);
        bridgesGroup.add(object);
      } else if (item.kind === 'paifang' || item.kind === 'stoneLantern') {
        houseItems.push(object);
        housesGroup.add(object);
      } else {
        willows.push(object);
        foliageGroup.add(object);
      }
    }

    // 6. Explicit & auto-completed corner courtyard walls with lattice windows
    for (const cw of resolved.courtyardWalls) {
      const anchor = pickCanonicalAnchorCell(cw.cells);
      const wall = reuse(`wall:${anchor.col},${anchor.row}:${cw.spec.x},${cw.spec.z}:${cw.spec.rotY}`, cw, () => buildCourtyardWall(cw.spec, houseMats, anchor));
      registerPopForCells(cw.cells, wall);
      courtyardWallItems.push(wall);
      housesGroup.add(wall);
    }

    // 7. Seven-story octagonal pagodas (including house-on-islet auto-promotions)
    for (const p of resolved.pagodas) {
      const pagodaGroup = reuse(`pagoda:${p.col},${p.row}`, p, () => {
        const group = buildOctagonalPagodaGroup(pagodaMats);
        group.position.set(p.x, pagodaIslet.topY + 0.22, p.z);
        halos.attach(group, [pagodaMats.windowMat]);
        return group;
      });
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
        const willow = reuse(`willow:${f.col},${f.row}`, f, () => buildWeepingWillow(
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
          foliageMats.willowCrownMat,
        ));
        registerPopForCells([{ col: f.col, row: f.row }], willow);
        willows.push(willow);
        foliageGroup.add(willow);
      } else if (f.kind === 'peach') {
        const peach = reuse(`peach:${f.col},${f.row}`, f, () => buildPeachBlossomTree(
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
          foliageMats.peachCrownMat,
        ));
        registerPopForCells([{ col: f.col, row: f.row }], peach);
        peaches.push(peach);
        foliageGroup.add(peach);
      } else {
        const lotus = reuse(`lotus:${f.col},${f.row}`, f, () => buildLotusPatch(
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
        ));
        registerPopForCells([{ col: f.col, row: f.row }], lotus);
        lotusPatches.push(lotus);
        foliageGroup.add(lotus);
      }
    }

    // 8b. Step 19 R4: Instanced everyday Jiangnan life props (waterVat, bambooFence, dryingPole, stoneBench)
    const buildLifeProp = (prop: ResolvedLifeProp): THREE.Group => {
      const g = new THREE.Group();
      g.name = `life-prop-${prop.kind}`;
      g.position.set(prop.x, prop.y, prop.z);
      g.rotation.y = prop.rotY;

      const addPrim = (
        geo: THREE.BufferGeometry,
        mat: THREE.Material,
        px: number,
        py: number,
        pz: number,
      ): THREE.Mesh => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(px, py, pz);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
        return m;
      };

      if (prop.kind === 'waterVat') {
        // Traditional Jiangnan rainwater stoneware vat (水缸)
        addPrim(new THREE.CylinderGeometry(0.32, 0.24, 0.58, 10), terrainMats.propCeramicMat, 0, 0.29, 0);
        addPrim(new THREE.CylinderGeometry(0.35, 0.33, 0.09, 10), terrainMats.propCeramicRimMat, 0, 0.61, 0);
        addPrim(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 10), terrainMats.propWaterSurfaceMat, 0, 0.56, 0);
      } else if (prop.kind === 'bambooFence') {
        // Low Jiangnan courtyard bamboo fence (竹篱)
        const len = 1.95;
        const stakes = 6;
        for (let i = 0; i < stakes; i += 1) {
          const sx = -len * 0.5 + (len * i) / (stakes - 1);
          addPrim(new THREE.CylinderGeometry(0.032, 0.036, 0.84, 6), terrainMats.propBambooMat, sx, 0.42, 0);
        }
        addPrim(new THREE.BoxGeometry(len + 0.14, 0.055, 0.055), terrainMats.propBambooDarkMat, 0, 0.28, 0.035);
        addPrim(new THREE.BoxGeometry(len + 0.14, 0.055, 0.055), terrainMats.propBambooDarkMat, 0, 0.66, 0.035);
      } else if (prop.kind === 'dryingPole') {
        // Courtyard bamboo drying pole with muted Xuan/indigo/ochre cloth (晾衣竿)
        const span = 1.6;
        for (const sx of [-span * 0.5, span * 0.5] as const) {
          addPrim(new THREE.CylinderGeometry(0.03, 0.038, 1.78, 6), terrainMats.propBambooDarkMat, sx, 0.89, 0);
          addPrim(new THREE.BoxGeometry(0.2, 0.08, 0.2), terrainMats.propStoneBenchMat, sx, 0.04, 0);
        }
        addPrim(new THREE.BoxGeometry(span + 0.34, 0.045, 0.045), terrainMats.propBambooMat, 0, 1.72, 0);
        const clothA = prop.seed % 2 === 0 ? terrainMats.propClothCreamMat : terrainMats.propClothIndigoMat;
        const clothB = prop.seed % 3 === 0 ? terrainMats.propClothOchreMat : terrainMats.propClothCreamMat;
        addPrim(new THREE.BoxGeometry(0.54, 0.72, 0.05), clothA, -0.34, 1.34, 0);
        addPrim(new THREE.BoxGeometry(0.46, 0.62, 0.05), clothB, 0.32, 1.39, 0);
      } else {
        // Bluestone courtyard/lane bench (石凳)
        addPrim(new THREE.BoxGeometry(1.26, 0.1, 0.42), terrainMats.propStoneBenchMat, 0, 0.44, 0);
        for (const sx of [-0.42, 0.42] as const) {
          addPrim(new THREE.BoxGeometry(0.18, 0.39, 0.34), terrainMats.copingMat, sx, 0.195, 0);
        }
      }
      return g;
    };

    for (const prop of resolved.props) {
      const obj = reuse(`prop:${prop.col},${prop.row}:${prop.kind}`, prop, () => buildLifeProp(prop));
      growthProps.push(obj);
      propsGroup.add(obj);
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
      light.userData.emitter = h.object;
      housesGroup.add(light);
      warmLights.push(light);
    }

    // Decorative garden planting is derived from empty grass cells, never written to a save.
    let gardenCount = 0;
    for (const bank of resolved.banks) {
      const cell = world.cells[bank.row * world.cols + bank.col];
      if (!cell || cell.structure.type !== 'none' || bank.surface !== 'grass') continue;
      if (resolved.stairs.some(stair => stair.col === bank.col && stair.row === bank.row)) continue;
      if (resolved.props.some(prop => prop.col === bank.col && prop.row === bank.row)) continue;
      if (Math.abs(bank.x) < 14 && bank.z < 24) continue; // Keep the bridge-to-pagoda sight corridor open.
      const seed = bank.col * 73 + bank.row * 41;
      if (seed % 4 !== 0 || gardenCount >= 42) continue;
      const kind = ['tree', 'shrub', 'hedge'][Math.floor(seed / 4) % 3] as 'tree' | 'shrub' | 'hedge';
      const plant = reuse(`cloud-garden:${bank.col},${bank.row}`, { x: bank.x, z: bank.z, kind }, () => {
        const group = buildCloudGarden(kind, foliageMats.barkMat, foliageMats.gardenCrownMat, seed);
        group.position.set(bank.x, bankTopY, bank.z);
        // Choose an unpaved cell corner so the central walking line remains clear.
        const corners = [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]];
        const corner = corners.find(([x, z]) => bank.pavingStrips.every(strip =>
          Math.abs(x! - strip.offsetX) > strip.width / 2 + 0.55 || Math.abs(z! - strip.offsetZ) > strip.depth / 2 + 0.55));
        if (corner) {
          group.position.x += corner[0]! * 0.65;
          group.position.z += corner[1]! * 0.65;
        }
        group.rotation.y = (seed % 2) * Math.PI / 2;
        return group;
      });
      willows.push(plant); foliageGroup.add(plant); gardenCount++;
    }

    for (const [key, entry] of cache) {
      if (retained.has(key)) continue;
      halos.detach(entry.object);
      batches.remove(entry.object);
      entry.object.removeFromParent();
      disposeObjectTree(entry.object, sharedResources.materials, sharedResources.textures);
      cache.delete(key);
    }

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
    applySeasonalMorphology();

    batches.sync();
    smoke.setEmitters(housesGroup);
    smoke.setTime(currentTime);
    halos.update();
    rebuildStats.lastRebuildMs = performance.now() - started;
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
    lastSmokeElapsed = elapsed;
    water.update(elapsed);
    halos.update();
    for (const light of warmLights) light.visible = visibleInTown(light.userData.emitter as THREE.Object3D);

    if (popAnimations.length > 0) {
      const remaining: PopAnimation[] = [];
      for (const anim of popAnimations) {
        if (!anim.object.visible) {
          continue;
        }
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
        spot.mesh.visible = visibleInTown(spot.mesh.userData.emitter as THREE.Object3D);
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
    batches.sync();
    smoke.update(elapsed);
  };

  const dispose = (): void => {
    setPickupHidden([]);
    halos.clear();
    batches.dispose();
    smoke.dispose();
    cache.clear();
    if (dynamicGroup) {
      rootGroup.remove(dynamicGroup);
      disposeObjectTree(
        dynamicGroup,
        sharedResources.materials,
        sharedResources.textures,
      );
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

    water.dispose();
    halos.dispose();
    scene.remove(rootGroup);
  };

  const syncVisibilityAndEffects = (): void => {
    batches.sync();
    smoke.update(lastSmokeElapsed);
    halos.update();
    for (const light of warmLights) {
      light.visible = visibleInTown(light.userData.emitter as THREE.Object3D);
    }
    for (const spot of bankReflectionSpots) {
      spot.mesh.visible = visibleInTown(spot.mesh.userData.emitter as THREE.Object3D);
    }
  };

  return {
    rootGroup,
    rebuild,
    setPickupHidden,
    getPickupHiddenCount: () => pickupMasks.length,
    getWorld: () => currentWorld,
    getHaloCount: halos.count,
    isAnimating: () => popAnimations.length > 0,
    getBatchStats: () => ({ ...batches.getStats(), ...rebuildStats }),
    getShoreStats: water.getShoreStats,
    isWaterOpaque: () => !water.material.transparent && water.material.depthWrite,
    getResolvedTown: () => currentResolved,
    getBridgeCount: () => bridgeCount,
    getHousesController: () => housesController,
    getPagodaControllers: () => pagodaControllers,
    getFoliageController: () => foliageController,
    getGrowthBridgeDocks: () => growthBridgeDocks,
    getGrowthProps: () => growthProps,
    syncVisibilityAndEffects,
    applyTimeOfDay,
    applySeason,
    applyWeather: (weather: WeatherType) => {
      currentWeather = weather;
      applyHouseGlow();
      applyPagodaGlow();
    },
    setFestivalWarmth: (boost: number) => {
      halos.setWarmBoost(boost);
      halos.update();
    },
    setPeachBlossom,
    update,
    dispose,
  };
}
