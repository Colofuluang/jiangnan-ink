import * as THREE from 'three';
import { getSceneDefinition, SceneHit, ScenerySaveData } from '../scenery';
import { gridToWorld, JiangnanWorld } from '../world/grid';

export interface SceneryDebugOverlayController {
  setHits(
    world: JiangnanWorld,
    hits: readonly SceneHit[],
    save: ScenerySaveData,
    detectMs: number,
  ): void;
  updateProjection(camera: THREE.Camera, width: number, height: number): void;
  dispose(): void;
}

interface MarkerItem {
  readonly hit: SceneHit;
  readonly worldPos: THREE.Vector3;
  readonly el: HTMLDivElement;
}

const STYLE_ID = 'jiangnan-scenery-debug-style';

function ensureDebugStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .jn-scenery-debug-root {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 28;
      overflow: hidden;
      font-family: "Songti SC", "Noto Serif SC", Georgia, serif;
    }
    .jn-scenery-debug-panel {
      position: absolute;
      top: 64px;
      left: 16px;
      max-width: 300px;
      padding: 10px 12px;
      background: rgba(244, 239, 230, 0.92);
      border: 1px solid rgba(38, 35, 33, 0.28);
      border-radius: 6px;
      color: #262321;
      box-shadow: 0 4px 16px rgba(38, 35, 33, 0.12);
      font-size: 12px;
      line-height: 1.5;
    }
    .jn-scenery-debug-title {
      font-weight: 700;
      font-size: 13px;
      letter-spacing: 0.08em;
      color: #9e352b;
      margin-bottom: 4px;
    }
    .jn-scenery-debug-meta {
      font-size: 11px;
      color: #4e5961;
      margin-bottom: 6px;
    }
    .jn-scenery-debug-list {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .jn-scenery-debug-item {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      border-top: 1px dashed rgba(38, 35, 33, 0.14);
      padding-top: 3px;
    }
    .jn-scenery-debug-marker {
      position: absolute;
      left: 0;
      top: 0;
      transform: translate(-50%, -100%);
      display: flex;
      flex-direction: column;
      align-items: center;
      will-change: transform;
    }
    .jn-scenery-debug-badge {
      padding: 3px 8px;
      border-radius: 4px;
      background: rgba(244, 239, 230, 0.94);
      border: 1px solid rgba(184, 68, 56, 0.72);
      color: #262321;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.06em;
      white-space: nowrap;
      box-shadow: 0 2px 8px rgba(38, 35, 33, 0.16);
    }
    .jn-scenery-debug-stem {
      width: 1.5px;
      height: 14px;
      background: rgba(184, 68, 56, 0.78);
    }
    .jn-scenery-debug-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #b84438;
      border: 1.5px solid #f4efe6;
      box-shadow: 0 1px 4px rgba(38, 35, 33, 0.35);
    }
  `;
  document.head.appendChild(style);
}

/**
 * Debug-only overlay (?sceneryDebug=1) that projects detected SceneHits onto the canvas.
 * Strictly pointer-events: none and renders all text exclusively via textContent.
 */
export function createSceneryDebugOverlay(
  container: HTMLElement,
): SceneryDebugOverlayController {
  ensureDebugStyles();

  const root = document.createElement('div');
  root.className = 'jn-scenery-debug-root';
  root.setAttribute('data-scenery-debug-overlay', '1');

  const panel = document.createElement('div');
  panel.className = 'jn-scenery-debug-panel';

  const titleEl = document.createElement('div');
  titleEl.className = 'jn-scenery-debug-title';
  titleEl.textContent = '景谱调试叠层 · Scenery Debug';

  const metaEl = document.createElement('div');
  metaEl.className = 'jn-scenery-debug-meta';

  const listEl = document.createElement('ul');
  listEl.className = 'jn-scenery-debug-list';

  panel.appendChild(titleEl);
  panel.appendChild(metaEl);
  panel.appendChild(listEl);
  root.appendChild(panel);

  const markerLayer = document.createElement('div');
  root.appendChild(markerLayer);
  container.appendChild(root);

  let markers: MarkerItem[] = [];
  const projVec = new THREE.Vector3();

  const clearMarkers = (): void => {
    for (const item of markers) {
      item.el.remove();
    }
    markers = [];
  };

  const setHits = (
    world: JiangnanWorld,
    hits: readonly SceneHit[],
    save: ScenerySaveData,
    detectMs: number,
  ): void => {
    clearMarkers();
    while (listEl.firstChild) {
      listEl.removeChild(listEl.firstChild);
    }

    const uniqueSceneIds = new Set(hits.map((h) => h.sceneId));
    const foundCount = Object.keys(save.found).length;
    metaEl.textContent = `当前命中 ${hits.length} 处（${uniqueSceneIds.size} 景） · 谱录 ${foundCount}/12 · 检测 ${detectMs.toFixed(2)}ms`;

    for (const hit of hits) {
      const def = getSceneDefinition(hit.sceneId);
      const isFound = Object.prototype.hasOwnProperty.call(save.found, hit.sceneId);

      // Summary row
      const li = document.createElement('li');
      li.className = 'jn-scenery-debug-item';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = `${isFound ? '● ' : '○ '}${def.name}`;
      const coordSpan = document.createElement('span');
      coordSpan.textContent = `[${hit.anchor[0]},${hit.anchor[1]}] · ${hit.cells.length}格`;
      li.appendChild(nameSpan);
      li.appendChild(coordSpan);
      listEl.appendChild(li);

      // Anchor marker
      const markerEl = document.createElement('div');
      markerEl.className = 'jn-scenery-debug-marker';
      markerEl.setAttribute('data-scene-id', hit.sceneId);

      const badge = document.createElement('div');
      badge.className = 'jn-scenery-debug-badge';
      badge.textContent = `${def.name} [${hit.anchor[0]},${hit.anchor[1]}]`;

      const stem = document.createElement('div');
      stem.className = 'jn-scenery-debug-stem';

      const dot = document.createElement('div');
      dot.className = 'jn-scenery-debug-dot';

      markerEl.appendChild(badge);
      markerEl.appendChild(stem);
      markerEl.appendChild(dot);
      markerLayer.appendChild(markerEl);

      const wp = gridToWorld(world, hit.anchor[0], hit.anchor[1]);
      markers.push({
        hit,
        worldPos: new THREE.Vector3(wp.x, 4.2, wp.z),
        el: markerEl,
      });
    }
  };

  const updateProjection = (
    camera: THREE.Camera,
    width: number,
    height: number,
  ): void => {
    const placed: Array<{ x: number; y: number }> = [];

    for (const item of markers) {
      projVec.copy(item.worldPos).project(camera);
      if (projVec.z < -1 || projVec.z > 1) {
        item.el.style.display = 'none';
        continue;
      }
      const rawX = (projVec.x * 0.5 + 0.5) * width;
      let rawY = (-projVec.y * 0.5 + 0.5) * height;
      if (rawX < -40 || rawX > width + 40 || rawY < -40 || rawY > height + 40) {
        item.el.style.display = 'none';
        continue;
      }

      // Simple vertical de-overlap for nearby anchor markers
      for (const prev of placed) {
        if (Math.abs(rawX - prev.x) < 120 && Math.abs(rawY - prev.y) < 34) {
          rawY -= 36;
        }
      }
      placed.push({ x: rawX, y: rawY });

      item.el.style.display = 'flex';
      item.el.style.transform = `translate(${rawX.toFixed(1)}px, ${rawY.toFixed(1)}px) translate(-50%, -100%)`;
    }
  };

  const dispose = (): void => {
    clearMarkers();
    root.remove();
  };

  return {
    setHits,
    updateProjection,
    dispose,
  };
}
