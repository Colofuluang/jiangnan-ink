import * as THREE from 'three';
import type { CeremonyQueueItem } from '../scenery/progression';
import type { TimeOfDay } from '../style/palette';
import { gridToWorld, JiangnanWorld } from '../world/grid';

export interface SceneryCeremonyCallbacks {
  onUnlockPresented?: (item: CeremonyQueueItem) => void;
}

export interface SceneryCeremonyStateSnapshot {
  readonly active: CeremonyQueueItem | null;
  readonly queueLength: number;
}

export interface SceneryCeremonyController {
  enqueue: (items: readonly CeremonyQueueItem[], world: JiangnanWorld) => void;
  setTheme: (timeOfDay: TimeOfDay) => void;
  updateProjection: (camera: THREE.Camera, width: number, height: number) => void;
  clearQueue: () => void;
  getState: () => SceneryCeremonyStateSnapshot;
  dispose: () => void;
}

interface ActiveCeremonyEntry {
  readonly item: CeremonyQueueItem;
  readonly worldPos: THREE.Vector3;
}

const UNLOCK_DURATION_MS = 3800;
const REVISIT_DURATION_MS = 2200;
const EXIT_FADE_MS = 380;
const QUEUE_GAP_MS = 220;

/**
 * World-coordinate-projected vertical ink-wash naming plaque + cinnabar seal drop.
 * - Strictly pointer-events: none, viewport-clamped (avoids top focus bar & bottom control bar).
 * - All text rendered via textContent (zero innerHTML).
 * - Multiple scenes formed on the same frame play sequentially via FIFO queue (no overlap).
 */
export function createSceneryCeremony(
  container: HTMLElement,
  initialTheme: TimeOfDay,
  callbacks: SceneryCeremonyCallbacks = {},
): SceneryCeremonyController {
  const root = document.createElement('div');
  root.className = 'ink-scenery-ceremony-layer';
  root.dataset.theme = initialTheme;
  root.setAttribute('aria-live', 'polite');
  root.setAttribute('aria-atomic', 'true');

  const plaque = document.createElement('div');
  plaque.className = 'ink-scenery-plaque';
  plaque.hidden = true;

  const badgeEl = document.createElement('span');
  badgeEl.className = 'ink-scenery-plaque-tag';

  const bodyEl = document.createElement('div');
  bodyEl.className = 'ink-scenery-plaque-body';

  const nameEl = document.createElement('div');
  nameEl.className = 'ink-scenery-plaque-name';

  const poemEl = document.createElement('div');
  poemEl.className = 'ink-scenery-plaque-poem';

  const poemLine1 = document.createElement('span');
  poemLine1.className = 'ink-scenery-plaque-line';
  const poemLine2 = document.createElement('span');
  poemLine2.className = 'ink-scenery-plaque-line';
  poemEl.appendChild(poemLine1);
  poemEl.appendChild(poemLine2);

  bodyEl.appendChild(nameEl);
  bodyEl.appendChild(poemEl);

  const sealEl = document.createElement('span');
  sealEl.className = 'ink-scenery-plaque-seal';
  sealEl.textContent = '入谱';

  const stemEl = document.createElement('span');
  stemEl.className = 'ink-scenery-plaque-stem';
  stemEl.setAttribute('aria-hidden', 'true');

  plaque.appendChild(badgeEl);
  plaque.appendChild(bodyEl);
  plaque.appendChild(sealEl);
  plaque.appendChild(stemEl);
  root.appendChild(plaque);
  container.appendChild(root);

  const queue: ActiveCeremonyEntry[] = [];
  let current: ActiveCeremonyEntry | null = null;
  let fadeTimer: number | null = null;
  let nextTimer: number | null = null;
  let disposed = false;

  const projVec = new THREE.Vector3();

  const clearTimers = (): void => {
    if (fadeTimer !== null) {
      window.clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    if (nextTimer !== null) {
      window.clearTimeout(nextTimer);
      nextTimer = null;
    }
  };

  const hidePlaque = (): void => {
    plaque.hidden = true;
    plaque.classList.remove('is-visible', 'is-exiting', 'is-unlock', 'is-revisit');
    plaque.removeAttribute('data-scene-id');
    plaque.removeAttribute('data-ceremony-kind');
  };

  const playNext = (): void => {
    if (disposed) {
      return;
    }
    if (current !== null) {
      return;
    }
    const nextEntry = queue.shift();
    if (!nextEntry) {
      hidePlaque();
      return;
    }

    current = nextEntry;
    const { item } = nextEntry;
    const isUnlock = item.kind === 'unlock';

    // Reset animation state before reflow
    plaque.hidden = false;
    plaque.classList.remove('is-visible', 'is-exiting', 'is-unlock', 'is-revisit');
    plaque.dataset.sceneId = item.sceneId;
    plaque.dataset.ceremonyKind = item.kind;

    badgeEl.textContent = isUnlock ? '新景入谱' : '旧景重现';
    nameEl.textContent = item.name;
    poemLine1.textContent = item.poem[0];
    poemLine2.textContent = item.poem[1];
    sealEl.hidden = !isUnlock;

    // Force style flush so cinnabar seal drop keyframes replay cleanly on back-to-back items
    void plaque.offsetWidth;
    plaque.classList.add(isUnlock ? 'is-unlock' : 'is-revisit', 'is-visible');

    if (isUnlock) {
      callbacks.onUnlockPresented?.(item);
    }

    const holdDuration = isUnlock ? UNLOCK_DURATION_MS : REVISIT_DURATION_MS;
    fadeTimer = window.setTimeout(() => {
      if (disposed) return;
      plaque.classList.add('is-exiting');
      nextTimer = window.setTimeout(() => {
        if (disposed) return;
        current = null;
        hidePlaque();
        if (queue.length > 0) {
          nextTimer = window.setTimeout(() => {
            nextTimer = null;
            playNext();
          }, QUEUE_GAP_MS);
        }
      }, EXIT_FADE_MS);
    }, holdDuration);
  };

  const enqueue = (items: readonly CeremonyQueueItem[], world: JiangnanWorld): void => {
    if (disposed || items.length === 0) {
      return;
    }
    for (const item of items) {
      // Avoid duplicate queued entries for the same sceneId back-to-back
      if (
        current?.item.sceneId === item.sceneId ||
        queue.some((q) => q.item.sceneId === item.sceneId)
      ) {
        continue;
      }
      const wp = gridToWorld(world, item.anchor[0], item.anchor[1]);
      queue.push({
        item,
        worldPos: new THREE.Vector3(wp.x, 4.8, wp.z),
      });
    }
    if (current === null) {
      playNext();
    }
  };

  const updateProjection = (
    camera: THREE.Camera,
    width: number,
    height: number,
  ): void => {
    if (!current || plaque.hidden) {
      return;
    }
    projVec.copy(current.worldPos).project(camera);
    const inFront = projVec.z >= -1 && projVec.z <= 1;

    const rawX = inFront ? (projVec.x * 0.5 + 0.5) * width : width * 0.5;
    const rawY = inFront ? (-projVec.y * 0.5 + 0.5) * height : height * 0.44;

    // Clamp cleanly inside viewport, avoiding top focus bar & bottom control/build bars
    const halfW = Math.max(54, plaque.offsetWidth * 0.5);
    const plaqueH = Math.max(150, plaque.offsetHeight);
    const topSafe = width <= 640 ? 104 : 74;
    const bottomSafe = width <= 640 ? 128 : 96;
    const sideSafe = 16;

    const clampedX = Math.max(
      sideSafe + halfW,
      Math.min(width - sideSafe - halfW, rawX),
    );
    const clampedY = Math.max(
      topSafe + plaqueH,
      Math.min(height - bottomSafe, rawY),
    );

    plaque.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%)`;
  };

  const clearQueue = (): void => {
    clearTimers();
    queue.length = 0;
    current = null;
    hidePlaque();
  };

  const dispose = (): void => {
    disposed = true;
    clearQueue();
    root.remove();
  };

  return {
    enqueue,
    setTheme: (timeOfDay: TimeOfDay) => {
      root.dataset.theme = timeOfDay;
    },
    updateProjection,
    clearQueue,
    getState: () => ({
      active: current ? current.item : null,
      queueLength: queue.length,
    }),
    dispose,
  };
}
