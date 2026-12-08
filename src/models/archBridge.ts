import * as THREE from 'three';
import { attachInkEdges, createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import { createStoneMasonryTexture } from '../style/textures';

interface ArchBridgeDimensions {
  halfLen: number;
  width: number;
  bodyDepth: number;
  archHalfSpan: number;
  archSpringY: number;
  archCrownY: number;
  archRadius: number;
  archCenterY: number;
  archMaxAngle: number;
  deckRise: number;
  crownLen: number;
  stepsPerSide: number;
  postXs: readonly number[];
}

function getBridgeDimensions(spanCells: 1 | 2): ArchBridgeDimensions {
  if (spanCells === 1) {
    const archHalfSpan = 3.05;
    const archSpringY = 0.2;
    const archCrownY = 2.86;
    const archRise = archCrownY - archSpringY;
    const archRadius =
      (archHalfSpan * archHalfSpan + archRise * archRise) / (2 * archRise);
    return {
      halfLen: 6.0,
      width: 3.4,
      bodyDepth: 3.24,
      archHalfSpan,
      archSpringY,
      archCrownY,
      archRadius,
      archCenterY: archCrownY - archRadius,
      archMaxAngle: Math.asin(archHalfSpan / archRadius),
      deckRise: 2.18,
      crownLen: 1.7,
      stepsPerSide: 9,
      postXs: [-5.6, -3.7, -1.85, 0.0, 1.85, 3.7, 5.6],
    };
  }

  // Classic 2-cell (12m canal) bridge: 100% identical to Step 1~8
  const archHalfSpan = 5.2;
  const archSpringY = 0.2;
  const archCrownY = 3.52;
  const archRise = archCrownY - archSpringY;
  const archRadius =
    (archHalfSpan * archHalfSpan + archRise * archRise) / (2 * archRise);
  return {
    halfLen: 10.2,
    width: 4.0,
    bodyDepth: 3.84,
    archHalfSpan,
    archSpringY,
    archCrownY,
    archRadius,
    archCenterY: archCrownY - archRadius,
    archMaxAngle: Math.asin(archHalfSpan / archRadius),
    deckRise: 2.86,
    crownLen: 2.6,
    stepsPerSide: 14,
    postXs: [-9.8, -7.4, -5.0, -2.6, 0.0, 2.6, 5.0, 7.4, 9.8],
  };
}

/**
 * Smooth classical Jiangnan arched bridge deck profile.
 */
function getDeckY(x: number, dim: ArchBridgeDimensions): number {
  const t = Math.min(1, Math.abs(x) / dim.halfLen);
  const rise = dim.deckRise * Math.pow(Math.cos(t * Math.PI * 0.5), 1.45);
  return STAGE_LAYOUT.bankTopY + rise;
}

function createBridgeShape(dim: ArchBridgeDimensions): THREE.Shape {
  const shape = new THREE.Shape();
  const baseY = STAGE_LAYOUT.riverBedY;

  // Trace counter-clockwise so ShapeGeometry front faces have +Z normals
  shape.moveTo(-dim.halfLen, baseY);
  shape.lineTo(-dim.archHalfSpan, baseY);
  shape.lineTo(-dim.archHalfSpan, dim.archSpringY);

  const archSteps = 36;
  for (let i = 1; i <= archSteps; i += 1) {
    const angle =
      -dim.archMaxAngle + (i / archSteps) * (dim.archMaxAngle * 2);
    const ax = Math.sin(angle) * dim.archRadius;
    const ay = dim.archCenterY + Math.cos(angle) * dim.archRadius;
    shape.lineTo(ax, ay);
  }

  shape.lineTo(dim.archHalfSpan, baseY);
  shape.lineTo(dim.halfLen, baseY);
  shape.lineTo(dim.halfLen, getDeckY(dim.halfLen, dim));

  const topSteps = 44;
  for (let i = 1; i <= topSteps; i += 1) {
    const x = dim.halfLen - (i / topSteps) * (dim.halfLen * 2);
    shape.lineTo(x, getDeckY(x, dim));
  }

  shape.closePath();
  return shape;
}

/**
 * Builds a guaranteed-solid extruded prism (side walls + front/back ShapeGeometry caps)
 * so caps never drop in Three.js r175 when bevelEnabled is false.
 */
function createSolidExtrudedGroup(
  shape: THREE.Shape,
  depth: number,
  material: THREE.Material,
  edgeThreshold = 24,
  edgeOpacity = 0.36,
): THREE.Group {
  const group = new THREE.Group();

  const wallsGeo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 24,
  });
  wallsGeo.translate(0, 0, -depth * 0.5);
  const wallsMesh = new THREE.Mesh(wallsGeo, material);
  wallsMesh.castShadow = true;
  wallsMesh.receiveShadow = true;
  attachInkEdges(wallsMesh, edgeThreshold, edgeOpacity);
  group.add(wallsMesh);

  const frontCapGeo = new THREE.ShapeGeometry(shape, 24);
  const frontCap = new THREE.Mesh(frontCapGeo, material);
  frontCap.position.z = depth * 0.5;
  frontCap.castShadow = true;
  frontCap.receiveShadow = true;
  attachInkEdges(frontCap, edgeThreshold, edgeOpacity);
  group.add(frontCap);

  const backCapGeo = new THREE.ShapeGeometry(shape, 24);
  const idx = backCapGeo.getIndex();
  if (idx) {
    const arr = idx.array;
    for (let i = 0; i < arr.length; i += 3) {
      const a1 = arr[i + 1];
      const a2 = arr[i + 2];
      if (a1 !== undefined && a2 !== undefined) {
        arr[i + 1] = a2;
        arr[i + 2] = a1;
      }
    }
    idx.needsUpdate = true;
  }
  const nrm = backCapGeo.getAttribute('normal');
  if (nrm) {
    for (let i = 0; i < nrm.count; i += 1) {
      nrm.setZ(i, -nrm.getZ(i));
    }
    nrm.needsUpdate = true;
  }
  const backCap = new THREE.Mesh(backCapGeo, material);
  backCap.position.z = -depth * 0.5;
  backCap.castShadow = true;
  backCap.receiveShadow = true;
  attachInkEdges(backCap, edgeThreshold, edgeOpacity);
  group.add(backCap);

  return group;
}

function createVoussoirRing(
  zPos: number,
  dim: ArchBridgeDimensions,
  stoneMat: THREE.Material,
  keystoneMat: THREE.Material,
): THREE.Group {
  const ring = new THREE.Group();
  const segments = dim.halfLen < 8 ? 15 : 19;
  const innerR = dim.archRadius - 0.03;
  const outerR = dim.archRadius + 0.34;
  const depth = 0.22;

  for (let i = 0; i < segments; i += 1) {
    const a0 = -dim.archMaxAngle + (i / segments) * (dim.archMaxAngle * 2);
    const a1 =
      -dim.archMaxAngle + ((i + 1) / segments) * (dim.archMaxAngle * 2);
    const isKeystone = i === Math.floor(segments / 2);
    const localOuterR = isKeystone ? outerR + 0.1 : outerR;
    const localDepth = isKeystone ? depth + 0.08 : depth;

    const wedge = new THREE.Shape();
    wedge.moveTo(
      Math.sin(a0) * innerR,
      dim.archCenterY + Math.cos(a0) * innerR,
    );
    wedge.lineTo(
      Math.sin(a1) * innerR,
      dim.archCenterY + Math.cos(a1) * innerR,
    );
    wedge.lineTo(
      Math.sin(a1) * localOuterR,
      dim.archCenterY + Math.cos(a1) * localOuterR,
    );
    wedge.lineTo(
      Math.sin(a0) * localOuterR,
      dim.archCenterY + Math.cos(a0) * localOuterR,
    );
    wedge.closePath();

    const wedgeSolid = createSolidExtrudedGroup(
      wedge,
      localDepth,
      isKeystone ? keystoneMat : stoneMat,
      26,
      0.42,
    );
    wedgeSolid.position.z = zPos;
    ring.add(wedgeSolid);
  }

  return ring;
}

function createBridgeSteps(
  dim: ArchBridgeDimensions,
  treadMat: THREE.Material,
  crownMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const treadWidth = dim.width - 0.56;

  // Flat-crowned central stone landing slab
  const crownSlab = new THREE.Mesh(
    new THREE.BoxGeometry(dim.crownLen, 0.16, treadWidth),
    crownMat,
  );
  crownSlab.position.set(0, getDeckY(0, dim) + 0.05, 0);
  crownSlab.castShadow = true;
  crownSlab.receiveShadow = true;
  attachInkEdges(crownSlab, 26, 0.34);
  group.add(crownSlab);

  // Gentle stepped treads marching down both slopes
  const startX = dim.crownLen * 0.5 + 0.18;
  const endX = dim.halfLen - 0.18;
  const span = endX - startX;
  const stepLen = span / dim.stepsPerSide;

  for (const dir of [-1, 1] as const) {
    for (let i = 0; i < dim.stepsPerSide; i += 1) {
      const cx = dir * (startX + (i + 0.5) * stepLen);
      const topY = getDeckY(cx, dim) + 0.06;
      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(stepLen + 0.08, 0.14, treadWidth),
        treadMat,
      );
      tread.position.set(cx, topY, 0);
      tread.castShadow = true;
      tread.receiveShadow = true;
      attachInkEdges(tread, 30, 0.3);
      group.add(tread);
    }
  }

  return group;
}

function createNewelPost(
  x: number,
  z: number,
  isCrownPost: boolean,
  dim: ArchBridgeDimensions,
  postMat: THREE.Material,
  capMat: THREE.Material,
): THREE.Group {
  const postGroup = new THREE.Group();
  const baseY = getDeckY(x, dim) + 0.04;
  const height = isCrownPost ? 1.18 : 1.04;

  // Square carved bluestone post shaft
  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, height, 0.24),
    postMat,
  );
  shaft.position.set(x, baseY + height * 0.5, z);
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  attachInkEdges(shaft, 24, 0.4);
  postGroup.add(shaft);

  // Carved neck collar
  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.09, 0.3),
    capMat,
  );
  collar.position.set(x, baseY + height + 0.045, z);
  collar.castShadow = true;
  attachInkEdges(collar, 24, 0.4);
  postGroup.add(collar);

  // Miniature lotus-bud finial (莲瓣望柱头)
  const finial = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    capMat,
  );
  finial.scale.set(0.95, 1.35, 0.95);
  finial.position.set(x, baseY + height + 0.19, z);
  finial.castShadow = true;
  attachInkEdges(finial, 28, 0.35);
  postGroup.add(finial);

  return postGroup;
}

function createBalustradeSide(
  zPos: number,
  dim: ArchBridgeDimensions,
  postMat: THREE.Material,
  panelMat: THREE.Material,
  capMat: THREE.Material,
): THREE.Group {
  const sideGroup = new THREE.Group();

  for (const px of dim.postXs) {
    sideGroup.add(
      createNewelPost(px, zPos, px === 0, dim, postMat, capMat),
    );
  }

  // Sloped parapet panels + top handrail between adjacent posts
  for (let i = 0; i < dim.postXs.length - 1; i += 1) {
    const x0 = dim.postXs[i];
    const x1 = dim.postXs[i + 1];
    if (x0 === undefined || x1 === undefined) {
      continue;
    }

    const y0 = getDeckY(x0, dim) + 0.04;
    const y1 = getDeckY(x1, dim) + 0.04;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const length = Math.hypot(dx, dy) - 0.14;
    const slopeAngle = Math.atan2(dy, dx);
    const midX = (x0 + x1) * 0.5;
    const midY = (y0 + y1) * 0.5;

    // Lower stone plinth beam (地栿)
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.16, 0.24),
      postMat,
    );
    plinth.position.set(midX, midY + 0.08, zPos);
    plinth.rotation.z = slopeAngle;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    attachInkEdges(plinth, 24, 0.36);
    sideGroup.add(plinth);

    // Recessed stone parapet panel (石栏板)
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(length - 0.04, 0.56, 0.12),
      panelMat,
    );
    panel.position.set(midX, midY + 0.44, zPos);
    panel.rotation.z = slopeAngle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    attachInkEdges(panel, 24, 0.34);
    sideGroup.add(panel);

    // Top sculpted coping rail (寻杖)
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(length + 0.04, 0.14, 0.24),
      capMat,
    );
    rail.position.set(midX, midY + 0.78, zPos);
    rail.rotation.z = slopeAngle;
    rail.castShadow = true;
    rail.receiveShadow = true;
    attachInkEdges(rail, 24, 0.4);
    sideGroup.add(rail);
  }

  // Approach drum-stone flank blocks (桥头抱鼓石) anchoring the bridge onto the promenade
  for (const endDir of [-1, 1] as const) {
    const blockX = endDir * (dim.halfLen + 0.15);
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.62, 0.32),
      capMat,
    );
    block.position.set(blockX, STAGE_LAYOUT.bankTopY + 0.31, zPos);
    block.castShadow = true;
    block.receiveShadow = true;
    attachInkEdges(block, 24, 0.38);
    sideGroup.add(block);
  }

  return sideGroup;
}

export interface ArchBridgeMaterials {
  masonryTex: THREE.CanvasTexture;
  bodyMat: THREE.MeshStandardMaterial;
  lightStoneMat: THREE.MeshStandardMaterial;
  midStoneMat: THREE.MeshStandardMaterial;
  trimStoneMat: THREE.MeshStandardMaterial;
}

export function createArchBridgeMaterials(): ArchBridgeMaterials {
  const masonryTex = createStoneMasonryTexture(4, 2, false);
  masonryTex.repeat.set(0.28, 0.28);
  return {
    masonryTex,
    bodyMat: createMatteMaterial({
      color: '#d8dcd9',
      map: masonryTex,
      roughness: 0.94,
    }),
    lightStoneMat: createMatteMaterial({
      color: '#a3aaac',
      roughness: 0.92,
    }),
    midStoneMat: createMatteMaterial({
      color: '#8f989c',
      roughness: 0.93,
    }),
    trimStoneMat: createMatteMaterial({
      color: '#b0b5b5',
      roughness: 0.91,
    }),
  };
}

export function buildArchBridgeGroup(
  mats: ArchBridgeMaterials,
  spanCells: 1 | 2 = 2,
): THREE.Group {
  const dim = getBridgeDimensions(spanCells);
  const bridge = new THREE.Group();
  bridge.name = 'single-arch-bridge';

  // Main solid single-arch bridge masonry body
  const bodyGroup = createSolidExtrudedGroup(
    createBridgeShape(dim),
    dim.bodyDepth,
    mats.bodyMat,
    22,
    0.36,
  );
  bridge.add(bodyGroup);

  // Carved voussoir arch rings on both elevations
  bridge.add(
    createVoussoirRing(
      dim.bodyDepth * 0.5 + 0.04,
      dim,
      mats.lightStoneMat,
      mats.trimStoneMat,
    ),
  );
  bridge.add(
    createVoussoirRing(
      -dim.bodyDepth * 0.5 - 0.04,
      dim,
      mats.lightStoneMat,
      mats.trimStoneMat,
    ),
  );

  // Gentle stepped bluestone bridge deck
  bridge.add(createBridgeSteps(dim, mats.lightStoneMat, mats.trimStoneMat));

  // Sloped balustrades and lotus-finial newel posts on both sides
  const railZ = dim.width * 0.5 - 0.16;
  bridge.add(
    createBalustradeSide(
      railZ,
      dim,
      mats.midStoneMat,
      mats.lightStoneMat,
      mats.trimStoneMat,
    ),
  );
  bridge.add(
    createBalustradeSide(
      -railZ,
      dim,
      mats.midStoneMat,
      mats.lightStoneMat,
      mats.trimStoneMat,
    ),
  );

  return bridge;
}

export function createArchBridge(scene: THREE.Scene): THREE.Group {
  const mats = createArchBridgeMaterials();
  const bridge = buildArchBridgeGroup(mats, 2);
  bridge.position.set(0, 0, STAGE_LAYOUT.bridgeZ);
  scene.add(bridge);
  return bridge;
}
