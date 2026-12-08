import * as THREE from 'three';
import { STAGE_LAYOUT } from '../scene/layout';
import { TimeOfDay } from '../style/palette';
import { BuildToolSelection } from '../ui/buildToolbar';
import {
  canApply,
  CELL_SIZE,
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
import { resolveBridgePlacement } from './resolver';

export interface BuilderInputOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  overlayContainer: HTMLElement;
  getWorld: () => JiangnanWorld;
  getSelection: () => BuildToolSelection;
  isInteractionBlocked: () => boolean;
  onApplyAction: (
    action: WorldEditAction,
    cell: { col: number; row: number },
  ) => void;
}

export interface BuilderHoverSnapshot {
  col: number;
  row: number;
  valid: boolean;
  reason: string | null;
}

export interface BuilderInputController {
  setEnabled: (enabled: boolean) => void;
  setTheme: (timeOfDay: TimeOfDay) => void;
  refreshPreview: () => void;
  hidePreview: () => void;
  /** Deterministic helper for automated visual verification of hover ghost & tooltip. */
  previewCellForTest: (col: number, row: number) => BuilderHoverSnapshot | null;
  /** Deterministic helper for automated verification of edit application. */
  applyAtCell: (col: number, row: number, forceDemolish?: boolean) => boolean;
  getHoveredCell: () => BuilderHoverSnapshot | null;
  dispose: () => void;
}

const MAX_CLICK_DRAG_PX = 5;
const GRID_PLANE_Y = STAGE_LAYOUT.houseTerraceY + 0.06;

type GhostKind =
  | 'house'
  | 'pagoda'
  | 'bridge'
  | 'willow'
  | 'peach'
  | 'lotus'
  | 'terrain'
  | 'demolish';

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

  if (selection.brush === 'foliage') {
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

  return {
    kind: 'placeStructure',
    col,
    row,
    structure: {
      type: 'house',
      facing: selection.facing,
      houseVariant: 'front2F',
      spanCells: 1,
    },
  };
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
  if (selection.brush === 'house') {
    return cell.terrain === 'islet' ? 'pagoda' : 'house';
  }
  if (selection.brush === 'bridge') {
    return 'bridge';
  }
  if (selection.brush === 'terrain') {
    return 'terrain';
  }
  if (selection.brush === 'demolish') {
    return 'demolish';
  }
  return selection.foliageVariant;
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
  lines.visible = false;
  lines.renderOrder = 2;
  return { lines, material };
}

/**
 * Creates a reusable pool of ghost preview silhouettes sharing a single translucent
 * MeshStandardMaterial and border LineBasicMaterial — zero allocation during pointermove.
 */
function createGhostPool(): {
  root: THREE.Group;
  fillMat: THREE.MeshStandardMaterial;
  frameMat: THREE.LineBasicMaterial;
  padMat: THREE.MeshBasicMaterial;
  variants: Record<GhostKind, THREE.Group>;
  dispose: () => void;
} {
  const root = new THREE.Group();
  root.name = 'jiangnan-build-ghost';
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

  // Shared cell footprint frame + subtle ground wash
  const half = CELL_SIZE * 0.48;
  const frameGeo = trackGeo(new THREE.BufferGeometry());
  frameGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -half, 0.06, -half, half, 0.06, -half,
        half, 0.06, -half, half, 0.06, half,
        half, 0.06, half, -half, 0.06, half,
        -half, 0.06, half, -half, 0.06, -half,
      ],
      3,
    ),
  );
  const frameLines = new THREE.LineSegments(frameGeo, frameMat);
  frameLines.renderOrder = 4;
  root.add(frameLines);

  const padMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(CELL_SIZE * 0.94, CELL_SIZE * 0.94)),
    padMat,
  );
  padMesh.rotation.x = -Math.PI / 2;
  padMesh.position.y = 0.04;
  padMesh.renderOrder = 3;
  root.add(padMesh);

  // 1. House silhouette (pitched Jiangnan house + horse-head gable profile)
  const houseGroup = new THREE.Group();
  const houseBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.2, 4.4, 5.2)),
    fillMat,
  );
  houseBody.position.y = 2.2;
  houseGroup.add(houseBody);

  const roofPrism = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(3.9, 1.85, 4)),
    fillMat,
  );
  roofPrism.rotation.y = Math.PI / 4;
  roofPrism.scale.set(1.04, 1, 1.04);
  roofPrism.position.y = 5.3;
  houseGroup.add(roofPrism);

  // Small front-facing directional bar so R-rotation is visually unmistakable
  const frontIndicator = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.6, 0.45, 0.65)),
    fillMat,
  );
  frontIndicator.position.set(0, 2.7, 2.85);
  houseGroup.add(frontIndicator);
  root.add(houseGroup);

  // 2. Single-arch bridge silhouette
  const bridgeGroup = new THREE.Group();
  const bridgeArch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(11.2, 1.5, 3.8)),
    fillMat,
  );
  bridgeArch.position.y = 2.15;
  bridgeGroup.add(bridgeArch);

  for (const side of [-1, 1] as const) {
    const abutment = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.8, 2.2, 3.8)),
      fillMat,
    );
    abutment.position.set(side * 5.2, 1.1, 0);
    bridgeGroup.add(abutment);
  }
  root.add(bridgeGroup);

  // 3. Weeping willow silhouette
  const willowGroup = new THREE.Group();
  const willowTrunk = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 3.2, 8)),
    fillMat,
  );
  willowTrunk.position.y = 1.6;
  willowGroup.add(willowTrunk);

  const willowCrown = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(2.1, 12, 10)),
    fillMat,
  );
  willowCrown.scale.set(1.1, 1.15, 1.1);
  willowCrown.position.y = 4.1;
  willowGroup.add(willowCrown);
  root.add(willowGroup);

  // 4. Peach blossom tree silhouette
  const peachGroup = new THREE.Group();
  const peachTrunk = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 8)),
    fillMat,
  );
  peachTrunk.position.y = 1.2;
  peachGroup.add(peachTrunk);

  const peachCrown = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(1.75, 0)),
    fillMat,
  );
  peachCrown.position.y = 3.2;
  peachGroup.add(peachCrown);
  root.add(peachGroup);

  // 5. Lotus pond silhouette
  const lotusGroup = new THREE.Group();
  const lotusDisc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.9, 1.9, 0.16, 16)),
    fillMat,
  );
  lotusDisc.position.y = 0.12;
  lotusGroup.add(lotusDisc);

  const lotusBud = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.42, 0.65, 8)),
    fillMat,
  );
  lotusBud.position.y = 0.48;
  lotusGroup.add(lotusBud);
  root.add(lotusGroup);

  // 6. Terrain slab silhouette
  const terrainGroup = new THREE.Group();
  const terrainBlock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(CELL_SIZE * 0.94, 0.9, CELL_SIZE * 0.94)),
    fillMat,
  );
  terrainBlock.position.y = 0.45;
  terrainGroup.add(terrainBlock);
  root.add(terrainGroup);

  // 7. Demolish X-frame marker
  const demolishGroup = new THREE.Group();
  const crossGeo = trackGeo(new THREE.BufferGeometry());
  const cHalf = CELL_SIZE * 0.32;
  crossGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -cHalf, 0.18, -cHalf, cHalf, 0.18, cHalf,
        -cHalf, 0.18, cHalf, cHalf, 0.18, -cHalf,
      ],
      3,
    ),
  );
  const crossLines = new THREE.LineSegments(crossGeo, frameMat);
  crossLines.renderOrder = 5;
  demolishGroup.add(crossLines);
  root.add(demolishGroup);

  // 8. Seven-story octagonal pagoda silhouette (auto-shown when 'house' hovers an 'islet' cell)
  const pagodaGroup = new THREE.Group();
  const basePlinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.1, 3.4, 1.0, 8)),
    fillMat,
  );
  basePlinth.position.y = 0.5;
  pagodaGroup.add(basePlinth);

  let tierY = 1.0;
  for (let tier = 0; tier < 7; tier += 1) {
    const t = tier / 6;
    const bodyR = 2.15 * (1 - t * 0.42);
    const bodyH = 1.75 * (1 - t * 0.24);
    const body = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(bodyR * 0.94, bodyR, bodyH, 8)),
      fillMat,
    );
    body.position.y = tierY + bodyH * 0.5;
    pagodaGroup.add(body);

    const eaveR = bodyR * 1.48;
    const eave = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(eaveR, 0.52, 8)),
      fillMat,
    );
    eave.position.y = tierY + bodyH + 0.16;
    pagodaGroup.add(eave);

    tierY += bodyH + 0.12;
  }

  const spire = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.28, 3.2, 8)),
    fillMat,
  );
  spire.position.y = tierY + 1.65;
  pagodaGroup.add(spire);
  root.add(pagodaGroup);

  const variants: Record<GhostKind, THREE.Group> = {
    house: houseGroup,
    pagoda: pagodaGroup,
    bridge: bridgeGroup,
    willow: willowGroup,
    peach: peachGroup,
    lotus: lotusGroup,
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

  return { root, fillMat, frameMat, padMat, variants, dispose };
}

/**
 * Three.js Raycaster grid picker, ink grid overlay, pooled translucent ghost preview,
 * and OrbitControls-safe left-click place / right-click remove interaction.
 */
export function createBuilderInput(
  options: BuilderInputOptions,
): BuilderInputController {
  const {
    scene,
    camera,
    domElement,
    overlayContainer,
    getWorld,
    getSelection,
    isInteractionBlocked,
    onApplyAction,
  } = options;

  const gridOverlay = createInkGridOverlay();
  scene.add(gridOverlay.lines);

  const ghost = createGhostPool();
  scene.add(ghost.root);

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

  const hidePreview = (): void => {
    ghost.root.visible = false;
    hintEl.hidden = true;
    hovered = null;
  };

  const positionHintNear = (clientX: number, clientY: number): void => {
    const pad = 16;
    const clampedX = Math.max(pad, Math.min(window.innerWidth - 220, clientX + 14));
    const clampedY = Math.max(64, Math.min(window.innerHeight - 130, clientY - 12));
    hintEl.style.left = `${clampedX}px`;
    hintEl.style.top = `${clampedY}px`;
  };

  const updateGhostForCell = (
    col: number,
    row: number,
    hintScreenPos?: { x: number; y: number },
  ): BuilderHoverSnapshot | null => {
    const world = getWorld();
    const cell = getCell(world, col, row);
    if (!cell) {
      hidePreview();
      return null;
    }

    const selection = getSelection();
    const action = buildActionForCell(selection, col, row, false);
    const validation = validatePreviewAction(world, action);
    const kind = getGhostKind(selection, cell);

    const { x: cellX, z: cellZ } = gridToWorld(world, col, row);
    let x = cellX;
    let z = cellZ;
    let baseY: number = STAGE_LAYOUT.houseTerraceY;
    if (cell.terrain === 'water') {
      baseY = STAGE_LAYOUT.waterY + 0.05;
    } else if (cell.terrain === 'islet') {
      baseY = STAGE_LAYOUT.pagodaIslet.topY;
    }
    if (kind === 'bridge' || kind === 'lotus') {
      baseY = STAGE_LAYOUT.waterY + 0.05;
    }

    for (const [k, group] of Object.entries(ghost.variants) as Array<
      [GhostKind, THREE.Group]
    >) {
      group.visible = k === kind;
    }

    const activeVariant = ghost.variants[kind];
    if (kind === 'bridge') {
      const est = resolveBridgePlacement(world, col, row, selection.facing);
      x = est.x;
      z = est.z;
      activeVariant.rotation.y = est.rotY;
      activeVariant.scale.set(est.spanCells === 1 ? 0.58 : 1, 1, est.spanCells === 1 ? 0.86 : 1);
    } else {
      activeVariant.scale.set(1, 1, 1);
      if (kind === 'house' || kind === 'willow') {
        activeVariant.rotation.y = facingToRadians(selection.facing);
      } else {
        activeVariant.rotation.y = 0;
      }
    }

    ghost.root.position.set(x, baseY, z);

    const isNight = currentTheme === 'night';
    if (validation.ok) {
      if (kind === 'demolish') {
        ghost.fillMat.color.set('#c45347');
        ghost.fillMat.emissive.set('#7a2921');
        ghost.frameMat.color.set('#c45347');
        ghost.padMat.color.set('#c45347');
        ghost.padMat.opacity = 0.2;
      } else {
        ghost.fillMat.color.set(isNight ? '#6cb2a8' : '#3c6e68');
        ghost.fillMat.emissive.set(isNight ? '#356862' : '#244743');
        ghost.frameMat.color.set(isNight ? '#8fd1c7' : '#2a5a54');
        ghost.padMat.color.set(isNight ? '#6cb2a8' : '#3c6e68');
        ghost.padMat.opacity = 0.18;
      }
      ghost.fillMat.opacity = 0.48;
      hintEl.hidden = true;
    } else {
      // Pale cinnabar warning tint + concise textContent reason
      ghost.fillMat.color.set('#c85a4d');
      ghost.fillMat.emissive.set('#842c22');
      ghost.fillMat.opacity = 0.42;
      ghost.frameMat.color.set('#b84438');
      ghost.padMat.color.set('#c85a4d');
      ghost.padMat.opacity = 0.22;

      const reason = validation.reason ?? '此处暂不可营造';
      hintEl.textContent = reason;
      hintEl.hidden = false;

      if (hintScreenPos) {
        positionHintNear(hintScreenPos.x, hintScreenPos.y);
      } else {
        projectVec.set(x, baseY + 1.4, z).project(camera);
        const sx = (projectVec.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-projectVec.y * 0.5 + 0.5) * window.innerHeight;
        positionHintNear(sx, sy);
      }
    }

    ghost.root.visible = true;

    hovered = {
      col,
      row,
      valid: validation.ok,
      reason: validation.ok ? null : (validation.reason ?? null),
    };
    return hovered;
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
    raycaster.setFromCamera(pointerNdc, camera);
    const hit = raycaster.ray.intersectPlane(gridPlane, hitPoint);
    if (!hit) {
      return null;
    }
    return worldToGrid(getWorld(), hit.x, hit.z);
  };

  const applyAtCell = (
    col: number,
    row: number,
    forceDemolish = false,
  ): boolean => {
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
    // Hide ghost & warning immediately after a successful placement so the pop-in animation
    // is unobstructed and never flashes an instant "occupied" tooltip on the cell just built.
    hidePreview();
    return true;
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!enabled) {
      return;
    }
    if (isInteractionBlocked()) {
      hidePreview();
      return;
    }
    lastClientX = event.clientX;
    lastClientY = event.clientY;
    hasPointerPos = true;

    const picked = pickCellFromClientPos(event.clientX, event.clientY);
    if (!picked) {
      hidePreview();
      return;
    }
    updateGhostForCell(picked.col, picked.row, {
      x: event.clientX,
      y: event.clientY,
    });
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!enabled || isInteractionBlocked()) {
      pointerDownInfo = null;
      return;
    }
    if (event.button !== 0 && event.button !== 2) {
      pointerDownInfo = null;
      return;
    }
    pointerDownInfo = {
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      pointerId: event.pointerId,
    };
  };

  const onPointerUp = (event: PointerEvent): void => {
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

    const picked = pickCellFromClientPos(event.clientX, event.clientY);
    if (!picked) {
      return;
    }

    const forceDemolish = event.button === 2;
    applyAtCell(picked.col, picked.row, forceDemolish);
  };

  const onPointerLeave = (): void => {
    pointerDownInfo = null;
    hidePreview();
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (enabled) {
      event.preventDefault();
    }
  };

  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerdown', onPointerDown);
  domElement.addEventListener('pointerup', onPointerUp);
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
      pointerDownInfo = null;
      hidePreview();
    }
  };

  const refreshPreview = (): void => {
    if (!enabled || isInteractionBlocked()) {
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
      hidePreview();
      return null;
    }
    return updateGhostForCell(col, row);
  };

  const dispose = (): void => {
    domElement.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerdown', onPointerDown);
    domElement.removeEventListener('pointerup', onPointerUp);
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
    setEnabled,
    setTheme,
    refreshPreview,
    hidePreview,
    previewCellForTest,
    applyAtCell,
    getHoveredCell: () => hovered,
    dispose,
  };
}
