// Hand-drawn parchment World Sea Chart modal for Little Harbor Charter.
// Strictly uses el() + textContent + SVG createElementNS (zero innerHTML concatenation)
// and static literal t('...') keys for full 9-language localization.

import { t } from '@/i18n';
import type { CharterBridge } from '@/life/economy/bridge';
import {
  canAffordSeaExploration,
  canExploreSeaNode,
  MOTHER_ISLAND_NODE_ID,
  type SeaChartState,
  type SeaNode,
  type SeaNodeKind,
} from '@/world/empire';
import { el } from '../dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_STEP = 72;

export interface CharterSeaChartModalOptions {
  readonly root: HTMLElement;
  readonly getBridge: () => CharterBridge | null;
  readonly onBeforeOpen?: () => void;
  readonly onExplored?: (node: SeaNode) => void;
  readonly onVisibilityChange?: (open: boolean) => void;
  readonly onToast?: (msg: string) => void;
}

export interface CharterSeaChartModal {
  readonly modalEl: HTMLElement;
  hasOpenModal(): boolean;
  open(): void;
  close(): boolean;
  toggle(): void;
  closeOnEscape(): boolean;
  reset(): void;
  update(): void;
  dispose(): void;
}

function setHidden(node: Element, hidden: boolean): void {
  if (hidden) node.setAttribute('hidden', '');
  else node.removeAttribute('hidden');
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

export function seaNodeKindLabel(kind: SeaNodeKind): string {
  switch (kind) {
    case 'mother_island':
      return t('Mother Island');
    case 'pirate_lair':
      return t('Pirate Lair');
    case 'city_state':
      return t('Foreign City-State');
    case 'fertile_island':
      return t('Fertile New Island');
  }
}

export function seaNodeName(node: Pick<SeaNode, 'kind' | 'nameVariant'>): string {
  const v = ((node.nameVariant % 6) + 6) % 6;
  switch (node.kind) {
    case 'mother_island':
      return t('Mother Harbor');
    case 'pirate_lair':
      switch (v) {
        case 0:
          return t('Blackreef Cove');
        case 1:
          return t('Skull Shoal');
        case 2:
          return t('Sunken Mast Bastion');
        case 3:
          return t('Redtide Anchorage');
        case 4:
          return t('Barnacle Redoubt');
        default:
          return t('Corsair Strait');
      }
    case 'city_state':
      switch (v) {
        case 0:
          return t('Port Aurelia');
        case 1:
          return t('Ochre Guildhall');
        case 2:
          return t('Saffron Quay');
        case 3:
          return t('Marble League');
        case 4:
          return t('Amber Republic');
        default:
          return t('Solis Free City');
      }
    case 'fertile_island':
      switch (v) {
        case 0:
          return t('Cedar Atoll');
        case 1:
          return t('Emerald Cay');
        case 2:
          return t('Sunfruit Isle');
        case 3:
          return t('Pearl Lagoon');
        case 4:
          return t('Highwind Meadow');
        default:
          return t('Silverbrook Island');
      }
  }
}

export function seaNodeDesc(kind: SeaNodeKind): string {
  switch (kind) {
    case 'mother_island':
      return t('Your chartered home port at the heart of the archipelago.');
    case 'pirate_lair':
      return t('Hostile corsair stronghold guarding contested sea lanes.');
    case 'city_state':
      return t('Prosperous maritime city-state open to distant diplomacy and trade.');
    case 'fertile_island':
      return t('Unclaimed fertile island rich in virgin timber and coastal anchorage.');
  }
}

function seaNodeGlyph(node: SeaNode): string {
  if (!node.explored) return '?';
  switch (node.kind) {
    case 'mother_island':
      return '⚓';
    case 'pirate_lair':
      return '☠';
    case 'city_state':
      return '🏛';
    case 'fertile_island':
      return '🌿';
  }
}

function nodePoint(node: SeaNode): readonly [number, number] {
  if (node.ring <= 0) return [0, 0];
  const radius = (node.ring + node.radiusOffset) * RING_STEP;
  return [Math.cos(node.angleRad) * radius, Math.sin(node.angleRad) * radius];
}

function defaultSelection(chart: SeaChartState): string {
  const firstReachable = chart.nodes.find((n) => !n.explored && canExploreSeaNode(chart, n.id).ok);
  return firstReachable?.id ?? MOTHER_ISLAND_NODE_ID;
}

export function createCharterSeaChartModal(
  opts: CharterSeaChartModalOptions,
): CharterSeaChartModal {
  let selectedId: string | null = null;
  let renderedSig = '';

  const titleEl = el('h2', {
    class: 'lc-charter-modal-title',
    text: t('World Sea Chart'),
  });
  const statsBadgeEl = el('span', {
    class: 'lc-charter-sea-chart-badge',
    attrs: { 'data-sea-chart-stats': 'true' },
  });
  const storesBadgeEl = el('span', {
    class: 'lc-charter-sea-chart-stores',
    attrs: { 'data-sea-chart-stores': 'true' },
  });
  const closeBtn = el('button', {
    class: 'lc-charter-guide-close',
    text: '×',
    attrs: {
      type: 'button',
      'aria-label': t('Close'),
      'data-charter-sea-chart-close': 'true',
    },
    on: {
      click: () => {
        api.close();
      },
    },
  });

  const subtitleEl = el('p', {
    class: 'lc-charter-sea-chart-sub',
    text: t('Chart outer sea rings beyond the mist using food & florins. Press M or Esc to close.'),
  });

  const svg = svgEl('svg', {
    class: 'lc-sea-chart-svg',
    viewBox: '-190 -190 380 380',
    role: 'img',
    'aria-label': t('World Sea Chart'),
    'data-sea-chart-svg': 'true',
  });
  const mapWrapEl = el('div', { class: 'lc-sea-chart-map-wrap' }, [svg]);

  const legendEl = el('div', { class: 'lc-sea-chart-legend' }, [
    el('span', { class: 'lc-sea-legend-item lc-kind-mother_island', text: t('Mother Island') }),
    el('span', { class: 'lc-sea-legend-item lc-kind-pirate_lair', text: t('Pirate Lair') }),
    el('span', { class: 'lc-sea-legend-item lc-kind-city_state', text: t('Foreign City-State') }),
    el('span', { class: 'lc-sea-legend-item lc-kind-fertile_island', text: t('Fertile New Island') }),
    el('span', { class: 'lc-sea-legend-item lc-kind-fog', text: t('Uncharted Fog') }),
  ]);

  const inspectorTitleEl = el('strong', {
    class: 'lc-sea-inspector-title',
    attrs: { 'data-sea-inspector-title': 'true' },
  });
  const inspectorBadgeEl = el('span', {
    class: 'lc-sea-inspector-badge',
    attrs: { 'data-sea-inspector-badge': 'true' },
  });
  const inspectorMetaEl = el('div', {
    class: 'lc-sea-inspector-meta',
    attrs: { 'data-sea-inspector-meta': 'true' },
  });
  const inspectorDescEl = el('p', {
    class: 'lc-sea-inspector-desc',
    attrs: { 'data-sea-inspector-desc': 'true' },
  });
  const exploreBtn = el('button', {
    class: 'lc-charter-btn lc-primary lc-sea-explore-btn',
    attrs: { type: 'button', 'data-sea-explore': '' },
    on: {
      click: () => {
        if (!selectedId) return;
        const bridge = opts.getBridge();
        if (!bridge?.exploreSeaNode) return;
        const res = bridge.exploreSeaNode(selectedId);
        if (res.ok) {
          opts.onToast?.(
            t('Charted {name} (Ring {r})!', {
              name: seaNodeName(res.node),
              r: res.node.ring,
            }),
          );
          opts.onExplored?.(res.node);
          renderedSig = '';
          api.update();
        } else if (res.reason === 'insufficient_provisions') {
          opts.onToast?.(
            t('Need {food} food to launch this expedition.', {
              food: res.cost?.provisions ?? 0,
            }),
          );
        } else if (res.reason === 'insufficient_florins') {
          opts.onToast?.(
            t('Need {florins} florins to fund this expedition.', {
              florins: res.cost?.florins ?? 0,
            }),
          );
        } else if (res.reason === 'ring_locked') {
          opts.onToast?.(t('Chart an inner ring first to reach this sea zone.'));
        }
      },
    },
  });

  const inspectorEl = el(
    'div',
    {
      class: 'lc-sea-chart-inspector',
      attrs: { 'data-sea-inspector': 'true' },
    },
    [
      el('div', { class: 'lc-sea-inspector-info' }, [
        el('div', { class: 'lc-sea-inspector-head' }, [inspectorTitleEl, inspectorBadgeEl]),
        inspectorMetaEl,
        inspectorDescEl,
      ]),
      exploreBtn,
    ],
  );

  const dialogEl = el(
    'div',
    {
      class: 'lc-card lc-charter-sea-chart-modal',
      attrs: {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('World Sea Chart'),
        'data-ui': 'charter-sea-chart-dialog',
      },
    },
    [
      el('div', { class: 'lc-charter-res-head' }, [
        titleEl,
        statsBadgeEl,
        storesBadgeEl,
        closeBtn,
      ]),
      subtitleEl,
      mapWrapEl,
      legendEl,
      inspectorEl,
    ],
  );

  const modalEl = el(
    'div',
    {
      class: 'lc-charter-modal-backdrop lc-charter-sea-chart-backdrop',
      attrs: { 'data-ui': 'charter-sea-chart-modal', hidden: '' },
      on: {
        click: (e) => {
          if (e.target === modalEl) api.close();
        },
      },
    },
    [dialogEl],
  );

  opts.root.append(modalEl);

  const renderSvgChart = (chart: SeaChartState, activeId: string): void => {
    const half = Math.max(190, Math.round((chart.maxGeneratedRing + 0.92) * RING_STEP));
    svg.setAttribute('viewBox', `${-half} ${-half} ${half * 2} ${half * 2}`);

    const children: SVGElement[] = [];
    const bg = svgEl('rect', {
      x: String(-half),
      y: String(-half),
      width: String(half * 2),
      height: String(half * 2),
      rx: '14',
      class: 'lc-sea-parchment-bg',
    });
    children.push(bg);

    // Compass rose crosshairs & N/E/S/W cardinal markers
    const compassR = (chart.maxGeneratedRing + 0.68) * RING_STEP;
    children.push(
      svgEl('line', {
        x1: String(-compassR),
        y1: '0',
        x2: String(compassR),
        y2: '0',
        class: 'lc-sea-compass-line',
      }),
      svgEl('line', {
        x1: '0',
        y1: String(-compassR),
        x2: '0',
        y2: String(compassR),
        class: 'lc-sea-compass-line',
      }),
    );
    const cardinals: ReadonlyArray<readonly [string, number, number]> = [
      ['N', 0, -compassR - 10],
      ['E', compassR + 11, 4],
      ['S', 0, compassR + 14],
      ['W', -compassR - 12, 4],
    ];
    for (const [label, cx, cy] of cardinals) {
      const txt = svgEl('text', {
        x: String(cx),
        y: String(cy),
        'text-anchor': 'middle',
        class: 'lc-sea-compass-label',
      });
      txt.textContent = label;
      children.push(txt);
    }

    // Concentric ring circles + outer uncharted mist boundary
    for (let r = 1; r <= chart.maxGeneratedRing; r++) {
      children.push(
        svgEl('circle', {
          cx: '0',
          cy: '0',
          r: String(r * RING_STEP),
          class: 'lc-sea-ring-circle',
        }),
      );
    }
    children.push(
      svgEl('circle', {
        cx: '0',
        cy: '0',
        r: String((chart.maxGeneratedRing + 0.52) * RING_STEP),
        class: 'lc-sea-mist-circle',
      }),
    );

    const posById = new Map<string, readonly [number, number]>();
    const nodeById = new Map<string, SeaNode>();
    for (const node of chart.nodes) {
      posById.set(node.id, nodePoint(node));
      nodeById.set(node.id, node);
    }

    // Hand-drawn sea lanes between ring nodes and their inner-ring parent
    for (const node of chart.nodes) {
      if (!node.parentId) continue;
      const from = posById.get(node.parentId);
      const to = posById.get(node.id);
      const parentNode = nodeById.get(node.parentId);
      if (!from || !to) continue;
      const laneClass =
        node.explored && parentNode?.explored ? 'lc-sea-lane lc-explored' : 'lc-sea-lane lc-fog';
      children.push(
        svgEl('line', {
          x1: from[0].toFixed(1),
          y1: from[1].toFixed(1),
          x2: to[0].toFixed(1),
          y2: to[1].toFixed(1),
          class: laneClass,
        }),
      );
    }

    // Node seals & labels
    for (const node of chart.nodes) {
      const [nx, ny] = posById.get(node.id)!;
      const check = canExploreSeaNode(chart, node.id);
      const reachable = !node.explored && check.ok;
      const isSelected = node.id === activeId;
      const stateClass = node.explored
        ? `lc-explored lc-kind-${node.kind}`
        : reachable
          ? 'lc-fog lc-reachable'
          : 'lc-fog lc-locked';

      const nodeLabel = node.explored
        ? seaNodeName(node)
        : t('Fog · R{r}', { r: node.ring });

      const group = svgEl('g', {
        transform: `translate(${nx.toFixed(1)}, ${ny.toFixed(1)})`,
        class: `lc-sea-node ${stateClass}${isSelected ? ' lc-selected' : ''}`,
        role: 'button',
        tabindex: '0',
        'aria-label': nodeLabel,
        'data-sea-node': node.id,
        'data-sea-ring': String(node.ring),
        'data-sea-kind': node.kind,
        'data-sea-explored': String(node.explored),
        'data-sea-reachable': String(reachable),
      });

      const selectThis = (): void => {
        selectedId = node.id;
        renderedSig = '';
        api.update();
      };
      group.addEventListener('click', selectThis);
      group.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectThis();
        }
      });

      const radius = node.ring === 0 ? 18 : 14;
      if (isSelected) {
        group.append(
          svgEl('circle', {
            cx: '0',
            cy: '0',
            r: String(radius + 5),
            class: 'lc-sea-node-halo',
          }),
        );
      }
      group.append(
        svgEl('circle', {
          cx: '0',
          cy: '0',
          r: String(radius),
          class: 'lc-sea-node-seal',
        }),
      );

      const glyph = svgEl('text', {
        x: '0',
        y: '4.5',
        'text-anchor': 'middle',
        class: 'lc-sea-node-glyph',
      });
      glyph.textContent = seaNodeGlyph(node);
      group.append(glyph);

      const caption = svgEl('text', {
        x: '0',
        y: String(radius + 13),
        'text-anchor': 'middle',
        class: 'lc-sea-node-caption',
      });
      caption.textContent = nodeLabel;
      group.append(caption);

      children.push(group);
    }

    svg.replaceChildren(...children);
  };

  const renderInspector = (
    chart: SeaChartState,
    activeId: string,
    provisions: number,
    florins: number,
  ): void => {
    const node =
      chart.nodes.find((n) => n.id === activeId) ??
      chart.nodes.find((n) => n.id === MOTHER_ISLAND_NODE_ID)!;

    exploreBtn.setAttribute('data-sea-explore', node.id);
    if (node.explored) {
      inspectorTitleEl.textContent = seaNodeName(node);
      inspectorBadgeEl.textContent = seaNodeKindLabel(node.kind);
      inspectorBadgeEl.className = `lc-sea-inspector-badge lc-kind-${node.kind}`;
      inspectorMetaEl.textContent = t('Ring {r} · Richness {rich}/3 · Charted Day {d}', {
        r: node.ring,
        rich: node.richness,
        d: node.discoveredDay ?? 1,
      });
      inspectorDescEl.textContent = seaNodeDesc(node.kind);
      exploreBtn.textContent = t('Charted');
      exploreBtn.disabled = true;
      return;
    }

    inspectorTitleEl.textContent = t('Uncharted Sea (Ring {r})', { r: node.ring });
    inspectorBadgeEl.textContent = t('Uncharted Fog');
    inspectorBadgeEl.className = 'lc-sea-inspector-badge lc-kind-fog';

    const check = canExploreSeaNode(chart, node.id);
    if (check.ok) {
      const affordable = canAffordSeaExploration({ provisions, florins }, check.cost);
      inspectorMetaEl.textContent = t('Cost: {food} Food · {florins} Florins', {
        food: check.cost.provisions,
        florins: check.cost.florins,
      });
      inspectorDescEl.textContent = t(
        'Send scouts to part the mist in Ring {r} and chart the next horizon.',
        { r: node.ring },
      );
      exploreBtn.textContent = t('Chart Horizon ({food} Food · {florins}F)', {
        food: check.cost.provisions,
        florins: check.cost.florins,
      });
      exploreBtn.disabled = !affordable;
    } else {
      inspectorMetaEl.textContent = t('Ring {r} Locked', { r: node.ring });
      inspectorDescEl.textContent = t(
        'Chart any sea node in Ring {r} first to extend fleet range.',
        { r: Math.max(1, node.ring - 1) },
      );
      exploreBtn.textContent = t('Ring {r} Locked', { r: node.ring });
      exploreBtn.disabled = true;
    }
  };

  const api: CharterSeaChartModal = {
    modalEl,
    hasOpenModal: () => !modalEl.hasAttribute('hidden'),
    open() {
      const bridge = opts.getBridge();
      if (!bridge || bridge.getState().mode !== 'charter') return;
      opts.onBeforeOpen?.();
      const chart = bridge.getSeaChart?.();
      if (chart && (!selectedId || !chart.nodes.some((n) => n.id === selectedId))) {
        selectedId = defaultSelection(chart);
      }
      renderedSig = '';
      setHidden(modalEl, false);
      api.update();
      opts.onVisibilityChange?.(true);
    },
    close() {
      if (modalEl.hasAttribute('hidden')) return false;
      setHidden(modalEl, true);
      opts.onVisibilityChange?.(false);
      return true;
    },
    toggle() {
      if (api.hasOpenModal()) api.close();
      else api.open();
    },
    closeOnEscape() {
      return api.close();
    },
    reset() {
      selectedId = null;
      renderedSig = '';
      if (!modalEl.hasAttribute('hidden')) {
        setHidden(modalEl, true);
        opts.onVisibilityChange?.(false);
      }
    },
    update() {
      const bridge = opts.getBridge();
      if (!bridge || bridge.getState().mode !== 'charter') {
        api.reset();
        return;
      }
      if (modalEl.hasAttribute('hidden')) return;

      const chart = bridge.getSeaChart?.();
      if (!chart) return;
      if (!selectedId || !chart.nodes.some((n) => n.id === selectedId)) {
        selectedId = defaultSelection(chart);
      }
      const st = bridge.getState();
      const sig = `${chart.seed}|${chart.maxGeneratedRing}|${chart.exploredIds.join(',')}|${selectedId}|${st.provisions}|${st.florins}`;
      if (sig === renderedSig) return;
      renderedSig = sig;

      statsBadgeEl.textContent = t('Charted {explored}/{total} · Ring {ring}', {
        explored: chart.exploredIds.length,
        total: chart.nodes.length,
        ring: chart.maxGeneratedRing,
      });
      storesBadgeEl.textContent = t('Stores: {food} Food · {florins} Florins', {
        food: st.provisions,
        florins: st.florins,
      });
      renderSvgChart(chart, selectedId);
      renderInspector(chart, selectedId, st.provisions, st.florins);
    },
    dispose() {
      modalEl.remove();
    },
  };

  return api;
}
