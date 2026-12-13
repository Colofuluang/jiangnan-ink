import { describe, expect, test } from 'vitest';
import type {
  AllyCityStateResult,
  CharterBridge,
  ColonizeIslandResult,
  ConquerCityStateResult,
  EmpireCrossIslandSummary,
  EmpirePowerStatus,
  ExploreSeaNodeResult,
  RaidPirateLairResult,
  SwitchIslandResult,
} from '@/life/economy/bridge';
import {
  createCharterSeaChartModal,
  seaNodeDesc,
  seaNodeKindLabel,
  seaNodeName,
} from '@/ui/charter/sea-chart';
import {
  allyCityState as applyAllyCityState,
  canAffordSeaExploration,
  canExploreSeaNode,
  cloneEmpireState,
  cloneSeaChart,
  computeEmpireBonuses,
  conquerCityState as applyConquerCityState,
  createInitialEmpireState,
  createSeaChart,
  exploreSeaNode as applyExploreSeaNode,
  foundColony as applyFoundColony,
  MOTHER_ISLAND_NODE_ID,
  raidPirateLair as applyRaidPirateLair,
  type SeaNode,
} from '@/world/empire';
import { createInitialLedger, type CharterMode } from '@/world/ledger';

function makeFakeDom() {
  class FakeNode {
    children: FakeNode[] = [];
    parent: FakeNode | null = null;
    className = '';
    title = '';
    disabled = false;
    private _text = '';
    private _innerHtmlCalls = 0;
    attrs = new Map<string, string>();
    listeners = new Map<string, Array<(e: unknown) => void>>();
    constructor(readonly tagName: string) {}
    get textContent() {
      return this._text;
    }
    set textContent(v: string) {
      this._text = String(v);
    }
    get innerHTML() {
      return '';
    }
    set innerHTML(_v: string) {
      this._innerHtmlCalls++;
    }
    get innerHtmlWriteCount() {
      return this._innerHtmlCalls;
    }
    setAttribute(k: string, v: string) {
      this.attrs.set(k, v);
      if (k === 'class') this.className = v;
    }
    getAttribute(k: string) {
      return this.attrs.get(k) ?? null;
    }
    removeAttribute(k: string) {
      this.attrs.delete(k);
    }
    hasAttribute(k: string) {
      return this.attrs.has(k);
    }
    addEventListener(type: string, fn: (e: unknown) => void) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    click() {
      for (const fn of this.listeners.get('click') ?? []) fn({ type: 'click', target: this });
    }
    append(...nodes: Array<FakeNode | string>) {
      for (const n of nodes) {
        if (typeof n === 'string') continue;
        n.parent = this;
        this.children.push(n);
      }
    }
    replaceChildren(...nodes: Array<FakeNode | string>) {
      this.children = [];
      this.append(...nodes);
    }
    remove() {
      if (this.parent) {
        this.parent.children = this.parent.children.filter((c) => c !== this);
        this.parent = null;
      }
    }
    classList = {
      toggle: () => {},
    };
  }

  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => new FakeNode(tag.toUpperCase()),
    createElementNS: (_ns: string, tag: string) => new FakeNode(tag.toLowerCase()),
  };

  const findByAttr = (node: FakeNode, key: string, val?: string): FakeNode[] => {
    const out: FakeNode[] = [];
    if (node.attrs.has(key) && (val === undefined || node.attrs.get(key) === val)) out.push(node);
    for (const c of node.children) out.push(...findByAttr(c, key, val));
    return out;
  };

  const totalInnerHtmlWrites = (node: FakeNode): number =>
    node.innerHtmlWriteCount + node.children.reduce((acc, c) => acc + totalInnerHtmlWrites(c), 0);

  return {
    root: new FakeNode('DIV') as unknown as HTMLElement,
    findByAttr: (root: unknown, key: string, val?: string) => findByAttr(root as FakeNode, key, val),
    totalInnerHtmlWrites: (root: unknown) => totalInnerHtmlWrites(root as FakeNode),
    restore() {
      (globalThis as { document?: unknown }).document = prevDoc;
    },
  };
}

function makeFakeBridge() {
  let mode: CharterMode = 'charter';
  let ledger = createInitialLedger('charter');
  let chart = createSeaChart(12345);

  const bridge = {
    getState: () => ({ ...ledger, mode }),
    getSeaChart: () => cloneSeaChart(chart),
    exploreSeaNode(nodeId: string): ExploreSeaNodeResult {
      if (mode !== 'charter') return { ok: false, reason: 'inactive' };
      const check = canExploreSeaNode(chart, nodeId);
      if (!check.ok) return { ok: false, reason: check.reason };
      if (!canAffordSeaExploration(ledger, check.cost)) {
        return {
          ok: false,
          reason:
            ledger.provisions < check.cost.provisions
              ? 'insufficient_provisions'
              : 'insufficient_florins',
          cost: check.cost,
        };
      }
      const res = applyExploreSeaNode(chart, nodeId, ledger.day);
      if (!res.ok) return { ok: false, reason: res.reason };
      ledger = {
        ...ledger,
        provisions: ledger.provisions - res.cost.provisions,
        florins: ledger.florins - res.cost.florins,
      };
      chart = res.chart;
      return {
        ok: true,
        node: res.node,
        cost: res.cost,
        expandedToRing: res.expandedToRing,
      };
    },
    setMode(next: CharterMode) {
      mode = next;
    },
  };

  return bridge as unknown as CharterBridge & { setMode(next: CharterMode): void };
}

describe('ui/charter/sea-chart modal', () => {
  test('renders parchment SVG chart via textContent only, explores outer ring, and closes on Esc', () => {
    const dom = makeFakeDom();
    try {
      for (const kind of ['mother_island', 'pirate_lair', 'city_state', 'fertile_island'] as const) {
        expect(seaNodeKindLabel(kind).length).toBeGreaterThan(0);
        expect(seaNodeDesc(kind).length).toBeGreaterThan(0);
        for (let v = 0; v < 6; v++) {
          expect(seaNodeName({ kind, nameVariant: v }).length).toBeGreaterThan(0);
        }
      }

      const bridge = makeFakeBridge();
      const exploredNodes: SeaNode[] = [];
      const toasts: string[] = [];
      const modal = createCharterSeaChartModal({
        root: dom.root,
        getBridge: () => bridge,
        onExplored: (n) => exploredNodes.push(n),
        onToast: (msg) => toasts.push(msg),
      });

      expect(modal.hasOpenModal()).toBe(false);
      expect(modal.closeOnEscape()).toBe(false);

      modal.open();
      expect(modal.hasOpenModal()).toBe(true);
      expect(dom.totalInnerHtmlWrites(modal.modalEl)).toBe(0);

      // Ring 0 + Ring 1 nodes rendered
      const initialNodes = dom.findByAttr(modal.modalEl, 'data-sea-node');
      expect(initialNodes.length).toBeGreaterThanOrEqual(5);

      // Click a Ring 1 node and explore it
      const ring1El = dom.findByAttr(modal.modalEl, 'data-sea-node', 'ring-1-0')[0]!;
      ring1El.click();
      const exploreBtn = dom.findByAttr(modal.modalEl, 'data-sea-explore', 'ring-1-0')[0]!;
      exploreBtn.click();

      expect(exploredNodes).toHaveLength(1);
      expect(exploredNodes[0]!.id).toBe('ring-1-0');
      expect(toasts).toHaveLength(1);
      expect(dom.totalInnerHtmlWrites(modal.modalEl)).toBe(0);

      // Ring 2 nodes are now rendered in the SVG chart
      const ring2Nodes = dom.findByAttr(modal.modalEl, 'data-sea-ring', '2');
      expect(ring2Nodes.length).toBeGreaterThan(0);

      // Esc closes modal first
      expect(modal.closeOnEscape()).toBe(true);
      expect(modal.hasOpenModal()).toBe(false);
      expect(modal.closeOnEscape()).toBe(false);

      // Reopen then switch to Sandbox -> closes cleanly
      modal.open();
      expect(modal.hasOpenModal()).toBe(true);
      bridge.setMode('sandbox');
      modal.update();
      expect(modal.hasOpenModal()).toBe(false);

      modal.dispose();
    } finally {
      dom.restore();
    }
  });

  test('renders fleet power & diplomacy, executes pirate lair raid, city-state conquer/ally, colony founding & island switch', () => {
    const dom = makeFakeDom();
    try {
      const mode: CharterMode = 'charter';
      const ledger = {
        ...createInitialLedger('charter'),
        provisions: 200,
        materials: 200,
        florins: 200,
      };
      let empire = createInitialEmpireState(555);
      // Explore all Ring 1 nodes & 1 Ring 2 node so all strategic node types exist
      for (const n of empire.chart.nodes.filter((x) => x.ring === 1)) {
        const res = applyExploreSeaNode(empire.chart, n.id, 2);
        if (res.ok) empire = { ...empire, chart: res.chart };
      }
      for (const n of empire.chart.nodes.filter((x) => x.ring === 2)) {
        const res = applyExploreSeaNode(empire.chart, n.id, 3);
        if (res.ok) empire = { ...empire, chart: res.chart };
      }

      const fleetPower = 90;
      const diplomacy = 80;
      const computePower = (): EmpirePowerStatus => {
        const b = computeEmpireBonuses(empire);
        return {
          fleetPower,
          diplomacy,
          raidSuppression: b.raidSuppression,
          allyEscortReduction: b.allyEscortReduction,
          clearedPirateLairs: b.clearedPirateLairs,
          vassalCityStates: b.vassalCityStates,
          alliedCityStates: b.alliedCityStates,
          colonizedIslands: b.colonizedIslands,
          dailyTribute: b.dailyTribute,
          dailyAllianceTrade: b.dailyAllianceTrade,
        };
      };
      const computeSummary = (): EmpireCrossIslandSummary => {
        const activeNode = empire.chart.nodes.find((n) => n.id === empire.activeIslandId)!;
        const islands = empire.chart.nodes
          .filter((n) => n.id === MOTHER_ISLAND_NODE_ID || empire.nodeStates[n.id] === 'colonized')
          .map((n) => ({
            nodeId: n.id,
            kind: n.kind,
            nameVariant: n.nameVariant,
            richness: n.richness,
            population: n.id === MOTHER_ISLAND_NODE_ID ? 12 : 4,
            dailyNet: { foodNet: 3, timberNet: 2, florinsNet: 4 },
            isActive: n.id === empire.activeIslandId,
          }));
        return {
          activeIslandId: empire.activeIslandId,
          activeIslandNameVariant: activeNode.nameVariant,
          activeIslandKind: activeNode.kind,
          islandCount: islands.length,
          islands,
          islandNetSum: { foodNet: islands.length * 3, timberNet: islands.length * 2, florinsNet: islands.length * 4 },
          empireTotalNet: { foodNet: islands.length * 3, timberNet: islands.length * 2, florinsNet: islands.length * 4 },
          power: computePower(),
        };
      };

      const strategyEvents: string[] = [];
      const switched: string[] = [];
      const bridge = {
        getState: () => ({ ...ledger, mode }),
        getSeaChart: () => cloneSeaChart(empire.chart),
        getEmpireState: () => cloneEmpireState(empire),
        getEmpirePower: computePower,
        getEmpireSummary: computeSummary,
        raidPirateLair(nodeId: string): RaidPirateLairResult {
          const out = applyRaidPirateLair(empire, nodeId, fleetPower);
          if (!out.ok) return { ok: false, reason: out.reason };
          empire = out.empire;
          return { ok: true, node: out.node, req: out.req };
        },
        conquerCityState(nodeId: string): ConquerCityStateResult {
          const out = applyConquerCityState(empire, nodeId, fleetPower);
          if (!out.ok) return { ok: false, reason: out.reason };
          empire = out.empire;
          return { ok: true, node: out.node, req: out.req };
        },
        allyCityState(nodeId: string): AllyCityStateResult {
          const out = applyAllyCityState(empire, nodeId, diplomacy);
          if (!out.ok) return { ok: false, reason: out.reason };
          empire = out.empire;
          return { ok: true, node: out.node, req: out.req };
        },
        foundColony(nodeId: string): ColonizeIslandResult {
          const out = applyFoundColony(empire, nodeId, ledger.day, 'LC-COL');
          if (!out.ok) return { ok: false, reason: out.reason };
          empire = out.empire;
          return { ok: true, node: out.node, cost: out.cost, colonySeed: out.colonySeed };
        },
        switchIsland(nodeId: string): SwitchIslandResult {
          empire = { ...empire, activeIslandId: nodeId };
          return { ok: true, nodeId, alreadyActive: false };
        },
      } as unknown as CharterBridge;

      const modal = createCharterSeaChartModal({
        root: dom.root,
        getBridge: () => bridge,
        onStrategyAction: (action, node) => strategyEvents.push(`${action}:${node.id}`),
        onIslandSwitched: (id) => switched.push(id),
        onToast: () => {},
      });
      modal.open();

      expect(dom.findByAttr(modal.modalEl, 'data-sea-fleet-power', 'true')[0]!.textContent).toContain('90');
      expect(dom.findByAttr(modal.modalEl, 'data-sea-diplomacy', 'true')[0]!.textContent).toContain('80');

      const pirateNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'pirate_lair')!;
      const cityNodes = empire.chart.nodes.filter((n) => n.explored && n.kind === 'city_state');
      const fertileNode = empire.chart.nodes.find((n) => n.ring === 1 && n.kind === 'fertile_island')!;

      // Raid pirate lair
      dom.findByAttr(modal.modalEl, 'data-sea-node', pirateNode.id)[0]!.click();
      dom.findByAttr(modal.modalEl, 'data-sea-raid-lair', pirateNode.id)[0]!.click();
      expect(empire.nodeStates[pirateNode.id]).toBe('pirate_cleared');

      // Ally first city-state & conquer second city-state
      dom.findByAttr(modal.modalEl, 'data-sea-node', cityNodes[0]!.id)[0]!.click();
      dom.findByAttr(modal.modalEl, 'data-sea-ally', cityNodes[0]!.id)[0]!.click();
      expect(empire.nodeStates[cityNodes[0]!.id]).toBe('allied');

      dom.findByAttr(modal.modalEl, 'data-sea-node', cityNodes[1]!.id)[0]!.click();
      dom.findByAttr(modal.modalEl, 'data-sea-conquer', cityNodes[1]!.id)[0]!.click();
      expect(empire.nodeStates[cityNodes[1]!.id]).toBe('vassal');

      // Found colony on fertile island & sail to it
      dom.findByAttr(modal.modalEl, 'data-sea-node', fertileNode.id)[0]!.click();
      dom.findByAttr(modal.modalEl, 'data-sea-colonize', fertileNode.id)[0]!.click();
      expect(empire.nodeStates[fertileNode.id]).toBe('colonized');

      // Island switch button appears in top islands strip & inspector
      const switchBtn = dom.findByAttr(modal.modalEl, 'data-sea-island-switch', fertileNode.id)[0]!;
      switchBtn.click();
      expect(switched).toEqual([fertileNode.id]);
      expect(empire.activeIslandId).toBe(fertileNode.id);
      expect(modal.hasOpenModal()).toBe(false);
      expect(strategyEvents).toEqual([
        `raid:${pirateNode.id}`,
        `ally:${cityNodes[0]!.id}`,
        `conquer:${cityNodes[1]!.id}`,
        `colonize:${fertileNode.id}`,
      ]);
      expect(dom.totalInnerHtmlWrites(modal.modalEl)).toBe(0);

      modal.dispose();
    } finally {
      dom.restore();
    }
  });
});
