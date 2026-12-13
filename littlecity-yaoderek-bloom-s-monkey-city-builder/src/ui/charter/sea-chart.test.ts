import { describe, expect, test } from 'vitest';
import type { CharterBridge, ExploreSeaNodeResult } from '@/life/economy/bridge';
import {
  createCharterSeaChartModal,
  seaNodeDesc,
  seaNodeKindLabel,
  seaNodeName,
} from '@/ui/charter/sea-chart';
import {
  canAffordSeaExploration,
  canExploreSeaNode,
  cloneSeaChart,
  createSeaChart,
  exploreSeaNode as applyExploreSeaNode,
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
});
