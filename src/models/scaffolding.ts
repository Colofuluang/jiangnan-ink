import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import {
  CELL_SIZE,
  Facing,
  facingToRadians,
  getCell,
  getStructureFootprint,
  gridToWorld,
  JiangnanWorld,
  V2_GRID_SIZE,
} from '../world/grid';

export type ScaffoldQueryParam = 'static' | null;

export function parseScaffoldParam(raw: string | null): ScaffoldQueryParam {
  return raw === 'static' ? 'static' : null;
}

export const SCAFFOLD_SCALES = ['single', 'double', 'tower'] as const;
export type ScaffoldScale = (typeof SCAFFOLD_SCALES)[number];

export const SCAFFOLD_STAGES = ['stake', 'frame', 'unveil'] as const;
export type ScaffoldStage = (typeof SCAFFOLD_STAGES)[number];

export const SCAFFOLD_PART_NAMES = [
  'firPoles',
  'bambooBars',
  'timberBeams',
  'hempCloth',
  'ropeBindings',
] as const;
export type ScaffoldPartName = (typeof SCAFFOLD_PART_NAMES)[number];

export interface ScaffoldSiteDescriptor {
  readonly id: string;
  readonly col: number;
  readonly row: number;
  readonly scale: ScaffoldScale;
  readonly stage: ScaffoldStage;
  readonly facing?: Facing;
  /** Optional explicit world base Y; defaults to houseTerraceY or pagodaIslet.topY. */
  readonly baseY?: number;
  /** Optional center offset in world metres (e.g. matching teahouse 2-cell center). */
  readonly offsetX?: number;
  readonly offsetZ?: number;
  readonly seed?: number;
}

export interface ScaffoldBatchStats {
  readonly siteCount: number;
  readonly totalBatches: number;
  readonly activeBatches: number;
  readonly instanceCounts: Record<ScaffoldPartName, number>;
  readonly scaleCounts: Record<ScaffoldScale, number>;
  readonly stageCounts: Record<ScaffoldStage, number>;
  readonly disposed: boolean;
}

export interface ScaffoldBatchController {
  readonly rootGroup: THREE.Group;
  setSites: (world: JiangnanWorld, sites: readonly ScaffoldSiteDescriptor[]) => void;
  clear: () => void;
  getSites: () => readonly ScaffoldSiteDescriptor[];
  getStats: () => ScaffoldBatchStats;
  dispose: () => void;
}

const FIR_TONES = ['#886b4a', '#7c6042', '#927553', '#816546'] as const;
const BAMBOO_TONES = ['#b9a478', '#c3b086', '#ae9a6e', '#bfa97e'] as const;
const TIMBER_TONES = ['#654c37', '#71563f', '#5d4532'] as const;
const PLANK_TONES = ['#9d8260', '#927858', '#a68b68'] as const;
const HEMP_TONES = ['#dfd5c2', '#d7ccb6', '#e3dac8'] as const;
const ROPE_CORD_HEX = '#6d5c47';
const ROPE_KNOT_HEX = '#4a3d31';

const BATCH_CAPACITIES: Record<ScaffoldPartName, number> = {
  firPoles: 640,
  bambooBars: 1400,
  timberBeams: 720,
  hempCloth: 160,
  ropeBindings: 900,
};

function hashInt(n: number): number {
  let h = (n ^ 0x811c9dc5) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x01000193) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function pickTone(tones: readonly string[], seed: number, salt: number): string {
  const idx = hashInt(seed + salt * 2654435761) % tones.length;
  return tones[idx] ?? tones[0]!;
}

/**
 * Computes the world center & yaw for a scaffold site, aligning double-cell sites
 * with the canonical 2-cell teahouse footprint in grid.ts.
 */
function resolveSiteTransform(
  world: JiangnanWorld,
  site: ScaffoldSiteDescriptor,
): { x: number; y: number; z: number; yaw: number } {
  const cellCenter = gridToWorld(world, site.col, site.row);
  const facing = site.facing ?? 'S';
  const yaw = facingToRadians(facing);

  let cx = cellCenter.x + (site.offsetX ?? 0);
  let cz = cellCenter.z + (site.offsetZ ?? 0);
  if (site.scale === 'double') {
    const ns = facing === 'S' || facing === 'N';
    if (ns) {
      cx += CELL_SIZE * 0.5;
    } else {
      cz += CELL_SIZE * 0.5;
    }
  }

  let baseY = site.baseY;
  if (baseY === undefined) {
    const cell = getCell(world, site.col, site.row);
    if (cell?.terrain === 'islet') {
      baseY = STAGE_LAYOUT.pagodaIslet.topY;
    } else {
      baseY = STAGE_LAYOUT.houseTerraceY;
    }
  }

  return { x: cx, y: baseY, z: cz, yaw };
}

/**
 * 100% original Jiangnan traditional fir-wood & bamboo-strip scaffolding renderer.
 * Uses 5 fixed InstancedMesh batches (<= 5 draw calls total; 0 when empty), participates in
 * stepped cel lighting, dual-layer pen outlines, top-down heightmap grounding, and winter roof snow.
 */
export function createScaffoldBatchRenderer(): ScaffoldBatchController {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'jiangnan-scaffold-batches';

  const geometries: Record<ScaffoldPartName, THREE.BufferGeometry> = {
    firPoles: new THREE.CylinderGeometry(0.92, 1.0, 1.0, 7),
    bambooBars: new THREE.CylinderGeometry(1.0, 1.0, 1.0, 6),
    timberBeams: new THREE.BoxGeometry(1.0, 1.0, 1.0),
    hempCloth: new THREE.BoxGeometry(1.0, 1.0, 1.0),
    ropeBindings: new THREE.CylinderGeometry(1.0, 1.0, 1.0, 6),
  };

  // Base color #ffffff ensures instanceColor multiplies cleanly without darkening.
  // seasonalRole: 'roof' gently dusts upward-facing poles, bamboo rails, beams & hemp cloth in winter.
  const firMat = createMatteMaterial({ color: '#ffffff', roughness: 0.92, seasonalRole: 'roof' });
  const bambooMat = createMatteMaterial({ color: '#ffffff', roughness: 0.88, seasonalRole: 'roof' });
  const timberMat = createMatteMaterial({ color: '#ffffff', roughness: 0.9, seasonalRole: 'roof' });
  const hempMat = createMatteMaterial({ color: '#ffffff', roughness: 0.95, seasonalRole: 'roof' });
  const ropeMat = createMatteMaterial({ color: '#ffffff', roughness: 0.96 });

  const materials: Record<ScaffoldPartName, THREE.MeshStandardMaterial> = {
    firPoles: firMat,
    bambooBars: bambooMat,
    timberBeams: timberMat,
    hempCloth: hempMat,
    ropeBindings: ropeMat,
  };

  const batches = {} as Record<ScaffoldPartName, THREE.InstancedMesh>;
  for (const name of SCAFFOLD_PART_NAMES) {
    const mesh = new THREE.InstancedMesh(geometries[name], materials[name], BATCH_CAPACITIES[name]);
    mesh.name = `scaffold-batch-${name}`;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    batches[name] = mesh;
    rootGroup.add(mesh);
  }

  let currentSites: ScaffoldSiteDescriptor[] = [];
  let disposed = false;

  // Scratch math objects (zero hot-loop heap churn)
  const mSite = new THREE.Matrix4();
  const mLocal = new THREE.Matrix4();
  const mWorld = new THREE.Matrix4();
  const qSite = new THREE.Quaternion();
  const qLocal = new THREE.Quaternion();
  const eLocal = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vScale = new THREE.Vector3();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vDir = new THREE.Vector3();
  const vMid = new THREE.Vector3();
  const vUp = new THREE.Vector3(0, 1, 0);
  const cTmp = new THREE.Color();

  const counts: Record<ScaffoldPartName, number> = {
    firPoles: 0,
    bambooBars: 0,
    timberBeams: 0,
    hempCloth: 0,
    ropeBindings: 0,
  };

  const pushPart = (
    part: ScaffoldPartName,
    localMatrix: THREE.Matrix4,
    hex: string,
  ): void => {
    const idx = counts[part];
    if (idx >= BATCH_CAPACITIES[part]) {
      return;
    }
    mWorld.multiplyMatrices(mSite, localMatrix);
    const mesh = batches[part];
    mesh.setMatrixAt(idx, mWorld);
    cTmp.set(hex);
    mesh.setColorAt(idx, cTmp);
    counts[part] = idx + 1;
  };

  /** Places a cylinder segment connecting two local-space points A and B. */
  const pushSegment = (
    part: ScaffoldPartName,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius: number,
    hex: string,
  ): void => {
    vA.set(ax, ay, az);
    vB.set(bx, by, bz);
    vDir.subVectors(vB, vA);
    const len = vDir.length();
    if (len < 1e-4) {
      return;
    }
    vMid.addVectors(vA, vB).multiplyScalar(0.5);
    vDir.multiplyScalar(1 / len);
    if (vDir.y < -0.9999) {
      qLocal.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    } else {
      qLocal.setFromUnitVectors(vUp, vDir);
    }
    vScale.set(radius, len, radius);
    mLocal.compose(vMid, qLocal, vScale);
    pushPart(part, mLocal, hex);
  };

  /** Places an axis-aligned or rotated box in local site space. */
  const pushBox = (
    part: ScaffoldPartName,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    hex: string,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    vPos.set(x, y, z);
    eLocal.set(rx, ry, rz, 'YXZ');
    qLocal.setFromEuler(eLocal);
    vScale.set(sx, sy, sz);
    mLocal.compose(vPos, qLocal, vScale);
    pushPart(part, mLocal, hex);
  };

  /** Places a small hemp lashing knot collar at (x, y, z). */
  const pushKnot = (x: number, y: number, z: number, r = 0.095, h = 0.085): void => {
    vPos.set(x, y, z);
    qLocal.identity();
    vScale.set(r, h, r);
    mLocal.compose(vPos, qLocal, vScale);
    pushPart('ropeBindings', mLocal, ROPE_KNOT_HEX);
  };

  /** Places a neat ground stack of cedar logs / dismantled bamboo poles. */
  const emitLogStack = (
    cx: number,
    cz: number,
    len: number,
    rotY: number,
    seed: number,
    isBamboo = false,
  ): void => {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const half = len * 0.5;
    const part: ScaffoldPartName = isBamboo ? 'bambooBars' : 'firPoles';
    const r = isBamboo ? 0.052 : 0.082;
    const tones = isBamboo ? BAMBOO_TONES : FIR_TONES;
    // Two sleepers underneath
    for (const sOff of [-len * 0.3, len * 0.3]) {
      const sx = cx + cos * sOff;
      const sz = cz + sin * sOff;
      pushBox('timberBeams', sx, 0.045, sz, 0.12, 0.09, 0.62, TIMBER_TONES[0], 0, -rotY, 0);
    }
    // 3 bottom logs + 2 upper logs
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [-0.18, r + 0.08],
      [0, r + 0.08],
      [0.18, r + 0.08],
      [-0.09, r * 2.65 + 0.08],
      [0.09, r * 2.65 + 0.08],
    ];
    offsets.forEach(([lat, y], idx) => {
      const px = -sin * lat;
      const pz = cos * lat;
      pushSegment(
        part,
        cx - cos * half + px,
        y,
        cz - sin * half + pz,
        cx + cos * half + px,
        y,
        cz + sin * half + pz,
        r,
        pickTone(tones, seed, 40 + idx),
      );
    });
  };

  /** Places a traditional leaning bamboo ladder between two heights. */
  const emitBambooLadder = (
    bx: number,
    bz: number,
    tx: number,
    ty: number,
    tz: number,
    width: number,
    seed: number,
  ): void => {
    const dx = tx - bx;
    const dz = tz - bz;
    const horizLen = Math.hypot(dx, dz) || 1;
    // Perpendicular horizontal vector for twin rails
    const px = (-dz / horizLen) * (width * 0.5);
    const pz = (dx / horizLen) * (width * 0.5);
    const railHex = pickTone(BAMBOO_TONES, seed, 81);
    pushSegment('bambooBars', bx - px, 0.02, bz - pz, tx - px, ty, tz - pz, 0.038, railHex);
    pushSegment('bambooBars', bx + px, 0.02, bz + pz, tx + px, ty, tz + pz, 0.038, railHex);
    const rungs = Math.max(4, Math.floor(ty / 0.58));
    for (let i = 1; i <= rungs; i += 1) {
      const t = i / (rungs + 1);
      const rx = bx + dx * t;
      const ry = 0.02 + (ty - 0.02) * t;
      const rz = bz + dz * t;
      pushSegment('bambooBars', rx - px, ry, rz - pz, rx + px, ry, rz + pz, 0.026, railHex);
    }
  };

  /** Stage 1 (stake): Cedar boundary stakes, taut hemp cord, and stacked timber. */
  const emitRectStake = (halfW: number, halfD: number, seed: number): void => {
    const corners: ReadonlyArray<readonly [number, number]> = [
      [-halfW, -halfD],
      [halfW, -halfD],
      [halfW, halfD],
      [-halfW, halfD],
    ];
    // Add mid-edge stakes on wider double plots
    const stakes: Array<readonly [number, number]> = [...corners];
    if (halfW > 3.6) {
      stakes.push([0, -halfD], [0, halfD]);
    }
    stakes.forEach(([sx, sz], idx) => {
      pushSegment('firPoles', sx, -0.06, sz, sx, 0.88, sz, 0.068, pickTone(FIR_TONES, seed, idx));
      pushKnot(sx, 0.62, sz, 0.088, 0.065);
    });
    // Taut hemp boundary cord linking the 4 corners
    for (let i = 0; i < corners.length; i += 1) {
      const [ax, az] = corners[i]!;
      const [bx, bz] = corners[(i + 1) % corners.length]!;
      pushSegment('ropeBindings', ax, 0.62, az, bx, 0.62, bz, 0.02, ROPE_CORD_HEX);
    }
    // Stacked cedar timber logs & carpenter's low sawhorse inside the staked ground
    emitLogStack(-halfW * 0.28, -halfD * 0.16, Math.min(2.6, halfW * 0.95), 0.12, seed);
    if (halfW > 3.6) {
      emitLogStack(halfW * 0.32, halfD * 0.15, 2.5, -0.18, seed + 17, true);
    } else {
      // Small surveying plumb-stake & cross-bar marker
      pushSegment('bambooBars', halfW * 0.28, -0.04, halfD * 0.22, halfW * 0.28, 1.35, halfD * 0.22, 0.036, BAMBOO_TONES[0]);
      pushSegment('bambooBars', halfW * 0.28 - 0.35, 1.15, halfD * 0.22, halfW * 0.28 + 0.35, 1.15, halfD * 0.22, 0.028, BAMBOO_TONES[1]);
    }
  };

  /** Stage 1 (stake) for octagonal tower plot. */
  const emitTowerStake = (radius: number, seed: number): void => {
    const sides = 8;
    const pts: Array<readonly [number, number]> = [];
    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
      const sx = Math.cos(a) * radius;
      const sz = Math.sin(a) * radius;
      pts.push([sx, sz]);
      pushSegment('firPoles', sx, -0.08, sz, sx, 0.96, sz, 0.072, pickTone(FIR_TONES, seed, i));
      pushKnot(sx, 0.66, sz, 0.092, 0.07);
    }
    for (let i = 0; i < sides; i += 1) {
      const [ax, az] = pts[i]!;
      const [bx, bz] = pts[(i + 1) % sides]!;
      pushSegment('ropeBindings', ax, 0.66, az, bx, 0.66, bz, 0.022, ROPE_CORD_HEX);
    }
    // Central octagonal sighting pole + radial stone foundation timber stack
    pushSegment('firPoles', 0, -0.05, 0, 0, 2.2, 0, 0.08, FIR_TONES[0]);
    pushKnot(0, 1.85, 0, 0.105, 0.08);
    emitLogStack(-1.15, 0.65, 2.2, 0.35, seed + 9);
    emitLogStack(1.1, -0.7, 2.0, -0.42, seed + 23, true);
  };

  /** Stage 2 (frame): Sparse Jiangnan fir-and-bamboo scaffolding + hemp half-screen + Chinese timber frame. */
  const emitRectFrame = (
    halfW: number,
    halfD: number,
    height: number,
    tiers: number,
    baysX: number,
    seed: number,
  ): void => {
    const xs: number[] = [];
    for (let i = 0; i <= baysX; i += 1) {
      xs.push(-halfW + (i / baysX) * (halfW * 2));
    }
    const zs = [-halfD, halfD];

    // 1. Vertical fir poles along front & back perimeter (sparse architectural sketch spacing)
    let poleIdx = 0;
    for (const z of zs) {
      for (const x of xs) {
        const topOvershoot = 0.42 + (hashInt(seed + poleIdx * 13) % 3) * 0.09;
        pushSegment(
          'firPoles',
          x,
          -0.08,
          z,
          x,
          height + topOvershoot,
          z,
          0.074,
          pickTone(FIR_TONES, seed, poleIdx),
        );
        poleIdx += 1;
      }
    }
    // Mid side poles on deeper double plots
    if (halfD > 2.4) {
      for (const x of [-halfW, halfW]) {
        pushSegment('firPoles', x, -0.08, 0, x, height + 0.38, 0, 0.072, pickTone(FIR_TONES, seed, poleIdx));
        poleIdx += 1;
      }
    }

    // 2. Horizontal bamboo ledgers & hemp lashings per tier + sparse single-diagonal cross-braces
    for (let t = 1; t <= tiers; t += 1) {
      const y = (t / tiers) * height;
      const barHex = pickTone(BAMBOO_TONES, seed, 10 + t);
      // Front & back ledgers
      for (const z of zs) {
        pushSegment('bambooBars', -halfW - 0.16, y, z, halfW + 0.16, y, z, 0.044, barHex);
        for (const x of xs) {
          pushKnot(x, y, z, 0.092, 0.075);
        }
      }
      // Left & right end ledgers
      for (const x of [-halfW, halfW]) {
        pushSegment('bambooBars', x, y, -halfD - 0.14, x, y, halfD + 0.14, 0.044, barHex);
      }
      // Working catwalk planks on the upper-middle working level (front & right side)
      if (t === Math.max(1, tiers - 1)) {
        const plankHex = pickTone(PLANK_TONES, seed, 22 + t);
        pushBox('timberBeams', 0, y + 0.055, halfD - 0.24, halfW * 1.94, 0.07, 0.42, plankHex);
        pushBox('timberBeams', halfW - 0.24, y + 0.055, 0, 0.42, 0.07, halfD * 1.88, plankHex);
      }
    }

    // Sparse alternating diagonal bamboo cross-braces (keeps open airy sketch silhouette)
    const braceHex = pickTone(BAMBOO_TONES, seed, 31);
    for (let i = 0; i < baysX; i += 1) {
      const x0 = xs[i]!;
      const x1 = xs[i + 1]!;
      const y0 = 0.25;
      const y1 = height;
      if (i % 2 === 0) {
        pushSegment('bambooBars', x0, y0, halfD + 0.04, x1, y1, halfD + 0.04, 0.036, braceHex);
        pushSegment('bambooBars', x1, y0, -halfD - 0.04, x0, y1, -halfD - 0.04, 0.036, braceHex);
      } else {
        pushSegment('bambooBars', x1, y0, halfD + 0.04, x0, y1, halfD + 0.04, 0.036, braceHex);
        pushSegment('bambooBars', x0, y0, -halfD - 0.04, x1, y1, -halfD - 0.04, 0.036, braceHex);
      }
    }
    // Side single-diagonals
    pushSegment('bambooBars', -halfW - 0.04, 0.25, -halfD, -halfW - 0.04, height, halfD, 0.036, braceHex);
    pushSegment('bambooBars', halfW + 0.04, 0.25, halfD, halfW + 0.04, height, -halfD, 0.036, braceHex);

    // 3. Opaque thin unbleached hemp / xuan-paper half-screens (partial coverage so timber frame shows!)
    const hempA = pickTone(HEMP_TONES, seed, 51);
    const hempB = pickTone(HEMP_TONES, seed, 52);
    const screenH = height * 0.46;
    const screenY = height * 0.48;
    // Left-front bay drape
    const bayW = (halfW * 2) / baysX;
    pushBox('hempCloth', -halfW + bayW * 0.5, screenY, halfD + 0.06, bayW * 0.92, screenH, 0.055, hempA);
    // Back-right bay drape
    pushBox('hempCloth', halfW - bayW * 0.5, screenY + 0.15, -halfD - 0.06, bayW * 0.92, screenH, 0.055, hempB);
    // West end-wall half-screen
    pushBox('hempCloth', -halfW - 0.06, screenY * 0.96, 0, 0.055, screenH * 0.92, halfD * 1.68, hempA);

    // 4. Interior Chinese post-and-beam timber skeleton (穿斗/抬梁木构梁架雏形)
    const inW = halfW - 0.65;
    const inD = halfD - 0.58;
    const eaveY = height * 0.72;
    const ridgeY = height * 1.06;
    const timberDark = pickTone(TIMBER_TONES, seed, 60);
    const timberMid = pickTone(TIMBER_TONES, seed, 61);
    const colXs = baysX >= 3 ? [-inW, -inW * 0.34, inW * 0.34, inW] : [-inW, 0, inW];
    for (const cx of colXs) {
      // Twin interior columns + tie beam + king post + pitched rafters
      pushBox('timberBeams', cx, eaveY * 0.5, -inD, 0.19, eaveY, 0.19, timberDark);
      pushBox('timberBeams', cx, eaveY * 0.5, inD, 0.19, eaveY, 0.19, timberDark);
      pushBox('timberBeams', cx, eaveY, 0, 0.16, 0.18, inD * 2.15, timberMid);
      if (height > 5.2) {
        // 2F floor tie beam for teahouse scale
        pushBox('timberBeams', cx, eaveY * 0.52, 0, 0.15, 0.15, inD * 2.05, timberMid);
      }
      // King post (脊瓜柱)
      const postH = ridgeY - eaveY;
      pushBox('timberBeams', cx, eaveY + postH * 0.5, 0, 0.15, postH, 0.15, timberDark);
      // Sloped rafters (椽梁)
      pushSegment('timberBeams', cx, eaveY - 0.04, -inD - 0.28, cx, ridgeY, 0, 0.08, timberMid);
      pushSegment('timberBeams', cx, eaveY - 0.04, inD + 0.28, cx, ridgeY, 0, 0.08, timberMid);
    }
    // Longitudinal ridge purlin (正脊檩) & twin eave purlins (檐檩)
    pushBox('timberBeams', 0, ridgeY + 0.05, 0, inW * 2.16, 0.16, 0.16, timberDark);
    pushBox('timberBeams', 0, eaveY + 0.04, -inD, inW * 2.12, 0.14, 0.14, timberMid);
    pushBox('timberBeams', 0, eaveY + 0.04, inD, inW * 2.12, 0.14, 0.14, timberMid);

    // Leaning bamboo ladder on front-right bay
    emitBambooLadder(halfW - 0.55, halfD + 1.05, halfW - 0.55, height * 0.72, halfD + 0.08, 0.46, seed);
  };

  /** Stage 2 (frame) for tall octagonal pagoda tower. */
  const emitTowerFrame = (seed: number): void => {
    const sides = 8;
    const tiers = 5;
    const totalH = 13.4;
    const baseR = 3.55;
    const topR = 2.15;

    // 1. 8 gently tapering vertical fir corner poles
    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
      const bx = Math.cos(a) * baseR;
      const bz = Math.sin(a) * baseR;
      const tx = Math.cos(a) * topR;
      const tz = Math.sin(a) * topR;
      pushSegment('firPoles', bx, -0.1, bz, tx, totalH + 0.65, tz, 0.082, pickTone(FIR_TONES, seed, i));
    }

    // 2. 5 octagonal bamboo ring ledgers + sparse alternating diagonal braces + catwalk planks
    for (let t = 1; t <= tiers; t += 1) {
      const frac = t / tiers;
      const y = frac * totalH;
      const r = THREE.MathUtils.lerp(baseR, topR, frac);
      const prevFrac = (t - 1) / tiers;
      const prevY = prevFrac * totalH + (t === 1 ? 0.3 : 0);
      const prevR = THREE.MathUtils.lerp(baseR, topR, prevFrac);
      const barHex = pickTone(BAMBOO_TONES, seed, 20 + t);

      for (let i = 0; i < sides; i += 1) {
        const a0 = (i / sides) * Math.PI * 2 + Math.PI / 8;
        const a1 = ((i + 1) / sides) * Math.PI * 2 + Math.PI / 8;
        const x0 = Math.cos(a0) * r;
        const z0 = Math.sin(a0) * r;
        const x1 = Math.cos(a1) * r;
        const z1 = Math.sin(a1) * r;
        pushSegment('bambooBars', x0, y, z0, x1, y, z1, 0.046, barHex);
        pushKnot(x0, y, z0, 0.098, 0.08);

        // Sparse alternating diagonal brace on every other face
        if ((i + t) % 2 === 0) {
          const px0 = Math.cos(a0) * prevR;
          const pz0 = Math.sin(a0) * prevR;
          pushSegment('bambooBars', px0, prevY, pz0, x1, y, z1, 0.036, barHex);
        }

        // Partial hemp half-screens on tiers 2 & 4 (only 3 of 8 faces so tower core reads clearly)
        if ((t === 2 || t === 4) && (i === 1 || i === 4 || i === 6)) {
          const midA = (a0 + a1) * 0.5;
          const midR = (r + prevR) * 0.5 + 0.06;
          const faceW = 2 * midR * Math.sin(Math.PI / sides) * 0.88;
          const segH = (y - prevY) * 0.78;
          pushBox(
            'hempCloth',
            Math.cos(midA) * midR,
            (y + prevY) * 0.5,
            Math.sin(midA) * midR,
            faceW,
            segH,
            0.055,
            pickTone(HEMP_TONES, seed, t * 7 + i),
            0,
            -midA + Math.PI * 0.5,
            0,
          );
        }
      }

      // Octagonal interior timber core ring & radial upturned eave beams at tiers 1..4
      if (t <= 4) {
        const coreR = r * 0.62;
        const eaveR = r * 0.92;
        const timberHex = pickTone(TIMBER_TONES, seed, 60 + t);
        for (let i = 0; i < sides; i += 1) {
          const a0 = (i / sides) * Math.PI * 2 + Math.PI / 8;
          const a1 = ((i + 1) / sides) * Math.PI * 2 + Math.PI / 8;
          pushSegment(
            'timberBeams',
            Math.cos(a0) * coreR,
            y - 0.15,
            Math.sin(a0) * coreR,
            Math.cos(a1) * coreR,
            y - 0.15,
            Math.sin(a1) * coreR,
            0.095,
            timberHex,
          );
          if (i % 2 === 0) {
            pushSegment(
              'timberBeams',
              Math.cos(a0) * coreR,
              y - 0.12,
              Math.sin(a0) * coreR,
              Math.cos(a0) * eaveR,
              y + 0.18,
              Math.sin(a0) * eaveR,
              0.075,
              timberHex,
            );
          }
        }
      }
    }

    // 4 inner core timber corner columns + central spire mast (塔心木柱)
    const coreBaseR = baseR * 0.58;
    const coreTopR = topR * 0.52;
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      pushSegment(
        'timberBeams',
        Math.cos(a) * coreBaseR,
        0,
        Math.sin(a) * coreBaseR,
        Math.cos(a) * coreTopR,
        totalH * 0.92,
        Math.sin(a) * coreTopR,
        0.11,
        TIMBER_TONES[0],
      );
    }
    pushSegment('firPoles', 0, 0, 0, 0, totalH + 2.2, 0, 0.085, TIMBER_TONES[0]);
    emitBambooLadder(0, baseR + 1.15, 0, totalH * 0.42, baseR + 0.08, 0.5, seed);
  };

  /** Stage 3 (unveil): Partial remaining corner scaffold being dismantled + stacked poles at base. */
  const emitRectUnveil = (halfW: number, halfD: number, height: number, seed: number): void => {
    // Only the east corner bay remains standing during unveiling so the completed building shines
    const xOuter = halfW + 0.22;
    const xInner = halfW - 1.75;
    const zFront = halfD + 0.22;
    const zBack = -halfD - 0.22;
    const hStand = height * 0.86;
    const firHex = pickTone(FIR_TONES, seed, 1);
    const barHex = pickTone(BAMBOO_TONES, seed, 2);

    // 3 remaining vertical fir poles on east flank + front-east corner
    pushSegment('firPoles', xOuter, -0.06, zFront, xOuter, hStand + 0.35, zFront, 0.07, firHex);
    pushSegment('firPoles', xOuter, -0.06, zBack, xOuter, hStand + 0.3, zBack, 0.07, firHex);
    pushSegment('firPoles', xInner, -0.06, zFront, xInner, hStand * 0.72, zFront, 0.068, firHex);

    // 2 remaining bamboo ledgers & single diagonal
    const yMid = hStand * 0.46;
    const yTop = hStand * 0.88;
    pushSegment('bambooBars', xOuter, yMid, zBack - 0.1, xOuter, yMid, zFront + 0.12, 0.042, barHex);
    pushSegment('bambooBars', xOuter, yTop, zBack - 0.1, xOuter, yTop, zFront + 0.12, 0.042, barHex);
    pushSegment('bambooBars', xInner - 0.1, yMid, zFront, xOuter + 0.12, yMid, zFront, 0.042, barHex);
    pushSegment('bambooBars', xOuter + 0.04, 0.25, zFront, xOuter + 0.04, yTop, zBack, 0.034, barHex);
    pushKnot(xOuter, yMid, zFront, 0.09, 0.07);
    pushKnot(xOuter, yTop, zFront, 0.09, 0.07);
    pushKnot(xOuter, yMid, zBack, 0.09, 0.07);

    // Half-lowered hemp cloth drape folded down on the remaining east bay
    pushBox('hempCloth', xOuter + 0.06, yMid * 0.78, 0.25, 0.055, yMid * 0.62, halfD * 1.1, pickTone(HEMP_TONES, seed, 9));

    // Leaning bamboo ladder + neat ground pile of dismantled bamboo poles beside front-west corner
    emitBambooLadder(xOuter + 0.95, zFront - 0.65, xOuter + 0.08, yTop * 0.9, zFront - 0.65, 0.44, seed + 5);
    emitLogStack(-halfW + 0.9, zFront + 0.55, 2.3, 0.06, seed + 12, true);
  };

  /** Stage 3 (unveil) for octagonal pagoda tower: lower 2-tier corner bay + dismantled bamboo pile. */
  const emitTowerUnveil = (seed: number): void => {
    const rBase = 3.75;
    const rTop = 3.15;
    const hStand = 7.4;
    const firHex = pickTone(FIR_TONES, seed, 3);
    const barHex = pickTone(BAMBOO_TONES, seed, 4);
    // Keep only 3 poles along the SE arc so the pagoda's flying eaves are mostly unveiled
    const angles = [-0.28, 0.45, 1.18];
    angles.forEach((a, idx) => {
      pushSegment(
        'firPoles',
        Math.cos(a) * rBase,
        -0.08,
        Math.sin(a) * rBase,
        Math.cos(a) * rTop,
        hStand + 0.4,
        Math.sin(a) * rTop,
        0.078,
        pickTone(FIR_TONES, seed, idx + 3),
      );
    });
    for (const frac of [0.34, 0.68, 0.96]) {
      const y = hStand * frac;
      const r = THREE.MathUtils.lerp(rBase, rTop, frac);
      for (let i = 0; i < angles.length - 1; i += 1) {
        const a0 = angles[i]!;
        const a1 = angles[i + 1]!;
        pushSegment('bambooBars', Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r, 0.044, barHex);
        pushKnot(Math.cos(a0) * r, y, Math.sin(a0) * r, 0.095, 0.08);
      }
    }
    // Single diagonal & lowered hemp drape on the lower SE bay
    pushSegment(
      'bambooBars',
      Math.cos(angles[0]!) * rBase,
      0.35,
      Math.sin(angles[0]!) * rBase,
      Math.cos(angles[1]!) * rTop,
      hStand * 0.68,
      Math.sin(angles[1]!) * rTop,
      0.036,
      barHex,
    );
    const midA = (angles[1]! + angles[2]!) * 0.5;
    pushBox(
      'hempCloth',
      Math.cos(midA) * (rBase - 0.12),
      hStand * 0.34,
      Math.sin(midA) * (rBase - 0.12),
      2.3,
      2.1,
      0.055,
      pickTone(HEMP_TONES, seed, 19),
      0,
      -midA + Math.PI * 0.5,
      0,
    );
    // Dismantled bamboo pole stack at the SW base
    emitLogStack(-2.5, 2.75, 2.5, 0.52, seed + 30, true);
    // Single spare fir pole resting flat beside stack
    pushSegment('firPoles', -3.6, 0.12, 1.9, -1.6, 0.12, 3.1, 0.072, firHex);
  };

  const commitBuffers = (): void => {
    for (const name of SCAFFOLD_PART_NAMES) {
      const mesh = batches[name];
      const count = counts[name];
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  };

  const rebuild = (world: JiangnanWorld, sites: readonly ScaffoldSiteDescriptor[]): void => {
    if (disposed) {
      return;
    }
    for (const name of SCAFFOLD_PART_NAMES) {
      counts[name] = 0;
    }
    currentSites = sites.map((s) => ({ ...s }));

    for (let i = 0; i < currentSites.length; i += 1) {
      const site = currentSites[i]!;
      const seed = site.seed ?? 3601 + i * 131;
      const { x, y, z, yaw } = resolveSiteTransform(world, site);
      vPos.set(x, y, z);
      qSite.setFromAxisAngle(vUp, yaw);
      vScale.set(1, 1, 1);
      mSite.compose(vPos, qSite, vScale);

      if (site.scale === 'single') {
        if (site.stage === 'stake') {
          emitRectStake(2.55, 2.25, seed);
        } else if (site.stage === 'frame') {
          emitRectFrame(2.65, 2.35, 4.7, 2, 2, seed);
        } else {
          emitRectUnveil(2.72, 2.42, 4.7, seed);
        }
      } else if (site.scale === 'double') {
        if (site.stage === 'stake') {
          emitRectStake(4.75, 2.45, seed);
        } else if (site.stage === 'frame') {
          emitRectFrame(4.95, 2.55, 6.2, 3, 4, seed);
        } else {
          emitRectUnveil(5.0, 2.6, 6.2, seed);
        }
      } else {
        if (site.stage === 'stake') {
          emitTowerStake(3.45, seed);
        } else if (site.stage === 'frame') {
          emitTowerFrame(seed);
        } else {
          emitTowerUnveil(seed);
        }
      }
    }

    commitBuffers();
  };

  return {
    rootGroup,
    setSites: (world, sites) => {
      rebuild(world, sites);
    },
    clear: () => {
      if (disposed) {
        return;
      }
      currentSites = [];
      for (const name of SCAFFOLD_PART_NAMES) {
        counts[name] = 0;
      }
      commitBuffers();
    },
    getSites: () => currentSites,
    getStats: () => {
      const scaleCounts: Record<ScaffoldScale, number> = { single: 0, double: 0, tower: 0 };
      const stageCounts: Record<ScaffoldStage, number> = { stake: 0, frame: 0, unveil: 0 };
      for (const s of currentSites) {
        scaleCounts[s.scale] += 1;
        stageCounts[s.stage] += 1;
      }
      let activeBatches = 0;
      for (const name of SCAFFOLD_PART_NAMES) {
        if (batches[name].count > 0) {
          activeBatches += 1;
        }
      }
      return {
        siteCount: currentSites.length,
        totalBatches: SCAFFOLD_PART_NAMES.length,
        activeBatches,
        instanceCounts: { ...counts },
        scaleCounts,
        stageCounts,
        disposed,
      };
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const name of SCAFFOLD_PART_NAMES) {
        const mesh = batches[name];
        rootGroup.remove(mesh);
        mesh.dispose();
        geometries[name].dispose();
        materials[name].dispose();
      }
      rootGroup.removeFromParent();
      currentSites = [];
      for (const name of SCAFFOLD_PART_NAMES) {
        counts[name] = 0;
      }
    },
  };
}

/**
 * Curated 3 scales × 3 stages static gallery for ?town=showcase&scaffold=static:
 * places stake & frame on open showcase lawn cells and pairs unveil with existing
 * completed single cottage, 2-cell teahouse, and 7-story octagonal pagoda.
 */
export function buildShowcaseStaticScaffolds(world: JiangnanWorld): ScaffoldSiteDescriptor[] {
  const off = Math.floor((world.cols - V2_GRID_SIZE) / 2);
  return [
    // Single-cell scale: stake -> frame -> unveil (around real cottage at v2 11,12)
    { id: 'showcase-single-stake', col: 11 + off, row: 13 + off, scale: 'single', stage: 'stake', facing: 'S', seed: 3611 },
    { id: 'showcase-single-frame', col: 13 + off, row: 13 + off, scale: 'single', stage: 'frame', facing: 'S', seed: 3612 },
    { id: 'showcase-single-unveil', col: 11 + off, row: 12 + off, scale: 'single', stage: 'unveil', facing: 'S', seed: 3613 },
    // Double-cell teahouse scale: stake -> frame -> unveil (around real teahouse at v2 12,17)
    { id: 'showcase-double-stake', col: 15 + off, row: 13 + off, scale: 'double', stage: 'stake', facing: 'S', seed: 3621 },
    { id: 'showcase-double-frame', col: 15 + off, row: 15 + off, scale: 'double', stage: 'frame', facing: 'S', seed: 3622 },
    { id: 'showcase-double-unveil', col: 12 + off, row: 17 + off, scale: 'double', stage: 'unveil', facing: 'S', seed: 3623 },
    // Tall octagonal pagoda scale: stake -> frame -> unveil (around real pagoda at v2 25,10)
    { id: 'showcase-tower-stake', col: 18 + off, row: 16 + off, scale: 'tower', stage: 'stake', facing: 'S', seed: 3631 },
    { id: 'showcase-tower-frame', col: 17 + off, row: 13 + off, scale: 'tower', stage: 'frame', facing: 'S', seed: 3632 },
    { id: 'showcase-tower-unveil', col: 25 + off, row: 10 + off, scale: 'tower', stage: 'unveil', facing: 'S', seed: 3633 },
  ];
}

/**
 * Contextual static scaffolds for ?scaffold=static on the default or generated town:
 * picks open stoneBank cells for stake/frame and wraps existing house/teahouse/pagoda with unveil,
 * ensuring zero overlap with occupied footprints.
 */
export function buildTownStaticScaffolds(world: JiangnanWorld): ScaffoldSiteDescriptor[] {
  const sites: ScaffoldSiteDescriptor[] = [];
  const occupied = new Set<string>();
  const keyOf = (c: number, r: number): string => `${c},${r}`;

  let existingHouse: { col: number; row: number; facing: Facing } | null = null;
  let existingTeahouse: { col: number; row: number; facing: Facing } | null = null;
  let existingPagoda: { col: number; row: number; facing: Facing } | null = null;

  for (const cell of world.cells) {
    if (cell.structure.type === 'none') {
      continue;
    }
    for (const fp of getStructureFootprint(cell.col, cell.row, cell.structure)) {
      occupied.add(keyOf(fp.col, fp.row));
    }
    if (!existingPagoda && cell.structure.type === 'pagoda') {
      existingPagoda = { col: cell.col, row: cell.row, facing: cell.structure.facing ?? 'S' };
    } else if (!existingTeahouse && cell.structure.type === 'teahouse') {
      existingTeahouse = { col: cell.col, row: cell.row, facing: cell.structure.facing ?? 'S' };
    } else if (
      !existingHouse &&
      cell.structure.type === 'house' &&
      cell.col >= 14 &&
      cell.col <= 24 &&
      cell.row >= 14 &&
      cell.row <= 24
    ) {
      existingHouse = { col: cell.col, row: cell.row, facing: cell.structure.facing ?? 'S' };
    }
  }

  const centerCol = Math.floor(world.cols / 2);
  const centerRow = Math.floor(world.rows / 2);
  const openBanks = world.cells
    .filter((c) => c.terrain === 'stoneBank' && !occupied.has(keyOf(c.col, c.row)))
    .sort((a, b) => {
      const da = Math.hypot(a.col - centerCol, a.row - centerRow);
      const db = Math.hypot(b.col - centerCol, b.row - centerRow);
      return da - db;
    });

  const reserved = new Set<string>();
  const isFree = (c: number, r: number): boolean => {
    const cell = getCell(world, c, r);
    return (
      cell !== null &&
      cell.terrain === 'stoneBank' &&
      !occupied.has(keyOf(c, r)) &&
      !reserved.has(keyOf(c, r))
    );
  };

  // Pick a 2-cell open spot for double/frame
  for (const cell of openBanks) {
    if (isFree(cell.col, cell.row) && isFree(cell.col + 1, cell.row)) {
      reserved.add(keyOf(cell.col, cell.row));
      reserved.add(keyOf(cell.col + 1, cell.row));
      sites.push({
        id: 'town-double-frame',
        col: cell.col,
        row: cell.row,
        scale: 'double',
        stage: 'frame',
        facing: 'S',
        seed: 3701,
      });
      break;
    }
  }

  // Pick 2 open single cells for single/frame and single/stake (separated by >= 2 cells)
  let firstSingle: { col: number; row: number } | null = null;
  for (const cell of openBanks) {
    if (!isFree(cell.col, cell.row)) {
      continue;
    }
    if (!firstSingle) {
      firstSingle = { col: cell.col, row: cell.row };
      reserved.add(keyOf(cell.col, cell.row));
      sites.push({
        id: 'town-single-frame',
        col: cell.col,
        row: cell.row,
        scale: 'single',
        stage: 'frame',
        facing: 'S',
        seed: 3702,
      });
    } else if (Math.hypot(cell.col - firstSingle.col, cell.row - firstSingle.row) >= 2.2) {
      reserved.add(keyOf(cell.col, cell.row));
      sites.push({
        id: 'town-single-stake',
        col: cell.col,
        row: cell.row,
        scale: 'single',
        stage: 'stake',
        facing: 'S',
        seed: 3703,
      });
      break;
    }
  }

  if (existingHouse) {
    sites.push({
      id: 'town-single-unveil',
      col: existingHouse.col,
      row: existingHouse.row,
      scale: 'single',
      stage: 'unveil',
      facing: existingHouse.facing,
      seed: 3704,
    });
  }
  if (existingTeahouse) {
    sites.push({
      id: 'town-double-unveil',
      col: existingTeahouse.col,
      row: existingTeahouse.row,
      scale: 'double',
      stage: 'unveil',
      facing: existingTeahouse.facing,
      seed: 3705,
    });
  }
  if (existingPagoda) {
    sites.push({
      id: 'town-tower-unveil',
      col: existingPagoda.col,
      row: existingPagoda.row,
      scale: 'tower',
      stage: 'unveil',
      facing: existingPagoda.facing,
      seed: 3706,
    });
  }

  return sites;
}
