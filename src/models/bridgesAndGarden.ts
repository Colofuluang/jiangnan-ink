import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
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
  taihuMossMat: THREE.MeshStandardMaterial;
  paifangPlaqueTex: THREE.CanvasTexture;
  paifangPlaqueMat: THREE.MeshStandardMaterial;
  dockTimberMat: THREE.MeshStandardMaterial;
  dockRopeMat: THREE.MeshStandardMaterial;
  stoneLanternStoneMat: THREE.MeshStandardMaterial;
  stoneLanternDarkMat: THREE.MeshStandardMaterial;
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
  ctx.fillStyle = '#c4c8c3';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#6d7576';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 168);
  ctx.strokeStyle = '#8b9292';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 464, 144);
  ctx.fillStyle = '#2d3336';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 88px Songti SC, STSong, serif';
  ctx.fillText('清 风 坊', 256, 100);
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
      createMatteMaterial({ color: '#587155', roughness: 0.9 }),
      createMatteMaterial({ color: '#637c5d', roughness: 0.9 }),
      createMatteMaterial({ color: '#4d654b', roughness: 0.91 }),
    ],
    bambooNodeMat: createMatteMaterial({ color: '#3b4e3a', roughness: 0.93 }),
    bambooLeafTex,
    bambooLeafMat: createMatteMaterial({
      map: bambooLeafTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.9,
    }),
    taihuRockMat: createMatteMaterial({ color: '#a5aba6', roughness: 0.95 }),
    taihuMossMat: createMatteMaterial({ color: '#5b6e55', roughness: 0.96 }),
    paifangPlaqueTex,
    paifangPlaqueMat: createMatteMaterial({
      map: paifangPlaqueTex,
      roughness: 0.93,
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
  // Decorative carved side panels flanking the plaque
  for (const sx of [-0.94, 0.94] as const) {
    addBox(root, [0.32, 0.56, 0.18], [sx, 3.63, 0], bridgeMats.bodyMat);
  }
  // Central bluestone plaque with classical calligraphy texture on front & back
  addBox(
    root,
    [1.56, 0.58, 0.14],
    [0, 3.63, 0],
    bridgeMats.lightStoneMat,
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

  // Side bay architraves & carved transom panels
  for (const sign of [-1, 1] as const) {
    const cx = sign * 1.82;
    addBox(root, [1.28, 0.22, 0.28], [cx, 2.66, 0], bridgeMats.lightStoneMat);
    addBox(root, [1.28, 0.18, 0.26], [cx, 3.24, 0], bridgeMats.lightStoneMat);
    addBox(root, [1.06, 0.38, 0.14], [cx, 2.95, 0], bridgeMats.bodyMat);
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
  const deckLen = 4.04;
  const deckMidZ = deckStartZ + deckLen * 0.5;
  for (const sx of [-1.46, -0.52, 0.52, 1.46] as const) {
    addBox(
      root,
      [0.16, 0.2, deckLen - 0.06],
      [sx, deckTopY - 0.19, deckMidZ],
      houseMats.darkWoodMat,
    );
  }
  const beamZs = [-1.22, -0.04, 1.14, 2.14];
  for (const bz of beamZs) {
    addBox(
      root,
      [pierWidth - 0.04, 0.2, 0.18],
      [0, deckTopY - 0.22, bz],
      houseMats.darkWoodMat,
    );
  }

  // 12 individual weathered timber deck planks with crisp shadow gaps
  const plankCount = 12;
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
 * Sculpted Taihu limestone geometry helper:
 * carves layered horizontal strata, weathered ridges & crisp rock planes ("皱")
 * without smooth-donut or spiky-urchin artifacts.
 */
function sculptLimestone(
  geometry: THREE.BufferGeometry,
  seed: number,
  amp: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const p1 = (seed % 97) * 0.13;
  const p2 = ((seed >> 4) % 89) * 0.17;
  const p3 = ((seed >> 8) % 73) * 0.19;

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x;
    const ny = v.y;
    const nz = v.z;
    // Layered limestone strata & weathered hollows (皱)
    const strata = Math.sin(ny * 4.8 + nx * 1.4 + p1) * 0.32;
    const ridge =
      Math.cos(nx * 2.9 + nz * 2.4 + p2) * Math.sin(ny * 2.2 - nz * 2.1 + p3);
    const crag = Math.sin(nx * 5.2 - ny * 3.6 + nz * 4.4 + p1) * 0.24;
    // Scholar-rock asymmetric taper: slender waist, slightly wider upper shoulder
    const waist = 1 + 0.18 * ny - 0.16 * Math.exp(-ny * ny * 2.2);
    const disp = 1 + amp * (ridge * 0.56 + strata * 0.26 + crag * 0.18);
    v.set(
      nx * scaleX * waist * disp,
      ny * scaleY * (1 + amp * strata * 0.45),
      nz * scaleZ * waist * disp,
    );
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 6. 太湖石假山 (taihuRock)
 * Multi-layer staggered scholar-garden Taihu limestone rockery on a mossy stone plinth:
 * stacked weathered boulders framing an organic through-aperture ("瘦皱漏透").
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
    1.78,
    1.9,
    0.22,
    8,
    [0, 0.11, 0],
    bridgeMats.lightStoneMat,
    'taihu-plinth',
  );
  addCyl(
    root,
    1.58,
    1.7,
    0.12,
    8,
    [0, 0.25, 0],
    bgMats.taihuMossMat,
    'taihu-moss-bed',
  );

  const addRock = (
    name: string,
    radius: number,
    detail: number,
    seedOffset: number,
    amp: number,
    scale: Point,
    at: Point,
    rot: Point,
    mat: THREE.Material = bgMats.taihuRockMat,
  ): void => {
    const geo = sculptLimestone(
      new THREE.IcosahedronGeometry(radius, detail),
      seed + seedOffset,
      amp,
      scale[0],
      scale[1],
      scale[2],
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(...at);
    mesh.rotation.set(...rot);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // Grounded base boulders (基石) anchoring the rockery to the mossy plinth
  addRock('taihu-base-l', 0.62, 2, 11, 0.22, [1.25, 0.68, 0.96], [-0.52, 0.52, 0.14], [0.08, 0.4, 0.12]);
  addRock('taihu-base-r', 0.56, 2, 23, 0.22, [1.18, 0.64, 0.92], [0.58, 0.48, -0.06], [-0.06, -0.5, -0.1]);

  // Two asymmetric craggy upright stone piers framing a natural rock cavern ("漏/透")
  addRock('taihu-pier-l', 0.46, 2, 37, 0.24, [0.84, 2.05, 0.78], [-0.5, 1.38, 0.04], [0.06, 0.22, -0.16]);
  addRock('taihu-pier-r', 0.42, 2, 53, 0.24, [0.78, 1.72, 0.74], [0.46, 1.22, -0.08], [-0.08, -0.35, 0.2]);

  // Overhanging upper cloud-head capstone & slender tall main peak ("瘦" + "云头顶石")
  addRock('taihu-bridge-cap', 0.56, 2, 71, 0.24, [1.46, 0.74, 0.82], [-0.04, 2.26, -0.02], [0.1, 0.18, -0.1]);
  addRock('taihu-main-peak', 0.44, 2, 89, 0.25, [0.88, 1.56, 0.72], [-0.26, 2.78, -0.04], [0.08, 0.52, 0.14]);

  // Secondary staggered flanking peak (次峰) & low foreground reclining slab (卧石)
  addRock('taihu-side-peak', 0.44, 2, 107, 0.23, [0.92, 1.42, 0.76], [0.96, 1.02, 0.26], [0.06, -0.62, -0.22]);
  addRock('taihu-reclining', 0.48, 2, 131, 0.2, [1.32, 0.56, 0.86], [-0.88, 0.5, 0.52], [0.12, 0.7, 0.08]);

  // Subtle moss cushions tucked into the base crevices
  addRock('taihu-moss-a', 0.34, 1, 149, 0.15, [1.22, 0.45, 0.96], [0.14, 0.36, 0.66], [0, 0.3, 0], bgMats.taihuMossMat);
  addRock('taihu-moss-b', 0.26, 1, 167, 0.15, [1.1, 0.42, 0.9], [-0.46, 0.92, 0.42], [0.1, -0.4, 0], bgMats.taihuMossMat);
}

/**
 * 7. 青石灯笼 (stoneLantern)
 * Hexagonal Jiangnan carved garden stone lantern:
 * daytime dark chamber (halo = 0), dusk/night warm amber glow wired to lightHalos & focusGrowth.
 */
function buildStoneLantern(
  root: THREE.Group,
  bgMats: SharedBridgeGardenMaterials,
): void {
  const stone = bgMats.stoneLanternStoneMat;
  const dark = bgMats.stoneLanternDarkMat;

  // Hexagonal stepped Sumeru base (六角基座)
  addCyl(root, 0.64, 0.7, 0.2, 6, [0, 0.1, 0], dark, 'stone-lantern-base');
  addCyl(root, 0.44, 0.56, 0.18, 6, [0, 0.29, 0], stone);

  // Tapered hexagonal stone shaft & collar (石柱)
  addCyl(root, 0.17, 0.2, 0.92, 6, [0, 0.84, 0], stone, 'stone-lantern-shaft');
  addCyl(root, 0.23, 0.23, 0.08, 6, [0, 0.84, 0], dark);

  // Flared hexagonal lotus platform (中台)
  addCyl(root, 0.5, 0.24, 0.16, 6, [0, 1.38, 0], dark);
  addCyl(root, 0.54, 0.52, 0.16, 6, [0, 1.54, 0], stone);

  // Hollowed-out lantern chamber (镂空灯室: emitting core + 6 carved stone mullions)
  addCyl(
    root,
    0.24,
    0.24,
    0.44,
    6,
    [0, 1.86, 0],
    bgMats.stoneLanternChamberMat,
    'stone-lantern-chamber',
  );
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const mullion = addBox(
      root,
      [0.068, 0.48, 0.068],
      [Math.cos(a) * 0.34, 1.86, Math.sin(a) * 0.34],
      stone,
      'stone-lantern-mullion',
    );
    mullion.rotation.y = -a;
  }

  // Hexagonal upturned stone canopy roof & carved lotus-bud finial (六角翘角石顶 + 宝珠)
  addCyl(root, 0.74, 0.78, 0.09, 6, [0, 2.14, 0], dark);
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(0.76, 0.4, 6),
    stone,
  );
  roof.name = 'stone-lantern-roof';
  roof.position.y = 2.38;
  roof.castShadow = true;
  roof.receiveShadow = true;
  root.add(roof);

  // Six subtle upturned corner ridge beads on the hexagonal canopy
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    addBox(
      root,
      [0.12, 0.09, 0.12],
      [Math.cos(a) * 0.72, 2.21, Math.sin(a) * 0.72],
      dark,
    );
  }

  const finialBase = addCyl(root, 0.11, 0.18, 0.1, 6, [0, 2.58, 0], dark);
  finialBase.name = 'stone-lantern-finial';
  const finialOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    stone,
  );
  finialOrb.position.y = 2.69;
  finialOrb.castShadow = true;
  root.add(finialOrb);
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
      buildDock(root, bridgeMats, houseMats, bgMats);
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
