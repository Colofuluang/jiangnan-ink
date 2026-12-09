import {
  CELL_SIZE,
  GRID_SIZE,
  gridToWorld,
  JiangnanWorld,
  StructureType,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Z,
} from '../world/grid';

export interface ContentBounds3D {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly isEmpty: boolean;
  readonly structureCount: number;
  readonly landCellCount: number;
}

export interface OrthoFramingResult {
  readonly target: readonly [number, number, number];
  readonly position: readonly [number, number, number];
  readonly zoom: number;
  readonly projectedWidth: number;
  readonly projectedHeight: number;
  readonly shortSideOccupancy: number;
  readonly isFallbackFullPlatform: boolean;
}

const ORTHO_PITCH_RAD = (35 * Math.PI) / 180;
const COS_PITCH = Math.cos(ORTHO_PITCH_RAD);
const SIN_PITCH = Math.sin(ORTHO_PITCH_RAD);
const INV_SQRT2 = Math.SQRT1_2;

// Camera offset direction (from target to camera) at yaw = 45deg, pitch = 35deg
export const ORTHO_VIEW_DIR: readonly [number, number, number] = [
  COS_PITCH * INV_SQRT2,
  SIN_PITCH,
  COS_PITCH * INV_SQRT2,
];

// Screen-space right vector (+X on screen)
const RIGHT_VEC: readonly [number, number, number] = [INV_SQRT2, 0, -INV_SQRT2];

// Screen-space up vector (+Y on screen)
const UP_VEC: readonly [number, number, number] = [
  -SIN_PITCH * INV_SQRT2,
  COS_PITCH,
  -SIN_PITCH * INV_SQRT2,
];

function estimateStructureHeight(type: StructureType): number {
  switch (type) {
    case 'pagoda':
      return 24.5;
    case 'house':
    case 'teahouse':
    case 'operaStage':
      return 9.2;
    case 'pavilion':
    case 'paifang':
    case 'willow':
    case 'bamboo':
      return 7.5;
    case 'watersideCorridor':
    case 'archBridge':
    case 'peach':
    case 'taihuRock':
      return 5.0;
    case 'courtyardWall':
    case 'stoneLantern':
      return 3.6;
    case 'zigzagBridge':
    case 'flatBridge':
    case 'dock':
    case 'lotus':
      return 2.2;
    default:
      return 1.6;
  }
}

/**
 * Computes the 3D world-space bounding box of built town content
 * (structures + supporting banks/islets, including distant pagoda islets).
 * When a town has zero structures (empty canvas), `isEmpty` is true and the
 * bounds fall back to the full current-grid diorama footprint.
 */
export function computeBuiltContentBounds(world: JiangnanWorld): ContentBounds3D {
  const fullMinX = GRID_ORIGIN_X;
  const fullMaxX = GRID_ORIGIN_X + GRID_SIZE * CELL_SIZE;
  const fullMinZ = GRID_ORIGIN_Z;
  const fullMaxZ = GRID_ORIGIN_Z + GRID_SIZE * CELL_SIZE;

  let structureCount = 0;
  let landCellCount = 0;
  for (const cell of world.cells) {
    if (cell.structure.type !== 'none') {
      structureCount += 1;
    }
    if (cell.terrain !== 'water') {
      landCellCount += 1;
    }
  }

  if (structureCount === 0) {
    return {
      minX: fullMinX,
      maxX: fullMaxX,
      minY: 0,
      maxY: 2.0,
      minZ: fullMinZ,
      maxZ: fullMaxZ,
      isEmpty: true,
      structureCount: 0,
      landCellCount,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxY = 2.0;
  const halfCell = CELL_SIZE * 0.5;

  for (const cell of world.cells) {
    const hasStruct = cell.structure.type !== 'none';
    const isLand = cell.terrain !== 'water';
    if (!hasStruct && !isLand) {
      continue;
    }
    const { x, z } = gridToWorld(world, cell.col, cell.row);
    const ox = cell.structure.offsetX ?? 0;
    const oz = cell.structure.offsetZ ?? 0;
    const cx = x + ox;
    const cz = z + oz;
    minX = Math.min(minX, Math.min(x, cx) - halfCell);
    maxX = Math.max(maxX, Math.max(x, cx) + halfCell);
    minZ = Math.min(minZ, Math.min(z, cz) - halfCell);
    maxZ = Math.max(maxZ, Math.max(z, cz) + halfCell);
    if (hasStruct) {
      maxY = Math.max(maxY, estimateStructureHeight(cell.structure.type));
    }
  }

  return {
    minX: Math.max(fullMinX, minX),
    maxX: Math.min(fullMaxX, maxX),
    minY: 0,
    maxY,
    minZ: Math.max(fullMinZ, minZ),
    maxZ: Math.min(fullMaxZ, maxZ),
    isEmpty: false,
    structureCount,
    landCellCount,
  };
}

export interface OrthoFramingOptions {
  readonly aspect: number;
  readonly worldSpan: number;
  readonly minZoom?: number;
  readonly maxZoom?: number;
  readonly paddingCells?: number;
  readonly mode?: 'overview' | 'build';
}

/**
 * Projects the built-content 3D bounding box (+ ~1 cell padding) into the
 * fixed yaw=45deg / pitch=35deg orthographic view and solves for the target
 * point and zoom so the town occupies ~60%~75% of the viewport's short side
 * in both desktop landscape and 390x844 mobile portrait.
 */
export function computeOrthoFraming(
  bounds: ContentBounds3D,
  options: OrthoFramingOptions,
): OrthoFramingResult {
  const aspect = Math.max(0.25, options.aspect);
  const worldSpan = options.worldSpan;
  const minZoom = options.minZoom ?? 0.55;
  const maxZoom = options.maxZoom ?? 6.0;
  const mode = options.mode ?? 'overview';
  const distance = worldSpan * 1.35;
  const targetY = CELL_SIZE * 0.6;

  // Matches cameraRig.ts orthographic base frustum
  const baseHalfHeight = (Math.hypot(worldSpan, worldSpan) * 0.62) / Math.min(1, aspect);
  const baseViewHeight = baseHalfHeight * 2;
  const baseViewWidth = baseViewHeight * aspect;

  if (bounds.isEmpty) {
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    const target: [number, number, number] = [cx, targetY, cz];
    const position: [number, number, number] = [
      cx + ORTHO_VIEW_DIR[0] * distance,
      targetY + ORTHO_VIEW_DIR[1] * distance,
      cz + ORTHO_VIEW_DIR[2] * distance,
    ];
    const projW = worldSpan * Math.SQRT2;
    const projH = worldSpan * Math.SQRT2 * SIN_PITCH + 2.0 * COS_PITCH;
    const shortOcc = aspect >= 1 ? projH / baseViewHeight : projW / baseViewWidth;
    return {
      target,
      position,
      zoom: 1,
      projectedWidth: projW,
      projectedHeight: projH,
      shortSideOccupancy: shortOcc,
      isFallbackFullPlatform: true,
    };
  }

  const pad = (options.paddingCells ?? 1.0) * CELL_SIZE;
  const x0 = bounds.minX - pad;
  const x1 = bounds.maxX + pad;
  const y0 = bounds.minY;
  const y1 = bounds.maxY;
  const z0 = bounds.minZ - pad;
  const z1 = bounds.maxZ + pad;

  // Project all 8 corners of the padded 3D box onto (RIGHT_VEC, UP_VEC) relative to (0, targetY, 0)
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  // Also measure unpadded content projection for accurate short-side occupancy reporting
  let rawUMin = Infinity;
  let rawUMax = -Infinity;
  let rawVMin = Infinity;
  let rawVMax = -Infinity;

  const xs = [x0, x1];
  const ys = [y0, y1];
  const zs = [z0, z1];
  for (const x of xs) {
    for (const y of ys) {
      const dy = y - targetY;
      for (const z of zs) {
        const u = x * RIGHT_VEC[0] + z * RIGHT_VEC[2];
        const v = x * UP_VEC[0] + dy * UP_VEC[1] + z * UP_VEC[2];
        if (u < uMin) uMin = u;
        if (u > uMax) uMax = u;
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }
    }
  }

  const rawXs = [bounds.minX, bounds.maxX];
  const rawZs = [bounds.minZ, bounds.maxZ];
  for (const x of rawXs) {
    for (const y of ys) {
      const dy = y - targetY;
      for (const z of rawZs) {
        const u = x * RIGHT_VEC[0] + z * RIGHT_VEC[2];
        const v = x * UP_VEC[0] + dy * UP_VEC[1] + z * UP_VEC[2];
        if (u < rawUMin) rawUMin = u;
        if (u > rawUMax) rawUMax = u;
        if (v < rawVMin) rawVMin = v;
        if (v > rawVMax) rawVMax = v;
      }
    }
  }

  const paddedW = Math.max(CELL_SIZE * 2, uMax - uMin);
  const paddedH = Math.max(CELL_SIZE * 2, vMax - vMin);
  const rawW = Math.max(CELL_SIZE, rawUMax - rawUMin);
  const rawH = Math.max(CELL_SIZE, rawVMax - rawVMin);

  // Choose fill targets so the unpadded built town sits cleanly at ~63%~73% of the viewport short side
  // while leaving breathing room for top focus bar and bottom control/build bars.
  const isPortrait = aspect < 1;
  const fillW = isPortrait ? 0.78 : mode === 'build' ? 0.80 : 0.82;
  const fillH = isPortrait ? 0.72 : mode === 'build' ? 0.72 : 0.76;

  const zoomW = (fillW * baseViewWidth) / paddedW;
  const zoomH = (fillH * baseViewHeight) / paddedH;
  const autoMaxZoom = Math.min(maxZoom, 3.2);
  const zoom = Math.max(minZoom, Math.min(autoMaxZoom, Math.min(zoomW, zoomH)));

  // Place target on y = targetY so the projected midpoint (uMid, vMid) lands at screen center.
  // In build mode, nudge target slightly down-screen (-v) by ~3% of view height so the bottom toolbar
  // doesn't overlap the southern edge of the town.
  const uMid = (uMin + uMax) * 0.5;
  const buildShiftV = mode === 'build' && !isPortrait ? -(baseViewHeight / zoom) * 0.025 : 0;
  const vMid = (vMin + vMax) * 0.5 + buildShiftV;
  const horizAlongUp = vMid / SIN_PITCH;

  const targetX = uMid * RIGHT_VEC[0] - horizAlongUp * INV_SQRT2;
  const targetZ = uMid * RIGHT_VEC[2] - horizAlongUp * INV_SQRT2;

  const target: [number, number, number] = [targetX, targetY, targetZ];
  const position: [number, number, number] = [
    targetX + ORTHO_VIEW_DIR[0] * distance,
    targetY + ORTHO_VIEW_DIR[1] * distance,
    targetZ + ORTHO_VIEW_DIR[2] * distance,
  ];

  const actualViewW = baseViewWidth / zoom;
  const actualViewH = baseViewHeight / zoom;
  const shortSideOccupancy = isPortrait ? rawW / actualViewW : rawH / actualViewH;

  return {
    target,
    position,
    zoom,
    projectedWidth: rawW,
    projectedHeight: rawH,
    shortSideOccupancy,
    isFallbackFullPlatform: false,
  };
}
