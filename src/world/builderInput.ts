import * as THREE from 'three';
import { STAGE_LAYOUT } from '../scene/layout';
import { TimeOfDay } from '../style/palette';
import { BuildToolSelection } from '../ui/buildToolbar';
import {
  canApply,
  CELL_SIZE,
  CellStructure,
  Facing,
  EditValidationResult,
  facingToRadians,
  getCell,
  GRID_COLS,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Z,
  GRID_ROWS,
  gridToWorld,
  JiangnanCell,
  JiangnanWorld,
  WorldEditAction,
  worldToGrid,
} from './grid';
import { BuildingPickup, createPickup, previewMove } from './move';
import {
  resolveBridgePlacement,
  resolveDockContext,
  resolveFootBridgeContext,
  resolvePaifangContext,
} from './resolver';

export interface BuilderInputOptions {
  scene: THREE.Scene;
  getCamera: () => THREE.Camera;
  domElement: HTMLElement;
  overlayContainer: HTMLElement;
  getWorld: () => JiangnanWorld;
  getSelection: () => BuildToolSelection;
  isInteractionBlocked: () => boolean;
  setCameraOrbitEnabled: (enabled: boolean) => void;
  onApplyAction: (
    action: WorldEditAction,
    cell: { col: number; row: number },
  ) => void;
  onPickupHidden: (cells: readonly { col: number; row: number }[]) => void;
  onMoveCommit: (world: JiangnanWorld, cell: { col: number; row: number }, structure: CellStructure) => void;
  onPickupChange: () => void;
  onStrokeStart?: () => void;
  onStrokePaint?: (
    action: WorldEditAction,
    cell: { col: number; row: number },
  ) => void;
  onStrokeEnd?: () => void;
}

export interface BuilderHoverSnapshot {
  col: number;
  row: number;
  valid: boolean;
  reason: string | null;
}

export interface MoveStateSnapshot {
  anchor: { col: number; row: number };
  cells: readonly { col: number; row: number }[];
  turns: number;
  facing: Facing;
}

export interface BuilderInputController {
  cancelPickup: () => boolean;
  rotatePickup: () => boolean;
  getMoveState: () => MoveStateSnapshot | null;
  setEnabled: (enabled: boolean) => void;
  setTheme: (timeOfDay: TimeOfDay) => void;
  refreshPreview: () => void;
  hidePreview: () => void;
  /** Deterministic helper for automated visual verification of hover ghost & tooltip. */
  previewCellForTest: (col: number, row: number) => BuilderHoverSnapshot | null;
  /** Deterministic helper for automated verification of edit application. */
  applyAtCell: (col: number, row: number, forceDemolish?: boolean) => boolean;
  /** Deterministic helper for automated verification of drag-paint strokes. */
  paintStrokeForTest: (cells: ReadonlyArray<{ col: number; row: number }>) => number;
  getHoveredCell: () => BuilderHoverSnapshot | null;
  dispose: () => void;
}

const MAX_CLICK_DRAG_PX = 5;
const GRID_PLANE_Y = STAGE_LAYOUT.houseTerraceY + 0.06;

type GhostKind =
  | 'house'
  | 'teahouse'
  | 'operaStage'
  | 'watersideCorridor'
  | 'pavilionSquare'
  | 'pavilionHexagon'
  | 'pagoda'
  | 'archBridge'
  | 'zigzagBridge'
  | 'flatBridge'
  | 'paifang'
  | 'dock'
  | 'willow'
  | 'peach'
  | 'lotus'
  | 'bamboo'
  | 'taihuRock'
  | 'stoneLantern'
  | 'courtyardWall'
  | 'terrain'
  | 'demolish';

export function isDragPaintSelection(selection: BuildToolSelection): boolean {
  return (
    selection.brush === 'terrain' ||
    (selection.brush === 'house' && selection.houseVariant === 'watersideCorridor')
  );
}

function buildActionForCell(
  selection: BuildToolSelection,
  col: number,
  row: number,
  forceDemolish = false,
): WorldEditAction {
  if (forceDemolish || selection.brush === 'demolish') {
    return { kind: 'clearStructure', col, row };
  }

  if (selection.brush === 'terrain') {
    return {
      kind: 'setTerrain',
      col,
      row,
      terrain: selection.terrainVariant,
    };
  }

  if (selection.brush === 'bridge') {
    if (selection.bridgeVariant === 'archBridge') {
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'archBridge',
          facing: selection.facing,
          spanCells: 2,
        },
      };
    }
    return {
      kind: 'placeStructure',
      col,
      row,
      structure: {
        type: selection.bridgeVariant,
        facing: selection.facing,
      },
    };
  }

  if (selection.brush === 'foliage') {
    if (selection.foliageVariant === 'courtyardWall') {
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'courtyardWall',
          facing: selection.facing,
          wallWindow: 'octagon',
        },
      };
    }
    return {
      kind: 'placeStructure',
      col,
      row,
      structure: {
        type: selection.foliageVariant,
        facing: selection.facing,
      },
    };
  }

  // House / Architecture group
  switch (selection.houseVariant) {
    case 'cottage1F':
    case 'balcony2F':
    case 'shopResidence':
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'house',
          facing: selection.facing,
          houseVariant: selection.houseVariant,
          spanCells: 1,
        },
      };
    case 'teahouse':
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'teahouse',
          facing: selection.facing,
        },
      };
    case 'operaStage':
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'operaStage',
          facing: selection.facing,
        },
      };
    case 'watersideCorridor':
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'watersideCorridor',
          facing: selection.facing,
        },
      };
    case 'pavilionSquare':
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'pavilion',
          facing: selection.facing,
          pavilionVariant: 'square',
        },
      };
    case 'pavilionHexagon':
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'pavilion',
          facing: selection.facing,
          pavilionVariant: 'hexagon',
        },
      };
    case 'pagoda':
      return {
        kind: 'placeStructure',
        col,
        row,
        structure: {
          type: 'pagoda',
          facing: selection.facing,
        },
      };
  }
}

function validatePreviewAction(
  world: JiangnanWorld,
  action: WorldEditAction,
): EditValidationResult {
  const base = canApply(world, action);
  if (!base.ok) {
    return base;
  }
  if (action.kind === 'setTerrain') {
    const cell = getCell(world, action.col, action.row);
    if (cell && cell.terrain === action.terrain) {
      return { ok: false, reason: '该格已是当前地形' };
    }
  }
  return base;
}

function getGhostKind(
  selection: BuildToolSelection,
  cell: JiangnanCell,
): GhostKind {
  if (selection.brush === 'terrain') {
    return 'terrain';
  }
  if (selection.brush === 'demolish') {
    return 'demolish';
  }
  if (selection.brush === 'bridge') {
    return selection.bridgeVariant;
  }
  if (selection.brush === 'foliage') {
    return selection.foliageVariant;
  }
  switch (selection.houseVariant) {
    case 'cottage1F':
    case 'balcony2F':
    case 'shopResidence':
      return cell.terrain === 'islet' ? 'pagoda' : 'house';
    case 'teahouse':
      return 'teahouse';
    case 'operaStage':
      return 'operaStage';
    case 'watersideCorridor':
      return 'watersideCorridor';
    case 'pavilionSquare':
      return 'pavilionSquare';
    case 'pavilionHexagon':
      return 'pavilionHexagon';
    case 'pagoda':
      return 'pagoda';
  }
}

function createInkGridOverlay(): {
  lines: THREE.LineSegments;
  material: THREE.LineBasicMaterial;
} {
  const width = GRID_COLS * CELL_SIZE;
  const depth = GRID_ROWS * CELL_SIZE;
  const x0 = GRID_ORIGIN_X;
  const z0 = GRID_ORIGIN_Z;
  const y = GRID_PLANE_Y;

  const positions: number[] = [];
  for (let c = 0; c <= GRID_COLS; c += 1) {
    const x = x0 + c * CELL_SIZE;
    positions.push(x, y, z0, x, y, z0 + depth);
  }
  for (let r = 0; r <= GRID_ROWS; r += 1) {
    const z = z0 + r * CELL_SIZE;
    positions.push(x0, y, z, x0 + width, y, z);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

  const material = new THREE.LineBasicMaterial({
    color: '#2e3c3f',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  const lines = new THREE.LineSegments(geo, material);
  lines.name = 'jiangnan-build-grid';
  lines.userData.inkOutlineExclude = true;
  lines.visible = false;
  lines.renderOrder = 2;
  return { lines, material };
}

/**
 * Reusable pool of ghost preview silhouettes for all 21 Jiangnan styles (plus 2-cell teahouse
 * footprint & demolish X), sharing one translucent material set — zero allocation during hover.
 */
function createGhostPool(): {
  root: THREE.Group;
  footprintGroup: THREE.Group;
  fillMat: THREE.MeshStandardMaterial;
  frameMat: THREE.LineBasicMaterial;
  padMat: THREE.MeshBasicMaterial;
  variants: Record<GhostKind, THREE.Group>;
  dispose: () => void;
} {
  const root = new THREE.Group();
  root.name = 'jiangnan-build-ghost';
  root.userData.inkOutlineExclude = true;
  root.visible = false;

  const fillMat = new THREE.MeshStandardMaterial({
    color: '#3c6e68',
    emissive: new THREE.Color('#274a46'),
    emissiveIntensity: 0.28,
    roughness: 0.72,
    metalness: 0,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const frameMat = new THREE.LineBasicMaterial({
    color: '#2a5a54',
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });

  const padMat = new THREE.MeshBasicMaterial({
    color: '#3c6e68',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const addBox = (
    parent: THREE.Group,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), fillMat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const addCyl = (
    parent: THREE.Group,
    rt: number,
    rb: number,
    h: number,
    segs: number,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rt, rb, h, segs)), fillMat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // Shared scalable cell footprint frame + ground wash (scales to 2x1 for teahouse!)
  const footprintGroup = new THREE.Group();
  const half = CELL_SIZE * 0.48;
  const frameGeo = trackGeo(new THREE.BufferGeometry());
  frameGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -half, 0.08, -half,
        half, 0.08, -half,
        half, 0.08, half,
        -half, 0.08, half,
        -half, 0.08, -half,
      ],
      3,
    ),
  );
  const frameLine = new THREE.Line(frameGeo, frameMat);
  footprintGroup.add(frameLine);

  const padGeo = trackGeo(new THREE.PlaneGeometry(CELL_SIZE * 0.94, CELL_SIZE * 0.94));
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.rotation.x = -Math.PI / 2;
  padMesh.position.y = 0.05;
  footprintGroup.add(padMesh);
  root.add(footprintGroup);

  // 1. Standard 1-cell house silhouette
  const houseGroup = new THREE.Group();
  addBox(houseGroup, 5.2, 4.2, 3.8, 0, 2.1, 0);
  const hRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.8, 1.5, 4)), fillMat);
  hRoof.rotation.y = Math.PI / 4;
  hRoof.scale.set(1.12, 1, 0.85);
  hRoof.position.y = 4.95;
  houseGroup.add(hRoof);
  root.add(houseGroup);

  // 2. 2-cell Teahouse silhouette (matches actual 2-cell ridge span + protruding timber balcony)
  const teahouseGroup = new THREE.Group();
  addBox(teahouseGroup, 8.2, 5.0, 4.2, 0, 2.5, 0);
  addBox(teahouseGroup, 8.0, 0.35, 1.4, 0, 2.75, 2.5);
  const thRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.8, 1.7, 4)), fillMat);
  thRoof.rotation.y = Math.PI / 4;
  thRoof.scale.set(1.36, 1, 0.82);
  thRoof.position.y = 5.85;
  teahouseGroup.add(thRoof);
  root.add(teahouseGroup);

  // 3. Opera stage silhouette (stone base + 4 columns + hip-and-gable roof)
  const operaStageGroup = new THREE.Group();
  addBox(operaStageGroup, 5.6, 0.65, 4.7, 0, 0.32, 0);
  for (const sx of [-2.3, 2.3]) {
    for (const sz of [-1.6, 1.6]) {
      addCyl(operaStageGroup, 0.14, 0.16, 3.2, 8, sx, 2.25, sz);
    }
  }
  const stRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.4, 1.85, 4)), fillMat);
  stRoof.rotation.y = Math.PI / 4;
  stRoof.scale.set(1.06, 1, 0.86);
  stRoof.position.y = 4.65;
  operaStageGroup.add(stRoof);
  root.add(operaStageGroup);

  // 4. Waterside corridor silhouette (6m flush barrel-vault roof + stilts + bench)
  const corridorGroup = new THREE.Group();
  addBox(corridorGroup, CELL_SIZE, 0.3, 3.0, 0, 0.15, 0);
  for (const sx of [-2.75, 2.75]) {
    for (const sz of [-1.2, 1.2]) {
      addBox(corridorGroup, 0.18, 3.3, 0.18, sx, 1.85, sz);
    }
  }
  const barrel = addCyl(corridorGroup, 1.8, 1.8, CELL_SIZE, 12, 0, 3.45, 0);
  barrel.rotation.z = Math.PI / 2;
  barrel.scale.set(0.56, 1, 1);
  root.add(corridorGroup);

  // 5 & 6. Square & Hexagonal pavilions
  const buildPavilionGhost = (sides: 4 | 6): THREE.Group => {
    const g = new THREE.Group();
    addCyl(g, 2.8, 2.95, 0.32, sides, 0, 0.16, 0);
    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * Math.PI * 2 + (sides === 4 ? Math.PI / 4 : Math.PI / 6);
      addCyl(g, 0.11, 0.13, 3.0, 8, Math.cos(a) * 2.05, 1.8, Math.sin(a) * 2.05);
    }
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.35, 1.9, sides)), fillMat);
    roof.rotation.y = sides === 4 ? Math.PI / 4 : Math.PI / 6;
    roof.position.y = 4.2;
    g.add(roof);
    return g;
  };
  const pavSquareGroup = buildPavilionGhost(4);
  const pavHexGroup = buildPavilionGhost(6);
  root.add(pavSquareGroup, pavHexGroup);

  // 7. Pagoda silhouette (multi-tier tapered octagonal)
  const pagodaGroup = new THREE.Group();
  addCyl(pagodaGroup, 3.0, 3.4, 1.0, 8, 0, 0.5, 0);
  for (let i = 0; i < 5; i += 1) {
    const t = i / 4;
    const r = 2.35 - t * 0.9;
    addCyl(pagodaGroup, r * 0.92, r, 1.8, 8, 0, 1.85 + i * 2.05, 0);
    const eave = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(r + 1.05, 0.72, 8)), fillMat);
    eave.position.y = 2.72 + i * 2.05;
    pagodaGroup.add(eave);
  }
  addCyl(pagodaGroup, 0.06, 0.18, 2.6, 8, 0, 12.6, 0);
  root.add(pagodaGroup);

  // 8. Arch bridge silhouette
  const archBridgeGroup = new THREE.Group();
  const deckGeo = trackGeo(new THREE.BoxGeometry(10.8, 0.55, 3.6));
  const posAttr = deckGeo.attributes.position;
  if (posAttr) {
    for (let i = 0; i < posAttr.count; i += 1) {
      const px = posAttr.getX(i);
      const norm = px / 5.4;
      posAttr.setY(i, posAttr.getY(i) + (1 - norm * norm) * 2.15 + 0.85);
    }
    deckGeo.computeVertexNormals();
  }
  archBridgeGroup.add(new THREE.Mesh(deckGeo, fillMat));
  root.add(archBridgeGroup);

  // 9. Zigzag bridge silhouette (6m along local X)
  const zigzagGroup = new THREE.Group();
  addBox(zigzagGroup, 1.1, 0.25, 1.66, -2.45, STAGE_LAYOUT.bankTopY, 0);
  addBox(zigzagGroup, 1.1, 0.25, 1.66, 2.45, STAGE_LAYOUT.bankTopY, 0);
  addBox(zigzagGroup, 1.7, 0.25, 1.7, -0.98, STAGE_LAYOUT.bankTopY, 0.96);
  addBox(zigzagGroup, 1.7, 0.25, 1.7, 0.98, STAGE_LAYOUT.bankTopY, -0.96);
  const zzMid = addBox(zigzagGroup, 2.8, 0.24, 1.5, 0, STAGE_LAYOUT.bankTopY, 0);
  zzMid.rotation.y = Math.PI / 4;
  root.add(zigzagGroup);

  // 10. Flat stone bridge silhouette (6m along local X)
  const flatBridgeGroup = new THREE.Group();
  addBox(flatBridgeGroup, CELL_SIZE, 0.28, 2.28, 0, STAGE_LAYOUT.bankTopY, 0);
  addBox(flatBridgeGroup, 0.4, 1.6, 2.2, -2.05, STAGE_LAYOUT.bankTopY - 0.8, 0);
  addBox(flatBridgeGroup, 0.4, 1.6, 2.2, 2.05, STAGE_LAYOUT.bankTopY - 0.8, 0);
  root.add(flatBridgeGroup);

  // 11. Paifang silhouette (4 pillars along local X, walk along local Z)
  const paifangGroup = new THREE.Group();
  for (const [px, h] of [[-2.44, 3.6], [-1.2, 4.5], [1.2, 4.5], [2.44, 3.6]] as const) {
    addBox(paifangGroup, 0.28, h, 0.28, px, h * 0.5, 0);
  }
  addBox(paifangGroup, 3.1, 0.65, 1.35, 0, 4.65, 0);
  addBox(paifangGroup, 1.6, 0.55, 1.1, -1.9, 3.7, 0);
  addBox(paifangGroup, 1.6, 0.55, 1.1, 1.9, 3.7, 0);
  root.add(paifangGroup);

  // 12. Wooden & stone dock silhouette (bank at -Z, pier extending to +Z)
  const dockGroup = new THREE.Group();
  addBox(dockGroup, 3.5, 1.2, 1.35, 0, 0.55, -2.32);
  addBox(dockGroup, 3.46, 0.22, 4.04, 0, 0.72, 0.34);
  for (const sx of [-1.48, 1.48]) {
    addCyl(dockGroup, 0.14, 0.15, 1.8, 8, sx, 0.55, 2.1);
  }
  root.add(dockGroup);

  // 13. Willow silhouette
  const willowGroup = new THREE.Group();
  addCyl(willowGroup, 0.16, 0.28, 3.1, 7, 0, 1.55, 0);
  const wCrown = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.1, 10, 8)), fillMat);
  wCrown.scale.set(1.1, 0.9, 1.1);
  wCrown.position.y = 3.5;
  willowGroup.add(wCrown);
  root.add(willowGroup);

  // 14. Peach silhouette
  const peachGroup = new THREE.Group();
  addCyl(peachGroup, 0.14, 0.24, 2.2, 7, 0, 1.1, 0);
  const pCrown = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.75, 10, 8)), fillMat);
  pCrown.scale.set(1.15, 0.78, 1.15);
  pCrown.position.y = 2.85;
  peachGroup.add(pCrown);
  root.add(peachGroup);

  // 15. Lotus silhouette
  const lotusGroup = new THREE.Group();
  addCyl(lotusGroup, 1.65, 1.65, 0.1, 14, 0, 0.08, 0);
  addCyl(lotusGroup, 0.45, 0.18, 0.52, 8, 0, 0.35, 0);
  root.add(lotusGroup);

  // 16. Bamboo grove silhouette
  const bambooGroup = new THREE.Group();
  for (const [bx, bz, h] of [[-0.9, -0.5, 5.2], [0.2, -0.7, 5.8], [0.95, 0.1, 4.9], [-0.4, 0.75, 5.4], [0.55, 0.8, 4.6]] as const) {
    addCyl(bambooGroup, 0.07, 0.09, h, 6, bx, h * 0.5, bz);
  }
  root.add(bambooGroup);

  // 17. Taihu rockery silhouette
  const taihuGroup = new THREE.Group();
  addCyl(taihuGroup, 1.45, 1.6, 0.26, 8, 0, 0.13, 0);
  const rMain = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.15, 0)), fillMat);
  rMain.scale.set(0.9, 1.65, 0.75);
  rMain.position.set(-0.15, 1.75, 0);
  taihuGroup.add(rMain);
  const rSide = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.75, 0)), fillMat);
  rSide.position.set(0.95, 0.95, 0.2);
  taihuGroup.add(rSide);
  root.add(taihuGroup);

  // 18. Stone lantern silhouette
  const lanternGroup = new THREE.Group();
  addCyl(lanternGroup, 0.55, 0.65, 0.36, 6, 0, 0.18, 0);
  addCyl(lanternGroup, 0.18, 0.21, 1.0, 6, 0, 0.85, 0);
  addCyl(lanternGroup, 0.38, 0.38, 0.52, 6, 0, 1.68, 0);
  const lRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.76, 0.46, 6)), fillMat);
  lRoof.position.y = 2.25;
  lanternGroup.add(lRoof);
  root.add(lanternGroup);

  // 19. Courtyard lattice wall silhouette
  const wallGroup = new THREE.Group();
  addBox(wallGroup, 5.4, 2.6, 0.42, 0, 1.3, 0);
  addBox(wallGroup, 5.7, 0.22, 0.78, 0, 2.7, 0);
  root.add(wallGroup);

  // 20. Terrain tile silhouette
  const terrainGroup = new THREE.Group();
  addBox(terrainGroup, CELL_SIZE * 0.92, 0.24, CELL_SIZE * 0.92, 0, 0.12, 0);
  root.add(terrainGroup);

  // 21. Demolish X silhouette
  const demolishGroup = new THREE.Group();
  const xBarGeo = trackGeo(new THREE.BoxGeometry(CELL_SIZE * 0.78, 0.18, 0.36));
  const xA = new THREE.Mesh(xBarGeo, fillMat);
  xA.position.y = 0.28;
  xA.rotation.y = Math.PI / 4;
  const xB = new THREE.Mesh(xBarGeo, fillMat);
  xB.position.y = 0.28;
  xB.rotation.y = -Math.PI / 4;
  demolishGroup.add(xA, xB);
  root.add(demolishGroup);

  const variants: Record<GhostKind, THREE.Group> = {
    house: houseGroup,
    teahouse: teahouseGroup,
    operaStage: operaStageGroup,
    watersideCorridor: corridorGroup,
    pavilionSquare: pavSquareGroup,
    pavilionHexagon: pavHexGroup,
    pagoda: pagodaGroup,
    archBridge: archBridgeGroup,
    zigzagBridge: zigzagGroup,
    flatBridge: flatBridgeGroup,
    paifang: paifangGroup,
    dock: dockGroup,
    willow: willowGroup,
    peach: peachGroup,
    lotus: lotusGroup,
    bamboo: bambooGroup,
    taihuRock: taihuGroup,
    stoneLantern: lanternGroup,
    courtyardWall: wallGroup,
    terrain: terrainGroup,
    demolish: demolishGroup,
  };

  for (const group of Object.values(variants)) {
    group.visible = false;
  }

  const dispose = (): void => {
    for (const geo of geometries) {
      geo.dispose();
    }
    fillMat.dispose();
    frameMat.dispose();
    padMat.dispose();
  };

  return { root, footprintGroup, fillMat, frameMat, padMat, variants, dispose };
}

/**
 * Three.js Raycaster grid picker, ink grid overlay, pooled 21-style translucent ghost preview,
 * and OrbitControls-safe click / drag-paint interaction.
 */
export function createBuilderInput(
  options: BuilderInputOptions,
): BuilderInputController {
  const {
    scene,
    getCamera,
    domElement,
    overlayContainer,
    getWorld,
    getSelection,
    isInteractionBlocked,
    setCameraOrbitEnabled,
    onApplyAction,
    onStrokeStart,
    onStrokePaint,
    onStrokeEnd,
  } = options;

  const gridOverlay = createInkGridOverlay();
  scene.add(gridOverlay.lines);

  const ghost = createGhostPool();
  scene.add(ghost.root);
  // Extra silhouettes share the original pool's geometry/materials and only exist while carrying a run.
  const moveGhosts: Array<typeof ghost> = [];
  const clearMoveGhosts = (): void => {
    for (const g of moveGhosts) scene.remove(g.root);
    moveGhosts.length = 0;
  };
  const addMoveGhost = (): void => {
    const root = ghost.root.clone(true);
    const variants = { ...ghost.variants };
    for (const kind of Object.keys(variants) as GhostKind[]) {
      variants[kind] = root.children[ghost.root.children.indexOf(ghost.variants[kind])] as THREE.Group;
    }
    const copy = { ...ghost, root, variants, footprintGroup: root.children[0] as THREE.Group };
    moveGhosts.push(copy);
    scene.add(root);
  };

  // Floating invalid-reason tooltip (strictly textContent to prevent XSS)
  const hintEl = document.createElement('div');
  hintEl.className = 'ink-build-hint';
  hintEl.setAttribute('role', 'status');
  hintEl.setAttribute('aria-live', 'polite');
  hintEl.hidden = true;
  overlayContainer.appendChild(hintEl);

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const gridPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GRID_PLANE_Y);
  const hitPoint = new THREE.Vector3();
  const projectVec = new THREE.Vector3();

  let pickup: BuildingPickup | null = null;
  let moveTurns = 0;
  let grabOffset = { col: 0, row: 0 };
  let enabled = false;
  let currentTheme: TimeOfDay = 'day';
  let hovered: BuilderHoverSnapshot | null = null;
  let lastClientX = 0;
  let lastClientY = 0;
  let hasPointerPos = false;

  let pointerDownInfo: {
    x: number;
    y: number;
    button: number;
    pointerId: number;
  } | null = null;

  let activeStroke: {
    pointerId: number;
    visited: Set<string>;
  } | null = null;

  const hidePreview = (): void => {
    ghost.root.visible = false;
    for (const g of moveGhosts) g.root.visible = false;
    hintEl.hidden = true;
    hovered = null;
  };

  const endActiveStroke = (): void => {
    if (!activeStroke) {
      return;
    }
    activeStroke = null;
    setCameraOrbitEnabled(true);
    onStrokeEnd?.();
  };

  const positionHintNear = (clientX: number, clientY: number): void => {
    const pad = 16;
    const clampedX = Math.max(pad, Math.min(window.innerWidth - 220, clientX + 14));
    const clampedY = Math.max(64, Math.min(window.innerHeight - 130, clientY - 12));
    hintEl.style.left = `${clampedX}px`;
    hintEl.style.top = `${clampedY}px`;
  };

  const cancelPickup = (): boolean => {
    if (!pickup) return false;
    pickup = null;
    moveTurns = 0;
    pointerDownInfo = null;
    options.onPickupHidden([]);
    clearMoveGhosts();
    hidePreview();
    options.onPickupChange();
    return true;
  };

  const getMoveState = (): MoveStateSnapshot | null => pickup ? {
    anchor: pickup.anchor, cells: pickup.cells, turns: moveTurns,
    facing: (['N', 'E', 'S', 'W'] as const)[
      ((['N', 'E', 'S', 'W'] as readonly Facing[]).indexOf(pickup.sources[0]!.structure.facing ?? 'S') + moveTurns) % 4]!,
  } : null;

  const updateGhostForCell = (
    col: number,
    row: number,
    hintScreenPos?: { x: number; y: number },
  ): BuilderHoverSnapshot | null => {
    const world = getWorld();
    const selection = getSelection();
    if (pickup && (world !== pickup.world || selection.brush !== 'move')) cancelPickup();
    const cell = getCell(world, col, row);
    if (!cell) { hidePreview(); return null; }
    hidePreview();
    let validation: EditValidationResult;
    let actions: readonly WorldEditAction[];
    let previewWorld = world;
    if (selection.brush === 'move') {
      if (!pickup) {
        // No demolition ghost while choosing the source, especially over an implicit tea cell.
        hovered = { col, row, valid: createPickup(world, col, row) !== null, reason: null };
        return hovered;
      }
      const preview = previewMove(pickup, col - grabOffset.col, row - grabOffset.row, moveTurns);
      validation = preview;
      actions = preview.actions;
      previewWorld = preview.ok ? preview.world : pickup.clearedWorld;
    } else {
      const action = buildActionForCell(selection, col, row);
      validation = validatePreviewAction(world, action);
      actions = [action];
    }

    const views = [ghost, ...moveGhosts];
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i]!;
      const view = views[i]!;
      const structure = action.kind === 'placeStructure' ? action.structure : null;
      const targetCell = getCell(world, action.col, action.row) ?? cell;
      const kind: GhostKind = structure
        ? structure.type === 'pavilion'
          ? structure.pavilionVariant === 'hexagon' ? 'pavilionHexagon' : 'pavilionSquare'
          : structure.type === 'house' && targetCell.terrain === 'islet' ? 'pagoda'
          : structure.type as GhostKind
        : getGhostKind(selection, targetCell);
      const facing = structure?.facing ?? selection.facing;
      const pos = gridToWorld(world, action.col, action.row);
      let x = pos.x + (structure?.offsetX ?? 0), z = pos.z + (structure?.offsetZ ?? 0);
      let baseY = targetCell.terrain === 'water' ? STAGE_LAYOUT.waterY + 0.05
        : targetCell.terrain === 'islet' ? STAGE_LAYOUT.pagodaIslet.topY : STAGE_LAYOUT.houseTerraceY;
      for (const [k, group] of Object.entries(view.variants)) group.visible = k === kind;
      view.footprintGroup.scale.set(1, 1, 1);
      view.footprintGroup.position.set(0, 0, 0);
      const active = view.variants[kind];
      active.scale.set(1, 1, 1);
      active.rotation.y = facingToRadians(facing);
      if (kind === 'archBridge') {
        const est = resolveBridgePlacement(previewWorld, action.col, action.row, facing);
        if (structure?.offsetX === undefined && structure?.offsetZ === undefined) { x = est.x; z = est.z; }
        active.rotation.y = est.rotY;
        active.scale.set(est.spanCells === 1 ? 0.58 : 1, 1, est.spanCells === 1 ? 0.86 : 1);
        baseY = STAGE_LAYOUT.waterY + 0.05;
      } else if (kind === 'zigzagBridge' || kind === 'flatBridge') {
        active.rotation.y = resolveFootBridgeContext(previewWorld, action.col, action.row, facing).rotY;
        baseY = STAGE_LAYOUT.waterY + 0.05;
      } else if (kind === 'paifang') {
        active.rotation.y = resolvePaifangContext(previewWorld, action.col, action.row, facing).rotY;
      } else if (kind === 'dock') {
        active.rotation.y = resolveDockContext(previewWorld, action.col, action.row, facing).rotY;
        baseY = STAGE_LAYOUT.waterY + 0.05;
      } else if (kind === 'teahouse') {
        const ns = facing === 'N' || facing === 'S';
        x += ns ? CELL_SIZE / 2 : 0; z += ns ? 0 : CELL_SIZE / 2;
        view.footprintGroup.scale.set(ns ? 2 : 1, 1, ns ? 1 : 2);
      } else if (kind === 'house' && structure?.spanCells === 2) {
        active.scale.x = 2;
      }
      view.root.position.set(x, baseY, z);
      view.root.visible = true;
    }
    const night = currentTheme === 'night';
    const demolish = selection.brush === 'demolish';
    const color = !validation.ok || demolish ? '#c85a4d' : night ? '#6cb2a8' : '#3c6e68';
    ghost.fillMat.color.set(color);
    ghost.fillMat.emissive.set(!validation.ok || demolish ? '#842c22' : '#244743');
    ghost.fillMat.opacity = validation.ok ? 0.48 : 0.42;
    ghost.frameMat.color.set(!validation.ok ? '#b84438' : color);
    ghost.padMat.color.set(color);
    ghost.padMat.opacity = validation.ok ? 0.18 : 0.22;
    if (!validation.ok) {
      hintEl.textContent = validation.reason ?? '此处暂不可营造';
      hintEl.hidden = false;
      if (hintScreenPos) positionHintNear(hintScreenPos.x, hintScreenPos.y);
      else {
        projectVec.copy(ghost.root.position).project(getCamera());
        positionHintNear((projectVec.x * 0.5 + 0.5) * window.innerWidth, (-projectVec.y * 0.5 + 0.5) * window.innerHeight);
      }
    }
    hovered = { col, row, valid: validation.ok, reason: validation.ok ? null : validation.reason ?? null };
    return hovered;
  };

  const rotatePickup = (): boolean => {
    if (!pickup) return false;
    moveTurns = (moveTurns + 1) % 4;
    if (hovered) updateGhostForCell(hovered.col, hovered.row);
    options.onPickupChange();
    return true;
  };

  const pickCellFromClientPos = (
    clientX: number,
    clientY: number,
  ): { col: number; row: number } | null => {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, getCamera());
    const hit = raycaster.ray.intersectPlane(gridPlane, hitPoint);
    if (!hit) {
      return null;
    }
    return worldToGrid(getWorld(), hit.x, hit.z);
  };

  const tryPaintStrokeCell = (col: number, row: number): boolean => {
    if (!activeStroke) {
      return false;
    }
    const key = `${col},${row}`;
    if (activeStroke.visited.has(key)) {
      return false;
    }
    activeStroke.visited.add(key);

    const world = getWorld();
    const action = buildActionForCell(getSelection(), col, row, false);
    const validation = validatePreviewAction(world, action);
    if (!validation.ok) {
      return false;
    }
    if (onStrokePaint) {
      onStrokePaint(action, { col, row });
    } else {
      onApplyAction(action, { col, row });
    }
    return true;
  };

  const applyAtCell = (
    col: number,
    row: number,
    forceDemolish = false,
  ): boolean => {
    if (isInteractionBlocked()) { cancelPickup(); return false; }
    if (getSelection().brush === 'move') {
      if (forceDemolish) return cancelPickup();
      if (!pickup) {
        pickup = createPickup(getWorld(), col, row);
        if (!pickup) return false;
        grabOffset = { col: col - pickup.anchor.col, row: row - pickup.anchor.row };
        moveTurns = 0;
        for (let i = 1; i < pickup.sources.length; i++) addMoveGhost();
        options.onPickupHidden(pickup.cells);
        options.onPickupChange();
        updateGhostForCell(col, row);
        return true;
      }
      if (getWorld() !== pickup.world) { cancelPickup(); return false; }
      const result = previewMove(pickup, col - grabOffset.col, row - grabOffset.row, moveTurns);
      if (!result.ok) { updateGhostForCell(col, row); return false; }
      const original = pickup.world;
      const first = result.actions[0]!;
      cancelPickup();
      if (result.world !== original) options.onMoveCommit(result.world, first, first.structure);
      return true;
    }
    const world = getWorld();
    const action = buildActionForCell(getSelection(), col, row, forceDemolish);
    const validation = validatePreviewAction(world, action);
    if (!validation.ok) {
      if (enabled && !isInteractionBlocked()) {
        const reason = validation.reason ?? '此处暂不可营造';
        hintEl.textContent = reason;
        hintEl.hidden = false;
        if (hasPointerPos) {
          positionHintNear(lastClientX, lastClientY);
        }
      }
      return false;
    }
    onApplyAction(action, { col, row });
    hidePreview();
    return true;
  };

  const paintStrokeForTest = (
    cells: ReadonlyArray<{ col: number; row: number }>,
  ): number => {
    let painted = 0;
    activeStroke = { pointerId: -1, visited: new Set() };
    onStrokeStart?.();
    try {
      for (const c of cells) {
        if (tryPaintStrokeCell(c.col, c.row)) {
          painted += 1;
        }
      }
    } finally {
      activeStroke = null;
      onStrokeEnd?.();
    }
    return painted;
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!enabled) {
      return;
    }
    if (isInteractionBlocked()) {
      endActiveStroke();
      cancelPickup();
      hidePreview();
      return;
    }
    lastClientX = event.clientX;
    lastClientY = event.clientY;
    hasPointerPos = true;

    const picked = pickCellFromClientPos(event.clientX, event.clientY);
    if (activeStroke && event.pointerId === activeStroke.pointerId) {
      if (picked) {
        tryPaintStrokeCell(picked.col, picked.row);
        updateGhostForCell(picked.col, picked.row, {
          x: event.clientX,
          y: event.clientY,
        });
      }
      return;
    }

    if (!picked) {
      hidePreview();
      return;
    }
    updateGhostForCell(picked.col, picked.row, {
      x: event.clientX,
      y: event.clientY,
    });
  };

  // Capture-phase pointerdown intercepts drag-paint strokes on valid grid cells BEFORE OrbitControls starts rotating!
  const onPointerDownCapture = (event: PointerEvent): void => {
    if (!enabled || isInteractionBlocked()) {
      pointerDownInfo = null;
      return;
    }
    if (event.button !== 0 && event.button !== 2) {
      pointerDownInfo = null;
      return;
    }

    const selection = getSelection();
    if (selection.brush === 'move' && pickup) {
      // A carried model owns the click; OrbitControls must not start a competing pan/rotate.
      event.stopPropagation();
      event.preventDefault();
    }
    if (event.button === 0 && isDragPaintSelection(selection)) {
      const picked = pickCellFromClientPos(event.clientX, event.clientY);
      if (picked) {
        // Started on a valid grid cell with a drag-paint brush: pause OrbitControls & start single-undo stroke
        event.stopPropagation();
        pointerDownInfo = null;
        setCameraOrbitEnabled(false);
        activeStroke = {
          pointerId: event.pointerId,
          visited: new Set(),
        };
        onStrokeStart?.();
        tryPaintStrokeCell(picked.col, picked.row);
        updateGhostForCell(picked.col, picked.row, {
          x: event.clientX,
          y: event.clientY,
        });
        return;
      }
      // Started on blank Xuan paper outside diorama: let OrbitControls rotate freely!
    }

    pointerDownInfo = {
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      pointerId: event.pointerId,
    };
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (activeStroke && event.pointerId === activeStroke.pointerId) {
      endActiveStroke();
      return;
    }

    if (!enabled || isInteractionBlocked() || !pointerDownInfo) {
      pointerDownInfo = null;
      return;
    }
    const down = pointerDownInfo;
    pointerDownInfo = null;

    if (event.pointerId !== down.pointerId || event.button !== down.button) {
      return;
    }

    // Strict <= 5px drag threshold for BOTH left-click place and right-click remove
    const dist = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    if (dist > MAX_CLICK_DRAG_PX) {
      return;
    }

    lastClientX = event.clientX;
    lastClientY = event.clientY;
    hasPointerPos = true;

    if (getSelection().brush === 'move' && event.button === 2) { cancelPickup(); return; }
    const picked = pickCellFromClientPos(event.clientX, event.clientY);
    if (!picked) return;

    const forceDemolish = event.button === 2;
    applyAtCell(picked.col, picked.row, forceDemolish);
  };

  const onPointerCancel = (): void => {
    pointerDownInfo = null;
    endActiveStroke();
  };

  const onWindowBlur = (): void => {
    cancelPickup();
    pointerDownInfo = null;
    endActiveStroke();
  };

  const onPointerLeave = (): void => {
    pointerDownInfo = null;
    if (!activeStroke) {
      hidePreview();
    }
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (enabled) {
      event.preventDefault();
    }
  };

  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerdown', onPointerDownCapture, true);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('blur', onWindowBlur);
  domElement.addEventListener('pointerleave', onPointerLeave);
  domElement.addEventListener('contextmenu', onContextMenu);

  const setTheme = (timeOfDay: TimeOfDay): void => {
    currentTheme = timeOfDay;
    hintEl.dataset.theme = timeOfDay;
    if (timeOfDay === 'night') {
      gridOverlay.material.color.set('#b8cdd6');
      gridOverlay.material.opacity = 0.2;
    } else if (timeOfDay === 'dusk') {
      gridOverlay.material.color.set('#4c3d38');
      gridOverlay.material.opacity = 0.2;
    } else {
      gridOverlay.material.color.set('#2e3c3f');
      gridOverlay.material.opacity = 0.22;
    }
    if (enabled && hovered && !isInteractionBlocked()) {
      updateGhostForCell(
        hovered.col,
        hovered.row,
        hasPointerPos ? { x: lastClientX, y: lastClientY } : undefined,
      );
    }
  };

  const setEnabled = (nextEnabled: boolean): void => {
    enabled = nextEnabled;
    gridOverlay.lines.visible = nextEnabled;
    if (!nextEnabled) {
      cancelPickup();
      pointerDownInfo = null;
      endActiveStroke();
      hidePreview();
    }
  };

  const refreshPreview = (): void => {
    if (!enabled || isInteractionBlocked()) {
      cancelPickup();
      hidePreview();
      return;
    }
    if (hovered) {
      updateGhostForCell(
        hovered.col,
        hovered.row,
        hasPointerPos ? { x: lastClientX, y: lastClientY } : undefined,
      );
    }
  };

  const previewCellForTest = (
    col: number,
    row: number,
  ): BuilderHoverSnapshot | null => {
    if (!enabled || isInteractionBlocked()) {
      cancelPickup();
      hidePreview();
      return null;
    }
    return updateGhostForCell(col, row);
  };

  const dispose = (): void => {
    cancelPickup();
    endActiveStroke();
    domElement.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerdown', onPointerDownCapture, true);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('blur', onWindowBlur);
    domElement.removeEventListener('pointerleave', onPointerLeave);
    domElement.removeEventListener('contextmenu', onContextMenu);

    scene.remove(gridOverlay.lines);
    gridOverlay.lines.geometry.dispose();
    gridOverlay.material.dispose();

    scene.remove(ghost.root);
    ghost.dispose();

    hintEl.remove();
  };

  return {
    cancelPickup,
    rotatePickup,
    getMoveState,
    setEnabled,
    setTheme,
    refreshPreview,
    hidePreview,
    previewCellForTest,
    applyAtCell,
    paintStrokeForTest,
    getHoveredCell: () => hovered,
    dispose,
  };
}
