import { describe, expect, test } from 'vitest';
import { createBlueprintSession } from '@/app/blueprint';
import { createGame } from '@/app/game';
import { columnIndex, key, keyX, keyY, keyZ, type CellKey } from '@/core/grid';
import type { Edit } from '@/core/world';
import type { InstanceHandle, LifeStage } from '@/life/api';
import { charterOf, extractTownSummary } from '@/life/economy/bridge';
import economySystem from '@/life/economy/economy.system';
import { createSignals } from '@/life/signals';
import type { TownView } from '@/render/api';
import { flatTerrain } from '@/scenario';
import { createCharterGuide, findGuidedPlan } from '@/ui/charter/guide';
import { createCharterHud } from '@/ui/charter/hud';
import type { CharterSpeed } from '@/world/ledger';
import { applyEdit, canApply, emptyWorld } from '@/world/world';

class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = '';
  title = '';
  disabled = false;
  style: Record<string, string> = {};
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
  addEventListener(type: string, fn: (e: unknown) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  dispatch(type: string) {
    for (const fn of this.listeners.get(type) ?? []) fn({});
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
}

function findByAttr(root: FakeNode, attr: string, value?: string): FakeNode | null {
  if (root.attrs.has(attr) && (value === undefined || root.attrs.get(attr) === value)) {
    return root;
  }
  for (const child of root.children) {
    const hit = findByAttr(child, attr, value);
    if (hit) return hit;
  }
  return null;
}

function makeFakeStage(): LifeStage {
  const handle = (): InstanceHandle => ({
    base: new Float32Array(16),
    setMatrix() {},
    setVisible() {},
    setParams() {},
    release() {},
  });
  return {
    instance: () => null,
    spawn: () => handle(),
    spawnMesh: () => handle(),
    liftStructure: () => null,
    socket: () => null,
  };
}

function installFakeDom() {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => new FakeNode(tag.toUpperCase()),
  };
  (globalThis as { window?: unknown }).window = {
    addEventListener() {},
    removeEventListener() {},
  };
  return {
    root: new FakeNode('DIV') as unknown as HTMLElement,
    restore() {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
    },
  };
}

describe('findGuidedPlan legal placement & tree harvesting', () => {
  test('returns canApply-verified target cells across goal types', () => {
    const baseTerrain = flatTerrain(4);
    const heights = new Uint8Array(baseTerrain.height);
    // Shallow h=1 shore at (19,20) extending 3 water cells (20..22, 20); (23,20) raised to h=2 so (20,20) is unique shallow root
    heights[columnIndex(19, 20)] = 1;
    heights[columnIndex(20, 20)] = 0;
    heights[columnIndex(21, 20)] = 0;
    heights[columnIndex(22, 20)] = 0;
    heights[columnIndex(23, 20)] = 2;
    const terrain = { ...baseTerrain, height: heights };

    const treeH = heights[columnIndex(23, 23)]!;
    const treeCell = key(23, treeH, 23);
    const game = createGame({ world: emptyWorld(3), terrain }, { show() {} });
    const world = applyEdit(game.world, terrain, {
      type: 'placeBlock',
      cell: treeCell,
      kind: 'tree',
      color: 0,
      from: null,
    });
    const shape = game.preview(world);
    const summary = extractTownSummary(shape, null, false);

    const popPlan = findGuidedPlan('pop', { world, terrain, shape, crowd: null, summary });
    expect(popPlan.item).toBe('house');
    expect(popPlan.cell).not.toBeNull();
    expect(popPlan.draftEdits).toHaveLength(1);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: popPlan.cell!, kind: 'house', color: 0, from: null }).ok,
    ).toBe(true);

    const wellPlan = findGuidedPlan('well', { world, terrain, shape, crowd: null, summary });
    expect(wellPlan.item).toBe('fountain');
    expect(wellPlan.draftEdits).toHaveLength(1);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: wellPlan.cell!, kind: 'fountain', color: 0, from: null }).ok,
    ).toBe(true);

    const fishPlan = findGuidedPlan('fishing', { world, terrain, shape, crowd: null, summary });
    expect(fishPlan.item).toBe('dock');
    expect(fishPlan.cell).not.toBeNull();
    expect(keyX(fishPlan.cell!)).toBe(20);
    expect(keyZ(fishPlan.cell!)).toBe(20);
    expect(fishPlan.draftEdits).toHaveLength(3);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: fishPlan.cell!, kind: 'dock', color: 0, from: null }).ok,
    ).toBe(true);

    const chopPlan = findGuidedPlan('chop_trees', { world, terrain, shape, crowd: null, summary });
    expect(chopPlan.item).toBe('erase');
    expect(chopPlan.cell).toBe(treeCell);
    expect(chopPlan.draftEdits).toHaveLength(1);
    expect(canApply(world, terrain, { type: 'eraseBlock', cell: chopPlan.cell! }).ok).toBe(true);

    const monumentPlan = findGuidedPlan('monument', { world, terrain, shape, crowd: null, summary });
    expect(monumentPlan.item).toBe('marble');
    expect(monumentPlan.draftEdits).toHaveLength(1);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: monumentPlan.cell!, kind: 'marble', color: 0, from: null })
        .ok,
    ).toBe(true);
  });

  test('selects shallow shore 3-tile pier, flat 3x3 plaza, and town-connected flat land while rejecting cliffs and peaks', () => {
    const baseTerrain = flatTerrain(11);
    const heights = new Uint8Array(baseTerrain.height);
    // Raise the island interior to h=2 plateau so coastal cliff vs h=1 beach is unambiguous
    for (let z = 4; z < 44; z++) {
      for (let x = 4; x < 44; x++) {
        heights[columnIndex(x, z)] = 2;
      }
    }

    // Closer to center: a steep h=4 cliff at (24,24) bordering 3 water cells (25..27,24) — must be REJECTED
    heights[columnIndex(24, 24)] = 4;
    heights[columnIndex(25, 24)] = 0;
    heights[columnIndex(26, 24)] = 0;
    heights[columnIndex(27, 24)] = 0;

    // Farther out: a genuine h=1 shallow beach at (14,14) with 3 water cells (15..17,14) — must be PICKED
    heights[columnIndex(14, 14)] = 1;
    heights[columnIndex(15, 14)] = 0;
    heights[columnIndex(16, 14)] = 0;
    heights[columnIndex(17, 14)] = 0;

    // Isolated 1-tile peak near center at (23,23) — must be REJECTED in favor of h=2 plateau
    heights[columnIndex(23, 23)] = 6;

    // Uneven bumps around center (22..26, 22..26) so center cannot fit a 3x3 flat plaza
    heights[columnIndex(22, 22)] = 3;
    heights[columnIndex(25, 22)] = 3;
    heights[columnIndex(22, 25)] = 3;

    const terrain = { ...baseTerrain, height: heights };
    const game = createGame({ world: emptyWorld(11), terrain }, { show() {} });
    // Existing house on the h=2 flat plateau at (18, 20)
    const houseCell = key(18, 2, 20);
    const world = applyEdit(game.world, terrain, {
      type: 'placeBlock',
      cell: houseCell,
      kind: 'house',
      color: 0,
      from: null,
    });
    const shape = game.preview(world);
    const summary = extractTownSummary(shape, null, false);

    // Fishing pier must reject the h=4 cliff at (24,24) and choose the h=1 beach at (14,14) -> (15..17, 14)
    const fishPlan = findGuidedPlan('fishing', { world, terrain, shape, crowd: null, summary });
    expect(fishPlan.item).toBe('dock');
    expect(fishPlan.cell).not.toBeNull();
    expect(keyX(fishPlan.cell!)).toBe(15);
    expect(keyZ(fishPlan.cell!)).toBe(14);
    expect(fishPlan.draftEdits).toHaveLength(3);
    let sim = world;
    for (const e of fishPlan.draftEdits) {
      expect(canApply(sim, terrain, e).ok).toBe(true);
      sim = applyEdit(sim, terrain, e);
    }

    // Market plaza must return 9 flat plaza edits all sharing the same height
    const plazaPlan = findGuidedPlan('quay_market', { world, terrain, shape, crowd: null, summary });
    expect(plazaPlan.item).toBe('plaza');
    expect(plazaPlan.draftEdits).toHaveLength(9);
    const plazaHeights = new Set(
      plazaPlan.draftEdits.map((e) => keyY((e as { cell: CellKey }).cell)),
    );
    expect(plazaHeights.size).toBe(1);
    expect([...plazaHeights][0]).toBe(2);

    // Well must prefer the town-connected h=2 plateau, never the isolated h=6 peak at (23,23)
    const wellPlan = findGuidedPlan('well', { world, terrain, shape, crowd: null, summary });
    expect(wellPlan.cell).not.toBeNull();
    expect(keyY(wellPlan.cell!)).toBe(2);
    expect(keyX(wellPlan.cell!)).not.toBe(23);
  });
});

describe('createCharterGuide pin projection and HUD resource encyclopedia', () => {
  test('projects canvas pin via worldToScreen, clears, and disposes cleanly', () => {
    const dom = installFakeDom();
    try {
      let camShift = 0;
      const fakeView = {
        canvas: { clientWidth: 1280, clientHeight: 800 },
        worldToScreen: ([wx, wy, wz]: readonly [number, number, number]): [number, number] => [
          wx * 10 + camShift,
          (wy + wz) * 10,
        ],
      } as unknown as TownView;

      let previewed: readonly Edit[] = [];
      const guide = createCharterGuide({
        root: dom.root,
        view: fakeView,
        onPreviewDraft: (edits) => {
          previewed = edits;
        },
      });
      expect(guide.isActive()).toBe(false);
      expect(guide.pinEl.hasAttribute('hidden')).toBe(true);
      expect(guide.bannerEl.hasAttribute('hidden')).toBe(true);

      const cell: CellKey = key(24, 4, 24);
      guide.show(cell, 'Place house here');
      expect(guide.isActive()).toBe(true);
      expect(guide.pinEl.hasAttribute('hidden')).toBe(false);
      expect(guide.bannerEl.hasAttribute('hidden')).toBe(false);
      expect(guide.pinEl.style.transform).toContain('translate(245.0px');

      const previewBtn = findByAttr(guide.bannerEl as unknown as FakeNode, 'data-charter-preview-draft', 'true')!;
      expect(previewBtn).not.toBeNull();
      expect(previewBtn.hasAttribute('hidden')).toBe(true);

      const stagedEdit: Edit = { type: 'placeBlock', cell, kind: 'house', color: 0, from: null };
      guide.show(cell, 'Place house here', [stagedEdit]);
      expect(previewBtn.hasAttribute('hidden')).toBe(false);
      previewBtn.dispatch('click');
      expect(previewed).toEqual([stagedEdit]);

      camShift = 50;
      guide.update();
      expect(guide.pinEl.style.transform).toContain('translate(295.0px');

      expect((guide.pinEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);
      expect((guide.bannerEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);

      guide.clear();
      expect(guide.isActive()).toBe(false);
      expect(guide.pinEl.hasAttribute('hidden')).toBe(true);
      expect(guide.bannerEl.hasAttribute('hidden')).toBe(true);

      guide.dispose();
      expect((dom.root as unknown as FakeNode).children).toHaveLength(0);
    } finally {
      dom.restore();
    }
  });

  test('HUD resource pills open encyclopedia card, trigger Chop Trees shortcut, and close on Esc helper', () => {
    const dom = installFakeDom();
    try {
      const stage = makeFakeStage();
      const signals = createSignals(9);
      const state = economySystem.create({ stage, signals, seed: 9 });
      const bridge = charterOf(stage)!;
      bridge.setMode('charter');
      const terrain = flatTerrain(4);
      const game = createGame({ world: emptyWorld(9), terrain }, { show() {} });
      const blueprint = createBlueprintSession(game, terrain, bridge);
      let speed: CharterSpeed = 1;
      let chopCalls = 0;

      const hud = createCharterHud({
        root: dom.root,
        getBridge: () => bridge,
        blueprint,
        hasOpenModal: () => false,
        getSpeed: () => speed,
        setSpeed: (s) => {
          speed = s;
        },
        onChopTrees: () => {
          chopCalls++;
        },
        onDraftMutated() {},
        onToast() {},
        handleEscapeInHost: true,
      });

      expect(hud.hasOpenPopover()).toBe(false);
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(true);

      const timberBtn = findByAttr(hud.topEl as unknown as FakeNode, 'data-charter-res', 'materials')!;
      timberBtn.dispatch('click');
      expect(hud.hasOpenPopover()).toBe(true);
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(false);
      expect((hud.resCardEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);

      const chopBtn = findByAttr(hud.resCardEl as unknown as FakeNode, 'data-charter-chop', 'true')!;
      chopBtn.dispatch('click');
      expect(chopCalls).toBe(1);
      expect(hud.hasOpenPopover()).toBe(false);
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(true);

      // Reopen food guide and close via closePopover()
      findByAttr(hud.topEl as unknown as FakeNode, 'data-charter-res', 'provisions')!.dispatch('click');
      expect(hud.hasOpenPopover()).toBe(true);
      expect(hud.closePopover()).toBe(true);
      expect(hud.closePopover()).toBe(false);
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(true);

      hud.dispose();
      economySystem.dispose?.(state, { stage, signals, seed: 9 });
    } finally {
      dom.restore();
    }
  });
});
