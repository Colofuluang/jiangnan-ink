import * as THREE from 'three';
import { createMatteMaterial } from '../scene/inkHelper';
import { STAGE_LAYOUT } from '../scene/layout';
import { INK_PALETTE, TimeOfDay } from '../style/palette';
import { createSoftGlowTexture } from '../style/step3Textures';
import {
  getCell,
  gridToWorld,
  JiangnanWorld,
  V2_GRID_SIZE,
} from '../world/grid';
import {
  getArchBridgeDeckY,
  ResolvedJiangnanTown,
} from '../world/resolver';

export { getArchBridgeDeckY };

export type PeopleQueryParam = 'static' | null;

export function parsePeopleParam(raw: string | null): PeopleQueryParam {
  return raw === 'static' ? 'static' : null;
}

export function parsePeopleCountParam(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) {
    return null;
  }
  return Math.min(MAX_RESIDENT_COUNT, n);
}

export const RESIDENT_ROLES = [
  'umbrellaWalker',
  'peddler',
  'washerwoman',
  'fisherman',
  'teaGuest',
  'operaActor',
  'boatman',
] as const;

export type ResidentRole = (typeof RESIDENT_ROLES)[number];

/** Four autonomous Jiangnan artisan divisions (Step 36; boatman shared with classic residents). */
export const ARTISAN_PERSON_ROLES = [
  'carpenter',
  'stonemason',
  'gardener',
  'boatman',
] as const;

export type ArtisanPersonRole = (typeof ARTISAN_PERSON_ROLES)[number];
export type PersonRole = ResidentRole | ArtisanPersonRole;
export type ArtisanAction = 'idle' | 'survey' | 'build';

export const MAX_RESIDENT_COUNT = 120;

/** Canonical Q-version Jiangnan resident proportions (~1.6m tall, ~1:3 head-to-body ratio). */
export const RESIDENT_METRICS = {
  nominalHeight: 1.6,
  headDiameter: 0.49,
  hipY: 0.4,
  shoulderY: 0.96,
  shoulderHalfX: 0.205,
  hipHalfX: 0.088,
  headPivotY: 1.06,
  headCenterOffsetY: 0.23,
} as const;

export type GarmentBodyKind = 'robe' | 'ruqun' | 'tunic';
export type HeadgearKind = 'bun' | 'bambooHat' | 'operaCrown';

export interface ResidentPropFlags {
  umbrella?: boolean;
  carryingPole?: boolean;
  washTub?: boolean;
  fishingRod?: boolean;
  foldingFan?: boolean;
  teacup?: boolean;
  waterSleeves?: boolean;
  boatOar?: boolean;
  lantern?: boolean;
  carpenterSquare?: boolean;
  carpenterInkPot?: boolean;
  masonHammer?: boolean;
  masonChisel?: boolean;
  gardenHoe?: boolean;
  gardenBasket?: boolean;
}

export interface ResidentRoleMeta {
  readonly role: PersonRole;
  readonly label: string;
  readonly isBoatRole: boolean;
  readonly bodyKind: GarmentBodyKind;
  readonly headgear: HeadgearKind;
  readonly defaultProps: Readonly<ResidentPropFlags>;
  readonly garmentColors: readonly string[];
  readonly accentColors: readonly string[];
  readonly trouserColors: readonly string[];
  readonly umbrellaColors?: readonly string[];
}

/**
 * Authentic Ming-Qing Jiangnan palette: low-saturation xuan-paper hues with restrained
 * traditional mineral pigments (azurite, malachite, ochre, cinnabar) as small accents.
 */
export const RESIDENT_ROLE_META: Record<ResidentRole, ResidentRoleMeta> = {
  umbrellaWalker: {
    role: 'umbrellaWalker',
    label: '撑油纸伞行人',
    isBoatRole: false,
    bodyKind: 'robe',
    headgear: 'bun',
    defaultProps: { umbrella: true },
    garmentColors: ['#dfd8ca', '#cfd9d5', '#d5d9df', '#e3d9ce'],
    accentColors: [
      INK_PALETTE.mineralAzurite,
      INK_PALETTE.mineralMalachite,
      INK_PALETTE.mineralCinnabar,
    ],
    trouserColors: ['#5b5d60', '#545b5f', '#605a54'],
    umbrellaColors: ['#e8d8c2', '#c8806d', '#86a295', '#d8c3a3'],
  },
  peddler: {
    role: 'peddler',
    label: '挑担货郎',
    isBoatRole: false,
    bodyKind: 'tunic',
    headgear: 'bun',
    defaultProps: { carryingPole: true },
    garmentColors: ['#cfc2ae', '#c8beae', '#d4c9b6'],
    accentColors: [INK_PALETTE.mineralOchre, INK_PALETTE.mineralAzurite],
    trouserColors: ['#55524d', '#4d5459', '#5d554b'],
  },
  washerwoman: {
    role: 'washerwoman',
    label: '浣衣女',
    isBoatRole: false,
    bodyKind: 'ruqun',
    headgear: 'bun',
    defaultProps: { washTub: true },
    garmentColors: ['#b7c8c6', '#c5ced6', '#cbd3c7', '#d8cfc6'],
    accentColors: [INK_PALETTE.mineralMalachite, INK_PALETTE.mineralAzurite],
    trouserColors: ['#5d6366', '#565c61'],
  },
  fisherman: {
    role: 'fisherman',
    label: '垂钓翁',
    isBoatRole: false,
    bodyKind: 'tunic',
    headgear: 'bambooHat',
    defaultProps: { fishingRod: true },
    garmentColors: ['#bcb4a3', '#b3afa3', '#c4baa8'],
    accentColors: [INK_PALETTE.mineralOchre, INK_PALETTE.mineralMalachite],
    trouserColors: ['#53504a', '#4f5555'],
  },
  teaGuest: {
    role: 'teaGuest',
    label: '茶客',
    isBoatRole: false,
    bodyKind: 'robe',
    headgear: 'bun',
    defaultProps: { foldingFan: true, teacup: true },
    garmentColors: ['#dcd5c7', '#cdd6d2', '#d7d2c9', '#c8d1d8'],
    accentColors: [INK_PALETTE.mineralAzurite, INK_PALETTE.mineralOchre],
    trouserColors: ['#58595c', '#53575b'],
  },
  operaActor: {
    role: 'operaActor',
    label: '伶人',
    isBoatRole: false,
    bodyKind: 'robe',
    headgear: 'operaCrown',
    defaultProps: { waterSleeves: true },
    garmentColors: ['#e7dfd2', '#dfcfd0', '#d5dde2'],
    accentColors: [INK_PALETTE.mineralCinnabar, INK_PALETTE.mineralAzurite],
    trouserColors: ['#5e4d4b', '#4d5860'],
  },
  boatman: {
    role: 'boatman',
    label: '船夫',
    isBoatRole: true,
    bodyKind: 'tunic',
    headgear: 'bambooHat',
    defaultProps: { boatOar: true },
    garmentColors: ['#aeb9be', '#b8c0bc', '#c2bcb0'],
    accentColors: [INK_PALETTE.mineralAzurite, INK_PALETTE.mineralOchre],
    trouserColors: ['#4a5258', '#52504c'],
  },
};

export const ARTISAN_ROLE_META: Record<ArtisanPersonRole, ResidentRoleMeta> = {
  carpenter: {
    role: 'carpenter',
    label: '木匠',
    isBoatRole: false,
    bodyKind: 'tunic',
    headgear: 'bun',
    defaultProps: { carpenterSquare: true, carpenterInkPot: true },
    garmentColors: ['#c8b396', '#bfa98c', '#cdb99e'],
    accentColors: [INK_PALETTE.mineralOchre, '#7d593c'],
    trouserColors: ['#574c41', '#4f4840'],
  },
  stonemason: {
    role: 'stonemason',
    label: '石匠',
    isBoatRole: false,
    bodyKind: 'tunic',
    headgear: 'bun',
    defaultProps: { masonHammer: true, masonChisel: true },
    garmentColors: ['#9faab3', '#94a0aa', '#a9b3ba'],
    accentColors: [INK_PALETTE.mineralAzurite, '#566977'],
    trouserColors: ['#464f57', '#4e555c'],
  },
  gardener: {
    role: 'gardener',
    label: '园丁',
    isBoatRole: false,
    bodyKind: 'tunic',
    headgear: 'bambooHat',
    defaultProps: { gardenHoe: true, gardenBasket: true },
    garmentColors: ['#aab9a5', '#9fb09b', '#b5c2ae'],
    accentColors: [INK_PALETTE.mineralMalachite, INK_PALETTE.mineralOchre],
    trouserColors: ['#4d554a', '#53564c'],
  },
  boatman: RESIDENT_ROLE_META.boatman,
};

export const PERSON_ROLE_META: Record<PersonRole, ResidentRoleMeta> = {
  ...RESIDENT_ROLE_META,
  carpenter: ARTISAN_ROLE_META.carpenter,
  stonemason: ARTISAN_ROLE_META.stonemason,
  gardener: ARTISAN_ROLE_META.gardener,
};

export const RESIDENT_PART_NAMES = [
  'contactShadow',
  'head',
  'hairBun',
  'bambooHat',
  'operaCrown',
  'robeBody',
  'ruqunBody',
  'tunicBody',
  'collarAccent',
  'arm',
  'leg',
  'umbrella',
  'carryingPole',
  'washTub',
  'fishingRod',
  'foldingFan',
  'teacup',
  'waterSleeves',
  'boatOar',
  'handLantern',
  'carpenterSquare',
  'carpenterInkPot',
  'masonHammer',
  'masonChisel',
  'gardenHoe',
  'gardenBasket',
] as const;

export type ResidentPartName = (typeof RESIDENT_PART_NAMES)[number];

export interface ResidentPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  bobY?: number;
  torsoPitch?: number;
  headYaw?: number;
  leftArmSwing?: number;
  rightArmSwing?: number;
  leftArmOut?: number;
  rightArmOut?: number;
  leftLegSwing?: number;
  rightLegSwing?: number;
  scale?: number;
  visible?: boolean;
  props?: ResidentPropFlags;
  /** Step 36: High-level artisan action ('survey' 驻足相地 | 'build' 挥臂营造 | 'idle'). */
  artisanAction?: ArtisanAction;
  /** Continuous [0, 1) cycle phase for artisanAction (static snapshot or Step 37 live loop). */
  actionPhase?: number;
}

export interface ResidentDescriptor {
  id: string;
  role: PersonRole;
  seed: number;
  pose: ResidentPose;
  /** Optional metadata tagging a boatman synced to a live watercraft. */
  boatSlot?: number;
}

export interface PeopleBatchStats {
  residentCount: number;
  maxCount: number;
  totalBatches: number;
  activeBatches: number;
  roleCounts: Record<PersonRole, number>;
  partNames: readonly ResidentPartName[];
}

export interface PeopleBatchController {
  rootGroup: THREE.Group;
  /** Single InstancedMesh batch for warm night/dusk hand-lantern halos (0 draw calls in day/tranquil). */
  lanternHaloMesh: THREE.InstancedMesh;
  readonly maxCount: number;
  setResidents: (residents: readonly ResidentDescriptor[]) => void;
  updatePose: (index: number, posePatch: Partial<ResidentPose>) => void;
  /** Updates a resident pose in-place without immediate GPU buffer upload; pair with flush(). */
  updatePoseDeferred: (index: number, posePatch: Partial<ResidentPose>) => void;
  /** Rebuilds all instanced buffers once per frame and billboards lantern halos to cameraQuaternion. */
  flush: (cameraQuaternion?: THREE.Quaternion) => void;
  getResidents: () => readonly ResidentDescriptor[];
  setTimeOfDay: (timeOfDay: TimeOfDay) => void;
  getLanternHaloCount: () => number;
  getStats: () => PeopleBatchStats;
  dispose: () => void;
}

const SKIN_TONES = ['#f0e1cf', '#ead8c4', '#f3e5d4', '#e6d3be'] as const;

function hashInt(n: number): number {
  let h = (n ^ 0x811c9dc5) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x01000193) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function pickBySeed<T>(items: readonly T[], seed: number, salt: number): T {
  const idx = hashInt(seed + salt * 2654435761) % items.length;
  return items[idx] ?? items[0]!;
}

interface ColoredGeoPart {
  geo: THREE.BufferGeometry;
  color: THREE.ColorRepresentation;
}

/**
 * Merges multiple procedural BufferGeometries into a single non-indexed BufferGeometry
 * with baked per-vertex linear RGB colors, then disposes the temporary source geometries.
 */
function mergeColoredGeometries(parts: readonly ColoredGeoPart[]): THREE.BufferGeometry {
  const nonIndexed: Array<{ geo: THREE.BufferGeometry; color: THREE.Color }> = [];
  let totalVerts = 0;

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    nonIndexed.push({ geo: g, color: new THREE.Color(part.color) });
    part.geo.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const item of nonIndexed) {
    const pos = item.geo.getAttribute('position');
    const norm = item.geo.getAttribute('normal');
    const count = pos.count;
    for (let i = 0; i < count; i += 1) {
      const idx = (offset + i) * 3;
      positions[idx] = pos.getX(i);
      positions[idx + 1] = pos.getY(i);
      positions[idx + 2] = pos.getZ(i);
      normals[idx] = norm.getX(i);
      normals[idx + 1] = norm.getY(i);
      normals[idx + 2] = norm.getZ(i);
      colors[idx] = item.color.r;
      colors[idx + 1] = item.color.g;
      colors[idx + 2] = item.color.b;
    }
    offset += count;
    item.geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

function createHeadGeometry(): THREE.BufferGeometry {
  const headSphere = new THREE.SphereGeometry(0.242, 16, 12);
  headSphere.scale(1.0, 1.03, 0.95);
  headSphere.translate(0, RESIDENT_METRICS.headCenterOffsetY, 0);

  const neck = new THREE.CylinderGeometry(0.072, 0.085, 0.1, 10);
  neck.translate(0, 0.03, 0);

  const leftEar = new THREE.SphereGeometry(0.044, 8, 6);
  leftEar.scale(0.6, 1.0, 0.85);
  leftEar.translate(-0.228, RESIDENT_METRICS.headCenterOffsetY - 0.01, -0.01);

  const rightEar = new THREE.SphereGeometry(0.044, 8, 6);
  rightEar.scale(0.6, 1.0, 0.85);
  rightEar.translate(0.228, RESIDENT_METRICS.headCenterOffsetY - 0.01, -0.01);

  // Subtle dark-ink eyes on +Z front face so orientation reads clearly at Q-scale
  const leftEye = new THREE.SphereGeometry(0.022, 8, 6);
  leftEye.scale(0.95, 1.15, 0.55);
  leftEye.translate(-0.078, RESIDENT_METRICS.headCenterOffsetY - 0.012, 0.218);

  const rightEye = new THREE.SphereGeometry(0.022, 8, 6);
  rightEye.scale(0.95, 1.15, 0.55);
  rightEye.translate(0.078, RESIDENT_METRICS.headCenterOffsetY - 0.012, 0.218);

  return mergeColoredGeometries([
    { geo: headSphere, color: '#ffffff' },
    { geo: neck, color: '#f2e8dc' },
    { geo: leftEar, color: '#f8ece0' },
    { geo: rightEar, color: '#f8ece0' },
    { geo: leftEye, color: '#262321' },
    { geo: rightEye, color: '#262321' },
  ]);
}

function createHairBunGeometry(): THREE.BufferGeometry {
  // Smooth ink hair dome covering crown and back of head, cleanly framing forehead & eyes
  const cap = new THREE.SphereGeometry(0.246, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
  cap.scale(1.01, 1.03, 0.98);
  cap.rotateX(-0.56);
  cap.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.025, -0.028);

  // Traditional Ming-Qing topknot / chignon bun
  const bun = new THREE.SphereGeometry(0.095, 12, 8);
  bun.scale(1.05, 0.86, 1.0);
  bun.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.265, -0.06);

  // Small horizontal hairpin (簪子) tinted subtly in warm bone/ochre
  const pin = new THREE.CylinderGeometry(0.011, 0.009, 0.25, 6);
  pin.rotateZ(Math.PI * 0.46);
  pin.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.255, -0.06);

  const pinBead = new THREE.SphereGeometry(0.024, 8, 6);
  pinBead.translate(0.115, RESIDENT_METRICS.headCenterOffsetY + 0.27, -0.06);

  return mergeColoredGeometries([
    { geo: cap, color: '#2b2826' },
    { geo: bun, color: '#262321' },
    { geo: pin, color: '#c4ab82' },
    { geo: pinBead, color: INK_PALETTE.mineralCinnabar },
  ]);
}

/**
 * Low, gently sloped Jiangnan woven bamboo rain hat (低缓江南斗笠) —
 * broad, shallow curved dome (~0.15m rise over 0.42m radius), never a steep conical ronin kasa.
 */
function createBambooHatGeometry(): THREE.BufferGeometry {
  const crownPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.165),
    new THREE.Vector2(0.08, 0.155),
    new THREE.Vector2(0.18, 0.125),
    new THREE.Vector2(0.3, 0.072),
    new THREE.Vector2(0.41, 0.018),
    new THREE.Vector2(0.425, 0.0),
    new THREE.Vector2(0.39, -0.006),
    new THREE.Vector2(0.22, 0.052),
    new THREE.Vector2(0.08, 0.095),
    new THREE.Vector2(0.001, 0.105),
  ];
  const hat = new THREE.LatheGeometry(crownPts, 18);
  hat.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.16, -0.01);

  const rim = new THREE.TorusGeometry(0.415, 0.014, 6, 18);
  rim.rotateX(Math.PI * 0.5);
  rim.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.165, -0.01);

  const hairBack = new THREE.SphereGeometry(0.236, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
  hairBack.rotateX(-0.72);
  hairBack.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.01, -0.042);

  return mergeColoredGeometries([
    { geo: hat, color: '#bca57e' },
    { geo: rim, color: '#8f7957' },
    { geo: hairBack, color: '#33302d' },
  ]);
}

/** Traditional Jiangnan Kunqu/Yueju opera headdress (传统戏曲头冠). */
function createOperaCrownGeometry(): THREE.BufferGeometry {
  const hairCap = new THREE.SphereGeometry(0.246, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
  hairCap.rotateX(-0.54);
  hairCap.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.024, -0.026);

  const baseBand = new THREE.CylinderGeometry(0.175, 0.195, 0.11, 12);
  baseBand.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.25, -0.01);

  const upperTier = new THREE.CylinderGeometry(0.115, 0.155, 0.11, 10);
  upperTier.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.35, -0.01);

  const finial = new THREE.SphereGeometry(0.048, 8, 6);
  finial.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.43, -0.01);

  // Twin cinnabar opera pom-poms (绒球) + azurite side ornaments
  const pomLeft = new THREE.SphereGeometry(0.042, 8, 6);
  pomLeft.translate(-0.15, RESIDENT_METRICS.headCenterOffsetY + 0.27, 0.09);

  const pomRight = new THREE.SphereGeometry(0.042, 8, 6);
  pomRight.translate(0.15, RESIDENT_METRICS.headCenterOffsetY + 0.27, 0.09);

  const pomCenter = new THREE.SphereGeometry(0.04, 8, 6);
  pomCenter.translate(0, RESIDENT_METRICS.headCenterOffsetY + 0.31, 0.155);

  // Subtle curving silk ribbons/tassels sweeping back
  const ribbonLeft = new THREE.BoxGeometry(0.032, 0.24, 0.018);
  ribbonLeft.rotateZ(0.22);
  ribbonLeft.rotateX(0.18);
  ribbonLeft.translate(-0.19, RESIDENT_METRICS.headCenterOffsetY + 0.1, -0.08);

  const ribbonRight = new THREE.BoxGeometry(0.032, 0.24, 0.018);
  ribbonRight.rotateZ(-0.22);
  ribbonRight.rotateX(0.18);
  ribbonRight.translate(0.19, RESIDENT_METRICS.headCenterOffsetY + 0.1, -0.08);

  return mergeColoredGeometries([
    { geo: hairCap, color: '#262321' },
    { geo: baseBand, color: INK_PALETTE.mineralAzurite },
    { geo: upperTier, color: '#c4a46b' },
    { geo: finial, color: INK_PALETTE.mineralCinnabar },
    { geo: pomLeft, color: INK_PALETTE.mineralCinnabar },
    { geo: pomRight, color: INK_PALETTE.mineralCinnabar },
    { geo: pomCenter, color: '#d7be83' },
    { geo: ribbonLeft, color: INK_PALETTE.mineralCinnabar },
    { geo: ribbonRight, color: INK_PALETTE.mineralCinnabar },
  ]);
}

/** Ming-Qing flowing cross-collar long robe (交领长衫/儒衫). */
function createRobeBodyGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.16),
    new THREE.Vector2(0.255, 0.16),
    new THREE.Vector2(0.24, 0.3),
    new THREE.Vector2(0.205, 0.48),
    new THREE.Vector2(0.182, 0.64),
    new THREE.Vector2(0.2, 0.84),
    new THREE.Vector2(0.185, 0.96),
    new THREE.Vector2(0.115, 1.04),
    new THREE.Vector2(0.001, 1.04),
  ];
  const robe = new THREE.LatheGeometry(pts, 16);
  robe.scale(1.04, 1.0, 0.84);
  return mergeColoredGeometries([{ geo: robe, color: '#ffffff' }]);
}

/** Ming-Qing Ruqun (明清袄裙): light upper jacket + gently flared long skirt. */
function createRuqunBodyGeometry(): THREE.BufferGeometry {
  const skirtPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.12),
    new THREE.Vector2(0.275, 0.12),
    new THREE.Vector2(0.255, 0.28),
    new THREE.Vector2(0.22, 0.48),
    new THREE.Vector2(0.175, 0.66),
    new THREE.Vector2(0.001, 0.66),
  ];
  const skirt = new THREE.LatheGeometry(skirtPts, 16);
  skirt.scale(1.05, 1.0, 0.88);

  const jacketPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.56),
    new THREE.Vector2(0.205, 0.56),
    new THREE.Vector2(0.19, 0.68),
    new THREE.Vector2(0.202, 0.84),
    new THREE.Vector2(0.184, 0.96),
    new THREE.Vector2(0.112, 1.04),
    new THREE.Vector2(0.001, 1.04),
  ];
  const jacket = new THREE.LatheGeometry(jacketPts, 16);
  jacket.scale(1.03, 1.0, 0.84);

  // Subtle brightness separation between skirt (takes full instanceColor) and pale xuan upper ao
  return mergeColoredGeometries([
    { geo: skirt, color: '#ffffff' },
    { geo: jacket, color: '#f3eee4' },
  ]);
}

/** Ming-Qing nimble short tunic / jacket (短打上衣) for peddler, fisherman, boatman. */
function createTunicBodyGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.44),
    new THREE.Vector2(0.215, 0.44),
    new THREE.Vector2(0.205, 0.54),
    new THREE.Vector2(0.188, 0.66),
    new THREE.Vector2(0.208, 0.84),
    new THREE.Vector2(0.192, 0.96),
    new THREE.Vector2(0.118, 1.04),
    new THREE.Vector2(0.001, 1.04),
  ];
  const tunic = new THREE.LatheGeometry(pts, 16);
  tunic.scale(1.04, 1.0, 0.84);
  return mergeColoredGeometries([{ geo: tunic, color: '#ffffff' }]);
}

/**
 * Ming-Qing diagonal cross-collar lapel (交领右衽) + thin cloth waist tie (细布带, never a wide obi).
 */
function createCollarAccentGeometry(): THREE.BufferGeometry {
  // Left-over-right diagonal cross-collar trim strips on +Z chest
  const lapelMain = new THREE.BoxGeometry(0.048, 0.25, 0.032);
  lapelMain.rotateZ(-0.46);
  lapelMain.translate(0.022, 0.92, 0.165);

  const lapelSub = new THREE.BoxGeometry(0.042, 0.17, 0.028);
  lapelSub.rotateZ(0.46);
  lapelSub.translate(-0.045, 0.955, 0.158);

  // Narrow Ming-Qing waist cloth cord (0.042m slim ribbon)
  const sash = new THREE.TorusGeometry(0.186, 0.021, 6, 16);
  sash.rotateX(Math.PI * 0.5);
  sash.scale(1.04, 1.0, 0.85);
  sash.translate(0, 0.64, 0);

  // Small hanging silk ribbon end
  const tie = new THREE.BoxGeometry(0.038, 0.15, 0.02);
  tie.translate(0.075, 0.565, 0.165);

  return mergeColoredGeometries([
    { geo: lapelMain, color: '#ffffff' },
    { geo: lapelSub, color: '#f0ece4' },
    { geo: sash, color: '#ffffff' },
    { geo: tie, color: '#f0ece4' },
  ]);
}

/** Pivoted at shoulder (0, 0, 0); extends down along -Y. */
function createArmGeometry(): THREE.BufferGeometry {
  const sleeve = new THREE.CylinderGeometry(0.062, 0.088, 0.36, 10);
  sleeve.translate(0, -0.18, 0);

  const cuff = new THREE.TorusGeometry(0.082, 0.015, 6, 10);
  cuff.rotateX(Math.PI * 0.5);
  cuff.translate(0, -0.355, 0);

  const hand = new THREE.SphereGeometry(0.056, 10, 8);
  hand.translate(0, -0.395, 0.008);

  return mergeColoredGeometries([
    { geo: sleeve, color: '#ffffff' },
    { geo: cuff, color: '#eae2d6' },
    { geo: hand, color: '#efe0cf' },
  ]);
}

/** Pivoted at hip (0, 0, 0); extends down to y = -0.40 with traditional cloth shoe (布鞋). */
function createLegGeometry(): THREE.BufferGeometry {
  const leg = new THREE.CylinderGeometry(0.072, 0.056, 0.34, 10);
  leg.translate(0, -0.17, 0);

  // Low rounded Chinese cloth shoe (zero clogs/geta)
  const shoe = new THREE.SphereGeometry(0.064, 10, 8);
  shoe.scale(0.92, 0.58, 1.48);
  shoe.translate(0, -0.362, 0.036);

  return mergeColoredGeometries([
    { geo: leg, color: '#ffffff' },
    { geo: shoe, color: '#33302e' },
  ]);
}

/** Jiangnan oiled-paper umbrella (油纸伞): bamboo shaft + 12-rib low-arched paper canopy. */
function createUmbrellaGeometry(): THREE.BufferGeometry {
  const shaft = new THREE.CylinderGeometry(0.014, 0.016, 1.04, 8);
  shaft.translate(0, 0.42, 0);

  const handle = new THREE.CylinderGeometry(0.02, 0.018, 0.14, 8);
  handle.translate(0, -0.05, 0);

  const canopyPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.98),
    new THREE.Vector2(0.12, 0.96),
    new THREE.Vector2(0.28, 0.915),
    new THREE.Vector2(0.45, 0.855),
    new THREE.Vector2(0.57, 0.805),
    new THREE.Vector2(0.555, 0.79),
    new THREE.Vector2(0.26, 0.885),
    new THREE.Vector2(0.001, 0.945),
  ];
  const canopy = new THREE.LatheGeometry(canopyPts, 12);

  const finial = new THREE.CylinderGeometry(0.012, 0.028, 0.065, 8);
  finial.translate(0, 1.005, 0);

  const rim = new THREE.TorusGeometry(0.562, 0.012, 6, 12);
  rim.rotateX(Math.PI * 0.5);
  rim.translate(0, 0.8, 0);

  return mergeColoredGeometries([
    { geo: shaft, color: '#8f7556' },
    { geo: handle, color: '#6b553d' },
    { geo: canopy, color: '#ffffff' },
    { geo: finial, color: '#5c4a38' },
    { geo: rim, color: '#5b4e44' },
  ]);
}

/** Peddler's bamboo shoulder pole & twin hanging woven baskets (扁担货筐). */
function createCarryingPoleGeometry(): THREE.BufferGeometry {
  const parts: ColoredGeoPart[] = [];

  // Gently arched bamboo pole along Z (-0.72 to +0.72)
  const pole = new THREE.CylinderGeometry(0.022, 0.022, 1.48, 8);
  pole.rotateX(Math.PI * 0.5);
  parts.push({ geo: pole, color: '#a88c63' });

  for (const dir of [-1, 1] as const) {
    const zPos = dir * 0.66;
    // Twin suspension cords
    const cordA = new THREE.CylinderGeometry(0.006, 0.006, 0.44, 5);
    cordA.rotateZ(0.14);
    cordA.translate(-0.04, -0.22, zPos);
    const cordB = new THREE.CylinderGeometry(0.006, 0.006, 0.44, 5);
    cordB.rotateZ(-0.14);
    cordB.translate(0.04, -0.22, zPos);
    parts.push({ geo: cordA, color: '#7a664b' }, { geo: cordB, color: '#7a664b' });

    // Woven round bamboo basket
    const basketPts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, -0.58),
      new THREE.Vector2(0.13, -0.58),
      new THREE.Vector2(0.185, -0.45),
      new THREE.Vector2(0.195, -0.37),
      new THREE.Vector2(0.175, -0.37),
      new THREE.Vector2(0.13, -0.54),
      new THREE.Vector2(0.001, -0.54),
    ];
    const basket = new THREE.LatheGeometry(basketPts, 12);
    basket.translate(0, 0, zPos);
    parts.push({ geo: basket, color: '#b89a6e' });

    // Small goods parcels inside basket (mineral pigment accents)
    const goodsA = new THREE.SphereGeometry(0.085, 8, 6);
    goodsA.scale(1.1, 0.78, 0.95);
    goodsA.translate(-0.03, -0.39, zPos + 0.02);
    const goodsB = new THREE.SphereGeometry(0.072, 8, 6);
    goodsB.scale(0.95, 0.8, 1.1);
    goodsB.translate(0.055, -0.4, zPos - 0.03);
    parts.push(
      { geo: goodsA, color: dir > 0 ? INK_PALETTE.mineralCinnabar : INK_PALETTE.mineralMalachite },
      { geo: goodsB, color: '#e5dac7' },
    );
  }

  return mergeColoredGeometries(parts);
}

/** Washerwoman's wooden laundry tub with folded linen & beater (木盆与捣衣杵). */
function createWashTubGeometry(): THREE.BufferGeometry {
  const tubPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.08),
    new THREE.Vector2(0.19, -0.08),
    new THREE.Vector2(0.24, 0.07),
    new THREE.Vector2(0.22, 0.07),
    new THREE.Vector2(0.175, -0.055),
    new THREE.Vector2(0.001, -0.055),
  ];
  const tub = new THREE.LatheGeometry(tubPts, 14);

  const hoop = new THREE.TorusGeometry(0.222, 0.011, 6, 14);
  hoop.rotateX(Math.PI * 0.5);
  hoop.translate(0, 0.015, 0);

  const linenA = new THREE.SphereGeometry(0.115, 8, 6);
  linenA.scale(1.25, 0.55, 0.95);
  linenA.translate(-0.03, 0.045, 0.01);

  const linenB = new THREE.SphereGeometry(0.095, 8, 6);
  linenB.scale(1.1, 0.5, 1.0);
  linenB.translate(0.06, 0.06, -0.02);

  // Wooden laundry beater (捣衣杵) resting diagonally across tub rim
  const beater = new THREE.CylinderGeometry(0.024, 0.032, 0.36, 8);
  beater.rotateZ(Math.PI * 0.42);
  beater.rotateY(0.35);
  beater.translate(0.06, 0.1, 0.06);

  return mergeColoredGeometries([
    { geo: tub, color: '#7e6248' },
    { geo: hoop, color: '#473c33' },
    { geo: linenA, color: '#ece5d9' },
    { geo: linenB, color: '#9eb6b5' },
    { geo: beater, color: '#a28360' },
  ]);
}

/** Fisherman's curved bamboo fishing rod & delicate line (钓竿). */
function createFishingRodGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.48, 0.52),
    new THREE.Vector3(0, 0.82, 1.15),
    new THREE.Vector3(0, 0.94, 1.72),
    new THREE.Vector3(0, 0.84, 2.08),
  ]);
  const rod = new THREE.TubeGeometry(curve, 14, 0.013, 6, false);

  const line = new THREE.CylinderGeometry(0.004, 0.004, 0.82, 4);
  line.translate(0, 0.43, 2.08);

  const bobber = new THREE.SphereGeometry(0.022, 6, 6);
  bobber.scale(0.8, 1.4, 0.8);
  bobber.translate(0, 0.06, 2.08);

  return mergeColoredGeometries([
    { geo: rod, color: '#9c8358' },
    { geo: line, color: '#45484a' },
    { geo: bobber, color: INK_PALETTE.mineralCinnabar },
  ]);
}

/** Tea guest's half-open folding paper fan (折扇). */
function createFoldingFanGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const innerR = 0.09;
  const outerR = 0.25;
  const halfAngle = Math.PI * 0.34;
  const steps = 8;
  shape.moveTo(Math.sin(-halfAngle) * innerR, Math.cos(-halfAngle) * innerR);
  for (let i = 0; i <= steps; i += 1) {
    const a = -halfAngle + (i / steps) * (halfAngle * 2);
    shape.lineTo(Math.sin(a) * outerR, Math.cos(a) * outerR);
  }
  for (let i = steps; i >= 0; i -= 1) {
    const a = -halfAngle + (i / steps) * (halfAngle * 2);
    shape.lineTo(Math.sin(a) * innerR, Math.cos(a) * innerR);
  }
  shape.closePath();

  const leaf = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
  leaf.translate(0, 0, -0.006);

  const ribL = new THREE.BoxGeometry(0.016, 0.24, 0.018);
  ribL.translate(0, 0.12, 0);
  ribL.rotateZ(halfAngle);

  const ribR = new THREE.BoxGeometry(0.016, 0.24, 0.018);
  ribR.translate(0, 0.12, 0);
  ribR.rotateZ(-halfAngle);

  return mergeColoredGeometries([
    { geo: leaf, color: '#f2eadc' },
    { geo: ribL, color: '#6b533b' },
    { geo: ribR, color: '#6b533b' },
  ]);
}

/** Tea guest's celadon teacup & saucer (青瓷茶盏). */
function createTeacupGeometry(): THREE.BufferGeometry {
  const cupPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.042, 0),
    new THREE.Vector2(0.068, 0.078),
    new THREE.Vector2(0.056, 0.078),
    new THREE.Vector2(0.036, 0.016),
    new THREE.Vector2(0.001, 0.016),
  ];
  const cup = new THREE.LatheGeometry(cupPts, 10);

  const tea = new THREE.CylinderGeometry(0.052, 0.048, 0.01, 8);
  tea.translate(0, 0.058, 0);

  return mergeColoredGeometries([
    { geo: cup, color: '#8ba89c' },
    { geo: tea, color: '#9c8652' },
  ]);
}

/** Opera actor's flowing white silk water sleeve (水袖), attached at wrist. */
function createWaterSleeveGeometry(): THREE.BufferGeometry {
  const sleevePts: THREE.Vector2[] = [
    new THREE.Vector2(0.052, 0.04),
    new THREE.Vector2(0.074, -0.06),
    new THREE.Vector2(0.095, -0.22),
    new THREE.Vector2(0.118, -0.38),
    new THREE.Vector2(0.098, -0.39),
    new THREE.Vector2(0.075, -0.22),
    new THREE.Vector2(0.042, 0.03),
  ];
  const geo = new THREE.LatheGeometry(sleevePts, 10);
  geo.scale(0.82, 1.0, 1.12);
  return mergeColoredGeometries([{ geo, color: '#f4efe6' }]);
}

/** Boatman's long wooden sculling oar (长木桨). */
function createBoatOarGeometry(): THREE.BufferGeometry {
  const shaft = new THREE.CylinderGeometry(0.018, 0.022, 1.55, 8);
  shaft.translate(0, -0.45, 0);

  const blade = new THREE.BoxGeometry(0.11, 0.46, 0.022);
  blade.translate(0, -1.32, 0);

  return mergeColoredGeometries([
    { geo: shaft, color: '#7c5f43' },
    { geo: blade, color: '#644a33' },
  ]);
}

/** Optional night handheld paper lantern (手提纸灯笼, pre-wired for Step 21 night walkers). */
function createHandLanternGeometry(): THREE.BufferGeometry {
  const stick = new THREE.CylinderGeometry(0.009, 0.011, 0.34, 6);
  stick.rotateX(Math.PI * 0.45);
  stick.translate(0, 0.04, 0.14);

  const body = new THREE.SphereGeometry(0.095, 10, 8);
  body.scale(0.92, 1.18, 0.92);
  body.translate(0, -0.1, 0.28);

  const capTop = new THREE.CylinderGeometry(0.048, 0.054, 0.022, 8);
  capTop.translate(0, 0.01, 0.28);

  const capBot = new THREE.CylinderGeometry(0.045, 0.038, 0.022, 8);
  capBot.translate(0, -0.21, 0.28);

  return mergeColoredGeometries([
    { geo: stick, color: '#5e4938' },
    { geo: body, color: '#f2ba72' },
    { geo: capTop, color: '#3b332d' },
    { geo: capBot, color: '#3b332d' },
  ]);
}

/** Carpenter's traditional wooden L-square (曲尺), held in right hand. */
function createCarpenterSquareGeometry(): THREE.BufferGeometry {
  const longArm = new THREE.BoxGeometry(0.042, 0.56, 0.024);
  longArm.translate(0, 0.22, 0);

  const shortArm = new THREE.BoxGeometry(0.32, 0.042, 0.024);
  shortArm.translate(0.14, 0.48, 0);

  const brassCorner = new THREE.BoxGeometry(0.064, 0.064, 0.03);
  brassCorner.translate(0.01, 0.48, 0);

  return mergeColoredGeometries([
    { geo: longArm, color: '#a88354' },
    { geo: shortArm, color: '#a88354' },
    { geo: brassCorner, color: '#c4a15d' },
  ]);
}

/** Carpenter's carved wooden ink-line marker pot (墨斗), held in left hand. */
function createCarpenterInkPotGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(0.12, 0.1, 0.26);
  body.translate(0, 0, 0.04);

  const inkWell = new THREE.CylinderGeometry(0.048, 0.048, 0.04, 8);
  inkWell.translate(0, 0.05, 0.1);

  const reel = new THREE.CylinderGeometry(0.065, 0.065, 0.04, 10);
  reel.rotateZ(Math.PI * 0.5);
  reel.translate(0, 0.06, -0.04);

  const crank = new THREE.CylinderGeometry(0.012, 0.012, 0.08, 6);
  crank.rotateZ(Math.PI * 0.5);
  crank.translate(0.055, 0.06, -0.04);

  return mergeColoredGeometries([
    { geo: body, color: '#785538' },
    { geo: inkWell, color: '#262321' },
    { geo: reel, color: '#b59362' },
    { geo: crank, color: '#5c422c' },
  ]);
}

/** Stonemason's traditional wooden-handle iron stone hammer (石锤), held in right hand. */
function createMasonHammerGeometry(): THREE.BufferGeometry {
  const handle = new THREE.CylinderGeometry(0.022, 0.026, 0.54, 8);
  handle.translate(0, 0.2, 0);

  const head = new THREE.BoxGeometry(0.12, 0.11, 0.25);
  head.translate(0, 0.46, 0.02);

  const collar = new THREE.BoxGeometry(0.07, 0.05, 0.07);
  collar.translate(0, 0.39, 0);

  return mergeColoredGeometries([
    { geo: handle, color: '#856544' },
    { geo: head, color: '#555d66' },
    { geo: collar, color: '#3f454c' },
  ]);
}

/** Stonemason's forged iron stone chisel (凿子), held in left hand. */
function createMasonChiselGeometry(): THREE.BufferGeometry {
  const grip = new THREE.CylinderGeometry(0.022, 0.024, 0.14, 8);
  grip.translate(0, -0.02, 0);

  const shaft = new THREE.CylinderGeometry(0.018, 0.02, 0.24, 6);
  shaft.translate(0, 0.16, 0);

  const tip = new THREE.ConeGeometry(0.022, 0.08, 4);
  tip.translate(0, 0.31, 0);

  return mergeColoredGeometries([
    { geo: grip, color: '#7a5d41' },
    { geo: shaft, color: '#616a73' },
    { geo: tip, color: '#848e96' },
  ]);
}

/** Gardener's traditional wooden-handle curved iron hoe (花锄), held in right hand. */
function createGardenHoeGeometry(): THREE.BufferGeometry {
  const handle = new THREE.CylinderGeometry(0.02, 0.022, 1.08, 8);
  handle.translate(0, 0.34, 0);

  const blade = new THREE.BoxGeometry(0.2, 0.032, 0.17);
  blade.rotateX(0.32);
  blade.translate(0, 0.86, 0.085);

  const neck = new THREE.CylinderGeometry(0.024, 0.026, 0.09, 6);
  neck.translate(0, 0.84, 0.01);

  return mergeColoredGeometries([
    { geo: handle, color: '#8e714c' },
    { geo: blade, color: '#5b6369' },
    { geo: neck, color: '#454b50' },
  ]);
}

/** Gardener's woven bamboo back basket with seedling sprigs (竹篓), attached on back of torso. */
function createGardenBasketGeometry(): THREE.BufferGeometry {
  const basketPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.18),
    new THREE.Vector2(0.11, -0.18),
    new THREE.Vector2(0.16, 0.02),
    new THREE.Vector2(0.185, 0.18),
    new THREE.Vector2(0.165, 0.18),
    new THREE.Vector2(0.105, -0.14),
    new THREE.Vector2(0.001, -0.14),
  ];
  const basket = new THREE.LatheGeometry(basketPts, 12);

  const rim = new THREE.TorusGeometry(0.175, 0.016, 6, 12);
  rim.rotateX(Math.PI * 0.5);
  rim.translate(0, 0.18, 0);

  const sprigA = new THREE.SphereGeometry(0.095, 8, 6);
  sprigA.scale(1.1, 0.85, 0.95);
  sprigA.translate(-0.04, 0.21, -0.02);

  const sprigB = new THREE.SphereGeometry(0.085, 8, 6);
  sprigB.scale(0.95, 1.05, 0.95);
  sprigB.translate(0.06, 0.23, 0.02);

  const blossom = new THREE.SphereGeometry(0.042, 6, 6);
  blossom.translate(0.01, 0.28, -0.04);

  return mergeColoredGeometries([
    { geo: basket, color: '#b79b6f' },
    { geo: rim, color: '#8c724b' },
    { geo: sprigA, color: INK_PALETTE.mineralMalachite },
    { geo: sprigB, color: '#6b8c6b' },
    { geo: blossom, color: '#e3b5b5' },
  ]);
}

export interface ComputedArtisanPose {
  readonly bobY: number;
  readonly torsoPitch: number;
  readonly headYaw: number;
  readonly leftArmSwing: number;
  readonly rightArmSwing: number;
  readonly leftArmOut: number;
  readonly rightArmOut: number;
  readonly leftLegSwing: number;
  readonly rightLegSwing: number;
}

/**
 * Pure pose evaluator for Step 36/37 autonomous artisans:
 * - 'survey' (驻足相地): thoughtful forward lean, scanning head turn, measuring gesture
 * - 'build'  (挥臂营造): braced stance with continuous phase-driven overhead/forward tool swing
 */
export function computeArtisanActionPose(
  role: PersonRole,
  action: ArtisanAction,
  phase = 0.28,
): ComputedArtisanPose {
  const p = ((phase % 1) + 1) % 1;
  const tau = p * Math.PI * 2;
  if (action === 'survey') {
    const scan = Math.cos(tau);
    const isOar = role === 'boatman';
    return {
      bobY: 0,
      torsoPitch: 0.12,
      headYaw: 0.28 * scan,
      leftArmSwing: isOar ? -0.52 : -0.82,
      rightArmSwing: isOar ? -0.68 : -0.96,
      leftArmOut: -0.14,
      rightArmOut: 0.28,
      leftLegSwing: -0.11,
      rightLegSwing: 0.12,
    };
  }
  if (action === 'build') {
    const swing = Math.sin(tau);
    const isOar = role === 'boatman';
    return {
      bobY: Math.max(0, swing) * 0.032,
      torsoPitch: 0.17 - swing * 0.07,
      headYaw: -0.08 * swing,
      leftArmSwing: isOar ? -0.86 + swing * 0.22 : -0.92 + swing * 0.16,
      rightArmSwing: isOar ? -1.18 - swing * 0.56 : -1.48 - swing * 0.72,
      leftArmOut: -0.16,
      rightArmOut: 0.26,
      leftLegSwing: -0.22,
      rightLegSwing: 0.24,
    };
  }
  return {
    bobY: 0,
    torsoPitch: 0,
    headYaw: 0,
    leftArmSwing: 0,
    rightArmSwing: 0,
    leftArmOut: -0.1,
    rightArmOut: 0.1,
    leftLegSwing: 0,
    rightLegSwing: 0,
  };
}

function createContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  grad.addColorStop(0, 'rgba(34, 42, 54, 0.62)');
  grad.addColorStop(0.55, 'rgba(34, 42, 54, 0.26)');
  grad.addColorStop(1, 'rgba(34, 42, 54, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStylizedVertexMaterial(options?: {
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  side?: THREE.Side;
}): THREE.MeshStandardMaterial {
  // Base color MUST be #ffffff so instanceColor * vertexColor never darkens or muddies hues
  const mat = createMatteMaterial({
    color: '#ffffff',
    roughness: 0.92,
    side: options?.side ?? THREE.FrontSide,
    emissive: options?.emissive,
    emissiveIntensity: options?.emissiveIntensity ?? 0,
  });
  mat.vertexColors = true;
  return mat;
}

function resolveEffectiveProps(
  role: PersonRole,
  pose: ResidentPose,
): ResidentPropFlags {
  const defaults = PERSON_ROLE_META[role].defaultProps;
  if (!pose.props) {
    return defaults;
  }
  return { ...defaults, ...pose.props };
}

/**
 * InstancedMesh batch renderer for up to 120 Q-version Jiangnan residents.
 * Uses fixed part-level InstancedMeshes (constant <= 20 draw calls regardless of population)
 * and exposes per-resident pose updates for Step 21 locomotion & weather/night hooks.
 */
export function createPeopleBatchRenderer(
  maxCount: number = MAX_RESIDENT_COUNT,
  initialTime: TimeOfDay = 'day',
): PeopleBatchController {
  const clampedMax = Math.max(1, Math.min(MAX_RESIDENT_COUNT, Math.floor(maxCount)));
  const rootGroup = new THREE.Group();
  rootGroup.name = 'jiangnan-people-batches';

  const geometries: Record<ResidentPartName, THREE.BufferGeometry> = {
    contactShadow: new THREE.CircleGeometry(0.35, 16),
    head: createHeadGeometry(),
    hairBun: createHairBunGeometry(),
    bambooHat: createBambooHatGeometry(),
    operaCrown: createOperaCrownGeometry(),
    robeBody: createRobeBodyGeometry(),
    ruqunBody: createRuqunBodyGeometry(),
    tunicBody: createTunicBodyGeometry(),
    collarAccent: createCollarAccentGeometry(),
    arm: createArmGeometry(),
    leg: createLegGeometry(),
    umbrella: createUmbrellaGeometry(),
    carryingPole: createCarryingPoleGeometry(),
    washTub: createWashTubGeometry(),
    fishingRod: createFishingRodGeometry(),
    foldingFan: createFoldingFanGeometry(),
    teacup: createTeacupGeometry(),
    waterSleeves: createWaterSleeveGeometry(),
    boatOar: createBoatOarGeometry(),
    handLantern: createHandLanternGeometry(),
    carpenterSquare: createCarpenterSquareGeometry(),
    carpenterInkPot: createCarpenterInkPotGeometry(),
    masonHammer: createMasonHammerGeometry(),
    masonChisel: createMasonChiselGeometry(),
    gardenHoe: createGardenHoeGeometry(),
    gardenBasket: createGardenBasketGeometry(),
  };
  geometries.contactShadow.rotateX(-Math.PI * 0.5);

  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#253042',
    map: shadowTex,
    transparent: true,
    opacity: shadowTex ? 0.34 : 0.18,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const sharedDoubleMat = createStylizedVertexMaterial({ side: THREE.DoubleSide });
  const sharedSolidMat = createStylizedVertexMaterial();
  const lanternMat = createStylizedVertexMaterial({
    emissive: '#ffb85c',
    emissiveIntensity: initialTime === 'night' ? 1.45 : initialTime === 'dusk' ? 0.65 : 0.08,
  });

  // Single InstancedMesh for warm hand-lantern halos (dusk/night only; zero instances in day/tranquil)
  let currentTimeOfDay: TimeOfDay = initialTime;
  const haloGeo = new THREE.PlaneGeometry(1.18, 1.18);
  const haloTex = typeof document !== 'undefined' ? createSoftGlowTexture() : null;
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: '#ffc27a',
    transparent: true,
    opacity: initialTime === 'night' ? 0.34 : initialTime === 'dusk' ? 0.16 : 0,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const lanternHaloMesh = new THREE.InstancedMesh(haloGeo, haloMat, clampedMax);
  lanternHaloMesh.name = 'people-batch-lanternHalo';
  lanternHaloMesh.userData.inkOutlineExclude = true;
  lanternHaloMesh.count = 0;
  lanternHaloMesh.visible = false;
  lanternHaloMesh.frustumCulled = false;
  lanternHaloMesh.castShadow = false;
  lanternHaloMesh.receiveShadow = false;
  lanternHaloMesh.renderOrder = 3;

  const batchCapacities: Record<ResidentPartName, number> = {
    contactShadow: clampedMax,
    head: clampedMax,
    hairBun: clampedMax,
    bambooHat: clampedMax,
    operaCrown: clampedMax,
    robeBody: clampedMax,
    ruqunBody: clampedMax,
    tunicBody: clampedMax,
    collarAccent: clampedMax,
    arm: clampedMax * 2,
    leg: clampedMax * 2,
    umbrella: clampedMax,
    carryingPole: clampedMax,
    washTub: clampedMax,
    fishingRod: clampedMax,
    foldingFan: clampedMax,
    teacup: clampedMax,
    waterSleeves: clampedMax * 2,
    boatOar: clampedMax,
    handLantern: clampedMax,
    carpenterSquare: clampedMax,
    carpenterInkPot: clampedMax,
    masonHammer: clampedMax,
    masonChisel: clampedMax,
    gardenHoe: clampedMax,
    gardenBasket: clampedMax,
  };

  const batchMaterials: Record<ResidentPartName, THREE.Material> = {
    contactShadow: shadowMat,
    head: sharedSolidMat,
    hairBun: sharedSolidMat,
    bambooHat: sharedDoubleMat,
    operaCrown: sharedSolidMat,
    robeBody: sharedSolidMat,
    ruqunBody: sharedSolidMat,
    tunicBody: sharedSolidMat,
    collarAccent: sharedSolidMat,
    arm: sharedSolidMat,
    leg: sharedSolidMat,
    umbrella: sharedDoubleMat,
    carryingPole: sharedSolidMat,
    washTub: sharedSolidMat,
    fishingRod: sharedSolidMat,
    foldingFan: sharedDoubleMat,
    teacup: sharedSolidMat,
    waterSleeves: sharedDoubleMat,
    boatOar: sharedSolidMat,
    handLantern: lanternMat,
    carpenterSquare: sharedSolidMat,
    carpenterInkPot: sharedSolidMat,
    masonHammer: sharedSolidMat,
    masonChisel: sharedSolidMat,
    gardenHoe: sharedSolidMat,
    gardenBasket: sharedSolidMat,
  };

  const batches = {} as Record<ResidentPartName, THREE.InstancedMesh>;
  for (const name of RESIDENT_PART_NAMES) {
    const mesh = new THREE.InstancedMesh(
      geometries[name],
      batchMaterials[name],
      batchCapacities[name],
    );
    mesh.name = `people-batch-${name}`;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (name === 'contactShadow') {
      mesh.renderOrder = 2;
    }
    batches[name] = mesh;
    rootGroup.add(mesh);
  }

  let currentResidents: ResidentDescriptor[] = [];

  // Reusable scratch math objects (zero per-frame heap allocations)
  const mRoot = new THREE.Matrix4();
  const mPart = new THREE.Matrix4();
  const mLocal = new THREE.Matrix4();
  const mArmL = new THREE.Matrix4();
  const mArmR = new THREE.Matrix4();
  const mTorso = new THREE.Matrix4();
  const qTemp = new THREE.Quaternion();
  const eTemp = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vScale = new THREE.Vector3();
  const vHaloPos = new THREE.Vector3();
  const qHaloIdentity = new THREE.Quaternion();
  const lastCameraQuat = new THREE.Quaternion();
  let hasCameraQuat = false;
  const cWhite = new THREE.Color('#ffffff');
  const cTmp = new THREE.Color();

  const pushInstance = (
    counts: Record<ResidentPartName, number>,
    part: ResidentPartName,
    matrix: THREE.Matrix4,
    color: THREE.Color,
  ): void => {
    const idx = counts[part];
    if (idx >= batchCapacities[part]) {
      return;
    }
    const mesh = batches[part];
    mesh.setMatrixAt(idx, matrix);
    if (part !== 'contactShadow') {
      mesh.setColorAt(idx, color);
    }
    counts[part] = idx + 1;
  };

  const rebuildAllInstances = (cameraQuat?: THREE.Quaternion): void => {
    if (cameraQuat) {
      lastCameraQuat.copy(cameraQuat);
      hasCameraQuat = true;
    }
    const counts = {} as Record<ResidentPartName, number>;
    for (const name of RESIDENT_PART_NAMES) {
      counts[name] = 0;
    }
    let haloCount = 0;
    const emitHalos = currentTimeOfDay === 'night' || currentTimeOfDay === 'dusk';
    const activeHaloQuat = hasCameraQuat ? lastCameraQuat : qHaloIdentity;

    const total = Math.min(clampedMax, currentResidents.length);
    for (let i = 0; i < total; i += 1) {
      const desc = currentResidents[i];
      if (!desc) {
        continue;
      }
      const { role, seed, pose } = desc;
      const scale = pose.scale ?? 1.0;
      if (pose.visible === false || scale <= 0.001) {
        continue;
      }

      const meta = PERSON_ROLE_META[role];
      const props = resolveEffectiveProps(role, pose);
      const actionPose =
        pose.artisanAction && pose.artisanAction !== 'idle'
          ? computeArtisanActionPose(role, pose.artisanAction, pose.actionPhase ?? 0.28)
          : null;
      const bobY = pose.bobY ?? actionPose?.bobY ?? 0;
      const torsoPitch =
        pose.torsoPitch ??
        actionPose?.torsoPitch ??
        (role === 'washerwoman' ? 0.16 : role === 'fisherman' ? 0.08 : 0);
      const headYaw = pose.headYaw ?? actionPose?.headYaw ?? 0;

      // Ground contact shadow stays anchored to ground Y regardless of bobY
      vPos.set(pose.x, pose.y + 0.018, pose.z);
      qTemp.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, pose.yaw);
      vScale.set(scale, scale, scale);
      mPart.compose(vPos, qTemp, vScale);
      pushInstance(counts, 'contactShadow', mPart, cWhite);

      // Character root transform (includes vertical walk bob)
      vPos.set(pose.x, pose.y + bobY, pose.z);
      mRoot.compose(vPos, qTemp, vScale);

      // Torso frame (pivoted around hips for natural leaning/bowing)
      vPos.set(0, RESIDENT_METRICS.hipY, 0);
      eTemp.set(torsoPitch, 0, 0, 'YXZ');
      qTemp.setFromEuler(eTemp);
      vScale.set(1, 1, 1);
      mLocal.compose(vPos, qTemp, vScale);
      vPos.set(0, -RESIDENT_METRICS.hipY, 0);
      qTemp.identity();
      mPart.compose(vPos, qTemp, vScale);
      mTorso.multiplyMatrices(mRoot, mLocal).multiply(mPart);

      // Garment body
      const garmentHex = pickBySeed(meta.garmentColors, seed, 1);
      const accentHex = pickBySeed(meta.accentColors, seed, 2);
      const trouserHex = pickBySeed(meta.trouserColors, seed, 3);
      const skinHex = pickBySeed(SKIN_TONES, seed, 4);

      cTmp.set(garmentHex);
      if (meta.bodyKind === 'robe') {
        pushInstance(counts, 'robeBody', mTorso, cTmp);
      } else if (meta.bodyKind === 'ruqun') {
        pushInstance(counts, 'ruqunBody', mTorso, cTmp);
      } else {
        pushInstance(counts, 'tunicBody', mTorso, cTmp);
      }

      // Ming-Qing cross-collar lapel & slim sash accent
      cTmp.set(accentHex);
      pushInstance(counts, 'collarAccent', mTorso, cTmp);

      // Head + headgear
      vPos.set(0, RESIDENT_METRICS.headPivotY, 0);
      eTemp.set(0, headYaw, 0, 'YXZ');
      qTemp.setFromEuler(eTemp);
      mLocal.compose(vPos, qTemp, vScale);
      mPart.multiplyMatrices(mTorso, mLocal);
      cTmp.set(skinHex);
      pushInstance(counts, 'head', mPart, cTmp);

      if (meta.headgear === 'bambooHat') {
        pushInstance(counts, 'bambooHat', mPart, cWhite);
      } else if (meta.headgear === 'operaCrown') {
        pushInstance(counts, 'operaCrown', mPart, cWhite);
      } else {
        pushInstance(counts, 'hairBun', mPart, cWhite);
      }

      // Legs (hip pivot at y = 0.40)
      const leftLegSwing = pose.leftLegSwing ?? actionPose?.leftLegSwing ?? 0;
      const rightLegSwing = pose.rightLegSwing ?? actionPose?.rightLegSwing ?? 0;
      cTmp.set(trouserHex);

      vPos.set(-RESIDENT_METRICS.hipHalfX, RESIDENT_METRICS.hipY, 0);
      eTemp.set(leftLegSwing, 0, 0, 'YXZ');
      qTemp.setFromEuler(eTemp);
      mLocal.compose(vPos, qTemp, vScale);
      mPart.multiplyMatrices(mRoot, mLocal);
      pushInstance(counts, 'leg', mPart, cTmp);

      vPos.set(RESIDENT_METRICS.hipHalfX, RESIDENT_METRICS.hipY, 0);
      eTemp.set(rightLegSwing, 0, 0, 'YXZ');
      qTemp.setFromEuler(eTemp);
      mLocal.compose(vPos, qTemp, vScale);
      mPart.multiplyMatrices(mRoot, mLocal);
      pushInstance(counts, 'leg', mPart, cTmp);

      // Role-aware default arm postures (overridable by Step 21 locomotion swing)
      let defaultLeftSwing = 0;
      let defaultRightSwing = 0;
      let defaultLeftOut = -0.1;
      let defaultRightOut = 0.1;

      if (props.umbrella) {
        defaultRightSwing = -1.08;
        defaultRightOut = 0.14;
      } else if (props.carryingPole) {
        defaultRightSwing = -1.25;
        defaultRightOut = 0.24;
        defaultLeftSwing = -0.22;
      } else if (props.washTub) {
        defaultLeftSwing = -0.78;
        defaultRightSwing = -0.82;
        defaultLeftOut = 0.14;
        defaultRightOut = -0.14;
      } else if (props.fishingRod) {
        defaultRightSwing = -0.92;
        defaultLeftSwing = -0.58;
      } else if (props.foldingFan || props.teacup) {
        defaultRightSwing = -0.85;
        defaultLeftSwing = -0.78;
        defaultRightOut = 0.18;
      } else if (props.waterSleeves) {
        defaultLeftSwing = -0.72;
        defaultRightSwing = -1.02;
        defaultLeftOut = -0.42;
        defaultRightOut = 0.45;
      } else if (props.boatOar) {
        defaultRightSwing = -0.82;
        defaultLeftSwing = -0.68;
        defaultRightOut = 0.22;
      } else if (props.carpenterSquare || props.masonHammer || props.gardenHoe) {
        defaultRightSwing = -0.96;
        defaultLeftSwing = -0.78;
        defaultRightOut = 0.22;
      }
      if (props.lantern && !props.umbrella) {
        defaultLeftSwing = -0.92;
      }

      const leftArmSwing = pose.leftArmSwing ?? actionPose?.leftArmSwing ?? defaultLeftSwing;
      const rightArmSwing = pose.rightArmSwing ?? actionPose?.rightArmSwing ?? defaultRightSwing;
      const leftArmOut = pose.leftArmOut ?? actionPose?.leftArmOut ?? defaultLeftOut;
      const rightArmOut = pose.rightArmOut ?? actionPose?.rightArmOut ?? defaultRightOut;

      cTmp.set(meta.bodyKind === 'ruqun' ? '#efe9df' : garmentHex);

      // Left arm
      vPos.set(-RESIDENT_METRICS.shoulderHalfX, RESIDENT_METRICS.shoulderY, 0);
      eTemp.set(leftArmSwing, 0, leftArmOut, 'YXZ');
      qTemp.setFromEuler(eTemp);
      mLocal.compose(vPos, qTemp, vScale);
      mArmL.multiplyMatrices(mTorso, mLocal);
      pushInstance(counts, 'arm', mArmL, cTmp);

      // Right arm
      vPos.set(RESIDENT_METRICS.shoulderHalfX, RESIDENT_METRICS.shoulderY, 0);
      eTemp.set(rightArmSwing, 0, rightArmOut, 'YXZ');
      qTemp.setFromEuler(eTemp);
      mLocal.compose(vPos, qTemp, vScale);
      mArmR.multiplyMatrices(mTorso, mLocal);
      pushInstance(counts, 'arm', mArmR, cTmp);

      // Signature props attached to hand/shoulder frames
      if (props.umbrella) {
        const umbrellaHex = pickBySeed(
          RESIDENT_ROLE_META.umbrellaWalker.umbrellaColors ?? ['#e8d8c2'],
          seed,
          5,
        );
        vPos.set(0.16, 0.94, 0.22);
        eTemp.set(-0.08, 0, 0.08, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mTorso, mLocal);
        cTmp.set(umbrellaHex);
        pushInstance(counts, 'umbrella', mPart, cTmp);
      }

      if (props.carryingPole) {
        vPos.set(0.19, 1.02, 0.02);
        eTemp.set(0.03, 0.42, 0.05, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mTorso, mLocal);
        pushInstance(counts, 'carryingPole', mPart, cWhite);
      }

      if (props.washTub) {
        vPos.set(0, 0.66, 0.34);
        eTemp.set(0.08, 0, 0, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mTorso, mLocal);
        pushInstance(counts, 'washTub', mPart, cWhite);
      }

      if (props.fishingRod) {
        vPos.set(0, -0.39, 0.04);
        eTemp.set(0.75, 0, 0, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmR, mLocal);
        pushInstance(counts, 'fishingRod', mPart, cWhite);
      }

      if (props.foldingFan) {
        vPos.set(0.01, -0.39, 0.05);
        eTemp.set(0.85, -0.25, -0.25, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmR, mLocal);
        pushInstance(counts, 'foldingFan', mPart, cWhite);
      }

      if (props.teacup) {
        vPos.set(0, -0.39, 0.05);
        eTemp.set(0.78, 0, 0, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmL, mLocal);
        pushInstance(counts, 'teacup', mPart, cWhite);
      }

      if (props.waterSleeves) {
        vPos.set(0, -0.36, 0);
        eTemp.set(0.2, 0, 0.18, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmL, mLocal);
        pushInstance(counts, 'waterSleeves', mPart, cWhite);

        vPos.set(0, -0.36, 0);
        eTemp.set(0.25, 0, -0.22, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmR, mLocal);
        pushInstance(counts, 'waterSleeves', mPart, cWhite);
      }

      if (props.boatOar) {
        if (pose.artisanAction && pose.artisanAction !== 'idle') {
          vPos.set(0.02, -0.36, 0.05);
          eTemp.set(0.75, 0, -0.18, 'YXZ');
          qTemp.setFromEuler(eTemp);
          mLocal.compose(vPos, qTemp, vScale);
          mPart.multiplyMatrices(mArmR, mLocal);
          pushInstance(counts, 'boatOar', mPart, cWhite);
        } else {
          vPos.set(0.18, 0.72, 0.25);
          eTemp.set(0.32, 0, -0.42, 'YXZ');
          qTemp.setFromEuler(eTemp);
          mLocal.compose(vPos, qTemp, vScale);
          mPart.multiplyMatrices(mTorso, mLocal);
          pushInstance(counts, 'boatOar', mPart, cWhite);
        }
      }

      if (props.carpenterSquare) {
        vPos.set(0.01, -0.38, 0.04);
        eTemp.set(0.88, -0.22, -0.12, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmR, mLocal);
        pushInstance(counts, 'carpenterSquare', mPart, cWhite);
      }

      if (props.carpenterInkPot) {
        vPos.set(0, -0.39, 0.05);
        eTemp.set(0.76, 0.15, 0, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmL, mLocal);
        pushInstance(counts, 'carpenterInkPot', mPart, cWhite);
      }

      if (props.masonHammer) {
        vPos.set(0.01, -0.38, 0.04);
        eTemp.set(0.94, 0, -0.1, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmR, mLocal);
        pushInstance(counts, 'masonHammer', mPart, cWhite);
      }

      if (props.masonChisel) {
        vPos.set(0, -0.39, 0.05);
        eTemp.set(0.95, 0.18, 0.12, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmL, mLocal);
        pushInstance(counts, 'masonChisel', mPart, cWhite);
      }

      if (props.gardenHoe) {
        vPos.set(0.02, -0.38, 0.05);
        eTemp.set(0.86, 0.12, -0.16, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmR, mLocal);
        pushInstance(counts, 'gardenHoe', mPart, cWhite);
      }

      if (props.gardenBasket) {
        vPos.set(0, 0.72, -0.24);
        eTemp.set(-0.12, 0, 0, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mTorso, mLocal);
        pushInstance(counts, 'gardenBasket', mPart, cWhite);
      }

      if (props.lantern) {
        vPos.set(0, -0.39, 0.03);
        eTemp.set(0.88, 0, 0, 'YXZ');
        qTemp.setFromEuler(eTemp);
        mLocal.compose(vPos, qTemp, vScale);
        mPart.multiplyMatrices(mArmL, mLocal);
        pushInstance(counts, 'handLantern', mPart, cWhite);

        if (emitHalos && haloCount < clampedMax) {
          vHaloPos.set(0, -0.15, 0).applyMatrix4(mPart);
          const hs = (currentTimeOfDay === 'night' ? 1.0 : 0.72) * scale;
          vScale.set(hs, hs, hs);
          mLocal.compose(vHaloPos, activeHaloQuat, vScale);
          lanternHaloMesh.setMatrixAt(haloCount, mLocal);
          haloCount += 1;
          vScale.set(1, 1, 1);
        }
      }
    }

    for (const name of RESIDENT_PART_NAMES) {
      const mesh = batches[name];
      const count = counts[name];
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }

    lanternHaloMesh.count = haloCount;
    lanternHaloMesh.visible = emitHalos && haloCount > 0;
    lanternHaloMesh.instanceMatrix.needsUpdate = true;
  };

  const applyPosePatchInPlace = (
    index: number,
    posePatch: Partial<ResidentPose>,
  ): boolean => {
    const target = currentResidents[index];
    if (!target) {
      return false;
    }
    target.pose = {
      ...target.pose,
      ...posePatch,
      props: posePatch.props
        ? { ...(target.pose.props ?? {}), ...posePatch.props }
        : target.pose.props,
    };
    return true;
  };

  return {
    rootGroup,
    lanternHaloMesh,
    maxCount: clampedMax,
    setResidents: (residents) => {
      currentResidents = residents.slice(0, clampedMax).map((r) => ({
        ...r,
        pose: {
          ...r.pose,
          props: r.pose.props ? { ...r.pose.props } : undefined,
        },
      }));
      rebuildAllInstances();
    },
    updatePose: (index, posePatch) => {
      if (applyPosePatchInPlace(index, posePatch)) {
        rebuildAllInstances();
      }
    },
    updatePoseDeferred: (index, posePatch) => {
      applyPosePatchInPlace(index, posePatch);
    },
    flush: (cameraQuat) => {
      rebuildAllInstances(cameraQuat);
    },
    getResidents: () => currentResidents,
    setTimeOfDay: (timeOfDay) => {
      currentTimeOfDay = timeOfDay;
      lanternMat.emissiveIntensity =
        timeOfDay === 'night' ? 1.55 : timeOfDay === 'dusk' ? 0.65 : 0.08;
      haloMat.opacity =
        timeOfDay === 'night' ? 0.34 : timeOfDay === 'dusk' ? 0.16 : 0;
      rebuildAllInstances();
    },
    getLanternHaloCount: () =>
      lanternHaloMesh.visible ? lanternHaloMesh.count : 0,
    getStats: () => {
      const roleCounts = {} as Record<PersonRole, number>;
      for (const role of Object.keys(PERSON_ROLE_META) as PersonRole[]) {
        roleCounts[role] = 0;
      }
      for (const r of currentResidents) {
        roleCounts[r.role] = (roleCounts[r.role] ?? 0) + 1;
      }
      let activeBatches = 0;
      for (const name of RESIDENT_PART_NAMES) {
        if (batches[name].count > 0) {
          activeBatches += 1;
        }
      }
      return {
        residentCount: currentResidents.length,
        maxCount: clampedMax,
        totalBatches: RESIDENT_PART_NAMES.length,
        activeBatches,
        roleCounts,
        partNames: RESIDENT_PART_NAMES,
      };
    },
    dispose: () => {
      for (const name of RESIDENT_PART_NAMES) {
        const mesh = batches[name];
        rootGroup.remove(mesh);
        mesh.dispose();
        geometries[name].dispose();
      }
      shadowMat.dispose();
      shadowTex?.dispose();
      sharedSolidMat.dispose();
      sharedDoubleMat.dispose();
      lanternMat.dispose();
      lanternHaloMesh.removeFromParent();
      lanternHaloMesh.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      haloTex?.dispose();
      currentResidents = [];
    },
  };
}

/**
 * Curated static 6+1 lineup placement for ?town=showcase&people=static:
 * lines up all 7 roles side-by-side on the showcase courtyard promenade (row 16, cols 13..17)
 * facing south (+Z) for close-up inspection, plus contextual vignettes near teahouse, stage & dock.
 */
export function buildShowcaseStaticPeople(
  world: JiangnanWorld,
): ResidentDescriptor[] {
  const residents: ResidentDescriptor[] = [];
  const centerCell = gridToWorld(world, 15, 16);
  const baseY = STAGE_LAYOUT.houseTerraceY + 0.025;
  const spacing = 1.48;
  const startX = centerCell.x - ((RESIDENT_ROLES.length - 1) * spacing) * 0.5;

  RESIDENT_ROLES.forEach((role, idx) => {
    const yaw = role === 'peddler' ? 0.36 : role === 'fisherman' ? -0.32 : role === 'boatman' ? -0.22 : 0;
    residents.push({
      id: `showcase-lineup-${role}`,
      role,
      seed: 2001 + idx * 97,
      pose: {
        x: startX + idx * spacing,
        y: baseY,
        z: centerCell.z - 0.8,
        yaw,
      },
    });
  });

  // Contextual vignettes in the showcase garden behind/beside the lineup
  const teahouseSpot = gridToWorld(world, 12, 17);
  residents.push({
    id: 'showcase-teahouse-guest',
    role: 'teaGuest',
    seed: 2101,
    pose: {
      x: teahouseSpot.x + 1.6,
      y: STAGE_LAYOUT.bankTopY + 0.025,
      z: teahouseSpot.z + 2.2,
      yaw: 0.35,
    },
  });

  const stageSpot = gridToWorld(world, 17, 17);
  residents.push({
    id: 'showcase-stage-actor',
    role: 'operaActor',
    seed: 2102,
    pose: {
      x: stageSpot.x,
      y: STAGE_LAYOUT.bankTopY + 0.025,
      z: stageSpot.z + 2.1,
      yaw: -0.25,
    },
  });

  const dockSpot = gridToWorld(world, 15, 18);
  residents.push({
    id: 'showcase-dock-fisherman',
    role: 'fisherman',
    seed: 2103,
    pose: {
      x: dockSpot.x - 1.0,
      y: 0.78,
      z: dockSpot.z + 1.1,
      yaw: 0.1,
    },
  });

  residents.push({
    id: 'showcase-dock-boatman',
    role: 'boatman',
    seed: 2104,
    pose: {
      x: dockSpot.x + 1.1,
      y: 0.78,
      z: dockSpot.z + 1.2,
      yaw: -0.4,
    },
  });

  return residents;
}

/**
 * Contextual static resident placement for ?people=static on the default or generated town:
 * places all 6+1 roles accurately on streets, arch bridge deck, waterside stairs, teahouse,
 * opera stage, wooden docks, and synced awning boats (zero floating, zero sinking).
 */
export function buildTownStaticPeople(
  world: JiangnanWorld,
  resolved: ResolvedJiangnanTown,
  timeOfDay: TimeOfDay = 'day',
): ResidentDescriptor[] {
  const residents: ResidentDescriptor[] = [];
  const usedKeys = new Set<string>();

  const tryAdd = (desc: ResidentDescriptor): void => {
    const key = `${Math.round(desc.pose.x * 2)},${Math.round(desc.pose.z * 2)}`;
    if (usedKeys.has(key) || residents.length >= MAX_RESIDENT_COUNT) {
      return;
    }
    usedKeys.add(key);
    residents.push(desc);
  };

  // 1. Arch bridges: place umbrella walker & tea guest accurately on the arched bridge deck
  for (let i = 0; i < Math.min(2, resolved.bridges.length); i += 1) {
    const br = resolved.bridges[i]!;
    const rotY = br.rotY;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);

    const placeOnArch = (
      id: string,
      role: ResidentRole,
      seed: number,
      localX: number,
      localZ: number,
      localYaw: number,
      lantern = false,
    ): void => {
      const wx = br.x + localX * cosR + localZ * sinR;
      const wz = br.z - localX * sinR + localZ * cosR;
      const wy = getArchBridgeDeckY(localX, br.spanCells);
      tryAdd({
        id,
        role,
        seed,
        pose: {
          x: wx,
          y: wy,
          z: wz,
          yaw: localYaw + rotY,
          props: lantern ? { lantern: true } : undefined,
        },
      });
    };

    placeOnArch(
      `town-bridge-${i}-walker`,
      'umbrellaWalker',
      3010 + i * 17,
      -1.1,
      0.55,
      Math.PI * 0.45,
      timeOfDay === 'night',
    );
    placeOnArch(
      `town-bridge-${i}-peddler`,
      'peddler',
      3020 + i * 23,
      3.8,
      -0.65,
      -Math.PI * 0.52,
    );
    if (i === 0) {
      placeOnArch(
        `town-bridge-${i}-tea`,
        'teaGuest',
        3030,
        -5.8,
        -0.55,
        Math.PI * 0.35,
      );
    }
  }

  // 2. Waterside stairs: washerwoman & fisherman right at the bank coping facing canal
  for (let i = 0; i < Math.min(4, resolved.stairs.length); i += 1) {
    const st = resolved.stairs[i]!;
    const role: ResidentRole = i % 2 === 0 ? 'washerwoman' : 'fisherman';
    const yaw = Math.atan2(st.dirX, st.dirZ);
    const offsetBack = role === 'washerwoman' ? -0.85 : -0.75;
    const sideShift = role === 'washerwoman' ? 0.9 : -0.85;
    const px = st.edgeX + st.dirX * offsetBack - st.dirZ * sideShift;
    const pz = st.edgeZ + st.dirZ * offsetBack + st.dirX * sideShift;
    tryAdd({
      id: `town-stair-${i}-${role}`,
      role,
      seed: 3100 + i * 31,
      pose: {
        x: px,
        y: STAGE_LAYOUT.bankTopY + 0.025,
        z: pz,
        yaw,
      },
    });
  }

  // 3. Special landmarks: teahouse -> teaGuest, operaStage -> operaActor, dock -> fisherman/boatman
  let teahousePlaced = 0;
  let stagePlaced = 0;
  let dockPlaced = 0;

  for (const cell of world.cells) {
    const st = cell.structure.type;
    if (st === 'teahouse' && teahousePlaced < 3) {
      const w = gridToWorld(world, cell.col, cell.row);
      const facing = cell.structure.facing ?? 'E';
      const dx = facing === 'E' ? 2.25 : facing === 'W' ? -2.25 : 0;
      const dz = facing === 'S' ? 2.25 : facing === 'N' ? -2.25 : 0;
      const yaw = Math.atan2(dx, dz);
      // Place in front of teahouse on the adjacent street cell if stoneBank, else front edge
      const frontCol = cell.col + (facing === 'E' ? 1 : facing === 'W' ? -1 : 0);
      const frontRow = cell.row + (facing === 'S' ? 1 : facing === 'N' ? -1 : 0);
      const frontCell = getCell(world, frontCol, frontRow);
      const onFront = frontCell?.terrain === 'stoneBank' && frontCell.structure.type === 'none';
      const basePos = onFront ? gridToWorld(world, frontCol, frontRow) : w;
      const y = STAGE_LAYOUT.bankTopY + 0.025;
      tryAdd({
        id: `town-teahouse-guest-${teahousePlaced}`,
        role: 'teaGuest',
        seed: 3200 + teahousePlaced * 41,
        pose: {
          x: onFront ? basePos.x - dx * 0.45 : basePos.x + dx * 0.85,
          y,
          z: onFront ? basePos.z - dz * 0.45 : basePos.z + dz * 0.85,
          yaw,
          props: timeOfDay === 'night' && teahousePlaced === 0 ? { lantern: true } : undefined,
        },
      });
      teahousePlaced += 1;
    } else if (st === 'operaStage' && stagePlaced < 2) {
      const w = gridToWorld(world, cell.col, cell.row);
      const facing = cell.structure.facing ?? 'S';
      const yaw =
        facing === 'E'
          ? Math.PI * 0.5
          : facing === 'W'
            ? -Math.PI * 0.5
            : facing === 'N'
              ? Math.PI
              : 0;
      const frontCol = cell.col + (facing === 'E' ? 1 : facing === 'W' ? -1 : 0);
      const frontRow = cell.row + (facing === 'S' ? 1 : facing === 'N' ? -1 : 0);
      const frontCell = getCell(world, frontCol, frontRow);
      const onFront = frontCell?.terrain === 'stoneBank' && frontCell.structure.type === 'none';
      const pos = onFront ? gridToWorld(world, frontCol, frontRow) : w;
      tryAdd({
        id: `town-stage-actor-${stagePlaced}`,
        role: 'operaActor',
        seed: 3300 + stagePlaced * 53,
        pose: {
          x: pos.x,
          y: STAGE_LAYOUT.bankTopY + 0.025,
          z: pos.z,
          yaw,
        },
      });
      stagePlaced += 1;
    } else if (st === 'dock' && dockPlaced < 2) {
      const w = gridToWorld(world, cell.col, cell.row);
      const facing = cell.structure.facing ?? 'E';
      const yaw =
        facing === 'E'
          ? Math.PI * 0.5
          : facing === 'W'
            ? -Math.PI * 0.5
            : facing === 'N'
              ? Math.PI
              : 0;
      tryAdd({
        id: `town-dock-fisherman-${dockPlaced}`,
        role: dockPlaced === 0 ? 'fisherman' : 'boatman',
        seed: 3400 + dockPlaced * 61,
        pose: {
          x: w.x,
          y: 0.78,
          z: w.z,
          yaw,
        },
      });
      dockPlaced += 1;
    }
  }

  // 4. Canal-side promenades (stoneBank with paving strips & no building): walkers, peddlers, tea guests, opera actor
  const openPromenades = resolved.banks.filter((b) => {
    const cell = getCell(world, b.col, b.row);
    return (
      cell?.terrain === 'stoneBank' &&
      cell.structure.type === 'none' &&
      b.pavingStrips.length > 0
    );
  });

  // Sort by proximity to town center (col 15, row 16) so the bridge & canal street feel lively
  openPromenades.sort((a, b) => {
    const da = Math.hypot(a.col - 15.5, a.row - 16);
    const db = Math.hypot(b.col - 15.5, b.row - 16);
    return da - db;
  });

  const streetRoles: readonly ResidentRole[] = [
    'umbrellaWalker',
    'peddler',
    'teaGuest',
    'washerwoman',
    'operaActor',
    'umbrellaWalker',
    'fisherman',
    'peddler',
  ];

  for (let i = 0; i < Math.min(14, openPromenades.length); i += 1) {
    const bank = openPromenades[i]!;
    const strip = bank.pavingStrips[0]!;
    const role = streetRoles[i % streetRoles.length]!;
    const y = (bank.isWaterfront ? STAGE_LAYOUT.bankTopY : STAGE_LAYOUT.houseTerraceY) + 0.025;
    const yaw = ((hashInt(bank.col * 73 + bank.row * 131) % 8) / 8) * Math.PI * 2;
    tryAdd({
      id: `town-street-${bank.col}-${bank.row}`,
      role,
      seed: 3500 + bank.col * 37 + bank.row * 89,
      pose: {
        x: bank.x + strip.offsetX,
        y,
        z: bank.z + strip.offsetZ,
        yaw,
        props:
          timeOfDay === 'night' && i % 3 === 0 && role !== 'umbrellaWalker'
            ? { lantern: true }
            : undefined,
      },
    });
  }

  // 5. Boatmen on live awning boats (boatSlot 0 & 1 synced by main.ts to watercraft stern deck)
  for (let slot = 0; slot < Math.min(2, resolved.waterRoutes.awningRoutes.length); slot += 1) {
    const route = resolved.waterRoutes.awningRoutes[slot];
    const p0 = route?.points[0];
    if (!p0) {
      continue;
    }
    tryAdd({
      id: `town-boatman-${slot}`,
      role: 'boatman',
      seed: 3900 + slot * 47,
      boatSlot: slot,
      pose: {
        x: p0.x,
        y: STAGE_LAYOUT.waterY + 0.28,
        z: p0.z,
        yaw: 0,
      },
    });
  }

  return residents;
}

/**
 * Generates up to `targetCount` (default 120) valid static residents across open town banks & bridges
 * for Step 20 120-resident InstancedMesh draw-call verification.
 */
export function buildStressStaticPeople(
  world: JiangnanWorld,
  resolved: ResolvedJiangnanTown,
  targetCount: number = MAX_RESIDENT_COUNT,
  timeOfDay: TimeOfDay = 'day',
): ResidentDescriptor[] {
  const capped = Math.max(0, Math.min(MAX_RESIDENT_COUNT, Math.floor(targetCount)));
  const base = buildTownStaticPeople(world, resolved, timeOfDay);
  if (base.length >= capped) {
    return base.slice(0, capped);
  }

  const openBanks = resolved.banks.filter((b) => {
    const cell = getCell(world, b.col, b.row);
    return cell?.terrain === 'stoneBank' && cell.structure.type === 'none';
  });

  const result = [...base];
  const subOffsets: ReadonlyArray<readonly [number, number]> = [
    [-1.4, -1.4],
    [1.4, -1.4],
    [-1.4, 1.4],
    [1.4, 1.4],
    [0, 0],
  ];

  let idx = 0;
  for (const bank of openBanks) {
    if (result.length >= capped) {
      break;
    }
    const center = gridToWorld(world, bank.col, bank.row);
    const y = (bank.isWaterfront ? STAGE_LAYOUT.bankTopY : STAGE_LAYOUT.houseTerraceY) + 0.025;
    for (const [ox, oz] of subOffsets) {
      if (result.length >= capped) {
        break;
      }
      const role = RESIDENT_ROLES[idx % RESIDENT_ROLES.length]!;
      const yaw = ((hashInt(idx * 137 + bank.col * 19 + bank.row * 43) % 16) / 16) * Math.PI * 2;
      result.push({
        id: `stress-resident-${idx}`,
        role,
        seed: 5000 + idx * 59,
        pose: {
          x: center.x + ox,
          y,
          z: center.z + oz,
          yaw,
        },
      });
      idx += 1;
    }
  }

  return result;
}

/**
 * Curated 4-artisan lineup for ?town=showcase&scaffold=static:
 * lines up carpenter, stonemason, gardener, and boatman in side-by-side pairs
 * showing both 'survey' (驻足相地) and 'build' (挥臂营造) poses on the open showcase promenade.
 */
export function buildShowcaseStaticArtisans(
  world: JiangnanWorld,
): ResidentDescriptor[] {
  const residents: ResidentDescriptor[] = [];
  const off = Math.floor((world.cols - V2_GRID_SIZE) / 2);
  // Open flat courtyard at v2 col 15, row 16 (centered in 40x40 -> col 19, row 20)
  const centerCell = gridToWorld(world, 15 + off, 16 + off);
  const baseY = STAGE_LAYOUT.houseTerraceY + 0.025;
  const pairSpacing = 2.65;
  const withinPair = 1.08;
  const startX = centerCell.x - ((ARTISAN_PERSON_ROLES.length - 1) * pairSpacing) * 0.5;

  ARTISAN_PERSON_ROLES.forEach((role, idx) => {
    const pairCenterX = startX + idx * pairSpacing;
    // Left figure: 驻足相地 (survey)
    residents.push({
      id: `showcase-artisan-${role}-survey`,
      role,
      seed: 3601 + idx * 83,
      pose: {
        x: pairCenterX - withinPair * 0.5,
        y: baseY,
        z: centerCell.z + 0.25,
        yaw: 0.22,
        artisanAction: 'survey',
        actionPhase: 0.12,
      },
    });
    // Right figure: 挥臂营造 (build)
    residents.push({
      id: `showcase-artisan-${role}-build`,
      role,
      seed: 3651 + idx * 83,
      pose: {
        x: pairCenterX + withinPair * 0.5,
        y: baseY,
        z: centerCell.z - 0.12,
        yaw: -0.26,
        artisanAction: 'build',
        actionPhase: 0.28,
      },
    });
  });

  return residents;
}

/**
 * Contextual artisan vignettes placed beside active scaffold sites on ?scaffold=static.
 */
export function buildSiteContextArtisans(
  world: JiangnanWorld,
  sites: ReadonlyArray<{ readonly col: number; readonly row: number; readonly scale: string; readonly stage: string }>,
  timeOfDay: TimeOfDay = 'day',
): ResidentDescriptor[] {
  const residents: ResidentDescriptor[] = [];
  const baseY = STAGE_LAYOUT.houseTerraceY + 0.025;
  sites.forEach((site, idx) => {
    const c = gridToWorld(world, site.col, site.row);
    const role: ArtisanPersonRole =
      site.scale === 'tower'
        ? 'carpenter'
        : site.scale === 'double'
          ? 'carpenter'
          : idx % 3 === 0
            ? 'stonemason'
            : idx % 3 === 1
              ? 'gardener'
              : 'boatman';
    const action: ArtisanAction = site.stage === 'stake' ? 'survey' : 'build';
    const cell = getCell(world, site.col, site.row);
    const y = cell?.terrain === 'islet' ? STAGE_LAYOUT.pagodaIslet.topY + 0.025 : baseY;
    residents.push({
      id: `scaffold-artisan-${idx}`,
      role,
      seed: 3800 + idx * 71,
      pose: {
        x: c.x + (site.scale === 'double' ? 1.2 : -1.55),
        y,
        z: c.z + 3.05,
        yaw: Math.PI * 0.88,
        artisanAction: action,
        actionPhase: 0.28,
        props: timeOfDay === 'night' && action === 'survey' ? { lantern: true } : undefined,
      },
    });
  });
  return residents;
}
