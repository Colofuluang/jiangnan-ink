import { CELL_SIZE, GRID_COLS, GRID_ROWS, GRID_ORIGIN_X, GRID_ORIGIN_Z } from '../world/grid';

/**
 * Canonical spatial layout for the Jiangnan water-town stage.
 * Step 2 houses and the distant octagonal pagoda snap directly onto these plots.
 */
export const STAGE_LAYOUT = {
  waterY: 0,
  riverBedY: -1.7,
  canalHalfWidth: 6.0,
  canalLength: 92,
  bankTopY: 1.35,
  promenadeWidth: 5.5,
  houseTerraceY: 1.42,
  bridgeZ: 0,
  bankZMin: -36,
  bankZMax: 48,
  westHousePlot: {
    xMin: -28,
    xMax: -11.5,
    zMin: -36,
    zMax: 44,
    y: 1.42,
  },
  eastHousePlot: {
    xMin: 11.5,
    xMax: 28,
    zMin: -36,
    zMax: 44,
    y: 1.42,
  },
  pagodaIslet: {
    x: 11.0,
    z: -54,
    radius: 8.8,
    topY: 1.6,
  },
} as const;

/** Shared finite stage bounds; changing the grid constants updates the stage and cameras. */
export const WORLD_FOOTPRINT = {
  minX: GRID_ORIGIN_X,
  minZ: GRID_ORIGIN_Z,
  maxX: GRID_ORIGIN_X + GRID_COLS * CELL_SIZE,
  maxZ: GRID_ORIGIN_Z + GRID_ROWS * CELL_SIZE,
  width: GRID_COLS * CELL_SIZE,
  depth: GRID_ROWS * CELL_SIZE,
  centerX: GRID_ORIGIN_X + GRID_COLS * CELL_SIZE / 2,
  centerZ: GRID_ORIGIN_Z + GRID_ROWS * CELL_SIZE / 2,
} as const;
