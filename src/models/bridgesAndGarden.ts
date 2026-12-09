import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import { INK_PALETTE } from '../style/palette';
import { CELL_SIZE } from '../world/grid';
import type { ResolvedBridgeGardenItem } from '../world/resolver';
import type { ArchBridgeMaterials } from './archBridge';
import type { SwayItem } from './foliage';
import type { HouseAnchorCoord, SharedHouseMaterials } from './houses';
import { resolveHouseVariantView } from './houses';

type Point = readonly [number, number, number];

export interface SharedBridgeGardenMaterials {
  bambooCulmMats: readonly THREE.MeshStandardMaterial[];
  bambooNodeMat: THREE.MeshStandardMaterial;
  bambooLeafTex: THREE.CanvasTexture;
  bambooLeafMat: THREE.MeshStandardMaterial;
  taihuRockMat: THREE.MeshStandardMaterial;
  taihuCreviceMat: THREE.MeshStandardMaterial;
  taihuMossMat: THREE.MeshStandardMaterial;
  paifangPlaqueTex: THREE.CanvasTexture;
  paifangPlaqueMat: THREE.MeshStandardMaterial;
  paifangMalachiteMat: THREE.MeshStandardMaterial;
  paifangOchreMat: THREE.MeshStandardMaterial;
  dockTimberMat: THREE.MeshStandardMaterial;
  dockRopeMat: THREE.MeshStandardMaterial;
  stoneLanternStoneMat: THREE.MeshStandardMaterial;
  stoneLanternDarkMat: THREE.MeshStandardMaterial;
  stoneLanternRoofMat: THREE.MeshStandardMaterial;
  stoneLanternChamberMat: THREE.MeshStandardMaterial;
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

function createBambooLeafTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Delicate ink-wash bamboo twig with slender "个 / 介" leaf blades (muted bamboo green)
  ctx.strokeStyle = '#3f543e';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 242);
  ctx.quadraticCurveTo(124, 150, 128, 38);
  ctx.stroke();

  const drawBlade = (
    cx: number,
    cy: number,
    angle: number,
    length: number,
    width: number,
    fill: string,
  ): void => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(width, -length * 0.36, 0, -length);
    ctx.quadraticCurveTo(-width, -length * 0.36, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const palettes = ['#4b6549', '#5a7557', '#3f573e', '#647f5e'];
  const clusters: Array<[number, number, number]> = [
    [128, 200, 0.92],
    [126, 154, 1.0],
    [128, 108, 0.96],
    [128, 66, 0.82],
  ];
  clusters.forEach(([cx, cy, scale], ci) => {
    const angles = [-1.18, -0.68, -0.24, 0.22, 0.66, 1.15];
    angles.forEach((a, ai) => {
      const len = (58 + ((ci * 17 + ai * 23) % 24)) * scale;
      const wid = (8.5 + ((ci + ai) % 3) * 1.4) * scale;
      drawBlade(
        cx + Math.sin(a) * 6,
        cy,
        a,
        len,
        wid,
        palettes[(ci + ai) % palettes.length]!,
      );
    });
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPaifangPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  // Restrained azurite (石青) lacquered plaque ground with ochre (赭石) border & cinnabar seal
  ctx.fillStyle = '#385261';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = INK_PALETTE.mineralOchre;
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.strokeStyle = '#c9b489';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 464, 144);
  ctx.fillStyle = '#f2ead9';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 88px Songti SC, STSong, serif';
  ctx.fillText('清 风 坊', 248, 100);
  // Subtle cinnabar (朱砂) seal stamp on the left side of the plaque
  ctx.fillStyle = INK_PALETTE.mineralCinnabar;
  ctx.fillRect(46, 72, 24, 48);
  ctx.strokeStyle = '#f2ead9';
  ctx.lineWidth = 2;
  ctx.strokeRect(49, 75, 18, 42);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSharedBridgeGardenMaterials(): SharedBridgeGardenMaterials {
  const bambooLeafTex = createBambooLeafTexture();
  const paifangPlaqueTex = createPaifangPlaqueTexture();
  return {
    bambooCulmMats: [
      createMatteMaterial({ color: '#587155', roughness: 0.9, seasonalRole: 'bamboo' }),
      createMatteMaterial({ color: '#637c5d', roughness: 0.9, seasonalRole: 'bamboo' }),
      createMatteMaterial({ color: '#4d654b', roughness: 0.91, seasonalRole: 'bamboo' }),
    ],
    bambooNodeMat: createMatteMaterial({ color: '#3b4e3a', roughness: 0.93, seasonalRole: 'bamboo' }),
    bambooLeafTex,
    bambooLeafMat: createMatteMaterial({
      map: bambooLeafTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.9,
      seasonalRole: 'bamboo',
    }),
    taihuRockMat: createMatteMaterial({ color: '#75828a', roughness: 0.96 }),
    taihuCreviceMat: createMatteMaterial({ color: '#5f6c74', roughness: 0.97 }),
    taihuMossMat: createMatteMaterial({ color: '#5b6e55', roughness: 0.96, seasonalRole: 'grass' }),
    paifangPlaqueTex,
    paifangPlaqueMat: createMatteMaterial({
      map: paifangPlaqueTex,
      roughness: 0.91,
    }),
    paifangMalachiteMat: createMatteMaterial({
      color: INK_PALETTE.mineralMalachite,
      roughness: 0.9,
    }),
    paifangOchreMat: createMatteMaterial({
      color: INK_PALETTE.mineralOchre,
      roughness: 0.9,
    }),
    dockTimberMat: createMatteMaterial({ color: '#5e4b3c', roughness: 0.92 }),
    dockRopeMat: createMatteMaterial({ color: '#a89678', roughness: 0.95 }),
    stoneLanternStoneMat: createMatteMaterial({
      color: '#9da3a1',
      roughness: 0.93,
    }),
    stoneLanternDarkMat: createMatteMaterial({
      color: '#7d8484',
      roughness: 0.94,
    }),
    stoneLanternRoofMat: createMatteMaterial({
      color: '#9da3a1',
      roughness: 0.93,
      seasonalRole: 'roof',
    }),
    stoneLanternChamberMat: createMatteMaterial({
      color: '#342e29',
      emissive: '#ffbf69',
      emissiveIntensity: 0,
      roughness: 0.82,
    }),
  };
}

function addBox(
  parent: THREE.Object3D,
  size: Point,
  at: Point,
  mat: THREE.Material,
  name = '',
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.name = name;
  mesh.position.set(...at);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  height: number,
  segs: number,
  at: Point,
  mat: THREE.Material,
  name = '',
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBot, height, segs),
    mat,
  );
  mesh.name = name;
  mesh.position.set(...at);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCurve(
  parent: THREE.Object3D,
  points: Point[],
  radius: number,
  mat: THREE.Material,
): void {
  const path = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
  );
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(path, Math.max(10, points.length * 4), radius, 6, false),
    mat,
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function addCurvedRoofPatch(
  parent: THREE.Object3D,
  name: string,
  at: (u: number, v: number) => Point,
  width: number,
  depth: number,
  material: THREE.Material,
  underside: THREE.Material,
  nu = 16,
  nv = 10,
): void {
  const positions: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= nv; j += 1) {
    for (let i = 0; i <= nu; i += 1) {
      positions.push(...at(i / nu, j / nv));
      uv.push(((i / nu) * width) / 3.2, ((j / nv) * depth) / 2.5);
    }
  }
  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3;
    const b = indices[i + 1]! * 3;
    const c = indices[i + 2]! * 3;
    const normalY =
      (positions[b + 2]! - positions[a + 2]!) * (positions[c]! - positions[a]!) -
      (positions[b]! - positions[a]!) * (positions[c + 2]! - positions[a + 2]!);
    if (normalY < 0) {
      [indices[i + 1], indices[i + 2]] = [indices[i + 2]!, indices[i + 1]!];
    }
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);

  const underGeo = geo.clone().translate(0, -0.09, 0);
  const reverse = [...indices];
  for (let i = 0; i < reverse.length; i += 3) {
    [reverse[i + 1], reverse[i + 2]] = [reverse[i + 2]!, reverse[i + 1]!];
  }
  underGeo.setIndex(reverse);
  underGeo.computeVertexNormals();
  const soffit = new THREE.Mesh(underGeo, underside);
  soffit.name = `${name}-soffit`;
  soffit.castShadow = true;
  soffit.receiveShadow = true;
  parent.add(soffit);
}

/**
 * 1. 江南九曲平桥 (zigzagBridge)
 * Unit span (spanCells = 1): 6m along local X [-3, +3], unchanged from Step 15/16.
 * Multi-segment span (spanCells >= 2): continuous spanCells * 6m zigzag bridge with
 * >= 3 alternating bends (2 -> 3 bends, 3 -> 5 bends, 4 -> 7 bends, 5+ -> 9 bends),
 * aligned submerged stone piers reaching riverBedY, and flush bank-docking aprons at both ends.
 */
function buildZigzagBridge(
  root: THREE.Group,
  bridgeMats: ArchBridgeMaterials,
  abutNegX = false,
  abutPosX = false,
  spanCells = 1,
  explicitBendCount?: number,
): void {
  const { bankTopY, riverBedY } = STAGE_LAYOUT;
  const deckThick = 0.22;
  const deckCenterY = bankTopY - deckThick * 0.5;
  const deckBottomY = bankTopY - deckThick;
  const pierHeight = deckBottomY - riverBedY;
  const pierCenterY = riverBedY + pierHeight * 0.5;
  const deckWidth = 1.66;
  const effectiveSpan = Math.max(1, spanCells);
  const halfSpan = CELL_SIZE * effectiveSpan * 0.5;

  // Flush end landing slabs at x = ±halfSpan so bank docking aligns cleanly
  const landingLen = 0.96;
  for (const sign of [-1, 1] as const) {
    const abutsBank = sign < 0 ? abutNegX : abutPosX;
    if (abutsBank) {
      addBox(
        root,
        [0.36, 0.16, deckWidth + 0.22],
        [sign * (halfSpan + 0.12), bankTopY - 0.075, 0],
        bridgeMats.lightStoneMat,
        'zigzag-bank-apron',
      );
    }
    const lx = sign * (halfSpan - landingLen * 0.5);
    addBox(
      root,
      [landingLen, deckThick, deckWidth],
      [lx, deckCenterY, 0],
      bridgeMats.midStoneMat,
      'zigzag-landing',
    );
    // Low edge curbs on landing
    for (const sz of [-1, 1] as const) {
      addBox(
        root,
        [landingLen, 0.13, 0.14],
        [lx, bankTopY + 0.065, sz * (deckWidth * 0.5 - 0.07)],
        bridgeMats.lightStoneMat,
      );
      addBox(
        root,
        [0.16, 0.58, 0.16],
        [sign * (halfSpan - 0.12), bankTopY + 0.29, sz * (deckWidth * 0.5 - 0.08)],
        bridgeMats.lightStoneMat,
      );
    }
    // Twin stone pier columns reaching riverBedY under each landing
    const pierX = sign * (halfSpan - 0.42);
    addBox(
      root,
      [0.36, 0.22, deckWidth + 0.06],
      [pierX, deckBottomY - 0.11, 0],
      bridgeMats.bodyMat,
    );
    for (const sz of [-0.52, 0.52] as const) {
      addBox(
        root,
        [0.28, pierHeight, 0.28],
        [pierX, pierCenterY, sz],
        bridgeMats.bodyMat,
        'zigzag-pier',
      );
    }
  }

  const xStart = -(halfSpan - landingLen + 0.08);
  const xEnd = halfSpan - landingLen + 0.08;
  const bends: Array<readonly [number, number]> = [];
  if (effectiveSpan === 1) {
    bends.push([-0.98, 0.96], [0.98, -0.96]);
  } else {
    const bendCount = Math.max(
      3,
      explicitBendCount ?? Math.min(9, effectiveSpan * 2 - 1),
    );
    const zigZ = 1.44;
    for (let i = 0; i < bendCount; i += 1) {
      const frac = (i + 1) / (bendCount + 1);
      const bx = xStart + (xEnd - xStart) * frac;
      const bz = (i % 2 === 0 ? 1 : -1) * zigZ;
      bends.push([bx, bz]);
    }
  }

  const platSize = effectiveSpan > 1 ? 1.72 : 1.68;
  for (const [bx, bz] of bends) {
    addBox(
      root,
      [platSize, deckThick + 0.01, platSize],
      [bx, deckCenterY + 0.005, bz],
      bridgeMats.lightStoneMat,
      'zigzag-bend-platform',
    );
    // Pier cap + four stone piers straight down to riverBedY aligned with each bend
    addBox(
      root,
      [1.36, 0.22, 1.36],
      [bx, deckBottomY - 0.11, bz],
      bridgeMats.bodyMat,
    );
    for (const ox of [-0.46, 0.46] as const) {
      for (const oz of [-0.46, 0.46] as const) {
        addBox(
          root,
          [0.24, pierHeight, 0.24],
          [bx + ox, pierCenterY, bz + oz],
          bridgeMats.bodyMat,
          'zigzag-pier',
        );
      }
    }
    // Outer corner stone posts on multi-segment turning platforms
    if (effectiveSpan > 1) {
      const outerSign = bz >= 0 ? 1 : -1;
      for (const ox of [-0.72, 0.72] as const) {
        addBox(
          root,
          [0.15, 0.58, 0.15],
          [bx + ox, bankTopY + 0.29, bz + outerSign * 0.72],
          bridgeMats.lightStoneMat,
        );
      }
    }
  }

  // Angled zigzag bridge deck segments + low folded stone railings
  const waypoints: Array<readonly [number, number]> = [
    [xStart, 0],
    ...bends,
    [xEnd, 0],
  ];
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const [x0, z0] = waypoints[i]!;
    const [x1, z1] = waypoints[i + 1]!;
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const rotY = -Math.atan2(dz, dx);

    const seg = new THREE.Group();
    seg.position.set((x0 + x1) * 0.5, 0, (z0 + z1) * 0.5);
    seg.rotation.y = rotY;
    root.add(seg);

    addBox(
      seg,
      [len + 0.14, deckThick, deckWidth - 0.04],
      [0, deckCenterY, 0],
      bridgeMats.midStoneMat,
      'zigzag-segment',
    );
    // Underside longitudinal stone beams
    for (const sz of [-0.54, 0.54] as const) {
      addBox(
        seg,
        [len + 0.08, 0.22, 0.22],
        [0, deckBottomY - 0.11, sz],
        bridgeMats.bodyMat,
      );
    }
    // Low Chinese zigzag railings along both edges
    const railZ = deckWidth * 0.5 - 0.09;
    for (const sz of [-1, 1] as const) {
      addBox(
        seg,
        [len, 0.12, 0.13],
        [0, bankTopY + 0.06, sz * railZ],
        bridgeMats.lightStoneMat,
      );
      addBox(
        seg,
        [len, 0.1, 0.11],
        [0, bankTopY + 0.5, sz * railZ],
        bridgeMats.lightStoneMat,
        'zigzag-handrail',
      );
      addBox(
        seg,
        [len, 0.08, 0.07],
        [0, bankTopY + 0.28, sz * railZ],
        bridgeMats.bodyMat,
      );
      const postCount = len > 2.2 ? 3 : 2;
      for (let p = 0; p < postCount; p += 1) {
        const px = -len * 0.42 + (len * 0.84 * p) / Math.max(1, postCount - 1);
        addBox(
          seg,
          [0.14, 0.58, 0.14],
          [px, bankTopY + 0.29, sz * railZ],
          bridgeMats.lightStoneMat,
        );
      }
    }
  }
}

/**
 * 2. 平石板桥 (flatBridge)
 * Exact 6m unit span along local X [-3, +3], deck top flush with bankTopY,
 * 3 parallel bluestone slabs, twin stone trestle piers straight to riverBedY, plain low stone rails.
 */
function buildFlatBridge(
  root: THREE.Group,
  bridgeMats: ArchBridgeMaterials,
  abutNegX = false,
  abutPosX = false,
): void {
  const { bankTopY, riverBedY } = STAGE_LAYOUT;
  const slabThick = 0.22;
  const deckCenterY = bankTopY - slabThick * 0.5;
  const beamTopY = bankTopY - slabThick;
  const pierHeight = beamTopY - riverBedY;
  const pierCenterY = riverBedY + pierHeight * 0.5;
  const width = 2.28;

  for (const sign of [-1, 1] as const) {
    const abutsBank = sign < 0 ? abutNegX : abutPosX;
    if (abutsBank) {
      addBox(
        root,
        [0.38, 0.16, width + 0.2],
        [sign * (CELL_SIZE * 0.5 + 0.12), bankTopY - 0.075, 0],
        bridgeMats.lightStoneMat,
        'flat-bridge-bank-apron',
      );
    }
  }

  // Three long parallel bluestone deck slabs with subtle joints
  for (const sz of [-0.76, 0, 0.76] as const) {
    addBox(
      root,
      [CELL_SIZE, slabThick, 0.72],
      [0, deckCenterY, sz],
      bridgeMats.midStoneMat,
      'flat-bridge-slab',
    );
  }

  // Two longitudinal stone beams under the deck
  for (const sz of [-0.72, 0.72] as const) {
    addBox(
      root,
      [CELL_SIZE - 0.12, 0.24, 0.28],
      [0, beamTopY - 0.12, sz],
      bridgeMats.bodyMat,
    );
  }

  // Two sturdy stone trestle piers at x = ±2.05 reaching down to riverBedY
  for (const px of [-2.05, 2.05] as const) {
    addBox(
      root,
      [0.44, 0.24, width + 0.12],
      [px, beamTopY - 0.24, 0],
      bridgeMats.lightStoneMat,
    );
    for (const sz of [-0.74, 0.74] as const) {
      addBox(
        root,
        [0.32, pierHeight, 0.34],
        [px, pierCenterY, sz],
        bridgeMats.bodyMat,
        'flat-bridge-pier',
      );
    }
    // Submerged horizontal tie beam near waterline for traditional stone trestle look
    addBox(
      root,
      [0.24, 0.2, 1.56],
      [px, STAGE_LAYOUT.waterY - 0.28, 0],
      bridgeMats.bodyMat,
    );
  }

  // Plain low stone guardrails along z = ±1.06
  for (const sz of [-1, 1] as const) {
    const rz = sz * (width * 0.5 - 0.08);
    addBox(
      root,
      [CELL_SIZE, 0.14, 0.16],
      [0, bankTopY + 0.07, rz],
      bridgeMats.lightStoneMat,
    );
    addBox(
      root,
      [CELL_SIZE - 0.24, 0.11, 0.12],
      [0, bankTopY + 0.54, rz],
      bridgeMats.lightStoneMat,
      'flat-bridge-rail',
    );
    for (const px of [-2.78, -0.92, 0.92, 2.78] as const) {
      addBox(
        root,
        [0.18, 0.66, 0.18],
        [px, bankTopY + 0.33, rz],
        bridgeMats.lightStoneMat,
        'flat-bridge-post',
      );
      addBox(
        root,
        [0.22, 0.08, 0.22],
        [px, bankTopY + 0.68, rz],
        bridgeMats.bodyMat,
      );
    }
  }
}

/**
 * 3. 青石牌坊 (paifang)
 * Wide 4-pillar 3-bay Chinese memorial archway (中门宽、次间窄),
 * pillar bases with 抱鼓石/夹杆石, bluestone plaque, and 3 staggered upturned dark-tile roofs.
 */
function buildPaifang(
  root: THREE.Group,
  bridgeMats: ArchBridgeMaterials,
  houseMats: SharedHouseMaterials,
  bgMats: SharedBridgeGardenMaterials,
  anchor: HouseAnchorCoord,
): void {
  const view = resolveHouseVariantView(houseMats, anchor);
  const tileMat = createMatteMaterial({
    map: view.baseTileTex,
    color: view.slopeTint,
    roughness: 0.91,
    side: THREE.DoubleSide,
    seasonalRole: 'roof',
  });

  // Pillar X positions: wide central bay (2.40m), narrow side bays (1.24m each)
  const pillars: ReadonlyArray<{ x: number; w: number; h: number }> = [
    { x: -2.44, w: 0.24, h: 3.52 },
    { x: -1.2, w: 0.28, h: 4.42 },
    { x: 1.2, w: 0.28, h: 4.42 },
    { x: 2.44, w: 0.24, h: 3.52 },
  ];

  for (const p of pillars) {
    // Ground plinth
    addBox(
      root,
      [p.w + 0.26, 0.22, 0.62],
      [p.x, 0.11, 0],
      bridgeMats.lightStoneMat,
      'paifang-plinth',
    );
    // Main vertical bluestone shaft
    addBox(
      root,
      [p.w, p.h, p.w],
      [p.x, p.h * 0.5 + 0.16, 0],
      bridgeMats.bodyMat,
      'paifang-pillar',
    );
    // Front & back drum stones / clamping stones (抱鼓石 / 夹杆石)
    for (const sz of [-1, 1] as const) {
      addBox(
        root,
        [p.w * 0.72, 0.56, 0.36],
        [p.x, 0.44, sz * 0.3],
        bridgeMats.lightStoneMat,
        'paifang-clamp-stone',
      );
      const drum = addCyl(
        root,
        0.19,
        0.19,
        p.w * 0.68,
        12,
        [p.x, 0.54, sz * 0.42],
        bridgeMats.lightStoneMat,
        'paifang-drum-stone',
      );
      drum.rotation.z = Math.PI / 2;
    }
  }

  // Central bay architraves (大额枋 / 小额枋) & bluestone plaque (匾额)
  addBox(root, [2.62, 0.28, 0.34], [0, 3.22, 0], bridgeMats.lightStoneMat);
  addBox(root, [2.62, 0.22, 0.3], [0, 4.04, 0], bridgeMats.lightStoneMat);
  // Decorative carved side panels flanking the plaque with restrained mineral accents
  for (const sx of [-0.94, 0.94] as const) {
    addBox(root, [0.32, 0.56, 0.18], [sx, 3.63, 0], bridgeMats.bodyMat);
    addBox(root, [0.22, 0.42, 0.21], [sx, 3.63, 0], bgMats.paifangMalachiteMat, 'paifang-accent-panel');
  }
  // Central bluestone plaque with azurite-lacquered calligraphy texture on front & back
  addBox(
    root,
    [1.56, 0.58, 0.14],
    [0, 3.63, 0],
    bgMats.paifangOchreMat,
    'paifang-plaque-frame',
  );
  for (const sz of [-1, 1] as const) {
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 0.48),
      bgMats.paifangPlaqueMat,
    );
    face.name = 'paifang-plaque';
    face.position.set(0, 3.63, sz * 0.075);
    if (sz < 0) face.rotation.y = Math.PI;
    root.add(face);
  }
  // Stepped bracket blocks (斗拱) under central eave
  for (const bx of [-0.95, -0.32, 0.32, 0.95] as const) {
    addBox(root, [0.18, 0.18, 0.48], [bx, 4.24, 0], bridgeMats.lightStoneMat);
  }

  // Side bay architraves & carved transom panels with subtle malachite inset
  for (const sign of [-1, 1] as const) {
    const cx = sign * 1.82;
    addBox(root, [1.28, 0.22, 0.28], [cx, 2.66, 0], bridgeMats.lightStoneMat);
    addBox(root, [1.28, 0.18, 0.26], [cx, 3.24, 0], bridgeMats.lightStoneMat);
    addBox(root, [1.06, 0.38, 0.14], [cx, 2.95, 0], bridgeMats.bodyMat);
    addBox(root, [0.84, 0.2, 0.17], [cx, 2.95, 0], bgMats.paifangMalachiteMat, 'paifang-side-accent');
    for (const ox of [-0.36, 0.36] as const) {
      addBox(root, [0.16, 0.16, 0.4], [cx + ox, 3.4, 0], bridgeMats.lightStoneMat);
    }
  }

  // Helper for each of the 3 upturned curved dark-tile archway roofs (明楼 / 次楼)
  const buildTierRoof = (
    cx: number,
    width: number,
    depth: number,
    eaveY: number,
    peakY: number,
    name: string,
  ): void => {
    const hw = width * 0.5;
    const hd = depth * 0.5;
    for (const sz of [-1, 1] as const) {
      addCurvedRoofPatch(
        root,
        name,
        (u, v) => {
          const x = cx + (u - 0.5) * width;
          const corner = Math.pow(Math.abs(u - 0.5) * 2, 3.2);
          const sag = -0.14 * Math.sin(v * Math.PI);
          const upturn = 0.22 * corner * Math.pow(v, 2.2);
          const y = peakY + (eaveY - peakY) * v + sag + upturn;
          const z = sz * hd * v;
          return [x, y, z];
        },
        width,
        depth * 0.65,
        tileMat,
        view.darkWoodMat,
      );
      // Verge ridges along both gable ends
      for (const sx of [-1, 1] as const) {
        addCurve(
          root,
          [
            [cx + sx * hw, peakY + 0.05, 0],
            [cx + sx * hw, (peakY + eaveY) * 0.5 - 0.04, sz * hd * 0.5],
            [cx + sx * hw, eaveY + 0.22, sz * hd],
          ],
          0.05,
          view.slateCapMat,
        );
      }
    }
    // Clean main ridge with upturned end finials (正脊 + 翘尾)
    addCurve(
      root,
      [
        [cx - hw - 0.1, peakY + 0.18, 0],
        [cx - hw * 0.55, peakY + 0.08, 0],
        [cx + hw * 0.55, peakY + 0.08, 0],
        [cx + hw + 0.1, peakY + 0.18, 0],
      ],
      0.075,
      view.ridgeWhiteMat,
    );
    // Triangular stone gable fill under each roof
    for (const sx of [-1, 1] as const) {
      const gx = cx + sx * (hw - 0.14);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [gx, eaveY + 0.02, -hd * 0.85, gx, peakY, 0, gx, eaveY + 0.02, hd * 0.85],
          3,
        ),
      );
      geo.computeVertexNormals();
      const gable = new THREE.Mesh(geo, bridgeMats.lightStoneMat);
      gable.castShadow = true;
      root.add(gable);
    }
  };

  // Three staggered upturned roofs: tall central pavilion roof + twin lower flanking roofs
  buildTierRoof(0, 3.04, 1.56, 4.34, 5.24, 'paifang-main-roof');
  buildTierRoof(-1.92, 1.64, 1.28, 3.46, 4.16, 'paifang-side-roof-l');
  buildTierRoof(1.92, 1.64, 1.28, 3.46, 4.16, 'paifang-side-roof-r');
}

/**
 * 4. 木石码头 / 河埠头 (dock)
 * Water cell (y = 0), bank stone abutment flush at z = -3.0 descending to a wooden pier at y = 0.78m,
 * every stone foundation & wooden piling extending down to riverBedY, with sturdy mooring bollards.
 */
function buildDock(
  root: THREE.Group,
  bridgeMats: ArchBridgeMaterials,
  houseMats: SharedHouseMaterials,
  bgMats: SharedBridgeGardenMaterials,
  deckLen = 4.04,
): void {
  const { bankTopY, riverBedY } = STAGE_LAYOUT;
  const deckTopY = 0.78;
  const halfSpan = CELL_SIZE * 0.5;
  const pierWidth = 3.46;

  // Bluestone shore abutment & 3 descending steps from bankTopY to deckTopY
  const stepCount = 3;
  const stepDepth = 0.44;
  for (let i = 0; i < stepCount; i += 1) {
    const t = i / stepCount;
    const topY = bankTopY - (bankTopY - (deckTopY + 0.06)) * t;
    const h = topY - riverBedY;
    addBox(
      root,
      [pierWidth + 0.14, h, stepDepth],
      [0, riverBedY + h * 0.5, -halfSpan + (i + 0.5) * stepDepth],
      bridgeMats.bodyMat,
      'dock-stone-step',
    );
  }
  // Flanking bluestone cheek walls down to riverBedY
  const cheekLen = stepCount * stepDepth + 0.12;
  const cheekH = bankTopY - riverBedY;
  for (const sx of [-1, 1] as const) {
    addBox(
      root,
      [0.28, cheekH, cheekLen],
      [sx * (pierWidth * 0.5 + 0.18), riverBedY + cheekH * 0.5, -halfSpan + cheekLen * 0.5],
      bridgeMats.lightStoneMat,
    );
  }

  // Timber pier frame & stringers extending from z = -1.68 to z = +2.36
  const deckStartZ = -halfSpan + stepCount * stepDepth;
  const deckMidZ = deckStartZ + deckLen * 0.5;
  for (const sx of [-1.46, -0.52, 0.52, 1.46] as const) {
    addBox(
      root,
      [0.16, 0.2, deckLen - 0.06],
      [sx, deckTopY - 0.19, deckMidZ],
      houseMats.darkWoodMat,
    );
  }
  const beamCount = Math.ceil(deckLen / 1.3) + 1;
  const beamZs = Array.from({ length: beamCount }, (_, i) => -1.22 + i * (deckLen - 0.68) / (beamCount - 1));
  for (const bz of beamZs) {
    addBox(
      root,
      [pierWidth - 0.04, 0.2, 0.18],
      [0, deckTopY - 0.22, bz],
      houseMats.darkWoodMat,
    );
  }

  // 12 individual weathered timber deck planks with crisp shadow gaps
  const plankCount = Math.ceil(deckLen / 0.34);
  const plankStride = deckLen / plankCount;
  for (let i = 0; i < plankCount; i += 1) {
    addBox(
      root,
      [pierWidth, 0.09, plankStride - 0.055],
      [0, deckTopY - 0.045, deckStartZ + (i + 0.5) * plankStride],
      bgMats.dockTimberMat,
      'dock-plank',
    );
  }
  // Low side timber curbs
  for (const sx of [-1, 1] as const) {
    addBox(
      root,
      [0.12, 0.1, deckLen - 0.04],
      [sx * (pierWidth * 0.5 - 0.06), deckTopY + 0.05, deckMidZ],
      houseMats.darkWoodMat,
    );
  }

  // 8 round timber pilings straight down to riverBedY, with 4 rising as mooring bollards (系船桩)
  for (const bz of beamZs) {
    const isBollard = bz > 0.5 || bz < -1.0;
    const topY = isBollard ? deckTopY + 0.66 : deckTopY - 0.08;
    const h = topY - riverBedY;
    for (const sx of [-1.48, 1.48] as const) {
      addCyl(
        root,
        0.125,
        0.14,
        h,
        10,
        [sx, riverBedY + h * 0.5, bz],
        houseMats.darkWoodMat,
        isBollard ? 'dock-bollard' : 'dock-piling',
      );
      if (isBollard) {
        addCyl(
          root,
          0.145,
          0.145,
          0.07,
          10,
          [sx, topY - 0.03, bz],
          houseMats.woodTrimMat,
        );
        // Subtle coiled hemp mooring rope band on the front bollards
        if (bz > 1.5) {
          addCyl(
            root,
            0.155,
            0.155,
            0.16,
            10,
            [sx, deckTopY + 0.24, bz],
            bgMats.dockRopeMat,
          );
        }
      }
    }
  }
}

/**
 * 5. 翠竹林 (bamboo)
 * Low-saturation elegant ink-wash bamboo grove: 12 multi-node gently leaning culms
 * with instanced bamboo leaf cluster cards & gentle breeze sway.
 */
function buildBambooGrove(
  root: THREE.Group,
  seed: number,
  bgMats: SharedBridgeGardenMaterials,
  swayItems: SwayItem[],
): void {
  const rng = createRng(seed ^ 0x2f6e2b);
  const culmCount = 12;

  // 3 small mossy stones anchoring the bamboo root cluster
  for (let s = 0; s < 3; s += 1) {
    const a = (s / 3) * Math.PI * 2 + rng() * 0.7;
    const r = 0.55 + rng() * 0.9;
    addCyl(
      root,
      0.24 + rng() * 0.14,
      0.34 + rng() * 0.14,
      0.16 + rng() * 0.08,
      7,
      [Math.cos(a) * r, 0.08, Math.sin(a) * r],
      s === 0 ? bgMats.taihuMossMat : bgMats.taihuRockMat,
    );
  }

  for (let i = 0; i < culmCount; i += 1) {
    const ring = i < 4 ? 0.35 + rng() * 0.55 : 0.95 + rng() * 1.15;
    const angle = (i / culmCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const cx = Math.cos(angle) * ring;
    const cz = Math.sin(angle) * ring;
    const totalH = 4.4 + rng() * 2.35;
    const baseR = 0.056 + rng() * 0.016;
    const segments = 6;
    const segH = totalH / segments;
    const culmMat = bgMats.bambooCulmMats[i % bgMats.bambooCulmMats.length]!;

    const culmGroup = new THREE.Group();
    culmGroup.name = 'bamboo-culm';
    culmGroup.position.set(cx, 0, cz);
    const leanAmt = 0.035 + rng() * 0.095;
    culmGroup.rotation.z = -Math.cos(angle) * leanAmt;
    culmGroup.rotation.x = Math.sin(angle) * leanAmt;
    root.add(culmGroup);

    for (let s = 0; s < segments; s += 1) {
      const rBot = baseR * (1 - (s / segments) * 0.52);
      const rTop = baseR * (1 - ((s + 1) / segments) * 0.52);
      const midY = (s + 0.5) * segH;
      addCyl(culmGroup, rTop, rBot, segH - 0.02, 7, [0, midY, 0], culmMat);
      // Distinct bamboo node ring (竹节)
      if (s < segments - 1) {
        addCyl(
          culmGroup,
          rTop * 1.22,
          rTop * 1.22,
          0.042,
          7,
          [0, (s + 1) * segH, 0],
          bgMats.bambooNodeMat,
          'bamboo-node',
        );
      }
    }

    // Instanced bamboo leaf cluster cards at the upper 3 nodes (PlaneGeometry -> InstancedMesh!)
    const crownPivot = new THREE.Group();
    crownPivot.position.set(0, totalH * 0.56, 0);
    culmGroup.add(crownPivot);
    swayItems.push({
      object: crownPivot,
      baseRotX: 0,
      baseRotZ: 0,
      phase: rng() * Math.PI * 2,
      amp: 0.016 + rng() * 0.01,
    });

    const leafLevels = [0.06, 0.24, 0.42];
    for (const lvl of leafLevels) {
      const cards = lvl > 0.35 ? 4 : 3;
      for (let c = 0; c < cards; c += 1) {
        const ca = (c / cards) * Math.PI * 2 + rng() * 0.9;
        const size = (1.15 + rng() * 0.45) * (lvl > 0.35 ? 0.92 : 1.0);
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(size, size),
          bgMats.bambooLeafMat,
        );
        plane.name = 'bamboo-leaf-cluster';
        plane.position.set(
          Math.cos(ca) * (0.24 + rng() * 0.22),
          lvl * totalH,
          Math.sin(ca) * (0.24 + rng() * 0.22),
        );
        plane.rotation.set(
          0.22 + rng() * 0.34,
          ca + Math.PI * 0.5,
          (rng() - 0.5) * 0.32,
        );
        plane.castShadow = true;
        crownPivot.add(plane);
      }
    }
  }
}

/**
 * Sculpted angular limestone rib loft for Taihu scholar rocks ("皱"):
 * lofts a craggy, stratified 7-sided faceted stone column along a 3D spine with
 * non-indexed flat-faceted normals so every fold catches crisp cel-shaded planes.
 */
function createCraggyLimestoneStrut(
  spine: readonly Point[],
  radii: readonly [number, number][],
  seed: number,
  radialSegs = 7,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    spine.map((p) => new THREE.Vector3(...p)),
  );
  const rings = Math.max(8, spine.length * 4);
  const p1 = (seed % 97) * 0.17;
  const p2 = ((seed >> 4) % 83) * 0.23;

  const ringPts: THREE.Vector3[][] = [];
  const upRef = new THREE.Vector3(0, 0, 1);
  const altRef = new THREE.Vector3(1, 0, 0);

  for (let r = 0; r <= rings; r += 1) {
    const t = r / rings;
    const center = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    const ref = Math.abs(tangent.dot(upRef)) > 0.88 ? altRef : upRef;
    const binormal = new THREE.Vector3().crossVectors(tangent, ref).normalize();
    const normal = new THREE.Vector3().crossVectors(binormal, tangent).normalize();

    // Interpolate elliptical cross-section (rx along normal, rz flattened along Z for clear holes)
    const idxF = t * (radii.length - 1);
    const i0 = Math.floor(idxF);
    const i1 = Math.min(radii.length - 1, i0 + 1);
    const frac = idxF - i0;
    const baseRx = radii[i0]![0] * (1 - frac) + radii[i1]![0] * frac;
    const baseRz = radii[i0]![1] * (1 - frac) + radii[i1]![1] * frac;
    // Slight pinch at ends so joints blend seamlessly
    const endTaper = r === 0 || r === rings ? 0.78 : 1.0;

    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < radialSegs; s += 1) {
      const a = (s / radialSegs) * Math.PI * 2 + (r % 2) * 0.18;
      // Sharp limestone strata & angular crag creases ("皱")
      const strata = Math.sin(center.y * 6.5 + Math.cos(a * 2) * 1.1 + p1) * 0.22;
      const crag = Math.cos(a * 3.0 + t * 7.2 + p2) * 0.18;
      const ridge = Math.sin(a * 2.0 - center.y * 4.2 + p2) * 0.14;
      const mult = Math.max(0.55, (1 + strata + crag + ridge) * endTaper);

      const offset = new THREE.Vector3()
        .addScaledVector(normal, Math.cos(a) * baseRx * mult)
        .addScaledVector(binormal, Math.sin(a) * baseRz * mult);
      ring.push(center.clone().add(offset));
    }
    ringPts.push(ring);
  }

  const positions: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (let r = 0; r < rings; r += 1) {
    const cur = ringPts[r]!;
    const nxt = ringPts[r + 1]!;
    for (let s = 0; s < radialSegs; s += 1) {
      const sn = (s + 1) % radialSegs;
      const a = cur[s]!;
      const b = cur[sn]!;
      const c = nxt[s]!;
      const d = nxt[sn]!;
      pushTri(a, c, b);
      pushTri(b, c, d);
    }
  }

  // Cap both ends cleanly
  const startCenter = curve.getPoint(0);
  const endCenter = curve.getPoint(1);
  const firstRing = ringPts[0]!;
  const lastRing = ringPts[rings]!;
  for (let s = 0; s < radialSegs; s += 1) {
    const sn = (s + 1) % radialSegs;
    pushTri(startCenter, firstRing[s]!, firstRing[sn]!);
    pushTri(endCenter, lastRing[sn]!, lastRing[s]!);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 6. 太湖石假山 (taihuRock) — Step 19 R3 rework
 * Slender, vertical, cool blue-grey sculpted Taihu scholar peak ("瘦、皱、漏、透")
 * resting on a mossy octagonal stone plinth, with 4 genuinely see-through apertures
 * framed by craggy faceted limestone ribs (zero round "snowman" blobs).
 */
function buildTaihuRockery(
  root: THREE.Group,
  seed: number,
  bridgeMats: ArchBridgeMaterials,
  bgMats: SharedBridgeGardenMaterials,
): void {
  // Mossy octagonal garden stone plinth (青苔石座)
  addCyl(
    root,
    1.56,
    1.68,
    0.2,
    8,
    [0, 0.1, 0],
    bridgeMats.lightStoneMat,
    'taihu-plinth',
  );
  addCyl(
    root,
    1.38,
    1.48,
    0.1,
    8,
    [0, 0.24, 0],
    bgMats.taihuMossMat,
    'taihu-moss-bed',
  );

  const addStrut = (
    name: string,
    spine: readonly Point[],
    radii: readonly [number, number][],
    seedOff: number,
    mat: THREE.Material = bgMats.taihuRockMat,
  ): void => {
    const geo = createCraggyLimestoneStrut(spine, radii, seed + seedOff, 7);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // 1. Left slender craggy root-pillar rising into the overhanging cloud-shoulder
  //    (frames left wall of Hole 1 & Hole 2; compact height ~3.35m fits frame cleanly)
  addStrut(
    'taihu-left-rib',
    [
      [-0.72, 0.24, 0.08],
      [-0.62, 0.88, 0.04],
      [-0.88, 1.56, -0.02],
      [-0.92, 2.22, 0.02],
      [-0.52, 2.74, -0.02],
      [-0.18, 3.24, 0.0],
    ],
    [
      [0.38, 0.3],
      [0.28, 0.23],
      [0.31, 0.24],
      [0.33, 0.24],
      [0.3, 0.22],
      [0.16, 0.14],
    ],
    11,
  );

  // 2. Right slender craggy root-pillar curving into upper-right overhang
  //    (frames right wall of Hole 1 & Hole 3)
  addStrut(
    'taihu-right-rib',
    [
      [0.62, 0.24, -0.06],
      [0.52, 0.86, -0.04],
      [0.82, 1.48, 0.02],
      [0.76, 2.08, -0.02],
      [0.34, 2.58, 0.02],
      [0.06, 3.06, -0.02],
    ],
    [
      [0.36, 0.28],
      [0.26, 0.22],
      [0.29, 0.23],
      [0.28, 0.22],
      [0.26, 0.21],
      [0.18, 0.15],
    ],
    29,
  );

  // 3. Lower cross-arch bridge solidly joining left & right pillars (divides Hole 1 from Holes 2 & 3)
  addStrut(
    'taihu-mid-bridge',
    [
      [-0.84, 1.54, 0.0],
      [-0.28, 1.62, 0.03],
      [0.28, 1.5, -0.02],
      [0.8, 1.54, 0.02],
    ],
    [
      [0.24, 0.22],
      [0.25, 0.22],
      [0.24, 0.21],
      [0.24, 0.21],
    ],
    47,
    bgMats.taihuCreviceMat,
  );

  // 4. Central vertical divider spine separating Hole 2 (upper-left) and Hole 3 (upper-right)
  addStrut(
    'taihu-center-spine',
    [
      [-0.06, 1.56, 0.02],
      [0.04, 2.02, -0.02],
      [-0.08, 2.48, 0.02],
      [-0.36, 2.82, 0.0],
    ],
    [
      [0.23, 0.21],
      [0.2, 0.18],
      [0.24, 0.21],
      [0.21, 0.18],
    ],
    67,
  );

  // 5. Upper cloud-head crest arch forming Hole 4 (crown eye) & tapering summit peak
  addStrut(
    'taihu-crown-crest',
    [
      [0.36, 2.52, 0.02],
      [0.1, 2.74, 0.0],
      [-0.16, 3.22, -0.02],
      [-0.34, 3.46, 0.0],
    ],
    [
      [0.24, 0.21],
      [0.23, 0.2],
      [0.24, 0.19],
      [0.12, 0.11],
    ],
    89,
  );

  // 6. Grounded angular base root shelf & slender low companion rock (次峰)
  addStrut(
    'taihu-base-shelf',
    [
      [-1.06, 0.34, 0.2],
      [-0.64, 0.44, 0.12],
      [-0.24, 0.32, 0.06],
    ],
    [
      [0.22, 0.24],
      [0.3, 0.27],
      [0.2, 0.21],
    ],
    107,
    bgMats.taihuCreviceMat,
  );
  addStrut(
    'taihu-companion-peak',
    [
      [0.98, 0.24, 0.22],
      [1.06, 0.74, 0.2],
      [0.92, 1.24, 0.16],
    ],
    [
      [0.26, 0.23],
      [0.21, 0.19],
      [0.12, 0.11],
    ],
    131,
  );

  // Small moss accents tucked cleanly at the stone feet (non-blocking)
  addCyl(root, 0.26, 0.34, 0.14, 7, [-0.88, 0.32, 0.34], bgMats.taihuMossMat, 'taihu-moss-a');
  addCyl(root, 0.22, 0.28, 0.12, 7, [0.76, 0.31, 0.32], bgMats.taihuMossMat, 'taihu-moss-b');
}

/**
 * 7. 中式青石灯 (stoneLantern) — Step 19 R2 rework
 * Slender classical Chinese garden stone lantern:
 * Square Sumeru plinth (须弥座/方墩) + waisted square pillar (束腰灯柱) +
 * square hollowed lantern chamber with begonia/square window frames (方形开窗灯室) +
 * compact upturned 4-corner pyramidal stone roof & lotus-bud finial (收敛攒尖顶 + 宝珠).
 * Strictly zero umbrella canopy and zero circular lantern chamber; daytime dark chamber
 * (halo = 0), dusk/night warm amber glow wired to lightHalos & focusGrowth.
 */
function buildStoneLantern(
  root: THREE.Group,
  bgMats: SharedBridgeGardenMaterials,
): void {
  const stone = bgMats.stoneLanternStoneMat;
  const dark = bgMats.stoneLanternDarkMat;

  // 1. Square stepped Sumeru plinth (方形须弥座/方墩)
  addBox(root, [0.76, 0.16, 0.76], [0, 0.08, 0], dark, 'stone-lantern-base');
  addBox(root, [0.56, 0.14, 0.56], [0, 0.23, 0], stone, 'stone-lantern-sumeru-waist');
  addBox(root, [0.66, 0.1, 0.66], [0, 0.35, 0], dark, 'stone-lantern-sumeru-cap');
  addBox(root, [0.42, 0.08, 0.42], [0, 0.44, 0], stone);

  // 2. Slender waisted square stone pillar (束腰方灯柱)
  addBox(root, [0.24, 0.42, 0.24], [0, 0.69, 0], stone, 'stone-lantern-shaft-low');
  addBox(root, [0.26, 0.05, 0.26], [0, 0.91, 0], dark);
  addBox(root, [0.18, 0.26, 0.18], [0, 1.06, 0], dark, 'stone-lantern-waist');
  addBox(root, [0.26, 0.05, 0.26], [0, 1.21, 0], dark);
  addBox(root, [0.24, 0.34, 0.24], [0, 1.4, 0], stone, 'stone-lantern-shaft-high');

  // 3. Square lotus-bracket lantern tray (方灯台)
  addBox(root, [0.38, 0.09, 0.38], [0, 1.61, 0], dark);
  addBox(root, [0.54, 0.1, 0.54], [0, 1.705, 0], stone, 'stone-lantern-tray');

  // 4. Square hollowed lantern chamber with begonia/square window cutouts (方形开窗灯室)
  // Emitting square core (strictly BoxGeometry, never round cylinder)
  addBox(
    root,
    [0.27, 0.46, 0.27],
    [0, 2.02, 0],
    bgMats.stoneLanternChamberMat,
    'stone-lantern-chamber',
  );
  // 4 square corner mullions
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      addBox(
        root,
        [0.075, 0.54, 0.075],
        [sx * 0.19, 2.025, sz * 0.19],
        stone,
        'stone-lantern-mullion',
      );
    }
  }
  // 4-sided window sill/lintel frames + subtle begonia-corner brackets (海棠窗内折角)
  for (const side of [0, 1, 2, 3] as const) {
    const faceGroup = new THREE.Group();
    faceGroup.rotation.y = (side * Math.PI) / 2;
    root.add(faceGroup);
    addBox(faceGroup, [0.38, 0.055, 0.06], [0, 1.78, 0.19], dark);
    addBox(faceGroup, [0.38, 0.055, 0.06], [0, 2.27, 0.19], dark);
    for (const cx of [-0.125, 0.125] as const) {
      for (const cy of [1.835, 2.215] as const) {
        addBox(faceGroup, [0.055, 0.055, 0.055], [cx, cy, 0.19], stone);
      }
    }
  }

  // 5. Compact Chinese four-corner pyramidal stone roof & lotus-bud finial (收敛四角攒尖顶 + 宝珠)
  // Restrained eave width (0.68m total vs 1.56m Japanese umbrella), steep slender Chinese profile
  addBox(root, [0.68, 0.07, 0.68], [0, 2.33, 0], dark, 'stone-lantern-eave');
  const lowerRoof = addCyl(root, 0.3, 0.48, 0.2, 4, [0, 2.46, 0], bgMats.stoneLanternRoofMat, 'stone-lantern-roof-low');
  lowerRoof.rotation.y = Math.PI / 4;
  const upperRoof = addCyl(root, 0.09, 0.3, 0.24, 4, [0, 2.68, 0], bgMats.stoneLanternRoofMat, 'stone-lantern-roof-high');
  upperRoof.rotation.y = Math.PI / 4;

  // 4 restrained upturned corner ridge tips (微翘角脊)
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      addBox(
        root,
        [0.09, 0.08, 0.09],
        [sx * 0.33, 2.39, sz * 0.33],
        dark,
        'stone-lantern-corner-tip',
      );
    }
  }

  // Slender lotus-bud finial (仰莲宝珠刹)
  addBox(root, [0.15, 0.07, 0.15], [0, 2.83, 0], dark, 'stone-lantern-finial');
  const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), stone);
  finialOrb.name = 'stone-lantern-finial-orb';
  finialOrb.scale.set(1, 1.24, 1);
  finialOrb.position.y = 2.95;
  finialOrb.castShadow = true;
  root.add(finialOrb);
  addBox(root, [0.04, 0.06, 0.04], [0, 3.06, 0], dark);
}

export function buildBridgeGardenItem(
  spec: ResolvedBridgeGardenItem,
  bridgeMats: ArchBridgeMaterials,
  houseMats: SharedHouseMaterials,
  bgMats: SharedBridgeGardenMaterials,
  anchor: HouseAnchorCoord,
  swayItems: SwayItem[],
): THREE.Group {
  const root = new THREE.Group();
  root.name = spec.kind;

  switch (spec.kind) {
    case 'zigzagBridge':
      buildZigzagBridge(
        root,
        bridgeMats,
        Boolean(spec.abutNegX),
        Boolean(spec.abutPosX),
        spec.spanCells ?? 1,
        spec.bendCount,
      );
      break;
    case 'flatBridge':
      buildFlatBridge(root, bridgeMats, Boolean(spec.abutNegX), Boolean(spec.abutPosX));
      break;
    case 'paifang':
      buildPaifang(root, bridgeMats, houseMats, bgMats, anchor);
      break;
    case 'dock':
      buildDock(root, bridgeMats, houseMats, bgMats, spec.dockLength);
      break;
    case 'bamboo':
      buildBambooGrove(root, spec.seed, bgMats, swayItems);
      break;
    case 'taihuRock':
      buildTaihuRockery(root, spec.seed, bridgeMats, bgMats);
      break;
    case 'stoneLantern':
      buildStoneLantern(root, bgMats);
      break;
  }

  if (spec.isletFoundation) {
    const h = STAGE_LAYOUT.pagodaIslet.topY - STAGE_LAYOUT.riverBedY;
    addBox(
      root,
      [CELL_SIZE, h, CELL_SIZE],
      [0, -h * 0.5, 0],
      houseMats.plinthMat,
      'islet-cell-foundation',
    );
  }

  root.position.set(spec.x, spec.y, spec.z);
  root.rotation.y = spec.rotY;
  return root;
}
