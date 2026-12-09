import * as THREE from 'three';
import {
  GroundLureKind,
  GroundLureState,
  resolveArtisanDropCell,
  ResolvedDropCell,
  resolveLurePlacementCell,
} from '../autonomy/intervention';
import type { ArtisanRole } from '../autonomy/types';
import { STAGE_LAYOUT } from '../scene/layout';
import { createSoftGlowTexture } from '../style/step3Textures';
import {
  CELL_SIZE,
  getCell,
  gridToWorld,
  JiangnanWorld,
  worldToGrid,
} from '../world/grid';

export interface ArtisanWorldPose {
  readonly role: ArtisanRole;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface AutonomyInteractionOptions {
  readonly scene: THREE.Scene;
  readonly domElement: HTMLCanvasElement;
  readonly getCamera: () => THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly getWorld: () => JiangnanWorld;
  readonly getArtisans: () => readonly ArtisanWorldPose[];
  readonly getActiveLure: () => GroundLureState | null;
  readonly isInteractionBlocked: () => boolean;
  readonly onPickupArtisan: (role: ArtisanRole) => void;
  readonly onCancelPickup: () => void;
  readonly onDropArtisan: (role: ArtisanRole, target: ResolvedDropCell) => void;
  readonly onPlaceLure: (kind: GroundLureKind, target: ResolvedDropCell) => void;
  readonly onClearLure: () => void;
  readonly onArmedLureChange: (kind: GroundLureKind | null) => void;
}

export interface AutonomyInteractionVisualState {
  readonly carryingArtisan: ArtisanRole | null;
  readonly armedLureKind: GroundLureKind | null;
  readonly hoveredDrop: ResolvedDropCell | null;
  readonly lureVisible: boolean;
  readonly rippleActive: boolean;
  readonly inspirationGlowVisible: boolean;
  readonly disposed: boolean;
}

export interface AutonomyInteractionController {
  setActive: (active: boolean) => void;
  setArmedLureKind: (kind: GroundLureKind | null) => void;
  getArmedLureKind: () => GroundLureKind | null;
  getCarryingArtisan: () => ArtisanRole | null;
  setInspirationActive: (active: boolean) => void;
  triggerRippleAtCell: (col: number, row: number) => void;
  cancelTransient: () => void;
  isPointerClaimed: () => boolean;
  update: (dt: number, elapsed: number) => void;
  pickupArtisanForTest: (role: ArtisanRole) => boolean;
  hoverCellForTest: (col: number, row: number) => ResolvedDropCell | null;
  dropArtisanAtCellForTest: (col: number, row: number) => ResolvedDropCell | null;
  placeLureAtCellForTest: (
    kind: GroundLureKind,
    col: number,
    row: number,
  ) => ResolvedDropCell;
  getVisualState: () => AutonomyInteractionVisualState;
  dispose: () => void;
}

const LURE_COLORS: Readonly<Record<GroundLureKind, number>> = {
  bridge: 0x3b6d74,
  market: 0xb65842,
  garden: 0x4b7857,
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function markOutlineExcluded(obj: THREE.Object3D): void {
  obj.userData.inkOutlineExclude = true;
  obj.traverse((child) => {
    child.userData.inkOutlineExclude = true;
    child.castShadow = false;
    child.receiveShadow = false;
  });
}

function createInkMarkTexture(innerRings: boolean): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Soft radial ink wash fill
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 58);
    grad.addColorStop(0, 'rgba(255,255,255,0.42)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
    grad.addColorStop(0.84, 'rgba(255,255,255,0.04)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fill();

    // Outer brush stroke ring
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 4.2;
    ctx.setLineDash(innerRings ? [12, 6] : []);
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.stroke();

    if (innerRings) {
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.stroke();

      // Center ink dot seal
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getGroundYForCell(world: JiangnanWorld, col: number, row: number): number {
  const cell = getCell(world, col, row);
  if (!cell) return STAGE_LAYOUT.houseTerraceY + 0.08;
  if (cell.terrain === 'islet') return STAGE_LAYOUT.pagodaIslet.topY + 0.08;
  if (cell.terrain === 'water') return STAGE_LAYOUT.waterY + 0.08;
  return STAGE_LAYOUT.houseTerraceY + 0.08;
}

/**
 * Lazy-loaded Autonomy Mode micro-intervention & focus inspiration visual/input layer.
 * - All meshes live directly under `scene` (outside `townBuilder.rootGroup`) -> 0 heightmap bakes.
 * - All meshes carry `userData.inkOutlineExclude = true` -> 0 screen-space outline black boxes.
 * - Complete `dispose()` cleans up every geometry, material, texture, and DOM/window listener.
 */
export function createAutonomyInteraction(
  options: AutonomyInteractionOptions,
): AutonomyInteractionController {
  const { scene, domElement } = options;

  let active = false;
  let disposed = false;
  let carryingArtisan: ArtisanRole | null = null;
  let armedLureKind: GroundLureKind | null = null;
  let hoveredDrop: ResolvedDropCell | null = null;
  let inspirationActive = false;
  let pointerClaimedUntil = 0;

  // Root visual group (strictly excluded from screen-space outline & heightmap)
  const rootGroup = new THREE.Group();
  rootGroup.name = 'autonomy-interaction-layer';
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

  const lureTex = trackTex(createInkMarkTexture(true));
  const rippleTex = trackTex(createInkMarkTexture(false));
  const glowTex = trackTex(createSoftGlowTexture());

  // 1. Artisan Pickup Follow Ghost (ring + subtle floating silhouette pillar)
  const pickupGhostGroup = new THREE.Group();
  pickupGhostGroup.visible = false;

  const ghostDiscGeo = trackGeo(new THREE.PlaneGeometry(CELL_SIZE * 1.45, CELL_SIZE * 1.45));
  const ghostDiscMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lureTex,
      color: 0x2f7d84,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const ghostDisc = new THREE.Mesh(ghostDiscGeo, ghostDiscMat);
  ghostDisc.rotation.x = -Math.PI / 2;
  ghostDisc.position.y = 0.08;
  pickupGhostGroup.add(ghostDisc);

  const ghostBodyGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.62, 1.85, 12));
  const ghostBodyMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x388890,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const ghostBody = new THREE.Mesh(ghostBodyGeo, ghostBodyMat);
  ghostBody.position.y = 1.25;
  pickupGhostGroup.add(ghostBody);

  const ghostHeadGeo = trackGeo(new THREE.SphereGeometry(0.42, 12, 10));
  const ghostHead = new THREE.Mesh(ghostHeadGeo, ghostBodyMat);
  ghostHead.position.y = 2.45;
  pickupGhostGroup.add(ghostHead);

  rootGroup.add(pickupGhostGroup);

  // 2. Landing Water-Ink Ripple
  const rippleGeo = trackGeo(new THREE.PlaneGeometry(CELL_SIZE * 1.5, CELL_SIZE * 1.5));
  const rippleMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: rippleTex,
      color: 0x2f757d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const rippleMesh = new THREE.Mesh(rippleGeo, rippleMat);
  rippleMesh.rotation.x = -Math.PI / 2;
  rippleMesh.visible = false;
  rootGroup.add(rippleMesh);

  let rippleElapsed = 0;
  const RIPPLE_DURATION = 1.35;
  let rippleActive = false;

  // 3. Ground Lure Ink Mark (concentric ink-wash seal on ground)
  const lureGroup = new THREE.Group();
  lureGroup.visible = false;

  const lureOuterGeo = trackGeo(new THREE.PlaneGeometry(CELL_SIZE * 1.75, CELL_SIZE * 1.75));
  const lureOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lureTex,
      color: LURE_COLORS.bridge,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const lureOuter = new THREE.Mesh(lureOuterGeo, lureOuterMat);
  lureOuter.rotation.x = -Math.PI / 2;
  lureOuter.position.y = 0.08;
  lureGroup.add(lureOuter);

  const lurePulseGeo = trackGeo(new THREE.PlaneGeometry(CELL_SIZE * 2.45, CELL_SIZE * 2.45));
  const lurePulseMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: rippleTex,
      color: LURE_COLORS.bridge,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const lurePulse = new THREE.Mesh(lurePulseGeo, lurePulseMat);
  lurePulse.rotation.x = -Math.PI / 2;
  lurePulse.position.y = 0.1;
  lureGroup.add(lurePulse);

  rootGroup.add(lureGroup);

  // 4. Focus Inspiration Artisan Warm Halos (4 soft additive sprites above artisans)
  const inspirationGroup = new THREE.Group();
  inspirationGroup.visible = false;
  const inspirationSprites: THREE.Sprite[] = [];
  const inspirationSpriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xf8d27a,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  for (let i = 0; i < 4; i += 1) {
    const sprite = new THREE.Sprite(inspirationSpriteMat);
    sprite.scale.set(4.4, 4.4, 1);
    inspirationGroup.add(sprite);
    inspirationSprites.push(sprite);
  }
  rootGroup.add(inspirationGroup);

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
  const artisanCenter = new THREE.Vector3();

  let pointerDownInfo: { x: number; y: number; button: number } | null = null;
  let isComposing = false;

  const setRayFromEvent = (e: PointerEvent): boolean => {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, options.getCamera());
    return true;
  };

  const pickArtisanAtRay = (): ArtisanRole | null => {
    const list = options.getArtisans();
    let bestRole: ArtisanRole | null = null;
    let bestDist = Infinity;
    for (const a of list) {
      artisanCenter.set(a.x, a.y + 0.85, a.z);
      const rayDist = raycaster.ray.distanceToPoint(artisanCenter);
      if (rayDist <= 1.55) {
        const camDist = raycaster.ray.origin.distanceTo(artisanCenter);
        if (camDist < bestDist) {
          bestDist = camDist;
          bestRole = a.role;
        }
      }
    }
    return bestRole;
  };

  const rayToGridCell = (): { col: number; row: number } | null => {
    if (!raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
      return null;
    }
    const world = options.getWorld();
    return worldToGrid(world, hitPoint.x, hitPoint.z);
  };

  const updateGhostTransform = (target: ResolvedDropCell | null): void => {
    hoveredDrop = target;
    if (!carryingArtisan || !target) {
      pickupGhostGroup.visible = false;
      return;
    }
    const world = options.getWorld();
    const wp = gridToWorld(world, target.col, target.row);
    const y = getGroundYForCell(world, target.col, target.row);
    pickupGhostGroup.position.set(wp.x, y, wp.z);
    const tint = target.snappedToShore ? 0xc07a44 : 0x3b6d74;
    ghostDiscMat.color.setHex(tint);
    ghostBodyMat.color.setHex(tint);
    pickupGhostGroup.visible = active;
  };

  const triggerRippleAtCell = (col: number, row: number): void => {
    const world = options.getWorld();
    const wp = gridToWorld(world, col, row);
    const y = getGroundYForCell(world, col, row) + 0.03;
    rippleMesh.position.set(wp.x, y, wp.z);
    rippleMesh.scale.set(0.6, 0.6, 1);
    rippleMat.opacity = 0.82;
    rippleMesh.visible = active;
    rippleElapsed = 0;
    rippleActive = true;
  };

  const cancelTransient = (): void => {
    if (carryingArtisan !== null) {
      carryingArtisan = null;
      hoveredDrop = null;
      pickupGhostGroup.visible = false;
      options.onCancelPickup();
    }
  };

  const setArmedLureKind = (kind: GroundLureKind | null): void => {
    if (armedLureKind === kind) return;
    if (kind !== null) {
      cancelTransient();
    }
    armedLureKind = kind;
    options.onArmedLureChange(armedLureKind);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (!active || disposed || options.isInteractionBlocked()) {
      pointerDownInfo = null;
      return;
    }
    if (e.button !== 0 && e.button !== 2) {
      pointerDownInfo = null;
      return;
    }
    pointerDownInfo = { x: e.clientX, y: e.clientY, button: e.button };
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!active || disposed || !carryingArtisan || options.isInteractionBlocked()) {
      return;
    }
    if (!setRayFromEvent(e)) return;
    const raw = rayToGridCell();
    if (!raw) return;
    const resolved = resolveArtisanDropCell(options.getWorld(), raw.col, raw.row);
    updateGhostTransform(resolved);
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!active || disposed || !pointerDownInfo) {
      pointerDownInfo = null;
      return;
    }
    const down = pointerDownInfo;
    pointerDownInfo = null;
    if (e.button !== down.button) return;
    const moveDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moveDist > 5) return; // <= 5px click threshold to protect orbit/pan drag
    if (options.isInteractionBlocked()) {
      cancelTransient();
      return;
    }

    // Right click: cancel pickup or clear lure / disarm lure mode
    if (e.button === 2) {
      if (carryingArtisan !== null) {
        cancelTransient();
        pointerClaimedUntil = performance.now() + 80;
      } else if (armedLureKind !== null || options.getActiveLure() !== null) {
        if (armedLureKind !== null) {
          setArmedLureKind(null);
        }
        if (options.getActiveLure() !== null) {
          options.onClearLure();
        }
        pointerClaimedUntil = performance.now() + 80;
      }
      return;
    }

    // Left click
    if (!setRayFromEvent(e)) return;

    // 1. If carrying an artisan -> drop at resolved shore cell
    if (carryingArtisan !== null) {
      const raw = rayToGridCell();
      if (!raw) return;
      const role = carryingArtisan;
      const resolved = resolveArtisanDropCell(options.getWorld(), raw.col, raw.row);
      carryingArtisan = null;
      hoveredDrop = null;
      pickupGhostGroup.visible = false;
      triggerRippleAtCell(resolved.col, resolved.row);
      pointerClaimedUntil = performance.now() + 120;
      options.onDropArtisan(role, resolved);
      return;
    }

    // 2. If ground lure mode is armed -> place lure at clicked cell
    if (armedLureKind !== null) {
      const raw = rayToGridCell();
      if (!raw) return;
      const kind = armedLureKind;
      const resolved = resolveLurePlacementCell(
        options.getWorld(),
        raw.col,
        raw.row,
        kind,
      );
      triggerRippleAtCell(resolved.col, resolved.row);
      pointerClaimedUntil = performance.now() + 120;
      options.onPlaceLure(kind, resolved);
      setArmedLureKind(null);
      return;
    }

    // 3. Otherwise -> check if clicking an artisan to pick up
    const picked = pickArtisanAtRay();
    if (picked) {
      carryingArtisan = picked;
      const raw = rayToGridCell();
      if (raw) {
        updateGhostTransform(
          resolveArtisanDropCell(options.getWorld(), raw.col, raw.row),
        );
      }
      pointerClaimedUntil = performance.now() + 120;
      options.onPickupArtisan(picked);
    }
  };

  const onContextMenu = (e: MouseEvent): void => {
    if (!active || disposed || options.isInteractionBlocked()) return;
    if (
      carryingArtisan !== null ||
      armedLureKind !== null ||
      options.getActiveLure() !== null
    ) {
      e.preventDefault();
    }
  };

  const onCompositionStart = (): void => {
    isComposing = true;
  };
  const onCompositionEnd = (): void => {
    isComposing = false;
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!active || disposed || isComposing || e.isComposing || e.repeat) {
      return;
    }
    if (options.isInteractionBlocked() || isEditableElement(e.target)) {
      return;
    }
    if (e.code === 'Escape') {
      if (carryingArtisan !== null) {
        e.preventDefault();
        cancelTransient();
      } else if (armedLureKind !== null || options.getActiveLure() !== null) {
        e.preventDefault();
        if (armedLureKind !== null) {
          setArmedLureKind(null);
        }
        if (options.getActiveLure() !== null) {
          options.onClearLure();
        }
      }
    }
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  const update = (dt: number, elapsed: number): void => {
    if (!active || disposed) return;
    if (options.isInteractionBlocked() && carryingArtisan !== null) {
      cancelTransient();
    }

    // 1. Floating bob on pickup ghost
    if (pickupGhostGroup.visible) {
      const bob = Math.sin(elapsed * 4.6) * 0.16;
      ghostBody.position.y = 1.28 + bob;
      ghostHead.position.y = 2.48 + bob;
      ghostDisc.rotation.z = elapsed * 0.45;
    }

    // 2. Expanding water-ink ripple
    if (rippleActive) {
      rippleElapsed += dt;
      const t = Math.min(1, rippleElapsed / RIPPLE_DURATION);
      const scale = 0.65 + t * 1.45;
      rippleMesh.scale.set(scale, scale, 1);
      rippleMat.opacity = (1 - t) * (1 - t) * 0.82;
      if (t >= 1) {
        rippleActive = false;
        rippleMesh.visible = false;
      }
    }

    // 3. Ground lure ink mark
    const lure = options.getActiveLure();
    if (lure) {
      const world = options.getWorld();
      const wp = gridToWorld(world, lure.col, lure.row);
      const y = getGroundYForCell(world, lure.col, lure.row) + 0.02;
      lureGroup.position.set(wp.x, y, wp.z);
      const hex = LURE_COLORS[lure.kind];
      lureOuterMat.color.setHex(hex);
      lurePulseMat.color.setHex(hex);
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
      lureOuter.rotation.z = elapsed * 0.22;
      lureOuterMat.opacity = 0.62 + pulse * 0.2;
      const pScale = 0.92 + pulse * 0.24;
      lurePulse.scale.set(pScale, pScale, 1);
      lurePulseMat.opacity = 0.16 + (1 - pulse) * 0.22;
      lureGroup.visible = true;
    } else {
      lureGroup.visible = false;
    }

    // 4. Focus inspiration warm halos following artisans
    if (inspirationActive) {
      const list = options.getArtisans();
      inspirationGroup.visible = true;
      const pulse = 0.88 + 0.14 * Math.sin(elapsed * 2.6);
      inspirationSpriteMat.opacity = 0.76 + 0.16 * Math.sin(elapsed * 2.1);
      for (let i = 0; i < inspirationSprites.length; i += 1) {
        const sprite = inspirationSprites[i]!;
        const agent = list[i];
        if (!agent || agent.role === carryingArtisan) {
          sprite.visible = false;
          continue;
        }
        sprite.visible = true;
        sprite.position.set(agent.x, agent.y + 1.9, agent.z);
        const s = 4.5 * pulse;
        sprite.scale.set(s, s, 1);
      }
    } else {
      inspirationGroup.visible = false;
    }
  };

  const setActive = (nextActive: boolean): void => {
    if (disposed || active === nextActive) return;
    active = nextActive;
    rootGroup.visible = active;
    if (!active) {
      cancelTransient();
      if (armedLureKind !== null) {
        armedLureKind = null;
        options.onArmedLureChange(null);
      }
      rippleActive = false;
      rippleMesh.visible = false;
      lureGroup.visible = false;
      inspirationGroup.visible = false;
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    active = false;
    carryingArtisan = null;
    armedLureKind = null;
    hoveredDrop = null;
    domElement.removeEventListener('pointerdown', onPointerDown);
    domElement.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerup', onPointerUp);
    domElement.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('compositionstart', onCompositionStart);
    window.removeEventListener('compositionend', onCompositionEnd);
    window.removeEventListener('keydown', onKeyDown);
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
    setArmedLureKind,
    getArmedLureKind: () => armedLureKind,
    getCarryingArtisan: () => carryingArtisan,
    setInspirationActive: (next: boolean) => {
      inspirationActive = next;
      if (!inspirationActive) {
        inspirationGroup.visible = false;
      }
    },
    triggerRippleAtCell,
    cancelTransient,
    isPointerClaimed: () =>
      active &&
      (carryingArtisan !== null ||
        armedLureKind !== null ||
        performance.now() < pointerClaimedUntil),
    update,
    pickupArtisanForTest: (role: ArtisanRole) => {
      if (!active || disposed || options.isInteractionBlocked()) return false;
      setArmedLureKind(null);
      carryingArtisan = role;
      options.onPickupArtisan(role);
      const agent = options.getArtisans().find((a) => a.role === role);
      if (agent) {
        const raw = worldToGrid(options.getWorld(), agent.x, agent.z);
        if (raw) {
          updateGhostTransform(
            resolveArtisanDropCell(options.getWorld(), raw.col, raw.row),
          );
        }
      }
      return true;
    },
    hoverCellForTest: (col: number, row: number) => {
      if (!active || disposed || !carryingArtisan) return null;
      const resolved = resolveArtisanDropCell(options.getWorld(), col, row);
      updateGhostTransform(resolved);
      return resolved;
    },
    dropArtisanAtCellForTest: (col: number, row: number) => {
      if (!active || disposed || !carryingArtisan) return null;
      const role = carryingArtisan;
      const resolved = resolveArtisanDropCell(options.getWorld(), col, row);
      carryingArtisan = null;
      hoveredDrop = null;
      pickupGhostGroup.visible = false;
      triggerRippleAtCell(resolved.col, resolved.row);
      options.onDropArtisan(role, resolved);
      return resolved;
    },
    placeLureAtCellForTest: (kind: GroundLureKind, col: number, row: number) => {
      const resolved = resolveLurePlacementCell(options.getWorld(), col, row, kind);
      triggerRippleAtCell(resolved.col, resolved.row);
      options.onPlaceLure(kind, resolved);
      setArmedLureKind(null);
      return resolved;
    },
    getVisualState: () => ({
      carryingArtisan,
      armedLureKind,
      hoveredDrop,
      lureVisible: lureGroup.visible,
      rippleActive,
      inspirationGlowVisible: inspirationGroup.visible,
      disposed,
    }),
    dispose,
  };
}
