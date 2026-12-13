import { describe, expect, test } from 'vitest';
import { createBlueprintSession, detectSpatialRecipes } from '@/app/blueprint';
import { createGame } from '@/app/game';
import { columnIndex, key, keyX, keyY, keyZ, type CellKey } from '@/core/grid';
import type { Edit } from '@/core/world';
import type { InstanceHandle, LifeStage } from '@/life/api';
import { charterOf, extractTownSummary } from '@/life/economy/bridge';
import economySystem from '@/life/economy/economy.system';
import { createSignals } from '@/life/signals';
import type { TownView } from '@/render/api';
import { resolveTown } from '@/resolve/index';
import { flatTerrain } from '@/scenario';
import { generateTerrain, initialWorld } from '@/terrain/terrain';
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
    createElementNS: (_ns: string, tag: string) => new FakeNode(tag.toLowerCase()),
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
    expect(popPlan.draftEdits.length).toBeGreaterThanOrEqual(4);
    expect(popPlan.zoneBrush).toBe('residential');
    expect(popPlan.zoneCols?.length).toBeGreaterThanOrEqual(9);
    expect(popPlan.areaCols.length).toBeGreaterThanOrEqual(9);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: popPlan.cell!, kind: 'house', color: 0, from: null }).ok,
    ).toBe(true);
    let popSim = world;
    for (const e of popPlan.draftEdits) {
      expect(canApply(popSim, terrain, e).ok).toBe(true);
      popSim = applyEdit(popSim, terrain, e);
    }
    const popHouses = [...popSim.blocks.values()].filter((b) => b.kind === 'house').length;
    expect(popHouses).toBeGreaterThanOrEqual(2);

    const wellPlan = findGuidedPlan('well', { world, terrain, shape, crowd: null, summary });
    expect(wellPlan.item).toBe('fountain');
    expect(wellPlan.draftEdits.length).toBeGreaterThanOrEqual(1);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: wellPlan.cell!, kind: 'fountain', color: 0, from: null }).ok,
    ).toBe(true);

    const fishPlan = findGuidedPlan('fishing', { world, terrain, shape, crowd: null, summary });
    expect(fishPlan.item).toBe('dock');
    expect(fishPlan.cell).not.toBeNull();
    expect(keyX(fishPlan.cell!)).toBe(20);
    expect(keyZ(fishPlan.cell!)).toBe(20);
    expect(fishPlan.draftEdits.length).toBeGreaterThanOrEqual(4);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: fishPlan.cell!, kind: 'dock', color: 0, from: null }).ok,
    ).toBe(true);

    const chopPlan = findGuidedPlan('chop_trees', { world, terrain, shape, crowd: null, summary });
    expect(chopPlan.item).toBe('erase');
    expect(chopPlan.cell).toBe(treeCell);
    expect(chopPlan.draftEdits).toHaveLength(1);
    expect(canApply(world, terrain, { type: 'eraseBlock', cell: chopPlan.cell! }).ok).toBe(true);

    const breadPlan = findGuidedPlan('bread_barn', { world, terrain, shape, crowd: null, summary });
    expect(breadPlan.item).toBe('windmill');
    expect(breadPlan.cell).not.toBeNull();
    expect(breadPlan.zoneBrush).toBe('agro');
    expect(breadPlan.zoneCols?.length).toBeGreaterThanOrEqual(6);
    let breadSim = world;
    for (const e of breadPlan.draftEdits) {
      expect(canApply(breadSim, terrain, e).ok).toBe(true);
      breadSim = applyEdit(breadSim, terrain, e);
    }
    const breadShape = game.preview(breadSim);
    expect(detectSpatialRecipes(breadShape).staple_bread_chain).toBeGreaterThanOrEqual(1);
    expect(extractTownSummary(breadShape, null, false).hasBreadChain).toBe(true);

    const stockpilePlan = findGuidedPlan('food_stockpile', { world, terrain, shape, crowd: null, summary });
    expect(stockpilePlan.zoneBrush).toBe('agro');
    let stockSim = world;
    for (const e of stockpilePlan.draftEdits) {
      expect(canApply(stockSim, terrain, e).ok).toBe(true);
      stockSim = applyEdit(stockSim, terrain, e);
    }
    expect(extractTownSummary(game.preview(stockSim), null, false).barns).toBeGreaterThanOrEqual(1);

    const monumentPlan = findGuidedPlan('monument', { world, terrain, shape, crowd: null, summary });
    expect(monumentPlan.item).toBe('tower');
    expect(monumentPlan.draftEdits).toHaveLength(5);
    expect(
      canApply(world, terrain, { type: 'placeBlock', cell: monumentPlan.cell!, kind: 'tower', color: 0, from: null })
        .ok,
    ).toBe(true);
    let monSim = world;
    for (const e of monumentPlan.draftEdits) {
      expect(canApply(monSim, terrain, e).ok).toBe(true);
      monSim = applyEdit(monSim, terrain, e);
    }
    expect(extractTownSummary(game.preview(monSim), null, false).hasCathedralOrKeep).toBe(true);
  });

  test('bread_barn avoids existing docks (>3 steps) so stall resolves as market-stall, and monument fits initial Act 4 budget', () => {
    const terrain = flatTerrain(12);
    const game = createGame({ world: emptyWorld(12), terrain }, { show() {} });

    // First complete fishing plan (places 3 docks + coastal fish stall)
    const fishPlan = findGuidedPlan('fishing', {
      world: game.world,
      terrain,
      shape: game.shape,
      crowd: null,
      summary: extractTownSummary(game.shape, null, false),
    });
    expect(game.editRun(fishPlan.draftEdits)).toBe(fishPlan.draftEdits.length);
    const afterFishSummary = extractTownSummary(game.shape, null, false);
    expect(afterFishSummary.hasFishingChain).toBe(true);

    // Then run bread_barn plan on the same island: bakery stall must stay >3 steps from docks
    const breadPlan = findGuidedPlan('bread_barn', {
      world: game.world,
      terrain,
      shape: game.shape,
      crowd: null,
      summary: afterFishSummary,
    });
    expect(breadPlan.draftEdits.length).toBeGreaterThanOrEqual(7);
    expect(game.editRun(breadPlan.draftEdits)).toBe(breadPlan.draftEdits.length);
    const afterBreadSummary = extractTownSummary(game.shape, null, false);
    expect(afterBreadSummary.hasBreadChain).toBe(true);

    // Act 4 monument plan must be affordable with initial 45 timber / 20 florins
    const stage = makeFakeStage();
    const signals = createSignals(12);
    const state = economySystem.create({ stage, signals, seed: 12 });
    const bridge = charterOf(stage)!;
    bridge.setMode('charter');
    const monGame = createGame({ world: emptyWorld(12), terrain }, { show() {} });
    const blueprint = createBlueprintSession(monGame, terrain, bridge);
    const monPlan = findGuidedPlan('monument', {
      world: monGame.world,
      terrain,
      shape: monGame.shape,
      crowd: null,
      summary: extractTownSummary(monGame.shape, null, false),
    });
    expect(blueprint.stageAll(monPlan.draftEdits)).toBe(monPlan.draftEdits.length);
    const snap = blueprint.snapshot();
    expect(snap.affordable).toBe(true);
    expect(snap.cost.netMaterials).toBe(21);
    expect(snap.cost.florins).toBe(0);
    expect(blueprint.commit().ok).toBe(true);
    expect(extractTownSummary(monGame.shape, null, false).hasCathedralOrKeep).toBe(true);
    economySystem.dispose?.(state, { stage, signals, seed: 12 });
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

    // Fishing pier must reject the h=4 cliff at (24,24) and choose the h=1 beach at (14,14) -> (15..17, 14) + shoreline stall
    const fishPlan = findGuidedPlan('fishing', { world, terrain, shape, crowd: null, summary });
    expect(fishPlan.item).toBe('dock');
    expect(fishPlan.cell).not.toBeNull();
    expect(keyX(fishPlan.cell!)).toBe(15);
    expect(keyZ(fishPlan.cell!)).toBe(14);
    expect(fishPlan.draftEdits.length).toBeGreaterThanOrEqual(4);
    let sim = world;
    for (const e of fishPlan.draftEdits) {
      expect(canApply(sim, terrain, e).ok).toBe(true);
      sim = applyEdit(sim, terrain, e);
    }

    // On an open coastal island, fishing plan produces a full pier + fish-stall chain (winter_fishery)
    const coastTerrain = flatTerrain(12);
    const coastGame = createGame({ world: emptyWorld(12), terrain: coastTerrain }, { show() {} });
    const coastSummary = extractTownSummary(coastGame.shape, null, false);
    const coastFishPlan = findGuidedPlan('fishing', {
      world: coastGame.world,
      terrain: coastTerrain,
      shape: coastGame.shape,
      crowd: null,
      summary: coastSummary,
    });
    expect(coastFishPlan.draftEdits.length).toBeGreaterThanOrEqual(4);
    let coastSim = coastGame.world;
    for (const e of coastFishPlan.draftEdits) {
      expect(canApply(coastSim, coastTerrain, e).ok).toBe(true);
      coastSim = applyEdit(coastSim, coastTerrain, e);
    }
    const coastFishShape = coastGame.preview(coastSim);
    expect(detectSpatialRecipes(coastFishShape).winter_fishery).toBeGreaterThanOrEqual(1);
    expect(extractTownSummary(coastFishShape, null, false).hasFishingChain).toBe(true);

    // Market plaza must return 9 flat plaza edits all sharing the same height + 2 outer-edge stalls
    const plazaPlan = findGuidedPlan('quay_market', { world, terrain, shape, crowd: null, summary });
    expect(plazaPlan.item).toBe('plaza');
    expect(plazaPlan.draftEdits).toHaveLength(11);
    let plazaSim = world;
    for (const e of plazaPlan.draftEdits) {
      expect(canApply(plazaSim, terrain, e).ok).toBe(true);
      plazaSim = applyEdit(plazaSim, terrain, e);
    }
    const plazaShape = game.preview(plazaSim);
    expect(detectSpatialRecipes(plazaShape).market_square).toBeGreaterThanOrEqual(1);
    expect(extractTownSummary(plazaShape, null, false).hasMarketPlaza).toBe(true);
    const plazaFloorHeights = new Set(
      plazaPlan.draftEdits
        .filter((e) => e.type === 'placeFloor')
        .map((e) => keyY((e as { cell: CellKey }).cell)),
    );
    expect(plazaFloorHeights.size).toBe(1);
    expect([...plazaFloorHeights][0]).toBe(2);

    // Well must prefer the town-connected h=2 plateau, never the isolated h=6 peak at (23,23)
    const wellPlan = findGuidedPlan('well', { world, terrain, shape, crowd: null, summary });
    expect(wellPlan.cell).not.toBeNull();
    expect(keyY(wellPlan.cell!)).toBe(2);
    expect(keyX(wellPlan.cell!)).not.toBe(23);
  });
});

describe('createCharterGuide pin projection and HUD resource encyclopedia', () => {
  test('projects canvas pin & multi-tile area overlay via worldToScreen, displays cost/yields, confirms & disposes cleanly', () => {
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

      let confirmCalls = 0;
      let cancelCalls = 0;
      const terrain = flatTerrain(4);
      const guide = createCharterGuide({
        root: dom.root,
        view: fakeView,
        getTerrain: () => terrain,
        onConfirmBuild: () => {
          confirmCalls++;
        },
        onCancel: () => {
          cancelCalls++;
          guide.clear();
        },
      });
      expect(guide.isActive()).toBe(false);
      expect(guide.pinEl.hasAttribute('hidden')).toBe(true);
      expect(guide.bannerEl.hasAttribute('hidden')).toBe(true);
      expect(guide.overlayEl.hasAttribute('hidden')).toBe(true);

      const cell: CellKey = key(24, 4, 24);
      guide.show(cell, 'Place house here');
      expect(guide.isActive()).toBe(true);
      expect(guide.pinEl.hasAttribute('hidden')).toBe(false);
      expect(guide.bannerEl.hasAttribute('hidden')).toBe(false);
      expect(guide.pinEl.style.transform).toContain('translate(245.0px');

      const confirmBtn = findByAttr(guide.bannerEl as unknown as FakeNode, 'data-charter-confirm-build', 'true')!;
      const cancelBtn = findByAttr(guide.bannerEl as unknown as FakeNode, 'data-charter-cancel-guide', 'true')!;
      const costEl = findByAttr(guide.bannerEl as unknown as FakeNode, 'data-charter-guide-cost', 'true')!;
      expect(confirmBtn).not.toBeNull();
      expect(cancelBtn).not.toBeNull();
      expect(confirmBtn.hasAttribute('hidden')).toBe(true);

      const stagedEdit: Edit = { type: 'placeBlock', cell, kind: 'house', color: 0, from: null };
      const areaCols = [columnIndex(24, 24), columnIndex(25, 24), columnIndex(24, 25), columnIndex(25, 25)];
      guide.show(cell, 'Population Plan', [stagedEdit], {
        areaCols,
        zoneBrush: 'residential',
        zoneCols: areaCols,
        terrain,
        metrics: {
          cost: {
            netMaterials: 13,
            grossMaterials: 13,
            discountedMaterials: 13,
            refundMaterials: 0,
            florins: 0,
            terrainSteps: 0,
          },
          affordable: true,
          projectedDelta: {
            foodNet: 6,
            timberNet: 0,
            florinsNet: 10,
            foodCap: 20,
            timberCap: 0,
          },
          hasDraft: true,
        },
      });
      expect(guide.overlayEl.hasAttribute('hidden')).toBe(false);
      expect(confirmBtn.hasAttribute('hidden')).toBe(false);
      expect(confirmBtn.disabled).toBe(false);
      expect(costEl.textContent).toContain('13');

      confirmBtn.dispatch('click');
      expect(confirmCalls).toBe(1);

      // Insufficient funds disables confirm button
      guide.updateMetrics({
        cost: {
          netMaterials: 99,
          grossMaterials: 99,
          discountedMaterials: 99,
          refundMaterials: 0,
          florins: 0,
          terrainSteps: 0,
        },
        affordable: false,
        projectedDelta: { foodNet: 0, timberNet: 0, florinsNet: 0, foodCap: 0, timberCap: 0 },
        hasDraft: true,
      });
      expect(confirmBtn.disabled).toBe(true);

      camShift = 50;
      guide.update();
      expect(guide.pinEl.style.transform).toContain('translate(295.0px');

      expect((guide.overlayEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);
      expect((guide.pinEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);
      expect((guide.bannerEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);

      cancelBtn.dispatch('click');
      expect(cancelCalls).toBe(1);
      expect(guide.isActive()).toBe(false);
      expect(guide.pinEl.hasAttribute('hidden')).toBe(true);
      expect(guide.bannerEl.hasAttribute('hidden')).toBe(true);
      expect(guide.overlayEl.hasAttribute('hidden')).toBe(true);

      guide.dispose();
      expect((dom.root as unknown as FakeNode).children).toHaveLength(0);
    } finally {
      dom.restore();
    }
  });

  test('integrates guided composite plan with BlueprintSession cost deduction and zone painting', () => {
    const stage = makeFakeStage();
    const signals = createSignals(15);
    const state = economySystem.create({ stage, signals, seed: 15 });
    const bridge = charterOf(stage)!;
    bridge.setMode('charter');
    const terrain = flatTerrain(4);
    const game = createGame({ world: emptyWorld(15), terrain }, { show() {} });
    const blueprint = createBlueprintSession(game, terrain, bridge);

    const summary = extractTownSummary(game.shape, null, false);
    const popPlan = findGuidedPlan('pop', { world: game.world, terrain, shape: game.shape, crowd: null, summary });
    expect(blueprint.stageAll(popPlan.draftEdits)).toBe(popPlan.draftEdits.length);

    const snap = blueprint.snapshot();
    expect(snap.dirty).toBe(true);
    expect(snap.affordable).toBe(true);
    expect(snap.cost.netMaterials).toBeGreaterThan(0);

    const beforeMat = bridge.getState().materials;
    expect(bridge.applyBlueprintDiff(snap.cost)).toBe(true);
    blueprint.clear();
    expect(game.editRun(popPlan.draftEdits)).toBe(popPlan.draftEdits.length);
    expect(bridge.paintZones(popPlan.zoneCols!, popPlan.zoneBrush!, terrain)).toBe(true);

    expect(bridge.getState().materials).toBe(beforeMat - snap.cost.netMaterials);
    expect(bridge.getZones().residential.length).toBe(popPlan.zoneCols!.length);
    economySystem.dispose?.(state, { stage, signals, seed: 15 });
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

      const timberBtn = findByAttr(hud.currencyEl as unknown as FakeNode, 'data-charter-res', 'materials')!;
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
      findByAttr(hud.currencyEl as unknown as FakeNode, 'data-charter-res', 'provisions')!.dispatch('click');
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

  test('pop, monument, and food_stockpile plans yield zero shutIn/indoors houses across realistic island seeds', () => {
    const seeds = [418916, 1885122, 481937133, 1982545442, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    for (const seed of seeds) {
      const terrain = generateTerrain(seed, 2);
      const world = initialWorld(seed, terrain, 2);
      const baseTown = resolveTown(world, terrain);
      const summary = extractTownSummary(baseTown.shape, null, false);

      for (const goalId of ['pop', 'monument', 'food_stockpile'] as const) {
        const plan = findGuidedPlan(goalId, {
          world,
          terrain,
          shape: baseTown.shape,
          crowd: null,
          summary,
        });
        expect(plan.draftEdits.length, `seed=${seed} goal=${goalId}`).toBeGreaterThan(0);
        let sim = world;
        for (const edit of plan.draftEdits) {
          expect(canApply(sim, terrain, edit).ok, `seed=${seed} goal=${goalId}`).toBe(true);
          sim = applyEdit(sim, terrain, edit);
        }
        const after = resolveTown(sim, terrain);
        const indoors = after.dressing.actors.filter(
          (a) => a.type === 'resident' && a.variant === 'indoors',
        );
        expect(indoors, `seed=${seed} goal=${goalId} produced indoors residents`).toHaveLength(0);
      }
    }
  });
});
