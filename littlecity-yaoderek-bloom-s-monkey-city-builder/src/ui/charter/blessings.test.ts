import { describe, expect, test } from 'vitest';
import type { CharterBlessingsStatus, CharterBridge } from '@/life/economy/bridge';
import { createCharterBlessingsModal, blessingDesc, blessingSchoolLabel, blessingTitle } from '@/ui/charter/blessings';
import { ALL_BLESSINGS, computeBlessingEffects, type BlessingId } from '@/world/blessings';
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
  let owned: BlessingId[] = [];
  let pending: BlessingId[][] = [['twin_volley', 'bazaar_mint', 'bell_conversion']];

  const bridge = {
    getState: () => ({
      ...createInitialLedger(mode),
      blessings: [...owned],
      pendingBlessings: pending.map((p) => [...p]),
    }),
    getBlessingsStatus: (): CharterBlessingsStatus => ({
      owned: [...owned],
      pendingOffer: pending[0] ? [...pending[0]] : null,
      pendingCount: pending.length,
      triggeredTiers: [],
      effects: computeBlessingEffects(owned),
    }),
    chooseBlessing(id: BlessingId) {
      if (mode !== 'charter') return false;
      if (!pending[0]?.includes(id)) return false;
      pending.shift();
      owned = [...owned, id];
      return true;
    },
    setMode(next: CharterMode) {
      mode = next;
    },
    pushOffer(offer: BlessingId[]) {
      pending = [...pending, offer];
    },
  };

  return bridge as unknown as CharterBridge & {
    setMode(next: CharterMode): void;
    pushOffer(offer: BlessingId[]): void;
  };
}

describe('ui/charter/blessings modal', () => {
  test('renders 12 localized titles/descriptions across 3 schools with zero innerHTML writes', () => {
    const dom = makeFakeDom();
    try {
      for (const b of ALL_BLESSINGS) {
        expect(blessingTitle(b.id).length).toBeGreaterThan(0);
        expect(blessingDesc(b.id).length).toBeGreaterThan(0);
        expect(blessingSchoolLabel(b.school).length).toBeGreaterThan(0);
      }

      const bridge = makeFakeBridge();
      const chosen: BlessingId[] = [];
      const toasts: string[] = [];
      const modal = createCharterBlessingsModal({
        root: dom.root,
        getBridge: () => bridge,
        onChosen: (id) => chosen.push(id),
        onToast: (msg) => toasts.push(msg),
      });

      // Opens immediately for pending offer with 3 cards and zero innerHTML writes
      expect(modal.hasOpenModal()).toBe(true);
      expect(dom.totalInnerHtmlWrites(modal.modalEl)).toBe(0);
      const cards = dom.findByAttr(modal.modalEl, 'data-charter-blessing-pick');
      expect(cards).toHaveLength(3);

      // Esc dismisses modal temporarily while keeping offer pending; openPending() reopens it
      expect(modal.closeOnEscape()).toBe(true);
      expect(modal.hasOpenModal()).toBe(false);
      expect(modal.closeOnEscape()).toBe(false);
      modal.update();
      expect(modal.hasOpenModal()).toBe(false);

      modal.openPending();
      expect(modal.hasOpenModal()).toBe(true);

      // Click second card -> chooses blessing, closes modal when queue is empty
      const bazaarCard = dom.findByAttr(modal.modalEl, 'data-charter-blessing-pick', 'bazaar_mint')[0]!;
      bazaarCard.click();
      expect(chosen).toEqual(['bazaar_mint']);
      expect(toasts).toHaveLength(1);
      expect(modal.hasOpenModal()).toBe(false);

      // New offer opens modal again, switching to Sandbox hides it cleanly
      bridge.pushOffer(['heavy_blast_cannon', 'monument_resonance', 'blood_bounty']);
      modal.update();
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
