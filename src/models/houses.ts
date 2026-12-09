import * as THREE from 'three';
import type { HouseVariant } from '../world/grid';
import { attachInkEdges, createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import {
  INK_PALETTE,
  pickPaletteVariantIndex,
  SLATE_TILE_VARIANTS,
  TimeOfDay,
  WHITE_WALL_VARIANTS,
  WOOD_TIMBER_VARIANTS,
  windowGlowIntensity,
} from '../style/palette';
import { createWoodLatticeEmissiveTexture } from '../style/step3Textures';
import {
  createRoofTileTexture,
  createWhiteWallTexture,
  createWoodDoorTexture,
  createWoodLatticeWindowTexture,
} from '../style/textures';

export interface HousesController {
  group: THREE.Group;
  houseItems: THREE.Group[];
  courtyardWallItems: THREE.Group[];
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  setFocusGlowBoost: (boost: number) => void;
}

export interface HouseSpec {
  sectionCount?: number;
  omitRightGable?: boolean;
  smokeVent?: boolean;
  variant?: HouseVariant;
  bank: 'west' | 'east';
  rotY?: number;
  x: number;
  z: number;
  span: number;
  depth: number;
  eaveY: number;
  roofRise: number;
  stories: 1 | 2;
  horseHead: boolean;
  lanternCount: number;
  hasCanopy: boolean;
}

export interface CourtyardWallSpec {
  x: number;
  z: number;
  length: number;
  height: number;
  rotY: number;
  windowStyle: 'octagon' | 'circle' | 'none';
}

export interface HouseAnchorCoord {
  readonly col: number;
  readonly row: number;
}

export interface SharedHouseMaterials {
  wallMat: THREE.MeshStandardMaterial;
  plinthMat: THREE.MeshStandardMaterial;
  ridgeWhiteMat: THREE.MeshStandardMaterial;
  slateCapMat: THREE.MeshStandardMaterial;
  darkWoodMat: THREE.MeshStandardMaterial;
  woodTrimMat: THREE.MeshStandardMaterial;
  doorMat: THREE.MeshStandardMaterial;
  windowMat: THREE.MeshStandardMaterial;
  lanternRedMat: THREE.MeshStandardMaterial;
  lanternGoldMat: THREE.MeshStandardMaterial;
  courtyardVoidMat: THREE.MeshStandardMaterial;
  lacquerRedMat: THREE.MeshStandardMaterial;
  baseTileTex: THREE.CanvasTexture;
  wallVariants: readonly THREE.MeshStandardMaterial[];
  slateTileTints: readonly string[];
  slateCapVariants: readonly THREE.MeshStandardMaterial[];
  darkWoodVariants: readonly THREE.MeshStandardMaterial[];
  woodTrimVariants: readonly THREE.MeshStandardMaterial[];
  doorVariants: readonly THREE.MeshStandardMaterial[];
}

interface HouseVariantView extends SharedHouseMaterials {
  readonly slopeTint: string;
}

export function createSharedHouseMaterials(): SharedHouseMaterials {
  const wallTex = createWhiteWallTexture(2, 1);
  const doorTex = createWoodDoorTexture();
  const brickTex = createWhiteWallTexture(2, 1, true);
  const baseTileTex = createRoofTileTexture(1, 1);

  const wallVariants = WHITE_WALL_VARIANTS.map((hex, index) =>
    createMatteMaterial({
      color: hex,
      map: index === 5 || index === 6 ? brickTex : wallTex,
      roughness: 0.95,
    }),
  );

  const slateTileTints = SLATE_TILE_VARIANTS.map((v) => v.slopeTint);
  const slateCapVariants = SLATE_TILE_VARIANTS.map((v) =>
    createMatteMaterial({
      color: v.capColor,
      roughness: 0.9,
      seasonalRole: 'roof',
    }),
  );

  const darkWoodVariants = WOOD_TIMBER_VARIANTS.map((v) =>
    createMatteMaterial({
      color: v.darkWood,
      roughness: 0.88,
    }),
  );
  const woodTrimVariants = WOOD_TIMBER_VARIANTS.map((v) =>
    createMatteMaterial({
      color: v.woodTrim,
      roughness: 0.88,
    }),
  );
  const doorVariants = WOOD_TIMBER_VARIANTS.map((v) =>
    createMatteMaterial({
      color: v.doorTint,
      map: doorTex,
      roughness: 0.88,
    }),
  );

  return {
    lacquerRedMat: createMatteMaterial({ color: '#8d3e32', roughness: 0.92 }),
    wallMat: wallVariants[0]!,
    plinthMat: createMatteMaterial({
      color: INK_PALETTE.bluestoneMid,
      roughness: 0.94,
    }),
    ridgeWhiteMat: createMatteMaterial({
      color: '#e5e0d7',
      roughness: 0.92,
    }),
    slateCapMat: slateCapVariants[0]!,
    darkWoodMat: darkWoodVariants[0]!,
    woodTrimMat: woodTrimVariants[0]!,
    doorMat: doorVariants[0]!,
    windowMat: createMatteMaterial({
      map: createWoodLatticeWindowTexture(4),
      emissive: '#fff0ce',
      emissiveMap: createWoodLatticeEmissiveTexture(4),
      warmWindow: true,
      emissiveIntensity: 0,
      roughness: 0.86,
    }),
    lanternRedMat: createMatteMaterial({
      color: '#c23e32',
      emissive: '#f05a36',
      emissiveIntensity: 0.04,
      roughness: 0.72,
    }),
    lanternGoldMat: createMatteMaterial({
      color: '#c9a155',
      emissive: '#b38b40',
      emissiveIntensity: 0.05,
      roughness: 0.55,
    }),
    courtyardVoidMat: createMatteMaterial({
      color: '#3c4445',
      roughness: 0.98,
    }),
    baseTileTex,
    wallVariants,
    slateTileTints,
    slateCapVariants,
    darkWoodVariants,
    woodTrimVariants,
    doorVariants,
  };
}

export function resolveHouseVariantView(
  mats: SharedHouseMaterials,
  anchor?: HouseAnchorCoord,
): HouseVariantView {
  if (!anchor) {
    return {
      ...mats,
      slopeTint: mats.slateTileTints[0] ?? '#ffffff',
    };
  }
  const wallIdx = pickPaletteVariantIndex(
    anchor.col,
    anchor.row,
    'wall',
    mats.wallVariants.length,
  );
  const tileIdx = pickPaletteVariantIndex(
    anchor.col,
    anchor.row,
    'tile',
    mats.slateCapVariants.length,
  );
  const woodIdx = pickPaletteVariantIndex(
    anchor.col,
    anchor.row,
    'wood',
    mats.darkWoodVariants.length,
  );

  return {
    ...mats,
    wallMat: mats.wallVariants[wallIdx] ?? mats.wallMat,
    slateCapMat: mats.slateCapVariants[tileIdx] ?? mats.slateCapMat,
    slopeTint: mats.slateTileTints[tileIdx] ?? '#ffffff',
    darkWoodMat: mats.darkWoodVariants[woodIdx] ?? mats.darkWoodMat,
    woodTrimMat: mats.woodTrimVariants[woodIdx] ?? mats.woodTrimMat,
    doorMat: mats.doorVariants[woodIdx] ?? mats.doorMat,
  };
}

/**
 * Clones the procedural tile texture with physical repeat matched to roof dimensions
 * so tile ribs run vertically down the slope (V) and courses run along the ridge (U).
 */
function createTiledSlopeMaterial(
  baseTileTex: THREE.CanvasTexture,
  ridgeWidth: number,
  slopeLength: number,
  slateCapMat: THREE.MeshStandardMaterial,
  darkWoodMat: THREE.MeshStandardMaterial,
  slopeTint = '#ffffff',
): THREE.Material[] {
  const tex = baseTileTex.clone();
  tex.repeat.set(
    Math.max(0.8, ridgeWidth / 3.2),
    Math.max(0.7, slopeLength / 2.5),
  );
  tex.needsUpdate = true;

  const topTileMat = createMatteMaterial({
    color: slopeTint,
    map: tex,
    roughness: 0.88,
    seasonalRole: 'roof',
  });

  // BoxGeometry material order: [+x, -x, +y (top roof surface), -y (soffit), +z, -z]
  return [
    slateCapMat,
    slateCapMat,
    topTileMat,
    darkWoodMat,
    slateCapMat,
    slateCapMat,
  ];
}

/**
 * Builds a solid triangular gable prism spanning [-span/2, +span/2] along X,
 * [-depth/2, +depth/2] along Z, rising from y=0 to y=rise.
 */
function createGablePrismGeometry(
  span: number,
  depth: number,
  rise: number,
): THREE.BufferGeometry {
  const hx = span * 0.5;
  const hz = depth * 0.5;

  const positions = new Float32Array([
    // +X gable triangle
    hx, 0, hz,
    hx, rise, 0,
    hx, 0, -hz,
    // -X gable triangle
    -hx, 0, -hz,
    -hx, rise, 0,
    -hx, 0, hz,
    // Front (+Z) slope quad (2 tris)
    -hx, 0, hz,
    -hx, rise, 0,
    hx, rise, 0,
    -hx, 0, hz,
    hx, rise, 0,
    hx, 0, hz,
    // Back (-Z) slope quad (2 tris)
    hx, 0, -hz,
    hx, rise, 0,
    -hx, rise, 0,
    hx, 0, -hz,
    -hx, rise, 0,
    -hx, 0, -hz,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  geo.userData.jiangnanGableSize = [span, rise, depth];
  return geo;
}

/**
 * Builds a clean, grounded 3-tier Jiangnan horse-head gable wall (三叠马头墙)
 * with thin dark grey-tile coping slabs and zero floating gaps or chimneys.
 */
function createHorseHeadWall(
  xPos: number,
  depth: number,
  eaveY: number,
  roofRise: number,
  mats: SharedHouseMaterials,
): THREE.Group {
  const group = new THREE.Group();
  const wallThick = 0.28;
  const halfDepth = depth * 0.5;

  // Strictly 3 stepped horizontal tiers rising cleanly above the roof slope
  const tiers = [
    { halfZ: halfDepth + 0.34, topY: eaveY + roofRise * 0.28 + 0.42 },
    { halfZ: halfDepth * 0.72, topY: eaveY + roofRise * 0.64 + 0.56 },
    { halfZ: halfDepth * 0.36, topY: eaveY + roofRise + 0.72 },
  ];

  // Grounded bluestone plinth beneath the full horse-head footprint
  const fullZ = (halfDepth + 0.36) * 2;
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(wallThick + 0.06, 0.42, fullZ),
    mats.plinthMat,
  );
  plinth.position.set(xPos, 0.21, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  for (const tier of tiers) {
    const h = tier.topY - 0.42;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick, h, tier.halfZ * 2),
      mats.wallMat,
    );
    body.position.set(xPos, 0.42 + h * 0.5, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Subtle white plaster under-cornice band
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.08, 0.08, tier.halfZ * 2 + 0.06),
      mats.ridgeWhiteMat,
    );
    band.position.set(xPos, tier.topY + 0.04, 0);
    band.castShadow = true;
    group.add(band);

    // Thin overhanging dark grey-tile coping slab (薄黛瓦压顶)
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.22, 0.09, tier.halfZ * 2 + 0.2),
      mats.slateCapMat,
    );
    cap.position.set(xPos, tier.topY + 0.12, 0);
    cap.castShadow = true;
    cap.receiveShadow = true;
    attachInkEdges(cap, 28, 0.18);
    group.add(cap);

    // Subtle upturned grey-tile tips at both ends of each tier
    for (const dir of [-1, 1] as const) {
      const tip = new THREE.Mesh(
        new THREE.BoxGeometry(wallThick + 0.2, 0.07, 0.16),
        mats.slateCapMat,
      );
      tip.position.set(xPos, tier.topY + 0.18, dir * (tier.halfZ + 0.08));
      tip.rotation.x = dir * -0.26;
      tip.castShadow = true;
      group.add(tip);
    }
  }

  return group;
}

export function createEaveLantern(
  x: number,
  y: number,
  z: number,
  mats: SharedHouseMaterials,
): THREE.Group {
  const lantern = new THREE.Group();
  lantern.position.set(x, y, z);

  // Short dark hanging cord from eaves beam
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6),
    mats.darkWoodMat,
  );
  cord.position.y = 0.22;
  lantern.add(cord);

  // Restrained crimson paper lantern body
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 12, 10),
    mats.lanternRedMat,
  );
  body.scale.set(1.0, 1.24, 1.0);
  body.castShadow = true;
  lantern.add(body);

  // Top and bottom dark-gold collars
  for (const dy of [0.165, -0.165] as const) {
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.04, 10),
      mats.lanternGoldMat,
    );
    cap.position.y = dy;
    lantern.add(cap);
  }

  // Delicate tassel
  const tassel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.03, 0.14, 6),
    mats.lanternRedMat,
  );
  tassel.position.y = -0.25;
  lantern.add(tassel);

  return lantern;
}

/**
 * Builds a single Jiangnan white-wall grey-tile waterfront house in local space:
 * X = length along canal (ridge), Z = depth (+Z faces canal), Y = height above houseTerraceY.
 */
export function buildJiangnanHouse(
  spec: HouseSpec,
  baseMats: SharedHouseMaterials,
  anchorCell?: HouseAnchorCoord,
): THREE.Group {
  const sections = spec.sectionCount ?? 1;
  if (sections > 1) {
    const group = new THREE.Group();
    group.name = 'stepped-longhouse';
    group.userData.houseVariant = spec.variant;
    const pitch = (spec.span + 0.55) / sections;
    for (let i = 0; i < sections; i++) {
      const part = buildJiangnanHouse({ ...spec, sectionCount: 1, x: 0, z: 0, rotY: 0,
        span: pitch - 0.06, eaveY: spec.eaveY + [0, 0.38, -0.12, 0.22][i % 4]!,
        depth: spec.depth - (i % 2) * 0.22, omitRightGable: i < sections - 1,
        lanternCount: Math.min(2, spec.lanternCount), smokeVent: i === 1 }, baseMats,
      anchorCell ? { col: anchorCell.col + i, row: anchorCell.row } : undefined);
      part.name = 'longhouse-section';
      part.position.set((i - (sections - 1) / 2) * pitch, 0, (i % 2) * -0.16);
      group.add(part);
    }
    group.position.set(spec.x, STAGE_LAYOUT.houseTerraceY, spec.z);
    group.rotation.y = spec.rotY ?? (spec.bank === 'west' ? Math.PI / 2 : -Math.PI / 2);
    return group;
  }
  if (spec.variant === 'shopResidence') {
    const group = new THREE.Group();
    group.userData.houseVariant = spec.variant;
    for (const rear of [false, true]) {
      const part = buildJiangnanHouse({ ...spec, variant: undefined, x: 0, z: 0, rotY: 0,
        depth: 2.45, eaveY: rear ? 5.15 : 3.2, roofRise: rear ? 1.25 : 1.05,
        stories: rear ? 2 : 1, lanternCount: rear ? 0 : spec.lanternCount, hasCanopy: false,
        smokeVent: rear ? spec.smokeVent : false }, baseMats, anchorCell);
      part.name = rear ? 'residence-volume' : 'shop-volume';
      part.position.set(0, 0, rear ? -1.48 : 1.48);
      group.add(part);
    }
    group.position.set(spec.x, STAGE_LAYOUT.houseTerraceY, spec.z);
    group.rotation.y = spec.rotY ?? 0;
    return group;
  }
  const mats = resolveHouseVariantView(baseMats, anchorCell);
  const house = new THREE.Group();
  house.userData.houseVariant = spec.variant;
  const { span, depth, eaveY, roofRise, stories, horseHead, lanternCount, hasCanopy } =
    spec;
  const halfDepth = depth * 0.5;
  const halfSpan = span * 0.5;

  // 1. Bluestone plinth (青石勒脚, 8cm underground skirt prevents curb-edge floating)
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(span + 0.08, 0.5, depth + 0.08),
    mats.plinthMat,
  );
  plinth.position.y = 0.17;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  house.add(plinth);

  // Timber is limited to rare house bodies; gables and courtyard walls always use masonry.
  const timberBody = anchorCell && pickPaletteVariantIndex(anchorCell.col, anchorCell.row, 'wood', 8) === 0;
  // 2. Main whitewashed lime-plaster body (粉墙)
  const bodyH = eaveY - 0.42;
  const wallBox = new THREE.Mesh(
    new THREE.BoxGeometry(span, bodyH, depth),
    timberBody ? mats.doorMat : mats.wallMat,
  );
  wallBox.position.y = 0.42 + bodyH * 0.5;
  wallBox.castShadow = true;
  wallBox.receiveShadow = true;
  house.add(wallBox);

  // Triangular gable attic filling cleanly under the pitched roof
  const gableGeo = createGablePrismGeometry(span - 0.04, depth - 0.02, roofRise);
  const gableMesh = new THREE.Mesh(gableGeo, mats.wallMat);
  gableMesh.position.y = eaveY - 0.01;
  gableMesh.castShadow = true;
  gableMesh.receiveShadow = true;
  house.add(gableMesh);

  // 3. Double-pitched small-tile roof with strictly vertical tile-flute UVs
  const eaveOverhangZ = spec.variant === 'balcony2F' ? 1.35 : 0.62;
  const eaveOverhangX = horseHead ? 0.06 : 0.44;
  const roofWidthX = span + eaveOverhangX * 2;
  const slopeAngle = Math.atan2(roofRise, halfDepth);
  const horizRun = halfDepth + eaveOverhangZ;
  const slopeDrop = horizRun * Math.tan(slopeAngle);
  const slopeLen = Math.hypot(horizRun, slopeDrop);
  const roofThickness = 0.14;

  const slopeMats = createTiledSlopeMaterial(
    mats.baseTileTex,
    roofWidthX,
    slopeLen,
    mats.slateCapMat,
    mats.darkWoodMat,
    mats.slopeTint,
  );

  for (const dir of [1, -1] as const) {
    const slope = new THREE.Mesh(
      new THREE.BoxGeometry(roofWidthX, roofThickness, slopeLen),
      slopeMats,
    );
    slope.position.set(
      0,
      eaveY + roofRise - slopeDrop * 0.5 + roofThickness * 0.42,
      dir * (horizRun * 0.5),
    );
    slope.rotation.x = dir * slopeAngle;
    slope.castShadow = true;
    slope.receiveShadow = true;
    house.add(slope);
  }

  // Light-grey/white main ridge with dark slate cap & upturned ends (浅灰白勾边正脊)
  const ridgeBase = new THREE.Mesh(
    new THREE.BoxGeometry(roofWidthX + 0.14, 0.22, 0.26),
    mats.ridgeWhiteMat,
  );
  ridgeBase.position.set(0, eaveY + roofRise + 0.14, 0);
  ridgeBase.castShadow = true;
  attachInkEdges(ridgeBase, 28, 0.16);
  house.add(ridgeBase);

  const ridgeCap = new THREE.Mesh(
    new THREE.BoxGeometry(roofWidthX + 0.24, 0.09, 0.32),
    mats.slateCapMat,
  );
  ridgeCap.position.set(0, eaveY + roofRise + 0.27, 0);
  ridgeCap.castShadow = true;
  attachInkEdges(ridgeCap, 28, 0.18);
  house.add(ridgeCap);

  if (!horseHead) {
    for (const endDir of [-1, 1] as const) {
      const finial = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.16, 0.28),
        mats.slateCapMat,
      );
      finial.position.set(
        endDir * (roofWidthX * 0.5 + 0.12),
        eaveY + roofRise + 0.32,
        0,
      );
      finial.rotation.z = endDir * 0.28;
      finial.castShadow = true;
      house.add(finial);
    }
  }

  // Crisp light-grey/white verge ridges running down both sloping gable edges (垂脊)
  for (const sideX of [-1, 1] as const) {
    const vx = sideX * (roofWidthX * 0.5 - 0.1);
    for (const dir of [1, -1] as const) {
      const vergeWhite = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.12, slopeLen + 0.04),
        mats.ridgeWhiteMat,
      );
      vergeWhite.position.set(
        vx,
        eaveY + roofRise - slopeDrop * 0.5 + 0.15,
        dir * (horizRun * 0.5),
      );
      vergeWhite.rotation.x = dir * slopeAngle;
      vergeWhite.castShadow = true;
      house.add(vergeWhite);

      const vergeCap = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.06, slopeLen + 0.06),
        mats.slateCapMat,
      );
      vergeCap.position.set(
        vx,
        eaveY + roofRise - slopeDrop * 0.5 + 0.22,
        dir * (horizRun * 0.5),
      );
      vergeCap.rotation.x = dir * slopeAngle;
      house.add(vergeCap);
    }
  }

  // Dark timber under-eaves fascia beam (檐枋) on the front canal elevation
  const frontEaveBeam = new THREE.Mesh(
    new THREE.BoxGeometry(span + 0.1, 0.16, 0.18),
    mats.darkWoodMat,
  );
  frontEaveBeam.position.set(0, eaveY - 0.12, halfDepth + 0.06);
  house.add(frontEaveBeam);

  // 4. Clean 3-tier horse-head gable walls hugging both gable ends
  if (horseHead) {
    const hhX = halfSpan + 0.12;
    house.add(createHorseHeadWall(-hhX, depth, eaveY, roofRise, mats));
    if (!spec.omitRightGable) house.add(createHorseHeadWall(hhX, depth, eaveY, roofRise, mats));
  }

  // Every exposed elevation has a masonry foot, deep timber joinery and small lattice openings.
  const detail = (root: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, name: string): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.name = name; mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
  };
  const windowFrame = (root: THREE.Group, width: number, y: number): void => {
    detail(root, width, 0.84, 0.10, 0, y, 0, mats.windowMat, 'small-lattice-window');
    for (const side of [-1, 1]) {
      detail(root, width + 0.24, 0.14, 0.24, 0, y + side * 0.47, 0.06, mats.darkWoodMat, 'deep-window-lintel');
      detail(root, 0.13, 0.88, 0.20, side * (width / 2 + 0.05), y, 0.05, mats.darkWoodMat, 'deep-window-jamb');
    }
  };
  for (const sign of [-1, 1]) {
    const facade = new THREE.Group(); facade.name = 'detailed-gable';
    facade.position.set(sign * (halfSpan + (horseHead ? 0.285 : 0.035)), 0, 0);
    facade.rotation.y = sign * Math.PI / 2;
    detail(facade, depth + 0.18, 0.78, 0.12, 0, 0.78, 0, mats.plinthMat, 'gable-masonry-foot');
    windowFrame(facade, Math.min(1.4, depth * 0.30), Math.min(eaveY - 0.70, 3.0));
    detail(facade, depth * 0.72, 0.17, 0.20, 0, eaveY - 0.2, 0.02, mats.darkWoodMat, 'timber-weatherboard');
    house.add(facade);
  }
  const rearBays = Math.max(1, Math.round(span / 3.8));
  for (let i = 0; i < rearBays; i++) {
    const rear = new THREE.Group(); rear.name = 'detailed-rear-elevation';
    rear.position.set((i - (rearBays - 1) / 2) * span / rearBays, 0, -halfDepth - 0.04);
    rear.rotation.y = Math.PI;
    windowFrame(rear, Math.min(1.45, span / rearBays * 0.5), stories === 2 ? 3.8 : 2.2);
    house.add(rear);
  }
  detail(house, span + 0.12, 0.82, 0.14, 0, 0.78, -halfDepth - 0.03, mats.plinthMat, 'rear-masonry-foot');
  for (const x of [-halfSpan * 0.90, halfSpan * 0.90]) {
    detail(house, 0.19, eaveY - 0.42, 0.22, x, (eaveY + 0.42) / 2, halfDepth + 0.12, mats.darkWoodMat, 'exposed-veranda-post');
  }
  const ventAllowed = spec.smokeVent ?? (anchorCell && (anchorCell.col * 17 + anchorCell.row * 31) % 5 === 0);
  if (ventAllowed) {
    const vent = new THREE.Group(); vent.name = 'low-tile-smoke-vent';
    vent.position.set(span * 0.22, eaveY + roofRise - 0.15, -0.48);
    detail(vent, 0.74, 0.34, 0.58, 0, 0.13, 0, mats.plinthMat, 'low-grey-tile-throat');
    detail(vent, 0.62, 0.12, 0.02, 0, 0.17, 0.30, mats.darkWoodMat, 'vent-dark-opening');
    for (const sign of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.10, 0.48), mats.slateCapMat);
      cap.position.set(0, 0.43, sign * 0.20); cap.rotation.x = sign * 0.3; cap.name = 'vent-small-tile-cap'; vent.add(cap);
    }
    const emitter = new THREE.Object3D(); emitter.name = 'chimney-smoke-emitter'; emitter.position.set(0, 0.56, 0); vent.add(emitter);
    house.add(vent);
  }

  // 5. Ground-floor dark timber shopfront & plank doors (+Z canal elevation)
  const doorZoneW = span * 0.66;
  const doorH = 2.28;
  const doorBays = span > 12.5 ? Math.max(2, Math.round(span / 8.5)) : 1;
  const singleDoorW = doorZoneW / doorBays;
  for (let b = 0; b < doorBays; b += 1) {
    const bx = -doorZoneW * 0.5 + (b + 0.5) * singleDoorW;
    const doorPlane = new THREE.Mesh(
      new THREE.BoxGeometry(singleDoorW - 0.02, doorH, 0.08),
      mats.doorMat,
    );
    doorPlane.position.set(bx, 0.42 + doorH * 0.5, halfDepth + 0.03);
    doorPlane.receiveShadow = true;
    house.add(doorPlane);
  }

  // Ground-floor dark timber frame posts & lintel
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(doorZoneW + 0.24, 0.16, 0.16),
    mats.darkWoodMat,
  );
  lintel.position.set(0, 0.42 + doorH + 0.06, halfDepth + 0.06);
  house.add(lintel);

  for (let i = 0; i <= doorBays; i += 1) {
    const px = -doorZoneW * 0.5 + i * singleDoorW;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, doorH + 0.14, 0.16),
      mats.darkWoodMat,
    );
    const edgeNudge = i === 0 ? -0.06 : i === doorBays ? 0.06 : 0;
    post.position.set(
      px + edgeNudge,
      0.42 + doorH * 0.5,
      halfDepth + 0.06,
    );
    post.castShadow = true;
    house.add(post);
  }

  // Projecting waist-eaves tiled canopy (腰檐 / 披檐) + restrained red lanterns
  const canopyY = 2.94;
  if (hasCanopy) {
    const canopySpan = span * 0.84;
    const canopyDepth = 0.84;
    const canopyAngle = 0.34;
    const canopyMats = createTiledSlopeMaterial(
      mats.baseTileTex,
      canopySpan,
      canopyDepth,
      mats.slateCapMat,
      mats.darkWoodMat,
      mats.slopeTint,
    );

    const canopyRoof = new THREE.Mesh(
      new THREE.BoxGeometry(canopySpan, 0.08, canopyDepth),
      canopyMats,
    );
    canopyRoof.position.set(0, canopyY, halfDepth + canopyDepth * 0.46);
    canopyRoof.rotation.x = canopyAngle;
    canopyRoof.castShadow = true;
    canopyRoof.receiveShadow = true;
    house.add(canopyRoof);

    // Timber eaves beam underneath canopy edge
    const canopyBeam = new THREE.Mesh(
      new THREE.BoxGeometry(canopySpan - 0.16, 0.1, 0.1),
      mats.darkWoodMat,
    );
    canopyBeam.position.set(0, canopyY - 0.16, halfDepth + canopyDepth * 0.72);
    house.add(canopyBeam);

    // Timber corbel brackets supporting canopy
    const bracketCount = span > 12.5 ? Math.max(5, Math.round(canopySpan / 2.6) + 1) : 4;
    for (let i = 0; i < bracketCount; i += 1) {
      const bx =
        -canopySpan * 0.42 +
        (i / (bracketCount - 1)) * (canopySpan * 0.84);
      const bracket = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.12, canopyDepth * 0.74),
        mats.woodTrimMat,
      );
      bracket.position.set(bx, canopyY - 0.12, halfDepth + canopyDepth * 0.34);
      house.add(bracket);
    }
  }

  // Row of restrained red lanterns hung neatly from the eaves beam
  if (lanternCount > 0) {
    const lanternSpan = span * 0.62;
    const lanternY = hasCanopy ? canopyY - 0.44 : eaveY - 0.52;
    const lanternZ = hasCanopy ? halfDepth + 0.58 : halfDepth + 0.38;

    for (let i = 0; i < lanternCount; i += 1) {
      const t = lanternCount === 1 ? 0.5 : i / (lanternCount - 1);
      const lx = -lanternSpan * 0.5 + t * lanternSpan;
      house.add(createEaveLantern(lx, lanternY, lanternZ, mats));
    }
  }

  // 6. Second-floor continuous dark-timber lattice long windows (二层连片深木格栅长窗)
  if (stories === 2) {
    const winW = span * 0.68;
    const winH = Math.min(1.42, eaveY - 3.32);
    const winCenterY = 3.26 + winH * 0.5;
    const winBays = span > 12.5 ? Math.max(2, Math.round(span / 8.5)) : 1;
    const singleWinW = winW / winBays;

    for (let b = 0; b < winBays; b += 1) {
      const bx = -winW * 0.5 + (b + 0.5) * singleWinW;
      const winPanel = new THREE.Mesh(
        new THREE.BoxGeometry(singleWinW - 0.02, winH, 0.08),
        mats.windowMat,
      );
      winPanel.position.set(bx, winCenterY, halfDepth + 0.03);
      house.add(winPanel);
    }

    // 3D projecting timber sill & header lintel
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(winW + 0.24, 0.11, 0.2),
      mats.darkWoodMat,
    );
    sill.position.set(0, winCenterY - winH * 0.5 - 0.04, halfDepth + 0.09);
    sill.castShadow = true;
    house.add(sill);

    const header = new THREE.Mesh(
      new THREE.BoxGeometry(winW + 0.22, 0.12, 0.16),
      mats.darkWoodMat,
    );
    header.position.set(0, winCenterY + winH * 0.5 + 0.04, halfDepth + 0.07);
    house.add(header);

    // Vertical dark-timber mullions dividing the long window band
    const mullions = winBays === 1 ? 5 : winBays * 4 + 1;
    for (let i = 0; i < mullions; i += 1) {
      const mx = -winW * 0.5 + (i / (mullions - 1)) * winW;
      const mullion = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, winH + 0.08, 0.12),
        mats.darkWoodMat,
      );
      mullion.position.set(mx, winCenterY, halfDepth + 0.06);
      house.add(mullion);
    }
  } else {
    // 1.5-story house: compact upper timber lattice clerestory window
    const winW = span * 0.46;
    const winH = 0.66;
    const winCenterY = eaveY - 0.56;
    const winPanel = new THREE.Mesh(
      new THREE.BoxGeometry(winW, winH, 0.08),
      mats.windowMat,
    );
    winPanel.position.set(0, winCenterY, halfDepth + 0.03);
    house.add(winPanel);

    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(winW + 0.18, 0.09, 0.16),
      mats.darkWoodMat,
    );
    sill.position.set(0, winCenterY - winH * 0.5 - 0.03, halfDepth + 0.07);
    house.add(sill);
  }

  if (spec.variant === 'balcony2F') {
    house.add(buildTimberBalcony(span * 0.9, halfDepth, 2.85, mats));
  }

  // Position & orient house facing the canal (or custom grid facing)
  house.position.set(spec.x, STAGE_LAYOUT.houseTerraceY, spec.z);
  house.rotation.y =
    spec.rotY ?? (spec.bank === 'west' ? Math.PI / 2 : -Math.PI / 2);
  return house;
}

/**
 * Builds a Jiangnan whitewashed courtyard wall with pitched dark-tile coping
 * and traditional decorative lattice window opening (粉墙黛瓦院墙与漏窗).
 */
export function buildCourtyardWall(
  spec: CourtyardWallSpec,
  baseMats: SharedHouseMaterials,
  anchorCell?: HouseAnchorCoord,
): THREE.Group {
  const mats = resolveHouseVariantView(baseMats, anchorCell);
  const wall = new THREE.Group();
  const { length, height, windowStyle } = spec;
  const thick = 0.26;

  // Bluestone base plinth (8cm underground skirt prevents curb-edge floating)
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(length + 0.08, 0.42, thick + 0.08),
    mats.plinthMat,
  );
  plinth.position.y = 0.13;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  wall.add(plinth);

  // Whitewashed wall body
  const bodyH = height - 0.34;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(length, bodyH, thick),
    mats.wallMat,
  );
  body.position.y = 0.34 + bodyH * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  wall.add(body);

  // Mini double-pitched grey-tile coping roof atop the courtyard wall
  const capSlopeLen = 0.38;
  const capAngle = 0.42;
  const capMats = createTiledSlopeMaterial(
    mats.baseTileTex,
    length + 0.22,
    capSlopeLen,
    mats.slateCapMat,
    mats.darkWoodMat,
    mats.slopeTint,
  );

  for (const dir of [1, -1] as const) {
    const capSlope = new THREE.Mesh(
      new THREE.BoxGeometry(length + 0.22, 0.06, capSlopeLen),
      capMats,
    );
    capSlope.position.set(0, height + 0.07, dir * 0.15);
    capSlope.rotation.x = dir * capAngle;
    capSlope.castShadow = true;
    wall.add(capSlope);
  }

  const capRidge = new THREE.Mesh(
    new THREE.BoxGeometry(length + 0.24, 0.08, 0.1),
    mats.ridgeWhiteMat,
  );
  capRidge.position.y = height + 0.16;
  wall.add(capRidge);

  // Traditional decorative lattice window (漏窗) centered on both faces
  if (windowStyle !== 'none') {
    const winY = 0.34 + bodyH * 0.54;
    const winR = Math.min(0.46, bodyH * 0.3);
    const sides = windowStyle === 'octagon' ? 8 : 16;

    // Dark recessed interior backing
    const recess = new THREE.Mesh(
      new THREE.CylinderGeometry(winR * 0.92, winR * 0.92, thick + 0.04, sides),
      mats.courtyardVoidMat,
    );
    recess.rotation.x = Math.PI / 2;
    recess.position.y = winY;
    wall.add(recess);

    // Outer sculpted grey-stone ring frame on both sides
    for (const faceZ of [-1, 1] as const) {
      const frame = new THREE.Mesh(
        new THREE.TorusGeometry(winR, 0.055, 6, sides),
        mats.slateCapMat,
      );
      frame.position.set(0, winY, faceZ * (thick * 0.5 + 0.015));
      wall.add(frame);

      // Delicate geometric lattice bars (十字 + 菱格花窗)
      const barH = new THREE.Mesh(
        new THREE.BoxGeometry(winR * 1.8, 0.036, 0.04),
        mats.darkWoodMat,
      );
      barH.position.set(0, winY, faceZ * (thick * 0.5 + 0.02));
      wall.add(barH);

      const barV = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, winR * 1.8, 0.04),
        mats.darkWoodMat,
      );
      barV.position.set(0, winY, faceZ * (thick * 0.5 + 0.02));
      wall.add(barV);

      const diamond = new THREE.Mesh(
        new THREE.TorusGeometry(winR * 0.52, 0.024, 4, 4),
        mats.darkWoodMat,
      );
      diamond.position.set(0, winY, faceZ * (thick * 0.5 + 0.022));
      wall.add(diamond);
    }
  }

  wall.position.set(spec.x, STAGE_LAYOUT.houseTerraceY, spec.z);
  wall.rotation.y = spec.rotY;
  return wall;
}

const HOUSE_SPECS: HouseSpec[] = [
  // ================= WEST BANK (westHousePlot: x [-28, -11.5], z [-36, 44]) =================
  // Front waterside row (临水前排: 错落进退, 桥头 z ∈ [-6, +6] 留白退让)
  {
    bank: 'west',
    x: -14.8,
    z: -28.0,
    span: 10.4,
    depth: 5.6,
    eaveY: 4.85,
    roofRise: 1.75,
    stories: 2,
    horseHead: true,
    lanternCount: 4,
    hasCanopy: true,
  },
  {
    bank: 'west',
    x: -14.6,
    z: -15.4,
    span: 11.4,
    depth: 5.8,
    eaveY: 5.15,
    roofRise: 1.85,
    stories: 2,
    horseHead: true,
    lanternCount: 4,
    hasCanopy: true,
  },
  // Hero close-up waterside residence (south of bridge, featured in house-close-day.png)
  {
    bank: 'west',
    x: -14.5,
    z: 13.6,
    span: 10.8,
    depth: 5.8,
    eaveY: 5.15,
    roofRise: 1.85,
    stories: 2,
    horseHead: true,
    lanternCount: 5,
    hasCanopy: true,
  },
  // Lower 1.5-story waterside teahouse for Jiangnan rhythm
  {
    bank: 'west',
    x: -15.0,
    z: 25.0,
    span: 9.2,
    depth: 5.4,
    eaveY: 3.95,
    roofRise: 1.65,
    stories: 1,
    horseHead: true,
    lanternCount: 3,
    hasCanopy: false,
  },
  {
    bank: 'west',
    x: -14.7,
    z: 36.2,
    span: 10.4,
    depth: 5.6,
    eaveY: 4.95,
    roofRise: 1.8,
    stories: 2,
    horseHead: true,
    lanternCount: 4,
    hasCanopy: true,
  },

  // West back row (后排高屋: 前低后高、错落遮挡)
  {
    bank: 'west',
    x: -22.8,
    z: -23.0,
    span: 11.6,
    depth: 6.2,
    eaveY: 6.1,
    roofRise: 2.05,
    stories: 2,
    horseHead: true,
    lanternCount: 0,
    hasCanopy: false,
  },
  {
    bank: 'west',
    x: -22.2,
    z: -1.6,
    span: 11.2,
    depth: 6.2,
    eaveY: 5.9,
    roofRise: 2.0,
    stories: 2,
    horseHead: true,
    lanternCount: 3,
    hasCanopy: true,
  },
  {
    bank: 'west',
    x: -22.8,
    z: 11.4,
    span: 11.4,
    depth: 6.2,
    eaveY: 6.15,
    roofRise: 2.05,
    stories: 2,
    horseHead: true,
    lanternCount: 0,
    hasCanopy: false,
  },
  {
    bank: 'west',
    x: -22.6,
    z: 25.2,
    span: 10.8,
    depth: 6.0,
    eaveY: 5.85,
    roofRise: 1.95,
    stories: 2,
    horseHead: true,
    lanternCount: 0,
    hasCanopy: false,
  },

  // ================= EAST BANK (eastHousePlot: x [11.5, 28], z [-36, 44]) =================
  // Front waterside row (keep x < 19.5 clear around bridge camera at [14.2, 5.4, 17.5])
  {
    bank: 'east',
    x: 14.9,
    z: -27.6,
    span: 10.6,
    depth: 5.6,
    eaveY: 4.9,
    roofRise: 1.78,
    stories: 2,
    horseHead: true,
    lanternCount: 4,
    hasCanopy: true,
  },
  {
    bank: 'east',
    x: 14.7,
    z: -14.8,
    span: 11.0,
    depth: 5.8,
    eaveY: 5.1,
    roofRise: 1.85,
    stories: 2,
    horseHead: true,
    lanternCount: 4,
    hasCanopy: true,
  },
  {
    bank: 'east',
    x: 14.8,
    z: 30.8,
    span: 10.6,
    depth: 5.6,
    eaveY: 4.95,
    roofRise: 1.8,
    stories: 2,
    horseHead: true,
    lanternCount: 4,
    hasCanopy: true,
  },

  // East back row (后排高屋)
  {
    bank: 'east',
    x: 22.8,
    z: -22.2,
    span: 11.4,
    depth: 6.2,
    eaveY: 6.05,
    roofRise: 2.0,
    stories: 2,
    horseHead: true,
    lanternCount: 0,
    hasCanopy: false,
  },
  {
    bank: 'east',
    x: 22.4,
    z: -1.4,
    span: 10.8,
    depth: 6.0,
    eaveY: 5.85,
    roofRise: 1.98,
    stories: 2,
    horseHead: true,
    lanternCount: 3,
    hasCanopy: true,
  },
  {
    bank: 'east',
    x: 23.0,
    z: 15.8,
    span: 11.4,
    depth: 6.0,
    eaveY: 6.0,
    roofRise: 2.0,
    stories: 2,
    horseHead: true,
    lanternCount: 3,
    hasCanopy: true,
  },
  {
    bank: 'east',
    x: 22.8,
    z: 30.0,
    span: 10.6,
    depth: 6.0,
    eaveY: 5.9,
    roofRise: 1.95,
    stories: 2,
    horseHead: true,
    lanternCount: 0,
    hasCanopy: false,
  },
];

const COURTYARD_WALL_SPECS: CourtyardWallSpec[] = [
  // West bridge approach transition walls (桥头退让低矮漏窗院墙)
  {
    x: -12.6,
    z: -6.8,
    length: 5.2,
    height: 2.05,
    rotY: Math.PI / 2,
    windowStyle: 'octagon',
  },
  {
    x: -12.6,
    z: 5.6,
    length: 4.8,
    height: 2.05,
    rotY: Math.PI / 2,
    windowStyle: 'circle',
  },
  // West courtyard connectors & far-north corner wall
  {
    x: -13.2,
    z: -21.8,
    length: 2.4,
    height: 2.15,
    rotY: Math.PI / 2,
    windowStyle: 'octagon',
  },
  {
    x: -14.2,
    z: 19.7,
    length: 1.5,
    height: 2.05,
    rotY: Math.PI / 2,
    windowStyle: 'none',
  },
  {
    x: -15.6,
    z: -34.5,
    length: 7.2,
    height: 2.1,
    rotY: 0,
    windowStyle: 'octagon',
  },

  // East bridge approach transition walls
  {
    x: 12.6,
    z: -6.5,
    length: 5.0,
    height: 2.05,
    rotY: Math.PI / 2,
    windowStyle: 'octagon',
  },
  {
    x: 12.6,
    z: 5.8,
    length: 4.8,
    height: 2.05,
    rotY: Math.PI / 2,
    windowStyle: 'circle',
  },
  // East garden wall framing the waterside setback courtyard (behind bridge camera x=14.2)
  {
    x: 18.2,
    z: 14.5,
    length: 8.6,
    height: 2.15,
    rotY: Math.PI / 2,
    windowStyle: 'octagon',
  },
  {
    x: 13.4,
    z: -21.2,
    length: 2.4,
    height: 2.15,
    rotY: Math.PI / 2,
    windowStyle: 'circle',
  },
  {
    x: 15.8,
    z: -34.5,
    length: 7.2,
    height: 2.1,
    rotY: 0,
    windowStyle: 'octagon',
  },
];

export function createWaterfrontHouses(
  scene: THREE.Scene,
  initialTime: TimeOfDay = 'day',
): HousesController {
  const group = new THREE.Group();
  group.name = 'jiangnan-waterfront-houses';

  const mats = createSharedHouseMaterials();
  const houseItems: THREE.Group[] = [];
  const courtyardWallItems: THREE.Group[] = [];

  for (const spec of HOUSE_SPECS) {
    const item = buildJiangnanHouse(spec, mats);
    houseItems.push(item);
    group.add(item);
  }

  for (const wallSpec of COURTYARD_WALL_SPECS) {
    const wall = buildCourtyardWall(wallSpec, mats);
    courtyardWallItems.push(wall);
    group.add(wall);
  }

  // Restrained warm waterfront point lights casting gentle amber glow onto eaves & water at dusk/night
  const warmLightCoords: Array<[number, number, number]> = [
    [-10.4, 4.4, -15.4],
    [-10.4, 4.4, 13.6],
    [-10.4, 3.8, 25.0],
    [10.4, 4.4, -14.8],
    [10.4, 4.4, -27.6],
    [10.4, 4.4, 30.8],
  ];
  const warmLights: THREE.PointLight[] = [];
  for (const [lx, ly, lz] of warmLightCoords) {
    const light = new THREE.PointLight('#f5b567', 0, 16, 1.8);
    light.position.set(lx, ly, lz);
    group.add(light);
    warmLights.push(light);
  }

  let currentTime: TimeOfDay = initialTime;
  let glowBoost = 0;

  const applyGlow = (): void => {
    const baseLantern =
      currentTime === 'day' ? 0.04 : currentTime === 'dusk' ? 0.55 : 1.08;
    const baseLight =
      currentTime === 'day' ? 0 : currentTime === 'dusk' ? 0.75 : 2.15;

    mats.windowMat.emissiveIntensity =
      windowGlowIntensity(currentTime, 'clear', glowBoost);
    mats.lanternRedMat.emissiveIntensity = baseLantern + glowBoost * 0.65;
    const finalLight =
      baseLight + glowBoost * (currentTime === 'day' ? 1.1 : 0.75);
    for (const light of warmLights) {
      light.intensity = finalLight;
    }
  };

  const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
    currentTime = timeOfDay;
    applyGlow();
  };

  const setFocusGlowBoost = (boost: number): void => {
    glowBoost = Math.max(0, Math.min(1, boost));
    applyGlow();
  };

  setTimeOfDay(initialTime);
  scene.add(group);
  return {
    group,
    houseItems,
    courtyardWallItems,
    setTimeOfDay,
    setFocusGlowBoost,
  };
}

/** A shallow cantilevered timber gallery, supported by diagonal corbels. */
export function buildTimberBalcony(span: number, frontZ: number, floorY: number, mats: SharedHouseMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = 'projecting-timber-balcony';
  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.darkWoodMat);
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const outer = frontZ + 1.02;
  addBox(span, 0.18, 1.1, 0, floorY, frontZ + 0.5);
  addBox(span, 0.11, 0.13, 0, floorY + 0.92, outer);
  addBox(span, 0.08, 0.1, 0, floorY + 0.27, outer);
  const bays = Math.max(4, Math.round(span / 0.55));
  for (let i = 0; i <= bays; i++) {
    const x = -span / 2 + span * i / bays;
    addBox(0.065, 0.85, 0.075, x, floorY + 0.46, outer);
  }
  for (const sign of [-1, 1]) {
    addBox(0.11, 0.11, 1.05, sign * span / 2, floorY + 0.92, frontZ + 0.5);
    const corbel = addBox(0.14, 0.14, 1.28, sign * span * 0.38, floorY - 0.42, frontZ + 0.4);
    corbel.rotation.x = -0.65;
  }
  return group;
}
