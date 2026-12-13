import { describe, expect, test } from 'vitest';
import { createCharterPieceCard, pieceEconomyInfo } from '@/ui/charter/piece-card';
import {
  allPieceIds,
  LAND_IDS,
  MISCHIEF_TOOL_IDS,
  TOOL_IDS,
  type ItemId,
} from '@/ui/pieces';
import type { Tray, TrayState } from '@/ui/tray';

class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = '';
  private _text = '';
  private _innerHtmlCalls = 0;
  attrs = new Map<string, string>();
  classList = {
    set: new Set<string>(),
    toggle: (name: string, force?: boolean) => {
      if (force === undefined) {
        if (this.classList.set.has(name)) this.classList.set.delete(name);
        else this.classList.set.add(name);
      } else if (force) {
        this.classList.set.add(name);
      } else {
        this.classList.set.delete(name);
      }
    },
  };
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
  get innerHtmlWriteCount(): number {
    return this._innerHtmlCalls + this.children.reduce((n, c) => n + c.innerHtmlWriteCount, 0);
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
  addEventListener() {}
  append(...nodes: Array<FakeNode | string>) {
    for (const n of nodes) {
      if (typeof n === 'string') continue;
      n.parent = this;
      this.children.push(n);
    }
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
}

describe('pieceEconomyInfo & createCharterPieceCard', () => {
  test('provides non-empty cost, role, and recipe metadata for every tray piece and tool', () => {
    const allIds: ItemId[] = [
      ...allPieceIds(),
      ...LAND_IDS,
      ...TOOL_IDS,
      ...MISCHIEF_TOOL_IDS,
    ];
    for (const id of allIds) {
      const info = pieceEconomyInfo(id);
      expect(info.title.length).toBeGreaterThan(0);
      expect(info.cost.length).toBeGreaterThan(0);
      expect(info.role.length).toBeGreaterThan(0);
      expect(info.recipe.length).toBeGreaterThan(0);
    }
  });

  test('tracks hover and selection, shifts above draft bar, hides in sandbox, and cleans listeners', () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => new FakeNode(tag.toUpperCase()),
    };

    try {
      const root = new FakeNode('DIV') as unknown as HTMLElement;
      let changeCbs: Array<(s: Readonly<TrayState>) => void> = [];
      let hoverCbs: Array<(item: ItemId | null) => void> = [];
      const state: TrayState = {
        drawer: 'build',
        item: 'house',
        swatch: 'auto',
        style: 0,
        idle: false,
      };

      const fakeTray = {
        state,
        onChange(fn: (s: Readonly<TrayState>) => void) {
          changeCbs.push(fn);
          return () => {
            changeCbs = changeCbs.filter((f) => f !== fn);
          };
        },
        onHover(fn: (item: ItemId | null) => void) {
          hoverCbs.push(fn);
          return () => {
            hoverCbs = hoverCbs.filter((f) => f !== fn);
          };
        },
      } as unknown as Tray;

      let charter = true;
      let draftOpen = false;
      let guideOpen = false;
      const card = createCharterPieceCard({
        root,
        tray: fakeTray,
        isCharter: () => charter,
        isDraftOpen: () => draftOpen,
        isGuideOpen: () => guideOpen,
      });

      // Initially shows selected item ('house')
      expect(card.el.hasAttribute('hidden')).toBe(false);
      expect(card.el.getAttribute('data-piece-card-item')).toBe('house');
      expect((card.el as unknown as FakeNode).classList.set.has('lc-above-draft')).toBe(false);
      expect((card.el as unknown as FakeNode).classList.set.has('lc-above-guide')).toBe(false);
      expect((card.el as unknown as FakeNode).classList.set.has('lc-compact')).toBe(false);

      // Hovering another piece ('garden') temporarily displays that piece
      for (const fn of hoverCbs) fn('garden');
      expect(card.el.getAttribute('data-piece-card-item')).toBe('garden');

      // Opening draft shifts card upward cleanly and activates compact height mode
      draftOpen = true;
      for (const fn of hoverCbs) fn(null);
      expect(card.el.getAttribute('data-piece-card-item')).toBe('house');
      expect((card.el as unknown as FakeNode).classList.set.has('lc-above-draft')).toBe(true);
      expect((card.el as unknown as FakeNode).classList.set.has('lc-compact')).toBe(true);

      // Auto-build guide confirmation bar toggles lc-above-guide & lc-compact even when draft bar is suppressed
      draftOpen = false;
      guideOpen = true;
      card.update();
      expect((card.el as unknown as FakeNode).classList.set.has('lc-above-draft')).toBe(false);
      expect((card.el as unknown as FakeNode).classList.set.has('lc-above-guide')).toBe(true);
      expect((card.el as unknown as FakeNode).classList.set.has('lc-compact')).toBe(true);

      guideOpen = false;
      card.update();
      expect((card.el as unknown as FakeNode).classList.set.has('lc-above-guide')).toBe(false);
      expect((card.el as unknown as FakeNode).classList.set.has('lc-compact')).toBe(false);

      // Switching to Sandbox hides card completely
      charter = false;
      card.update();
      expect(card.el.hasAttribute('hidden')).toBe(true);
      expect((card.el as unknown as FakeNode).innerHtmlWriteCount).toBe(0);

      // Dispose unsubscribes both hover and change listeners and removes DOM element
      expect(hoverCbs).toHaveLength(1);
      expect(changeCbs).toHaveLength(1);
      card.dispose();
      expect(hoverCbs).toHaveLength(0);
      expect(changeCbs).toHaveLength(0);
      expect((root as unknown as FakeNode).children).toHaveLength(0);
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });
});
