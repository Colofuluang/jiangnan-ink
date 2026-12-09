import * as THREE from 'three';
import {
  applySculptStroke,
  interpolateGridLine,
  previewSculptCell,
  SculptBrush,
  SculptCellCoord,
  SculptCellPreview,
  SculptStrokeResult,
} from '../autonomy/sculpt';
import { STAGE_LAYOUT } from '../scene/layout';
import {
  CELL_SIZE,
  getCell,
  gridToWorld,
  JiangnanWorld,
  worldToGrid,
} from '../world/grid';

export interface SculptInteractionOptions {
  readonly scene: THREE.Scene;
  readonly domElement: HTMLCanvasElement;
  readonly getCamera: () => THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly getWorld: () => JiangnanWorld;
  readonly getBrush: () => SculptBrush;
  readonly isInteractionBlocked: () => boolean;
  readonly setCameraOrbitLocked: (locked: boolean) => void;
  readonly onStrokeStart: () => void;
  readonly onStrokePreview: (previewWorld: JiangnanWorld, brush: SculptBrush) => void;
  readonly onStrokeCommit: (result: SculptStrokeResult, brush: SculptBrush) => void;
  readonly onStrokeCancel: () => void;
  readonly onStrokeStepAudio: (brush: SculptBrush) => void;
}

export interface SculptVisualState {
  readonly active: boolean;
  readonly dragging: boolean;
  readonly hoveredCell: SculptCellCoord | null;
  readonly willEvict: boolean;
  readonly ghostVisible: boolean;
  readonly ghostTint: 'ink' | 'cinnabar';
  readonly strokeCellCount: number;
  readonly disposed: boolean;
}

export interface SculptInteractionController {
  setActive: (active: boolean) => void;
  isActive: () => boolean;
  isDragging: () => boolean;
  cancelActiveStroke: () => boolean;
  refreshHover: () => void;
  hoverCellForTest: (col: number, row: number) => SculptCellPreview | null;
  paintStrokeForTest: (
    cells: readonly SculptCellCoord[],
    brushOverride?: SculptBrush,
  ) => SculptStrokeResult;
  beginDragForTest: (
    cells: readonly SculptCellCoord[],
    brushOverride?: SculptBrush,
  ) => number;
  getVisualState: () => SculptVisualState;
  dispose: () => void;
}

const INK_TINT = 0x2f6d73;
const CINNABAR_TINT = 0xc25b4b;

function markOutlineExcluded(obj: THREE.Object3D): void {
  obj.userData.inkOutlineExclude = true;
  obj.traverse((child) => {
    child.userData.inkOutlineExclude = true;
    child.castShadow = false;
    child.receiveShadow = false;
  });
}

function createTileGhostTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // Soft translucent inner wash
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(10, 10, size - 20, size - 20);
    // Crisp hand-drawn border
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, size - 16, size - 16);
    // Corner ticks
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(20, 20);
    ctx.lineTo(36, 20);
    ctx.moveTo(20, 20);
    ctx.lineTo(20, 36);
    ctx.moveTo(size - 20, size - 20);
    ctx.lineTo(size - 36, size - 20);
    ctx.moveTo(size - 20, size - 20);
    ctx.lineTo(size - 20, size - 36);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getHoverY(world: JiangnanWorld, col: number, row: number): number {
  const cell = getCell(world, col, row);
  if (!cell) return STAGE_LAYOUT.houseTerraceY + 0.1;
  if (cell.terrain === 'islet') return STAGE_LAYOUT.pagodaIslet.topY + 0.1;
  if (cell.terrain === 'water') return STAGE_LAYOUT.waterY + 0.12;
  return STAGE_LAYOUT.houseTerraceY + 0.1;
}

/**
 * Water-sculpting 3D interaction layer for Autonomy Mode.
 * - Ghost & stroke highlights live directly under `scene` (outside `townBuilder.rootGroup`)
 *   and carry `userData.inkOutlineExclude = true` -> 0 screen-space black boxes, 0 heightmap bakes.
 * - Left-click drag locks OrbitControls rotate/pan while keeping wheel zoom active.
 * - 100% cancels uncommitted strokes and restores OrbitControls on pointerup, pointercancel,
 *   window blur, Escape, modal open, right-click, mode exit, or dispose.
 */
export function createSculptInteraction(
  options: SculptInteractionOptions,
): SculptInteractionController {
  const { scene, domElement } = options;

  let active = false;
  let disposed = false;
  let dragging = false;
  let activePointerId: number | null = null;
  let orbitLocked = false;
  let hoveredCell: SculptCellCoord | null = null;
  let willEvict = false;
  let strokeBaseWorld: JiangnanWorld | null = null;
  let strokeBrush: SculptBrush = 'water';
  let lastPaintedCell: SculptCellCoord | null = null;
  const strokeTargets: SculptCellCoord[] = [];
  const strokeTargetKeys = new Set<string>();
  let latestStrokeResult: SculptStrokeResult | null = null;

  // Visual group (strictly excluded from screen-space outline & heightmap)
  const rootGroup = new THREE.Group();
  rootGroup.name = 'autonomy-sculpt-ghost-layer';
  rootGroup.visible = false;

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };

  const tileTex = trackTex(createTileGhostTexture());

  // Primary follow ghost
  const ghostGroup = new THREE.Group();
  ghostGroup.visible = false;

  const tileGeo = trackGeo(new THREE.PlaneGeometry(CELL_SIZE * 0.96, CELL_SIZE * 0.96));
  const tileMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tileTex,
      color: INK_TINT,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const tileMesh = new THREE.Mesh(tileGeo, tileMat);
  tileMesh.rotation.x = -Math.PI / 2;
  ghostGroup.add(tileMesh);

  // Subtle brush silhouette cap
  const moundGeo = trackGeo(new THREE.CylinderGeometry(CELL_SIZE * 0.34, CELL_SIZE * 0.44, 0.55, 16));
  const moundMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: INK_TINT,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const moundMesh = new THREE.Mesh(moundGeo, moundMat);
  moundMesh.position.y = 0.28;
  moundMesh.visible = false;
  ghostGroup.add(moundMesh);

  const slabGeo = trackGeo(new THREE.BoxGeometry(CELL_SIZE * 0.86, 0.26, CELL_SIZE * 0.86));
  const slabMesh = new THREE.Mesh(slabGeo, moundMat);
  slabMesh.position.y = 0.14;
  slabMesh.visible = false;
  ghostGroup.add(slabMesh);

  rootGroup.add(ghostGroup);

  // Pooled stroke trail highlight meshes (up to 64 cells without dynamic allocations)
  const MAX_TRAIL_MARKERS = 64;
  const trailGroup = new THREE.Group();
  const trailMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tileTex,
      color: INK_TINT,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const trailMarkers: THREE.Mesh[] = [];
  for (let i = 0; i < MAX_TRAIL_MARKERS; i += 1) {
    const m = new THREE.Mesh(tileGeo, trailMat);
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    trailGroup.add(m);
    trailMarkers.push(m);
  }
  rootGroup.add(trailGroup);

  markOutlineExcluded(rootGroup);
  scene.add(rootGroup);

  // Raycaster & scratch vectors
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(
    new THREE.Vector3(0, 1, 0),
    -STAGE_LAYOUT.houseTerraceY,
  );
  const hitPoint = new THREE.Vector3();

  const setOrbitLock = (locked: boolean): void => {
    if (orbitLocked === locked) return;
    orbitLocked = locked;
    options.setCameraOrbitLocked(locked);
  };

  const releaseCaptureSafely = (): void => {
    if (activePointerId !== null) {
      const pid = activePointerId;
      activePointerId = null;
      try {
        if (domElement.hasPointerCapture(pid)) {
          domElement.releasePointerCapture(pid);
        }
      } catch {
        // Ignore synthetic/unpaired pointer capture release errors
      }
    }
  };

  const clearTrailMarkers = (): void => {
    for (const m of trailMarkers) {
      m.visible = false;
    }
  };

  const syncTrailMarkers = (world: JiangnanWorld): void => {
    const count = Math.min(MAX_TRAIL_MARKERS, strokeTargets.length);
    for (let i = 0; i < MAX_TRAIL_MARKERS; i += 1) {
      const marker = trailMarkers[i]!;
      if (i >= count) {
        marker.visible = false;
        continue;
      }
      const c = strokeTargets[strokeTargets.length - count + i]!;
      const wp = gridToWorld(world, c.col, c.row);
      marker.position.set(wp.x, getHoverY(world, c.col, c.row) + 0.02, wp.z);
      marker.visible = active && dragging;
    }
  };

  const updateGhostAtCell = (cell: SculptCellCoord | null): SculptCellPreview | null => {
    hoveredCell = cell;
    if (!active || disposed || !cell) {
      willEvict = false;
      ghostGroup.visible = false;
      return null;
    }
    const world = options.getWorld();
    const brush = dragging ? strokeBrush : options.getBrush();
    const preview = previewSculptCell(world, cell.col, cell.row, brush);
    if (!preview.valid) {
      willEvict = false;
      ghostGroup.visible = false;
      return preview;
    }
    willEvict = preview.willEvict;
    const tint = willEvict ? CINNABAR_TINT : INK_TINT;
    tileMat.color.setHex(tint);
    moundMat.color.setHex(tint);
    trailMat.color.setHex(tint);
    moundMesh.visible = brush === 'islet';
    slabMesh.visible = brush === 'stoneBank';

    const wp = gridToWorld(world, cell.col, cell.row);
    ghostGroup.position.set(wp.x, getHoverY(world, cell.col, cell.row), wp.z);
    ghostGroup.visible = true;
    return preview;
  };

  const raycastCell = (e: PointerEvent): SculptCellCoord | null => {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, options.getCamera());
    if (!raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
      return null;
    }
    return worldToGrid(options.getWorld(), hitPoint.x, hitPoint.z);
  };

  const appendStrokeCells = (cells: readonly SculptCellCoord[]): boolean => {
    if (!strokeBaseWorld) return false;
    let added = false;
    for (const c of cells) {
      const key = `${c.col},${c.row}`;
      if (strokeTargetKeys.has(key)) continue;
      strokeTargetKeys.add(key);
      strokeTargets.push({ col: c.col, row: c.row });
      added = true;
    }
    if (!added) return false;

    const result = applySculptStroke(strokeBaseWorld, strokeTargets, strokeBrush);
    latestStrokeResult = result;
    if (result.changed) {
      options.onStrokePreview(result.world, strokeBrush);
      options.onStrokeStepAudio(strokeBrush);
    }
    syncTrailMarkers(result.world);
    return result.changed;
  };

  const resetStrokeState = (): void => {
    dragging = false;
    strokeBaseWorld = null;
    lastPaintedCell = null;
    latestStrokeResult = null;
    strokeTargets.length = 0;
    strokeTargetKeys.clear();
    clearTrailMarkers();
    releaseCaptureSafely();
    setOrbitLock(false);
  };

  const cancelActiveStroke = (): boolean => {
    if (!dragging) {
      releaseCaptureSafely();
      setOrbitLock(false);
      return false;
    }
    resetStrokeState();
    options.onStrokeCancel();
    updateGhostAtCell(hoveredCell);
    return true;
  };

  const finishActiveStroke = (): void => {
    if (!dragging) {
      releaseCaptureSafely();
      setOrbitLock(false);
      return;
    }
    const result = latestStrokeResult;
    const brush = strokeBrush;
    resetStrokeState();
    if (result && result.changed) {
      options.onStrokeCommit(result, brush);
    } else {
      options.onStrokeCancel();
    }
    updateGhostAtCell(hoveredCell);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (!active || disposed) return;
    if (options.isInteractionBlocked()) {
      cancelActiveStroke();
      return;
    }
    // Right-click during drag cancels the uncommitted stroke cleanly
    if (e.button === 2 && dragging) {
      e.preventDefault();
      cancelActiveStroke();
      return;
    }
    if (e.button !== 0) return;

    const cell = raycastCell(e);
    if (!cell) return;

    // Lock OrbitControls rotate/pan BEFORE OrbitControls bubble handler sees this event;
    // wheel zoom stays enabled!
    setOrbitLock(true);
    dragging = true;
    strokeBaseWorld = options.getWorld();
    strokeBrush = options.getBrush();
    strokeTargets.length = 0;
    strokeTargetKeys.clear();
    latestStrokeResult = null;
    lastPaintedCell = cell;

    try {
      domElement.setPointerCapture(e.pointerId);
      activePointerId = e.pointerId;
    } catch {
      activePointerId = null;
    }

    options.onStrokeStart();
    appendStrokeCells([cell]);
    updateGhostAtCell(cell);
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!active || disposed) return;
    if (options.isInteractionBlocked()) {
      cancelActiveStroke();
      ghostGroup.visible = false;
      return;
    }
    const cell = raycastCell(e);
    if (!cell) {
      if (!dragging) {
        updateGhostAtCell(null);
      }
      return;
    }
    if (dragging && lastPaintedCell) {
      const line = interpolateGridLine(
        lastPaintedCell.col,
        lastPaintedCell.row,
        cell.col,
        cell.row,
      );
      lastPaintedCell = cell;
      appendStrokeCells(line);
    }
    updateGhostAtCell(cell);
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!dragging) return;
    if (e.button !== 0 && activePointerId !== null && e.pointerId !== activePointerId) {
      return;
    }
    finishActiveStroke();
  };

  const onPointerCancel = (): void => {
    cancelActiveStroke();
  };

  const onPointerLeave = (): void => {
    if (!dragging) {
      updateGhostAtCell(null);
    }
  };

  const onWindowBlur = (): void => {
    cancelActiveStroke();
  };

  const onContextMenu = (e: MouseEvent): void => {
    if (!active || disposed) return;
    if (dragging) {
      e.preventDefault();
      cancelActiveStroke();
    }
  };

  // Capture phase for pointerdown so OrbitControls rotate/pan is locked before it handles left-down
  domElement.addEventListener('pointerdown', onPointerDown, true);
  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('pointercancel', onPointerCancel);
  domElement.addEventListener('pointerleave', onPointerLeave);
  domElement.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('blur', onWindowBlur);

  const setActive = (nextActive: boolean): void => {
    if (disposed || active === nextActive) return;
    active = nextActive;
    rootGroup.visible = active;
    if (!active) {
      cancelActiveStroke();
      hoveredCell = null;
      willEvict = false;
      ghostGroup.visible = false;
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    active = false;
    resetStrokeState();
    domElement.removeEventListener('pointerdown', onPointerDown, true);
    domElement.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerup', onPointerUp);
    domElement.removeEventListener('pointercancel', onPointerCancel);
    domElement.removeEventListener('pointerleave', onPointerLeave);
    domElement.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('blur', onWindowBlur);
    scene.remove(rootGroup);
    rootGroup.clear();
    for (const g of disposableGeometries) g.dispose();
    for (const m of disposableMaterials) m.dispose();
    for (const t of disposableTextures) t.dispose();
    disposableGeometries.length = 0;
    disposableMaterials.length = 0;
    disposableTextures.length = 0;
  };

  return {
    setActive,
    isActive: () => active,
    isDragging: () => dragging,
    cancelActiveStroke,
    refreshHover: () => {
      if (active && hoveredCell) {
        updateGhostAtCell(hoveredCell);
      }
    },
    hoverCellForTest: (col, row) => {
      if (!active || disposed) return null;
      return updateGhostAtCell({ col, row });
    },
    paintStrokeForTest: (cells, brushOverride) => {
      const brush = brushOverride ?? options.getBrush();
      const base = options.getWorld();
      const expanded: SculptCellCoord[] = [];
      for (let i = 0; i < cells.length; i += 1) {
        const curr = cells[i]!;
        if (i === 0) {
          expanded.push(curr);
        } else {
          const prev = cells[i - 1]!;
          expanded.push(...interpolateGridLine(prev.col, prev.row, curr.col, curr.row));
        }
      }
      options.onStrokeStart();
      const result = applySculptStroke(base, expanded, brush);
      if (result.changed) {
        options.onStrokePreview(result.world, brush);
        options.onStrokeCommit(result, brush);
      } else {
        options.onStrokeCancel();
      }
      return result;
    },
    beginDragForTest: (cells, brushOverride) => {
      if (!active || disposed || cells.length === 0) return 0;
      setOrbitLock(true);
      dragging = true;
      strokeBaseWorld = options.getWorld();
      strokeBrush = brushOverride ?? options.getBrush();
      strokeTargets.length = 0;
      strokeTargetKeys.clear();
      latestStrokeResult = null;
      options.onStrokeStart();
      for (let i = 0; i < cells.length; i += 1) {
        const curr = cells[i]!;
        const line =
          i === 0
            ? [curr]
            : interpolateGridLine(cells[i - 1]!.col, cells[i - 1]!.row, curr.col, curr.row);
        lastPaintedCell = curr;
        appendStrokeCells(line);
      }
      updateGhostAtCell(cells[cells.length - 1]!);
      return strokeTargets.length;
    },
    getVisualState: () => ({
      active,
      dragging,
      hoveredCell,
      willEvict,
      ghostVisible: ghostGroup.visible,
      ghostTint: willEvict ? 'cinnabar' : 'ink',
      strokeCellCount: strokeTargets.length,
      disposed,
    }),
    dispose,
  };
}
