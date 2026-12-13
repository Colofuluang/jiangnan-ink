// Hand-drawn parchment World Sea Chart modal for Little Harbor Charter.
// Strictly uses el() + textContent + SVG createElementNS (zero innerHTML concatenation)
// and static literal t('...') keys for full 9-language localization.

import { t } from '@/i18n';
import type {
  CharterBridge,
  EmpireCrossIslandSummary,
  EmpirePowerStatus,
  SeaStrategyFailReason,
} from '@/life/economy/bridge';
import { ECONOMY } from '@/style/economy';
import {
  canAffordSeaExploration,
  canExploreSeaNode,
  cityStateAllyRequirement,
  cityStateConquestRequirement,
  colonyFoundCost,
  MOTHER_ISLAND_NODE_ID,
  pirateLairRequirement,
  type SeaChartState,
  type SeaNode,
  type SeaNodeKind,
  type SeaNodeStrategicStatus,
} from '@/world/empire';
import { el } from '../dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_STEP = 72;

export interface CharterSeaChartModalOptions {
  readonly root: HTMLElement;
  readonly getBridge: () => CharterBridge | null;
  readonly onBeforeOpen?: () => void;
  readonly onExplored?: (node: SeaNode) => void;
  readonly onStrategyAction?: (
    action: 'raid' | 'conquer' | 'ally' | 'colonize',
    node: SeaNode,
  ) => void;
  readonly onIslandSwitched?: (nodeId: string) => void;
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

function seaNodeGlyph(node: SeaNode, status: SeaNodeStrategicStatus = 'none'): string {
  if (!node.explored) return '?';
  if (status === 'pirate_cleared') return '✓';
  if (status === 'vassal') return '⚔';
  if (status === 'allied') return '★';
  if (status === 'colonized') return '🏘';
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

function strategyFailToast(reason: SeaStrategyFailReason): string {
  switch (reason) {
    case 'insufficient_fleet_power':
      return t('Fleet Power is too low for this expedition.');
    case 'insufficient_diplomacy':
      return t('Wonder Diplomacy is too low for this treaty.');
    case 'insufficient_provisions':
      return t('Not enough food to provision the expedition.');
    case 'insufficient_florins':
      return t('Not enough florins to fund the expedition.');
    case 'insufficient_materials':
      return t('Not enough timber to establish a colony.');
    case 'colony_limit':
      return t('Maximum number of Charter colonies reached.');
    default:
      return t('This sea action is currently unavailable.');
  }
}

function formatNetValue(n: number): string {
  return n > 0 ? `+${n}` : String(n);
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

  const fleetBadgeEl = el('span', {
    class: 'lc-charter-sea-chart-badge lc-sea-power-badge',
    attrs: { 'data-sea-fleet-power': 'true' },
  });
  const diplomacyBadgeEl = el('span', {
    class: 'lc-charter-sea-chart-badge lc-sea-dip-badge',
    attrs: { 'data-sea-diplomacy': 'true' },
  });
  const bonusesBadgeEl = el('span', {
    class: 'lc-sea-bonuses-text',
    attrs: { 'data-sea-bonuses': 'true' },
  });
  const powerStripEl = el(
    'div',
    {
      class: 'lc-sea-power-strip',
      attrs: { 'data-sea-chart-power': 'true' },
    },
    [fleetBadgeEl, diplomacyBadgeEl, bonusesBadgeEl],
  );

  const empireTotalEl = el('span', {
    class: 'lc-sea-empire-total',
    attrs: { 'data-sea-empire-total': 'true' },
  });
  const islandButtonsEl = el('div', {
    class: 'lc-sea-island-buttons',
    attrs: { 'data-sea-island-buttons': 'true' },
  });
  const islandsStripEl = el(
    'div',
    {
      class: 'lc-sea-islands-strip',
      attrs: { 'data-sea-chart-islands': 'true' },
    },
    [empireTotalEl, islandButtonsEl],
  );

  const svg = svgEl('svg', {
    class: 'lc-sea-chart-svg',
    viewBox: '-204 -204 408 408',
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
  const strategyActionsEl = el('div', {
    class: 'lc-sea-strategy-actions',
    attrs: { 'data-sea-actions': 'true', hidden: '' },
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
      el('div', { class: 'lc-sea-inspector-actions' }, [exploreBtn, strategyActionsEl]),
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
      powerStripEl,
      islandsStripEl,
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

  const renderSvgChart = (
    chart: SeaChartState,
    selectedNodeId: string,
    activeIslandId: string,
    nodeStates: Readonly<Record<string, SeaNodeStrategicStatus>>,
  ): void => {
    const half = Math.max(204, Math.round((chart.maxGeneratedRing + 1.08) * RING_STEP));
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
      const isSelected = node.id === selectedNodeId;
      const status: SeaNodeStrategicStatus = nodeStates[node.id] ?? 'none';
      const isActiveIsland = node.id === activeIslandId;
      const stateClass = node.explored
        ? `lc-explored lc-kind-${node.kind}${status !== 'none' ? ` lc-status-${status}` : ''}${isActiveIsland ? ' lc-active-island' : ''}`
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
        'data-sea-status': status,
        'data-sea-active-island': String(isActiveIsland),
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
      if (isActiveIsland) {
        group.append(
          svgEl('circle', {
            cx: '0',
            cy: '0',
            r: String(radius + 3),
            class: 'lc-sea-node-active-ring',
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
      glyph.textContent = seaNodeGlyph(node, status);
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

  const triggerIslandSwitch = (bridge: CharterBridge, nodeId: string, node: SeaNode): void => {
    if (!bridge.switchIsland) return;
    const res = bridge.switchIsland(nodeId);
    if (res.ok) {
      if (!res.alreadyActive) {
        opts.onToast?.(t('Fleet arrived at {name}!', { name: seaNodeName(node) }));
        opts.onIslandSwitched?.(nodeId);
      }
      api.close();
    } else {
      opts.onToast?.(strategyFailToast(res.reason));
    }
  };

  const renderInspector = (
    bridge: CharterBridge,
    chart: SeaChartState,
    selectedNodeId: string,
    activeIslandId: string,
    nodeStates: Readonly<Record<string, SeaNodeStrategicStatus>>,
    power: EmpirePowerStatus,
    provisions: number,
    materials: number,
    florins: number,
  ): void => {
    const node =
      chart.nodes.find((n) => n.id === selectedNodeId) ??
      chart.nodes.find((n) => n.id === MOTHER_ISLAND_NODE_ID)!;
    const status: SeaNodeStrategicStatus = nodeStates[node.id] ?? 'none';

    exploreBtn.setAttribute('data-sea-explore', node.id);
    if (node.explored) {
      setHidden(exploreBtn, true);
      setHidden(strategyActionsEl, false);
      inspectorTitleEl.textContent = seaNodeName(node);
      inspectorBadgeEl.textContent = seaNodeKindLabel(node.kind);
      inspectorBadgeEl.className = `lc-sea-inspector-badge lc-kind-${node.kind}`;

      const actionBtns: HTMLElement[] = [];

      if (node.kind === 'mother_island') {
        inspectorMetaEl.textContent = t('Ring 0 · Chartered Capital');
        inspectorDescEl.textContent = seaNodeDesc(node.kind);
        const isCurrent = node.id === activeIslandId;
        actionBtns.push(
          el('button', {
            class: isCurrent ? 'lc-charter-btn' : 'lc-charter-btn lc-primary',
            text: isCurrent ? t('Active Island') : t('Sail to Mother Harbor'),
            attrs: {
              type: 'button',
              'data-sea-switch': node.id,
              ...(isCurrent ? { disabled: '' } : {}),
            },
            on: { click: () => triggerIslandSwitch(bridge, node.id, node) },
          }),
        );
      } else if (node.kind === 'pirate_lair') {
        const req = pirateLairRequirement(node);
        if (status === 'pirate_cleared') {
          inspectorMetaEl.textContent = t('Ring {r} · Pirate Lair Cleared', { r: node.ring });
          inspectorDescEl.textContent = t(
            'Corsair stronghold neutralized. Future Mother Island raid strength is suppressed.',
          );
          actionBtns.push(
            el('button', {
              class: 'lc-charter-btn',
              text: t('Lair Cleared'),
              attrs: { type: 'button', disabled: '', 'data-sea-cleared': node.id },
            }),
          );
        } else {
          inspectorMetaEl.textContent = t(
            'Ring {r} · Need Fleet {req} (Yours {cur}) · Loot +{fl}F +{mat}T',
            {
              r: node.ring,
              req: req.fleetPower,
              cur: power.fleetPower,
              fl: req.loot.florins,
              mat: req.loot.materials,
            },
          );
          inspectorDescEl.textContent = t(
            'Raid this lair to seize plunder and suppress pirate raids (-15% wave size & longer cooldown).',
          );
          const canRaid =
            Boolean(bridge.raidPirateLair) &&
            power.fleetPower >= req.fleetPower &&
            provisions >= req.cost.provisions &&
            florins >= req.cost.florins;
          actionBtns.push(
            el('button', {
              class: 'lc-charter-btn lc-primary',
              text: t('Raid Lair ({food} Food · {florins}F)', {
                food: req.cost.provisions,
                florins: req.cost.florins,
              }),
              attrs: {
                type: 'button',
                'data-sea-raid-lair': node.id,
                ...(canRaid ? {} : { disabled: '' }),
              },
              on: {
                click: () => {
                  const res = bridge.raidPirateLair?.(node.id);
                  if (!res) return;
                  if (res.ok) {
                    opts.onToast?.(
                      t('Cleared {name}! Seized +{fl}F +{mat}T & suppressed future raids!', {
                        name: seaNodeName(node),
                        fl: res.req.loot.florins,
                        mat: res.req.loot.materials,
                      }),
                    );
                    opts.onStrategyAction?.('raid', node);
                    renderedSig = '';
                    api.update();
                  } else {
                    opts.onToast?.(strategyFailToast(res.reason));
                  }
                },
              },
            }),
          );
        }
      } else if (node.kind === 'city_state') {
        const conq = cityStateConquestRequirement(node);
        const ally = cityStateAllyRequirement(node);
        if (status === 'vassal') {
          inspectorMetaEl.textContent = t('Ring {r} · Vassal Tribute (+{fl}F +{mat}T/d)', {
            r: node.ring,
            fl: conq.dailyTribute.florins,
            mat: conq.dailyTribute.materials,
          });
          inspectorDescEl.textContent = t('Conquered vassal city-state paying daily tribute at dawn.');
          actionBtns.push(
            el('button', {
              class: 'lc-charter-btn',
              text: t('Vassal City-State'),
              attrs: { type: 'button', disabled: '', 'data-sea-vassal': node.id },
            }),
          );
        } else if (status === 'allied') {
          inspectorMetaEl.textContent = t('Ring {r} · Allied Route (+{fl}F +{food} Food/d · Escort)', {
            r: node.ring,
            fl: ally.dailyTrade.florins,
            food: ally.dailyTrade.provisions,
          });
          inspectorDescEl.textContent = t(
            'Allied city-state sends daily trade goods and escorts Mother Island against raids.',
          );
          actionBtns.push(
            el('button', {
              class: 'lc-charter-btn',
              text: t('Allied City-State'),
              attrs: { type: 'button', disabled: '', 'data-sea-allied': node.id },
            }),
          );
        } else {
          inspectorMetaEl.textContent = t(
            'Conquer: Fleet {fp} (+{tFl}F +{tMat}T/d) · Ally: Diplomacy {dip} (+{aFl}F +{aFood} Food/d)',
            {
              fp: conq.fleetPower,
              tFl: conq.dailyTribute.florins,
              tMat: conq.dailyTribute.materials,
              dip: ally.diplomacy,
              aFl: ally.dailyTrade.florins,
              aFood: ally.dailyTrade.provisions,
            },
          );
          inspectorDescEl.textContent = t(
            'Subdue by fleet force for daily tribute, or forge an alliance via wonder diplomacy for high-margin trade & raid escort.',
          );
          const canConquer =
            Boolean(bridge.conquerCityState) &&
            power.fleetPower >= conq.fleetPower &&
            provisions >= conq.cost.provisions &&
            florins >= conq.cost.florins;
          const canAlly =
            Boolean(bridge.allyCityState) &&
            power.diplomacy >= ally.diplomacy &&
            provisions >= ally.cost.provisions &&
            florins >= ally.cost.florins;
          actionBtns.push(
            el('button', {
              class: 'lc-charter-btn',
              text: t('Conquer ({food} Food · {florins}F)', {
                food: conq.cost.provisions,
                florins: conq.cost.florins,
              }),
              attrs: {
                type: 'button',
                'data-sea-conquer': node.id,
                ...(canConquer ? {} : { disabled: '' }),
              },
              on: {
                click: () => {
                  const res = bridge.conquerCityState?.(node.id);
                  if (!res) return;
                  if (res.ok) {
                    opts.onToast?.(
                      t('{name} subdued! Paying +{fl}F +{mat}T daily tribute.', {
                        name: seaNodeName(node),
                        fl: res.req.dailyTribute.florins,
                        mat: res.req.dailyTribute.materials,
                      }),
                    );
                    opts.onStrategyAction?.('conquer', node);
                    renderedSig = '';
                    api.update();
                  } else {
                    opts.onToast?.(strategyFailToast(res.reason));
                  }
                },
              },
            }),
            el('button', {
              class: 'lc-charter-btn lc-primary',
              text: t('Form Alliance ({food} Food · {florins}F)', {
                food: ally.cost.provisions,
                florins: ally.cost.florins,
              }),
              attrs: {
                type: 'button',
                'data-sea-ally': node.id,
                ...(canAlly ? {} : { disabled: '' }),
              },
              on: {
                click: () => {
                  const res = bridge.allyCityState?.(node.id);
                  if (!res) return;
                  if (res.ok) {
                    opts.onToast?.(
                      t('Allied with {name}! Trade route & raid escort active.', {
                        name: seaNodeName(node),
                      }),
                    );
                    opts.onStrategyAction?.('ally', node);
                    renderedSig = '';
                    api.update();
                  } else {
                    opts.onToast?.(strategyFailToast(res.reason));
                  }
                },
              },
            }),
          );
        }
      } else {
        // fertile_island
        if (status === 'colonized') {
          const isCurrent = node.id === activeIslandId;
          inspectorMetaEl.textContent = t('Ring {r} · Richness {rich}/3 · Playable 48×48 Colony', {
            r: node.ring,
            rich: node.richness,
          });
          inspectorDescEl.textContent = t(
            'Active colony sharing your treasury & blessings. Switch here to build farms, mills, and docks.',
          );
          actionBtns.push(
            el('button', {
              class: isCurrent ? 'lc-charter-btn' : 'lc-charter-btn lc-primary',
              text: isCurrent ? t('Active Island') : t('Sail to Colony'),
              attrs: {
                type: 'button',
                'data-sea-switch': node.id,
                ...(isCurrent ? { disabled: '' } : {}),
              },
              on: { click: () => triggerIslandSwitch(bridge, node.id, node) },
            }),
          );
        } else {
          const cost = colonyFoundCost();
          inspectorMetaEl.textContent = t(
            'Ring {r} · Richness {rich}/3 · Cost {food} Food · {mat}T · {fl}F',
            {
              r: node.ring,
              rich: node.richness,
              food: cost.provisions,
              mat: cost.materials,
              fl: cost.florins,
            },
          );
          inspectorDescEl.textContent = seaNodeDesc(node.kind);
          const canFound =
            Boolean(bridge.foundColony) &&
            power.colonizedIslands < ECONOMY.colonyMaxCount &&
            provisions >= cost.provisions &&
            materials >= cost.materials &&
            florins >= cost.florins;
          actionBtns.push(
            el('button', {
              class: 'lc-charter-btn lc-primary',
              text: t('Found Colony ({food} Food · {mat}T · {florins}F)', {
                food: cost.provisions,
                mat: cost.materials,
                florins: cost.florins,
              }),
              attrs: {
                type: 'button',
                'data-sea-colonize': node.id,
                ...(canFound ? {} : { disabled: '' }),
              },
              on: {
                click: () => {
                  const res = bridge.foundColony?.(node.id);
                  if (!res) return;
                  if (res.ok) {
                    opts.onToast?.(
                      t('Founded colony {name}! Click Sail to Colony to build there.', {
                        name: seaNodeName(node),
                      }),
                    );
                    opts.onStrategyAction?.('colonize', node);
                    renderedSig = '';
                    api.update();
                  } else {
                    opts.onToast?.(strategyFailToast(res.reason));
                  }
                },
              },
            }),
          );
        }
      }

      strategyActionsEl.replaceChildren(...actionBtns);
      return;
    }

    setHidden(exploreBtn, false);
    setHidden(strategyActionsEl, true);
    strategyActionsEl.replaceChildren();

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

  const renderPowerAndIslands = (
    bridge: CharterBridge,
    chart: SeaChartState,
    power: EmpirePowerStatus,
    summary: EmpireCrossIslandSummary | null,
  ): void => {
    fleetBadgeEl.textContent = t('Fleet Power {n}', { n: power.fleetPower });
    diplomacyBadgeEl.textContent = t('Diplomacy {n}', { n: power.diplomacy });

    const bonusParts: string[] = [];
    if (power.raidSuppression > 0) {
      bonusParts.push(t('Raids -{p}%', { p: Math.round(power.raidSuppression * 100) }));
    }
    if (power.allyEscortReduction > 0) {
      bonusParts.push(t('Escort -{p}%', { p: Math.round(power.allyEscortReduction * 100) }));
    }
    if (power.dailyTribute.florins > 0 || power.dailyTribute.materials > 0) {
      bonusParts.push(
        t('Tribute +{fl}F +{mat}T/d', {
          fl: power.dailyTribute.florins,
          mat: power.dailyTribute.materials,
        }),
      );
    }
    if (power.dailyAllianceTrade.florins > 0 || power.dailyAllianceTrade.provisions > 0) {
      bonusParts.push(
        t('Trade +{fl}F +{food} Food/d', {
          fl: power.dailyAllianceTrade.florins,
          food: power.dailyAllianceTrade.provisions,
        }),
      );
    }
    bonusesBadgeEl.textContent =
      bonusParts.length > 0
        ? bonusParts.join(' · ')
        : t('Build Keeps/Towers for Fleet Power; Markets/Cathedrals for Diplomacy.');

    if (!summary) {
      setHidden(islandsStripEl, true);
      return;
    }
    setHidden(islandsStripEl, false);
    empireTotalEl.textContent = t('Empire Net: Food {food}/d · Timber {timber}/d · Florins {florins}/d', {
      food: formatNetValue(summary.empireTotalNet.foodNet),
      timber: formatNetValue(summary.empireTotalNet.timberNet),
      florins: formatNetValue(summary.empireTotalNet.florinsNet),
    });

    const nodeById = new Map(chart.nodes.map((n) => [n.id, n]));
    islandButtonsEl.replaceChildren(
      ...summary.islands.map((isl) => {
        const node = nodeById.get(isl.nodeId) ?? { kind: isl.kind, nameVariant: isl.nameVariant };
        const icon = isl.kind === 'mother_island' ? '⚓' : '🌿';
        const label = t('{icon} {name} · Pop {pop} ({food}/{timber}/{florins})', {
          icon,
          name: seaNodeName(node),
          pop: isl.population,
          food: formatNetValue(isl.dailyNet.foodNet),
          timber: formatNetValue(isl.dailyNet.timberNet),
          florins: formatNetValue(isl.dailyNet.florinsNet),
        });
        return el('button', {
          class: isl.isActive ? 'lc-charter-btn lc-primary lc-sea-island-btn' : 'lc-charter-btn lc-sea-island-btn',
          text: label,
          attrs: {
            type: 'button',
            'data-sea-island-switch': isl.nodeId,
            ...(isl.isActive ? { 'aria-current': 'true' } : {}),
          },
          on: {
            click: () => {
              const targetNode = chart.nodes.find((n) => n.id === isl.nodeId);
              if (targetNode) triggerIslandSwitch(bridge, isl.nodeId, targetNode);
            },
          },
        });
      }),
    );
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
      const empire = bridge.getEmpireState?.();
      const activeIslandId = empire?.activeIslandId ?? MOTHER_ISLAND_NODE_ID;
      const nodeStates = empire?.nodeStates ?? {};
      const power: EmpirePowerStatus = bridge.getEmpirePower?.() ?? {
        fleetPower: ECONOMY.fleetBasePower,
        diplomacy: ECONOMY.diplomacyBase,
        raidSuppression: 0,
        allyEscortReduction: 0,
        clearedPirateLairs: 0,
        vassalCityStates: 0,
        alliedCityStates: 0,
        colonizedIslands: 0,
        dailyTribute: { florins: 0, materials: 0 },
        dailyAllianceTrade: { florins: 0, provisions: 0 },
      };
      const summary = bridge.getEmpireSummary?.() ?? null;
      const statusSig = Object.entries(nodeStates)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
      const islandsSig = summary
        ? summary.islands
            .map(
              (i) =>
                `${i.nodeId}:${i.population}:${i.dailyNet.foodNet}:${i.dailyNet.timberNet}:${i.dailyNet.florinsNet}:${i.isActive}`,
            )
            .join(',')
        : '';
      const sig = `${chart.seed}|${chart.maxGeneratedRing}|${chart.exploredIds.join(',')}|${selectedId}|${st.provisions}|${st.materials}|${st.florins}|${activeIslandId}|${statusSig}|${power.fleetPower}|${power.diplomacy}|${islandsSig}`;
      if (sig === renderedSig) return;
      renderedSig = sig;

      statsBadgeEl.textContent = t('Charted {explored}/{total} · Ring {ring}', {
        explored: chart.exploredIds.length,
        total: chart.nodes.length,
        ring: chart.maxGeneratedRing,
      });
      storesBadgeEl.textContent = t('Stores: {food} Food · {mat}T · {florins}F', {
        food: st.provisions,
        mat: st.materials,
        florins: st.florins,
      });
      renderPowerAndIslands(bridge, chart, power, summary);
      renderSvgChart(chart, selectedId, activeIslandId, nodeStates);
      renderInspector(
        bridge,
        chart,
        selectedId,
        activeIslandId,
        nodeStates,
        power,
        st.provisions,
        st.materials,
        st.florins,
      );
    },
    dispose() {
      modalEl.remove();
    },
  };

  return api;
}
