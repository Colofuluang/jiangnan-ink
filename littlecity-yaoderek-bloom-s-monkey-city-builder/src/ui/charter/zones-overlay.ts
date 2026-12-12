// Non-blocking SVG overlay rendering Residential & Agro zone boundary highlights via worldToScreen.
// Active only in Charter mode; strictly zero innerHTML concatenation.

import { CELL_H, SIZE_X } from '@/core/grid';
import type { Terrain } from '@/core/world';
import type { TownView } from '@/render/api';
import { extractZoneBoundaryEdges, type ZoneKind, type ZonesState } from '@/world/zones';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface CharterZonesOverlayOptions {
  readonly root: HTMLElement;
  readonly view: TownView;
  readonly getZones: () => ZonesState;
  readonly getTerrain: () => Terrain;
  readonly isCharter: () => boolean;
}

export interface CharterZonesOverlay {
  readonly el: SVGSVGElement;
  update(): void;
  dispose(): void;
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, tag);
}

function zoneSignature(zones: ZonesState, terrain: Terrain): string {
  let resH = 0;
  for (let i = 0; i < zones.residential.length; i++) {
    const col = zones.residential[i]!;
    resH = (Math.imul(resH, 31) + col + (terrain.height[col] ?? 0) * 4099) | 0;
  }
  let agroH = 0;
  for (let i = 0; i < zones.agro.length; i++) {
    const col = zones.agro[i]!;
    agroH = (Math.imul(agroH, 31) + col + (terrain.height[col] ?? 0) * 4099) | 0;
  }
  return `${zones.residential.length}:${resH}|${zones.agro.length}:${agroH}`;
}

export function createCharterZonesOverlay(
  opts: CharterZonesOverlayOptions,
): CharterZonesOverlay {
  const svg = createSvgEl('svg');
  svg.setAttribute('class', 'lc-charter-zones-overlay');
  svg.setAttribute('data-ui', 'charter-zones-overlay');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('hidden', '');

  const cellGroup = createSvgEl('g');
  const edgeGroup = createSvgEl('g');
  svg.append(cellGroup, edgeGroup);
  opts.root.append(svg);

  const cellPool: SVGPolygonElement[] = [];
  const edgePool: SVGLineElement[] = [];
  let lastSignature = '';

  const hideAll = (): void => {
    if (lastSignature === '' && svg.hasAttribute('hidden')) return;
    lastSignature = '';
    svg.setAttribute('hidden', '');
    for (const p of cellPool) p.setAttribute('display', 'none');
    for (const l of edgePool) l.setAttribute('display', 'none');
  };

  const renderOverlay = (zones: ZonesState, terrain: Terrain, w: number, h: number): void => {
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));

    const project = (wx: number, wy: number, wz: number): readonly [number, number] | null => {
      const [sx, sy] = opts.view.worldToScreen([wx, wy, wz]);
      if (!Number.isFinite(sx) || !Number.isFinite(sy)) return null;
      return [sx, sy];
    };

    const drawCells = (cols: readonly number[], kind: ZoneKind, offset: number): number => {
      let count = offset;
      for (const col of cols) {
        const x = col % SIZE_X;
        const z = Math.floor(col / SIZE_X);
        const y = Math.max(1, terrain.height[col] ?? 1) * CELL_H + 0.02;
        const p0 = project(x, y, z);
        const p1 = project(x + 1, y, z);
        const p2 = project(x + 1, y, z + 1);
        const p3 = project(x, y, z + 1);
        if (!p0 || !p1 || !p2 || !p3) continue;
        if (
          Math.max(p0[0], p1[0], p2[0], p3[0]) < -40 ||
          Math.min(p0[0], p1[0], p2[0], p3[0]) > w + 40 ||
          Math.max(p0[1], p1[1], p2[1], p3[1]) < -40 ||
          Math.min(p0[1], p1[1], p2[1], p3[1]) > h + 40
        ) {
          continue;
        }
        while (cellPool.length <= count) {
          const poly = createSvgEl('polygon');
          cellPool.push(poly);
          cellGroup.append(poly);
        }
        const poly = cellPool[count++]!;
        poly.removeAttribute('display');
        poly.setAttribute('class', `lc-zone-cell lc-zone-${kind}`);
        poly.setAttribute('data-zone-cell', kind);
        poly.setAttribute(
          'points',
          `${p0[0].toFixed(1)},${p0[1].toFixed(1)} ${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)} ${p3[0].toFixed(1)},${p3[1].toFixed(1)}`,
        );
      }
      return count;
    };

    let cellCount = 0;
    cellCount = drawCells(zones.residential, 'residential', cellCount);
    cellCount = drawCells(zones.agro, 'agro', cellCount);
    for (let i = cellCount; i < cellPool.length; i++) {
      cellPool[i]!.setAttribute('display', 'none');
    }

    const edges = extractZoneBoundaryEdges(zones, terrain);
    let edgeCount = 0;
    for (const e of edges) {
      const a = project(e.x0, e.y, e.z0);
      const b = project(e.x1, e.y, e.z1);
      if (!a || !b) continue;
      if (
        Math.max(a[0], b[0]) < -40 ||
        Math.min(a[0], b[0]) > w + 40 ||
        Math.max(a[1], b[1]) < -40 ||
        Math.min(a[1], b[1]) > h + 40
      ) {
        continue;
      }
      while (edgePool.length <= edgeCount) {
        const line = createSvgEl('line');
        edgePool.push(line);
        edgeGroup.append(line);
      }
      const line = edgePool[edgeCount++]!;
      line.removeAttribute('display');
      line.setAttribute('class', `lc-zone-edge lc-zone-${e.kind}`);
      line.setAttribute('data-zone-edge', e.kind);
      line.setAttribute('x1', a[0].toFixed(1));
      line.setAttribute('y1', a[1].toFixed(1));
      line.setAttribute('x2', b[0].toFixed(1));
      line.setAttribute('y2', b[1].toFixed(1));
    }
    for (let i = edgeCount; i < edgePool.length; i++) {
      edgePool[i]!.setAttribute('display', 'none');
    }
  };

  return {
    el: svg,
    update() {
      if (!opts.isCharter()) {
        hideAll();
        return;
      }
      const zones = opts.getZones();
      if (zones.residential.length === 0 && zones.agro.length === 0) {
        hideAll();
        return;
      }
      svg.removeAttribute('hidden');
      const terrain = opts.getTerrain();
      const cam = opts.view.getCamera();
      const w = opts.view.canvas.clientWidth || 1280;
      const h = opts.view.canvas.clientHeight || 800;
      const sig = `${zoneSignature(zones, terrain)}@${cam.yaw}:${cam.pitch}:${cam.zoom}:${cam.target.join(',')}:${w}x${h}`;
      if (sig === lastSignature) return;
      lastSignature = sig;
      renderOverlay(zones, terrain, w, h);
    },
    dispose() {
      hideAll();
      svg.remove();
    },
  };
}
