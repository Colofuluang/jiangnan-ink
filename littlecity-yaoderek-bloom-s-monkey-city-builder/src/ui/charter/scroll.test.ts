import { describe, expect, test } from 'vitest';
import type {
  CharterBridge,
  CharterMonuments,
  CharterNotice,
  CharterUpgradesStatus,
} from '@/life/economy/bridge';
import type { CharterGoalId } from '@/ui/charter/guide';
import {
  buildChapterGoals,
  chapterTitle,
  createCharterScroll,
  formatCharterNotice,
} from '@/ui/charter/scroll';
import {
  createInitialLedger,
  type CharterOutcome,
  type LedgerState,
  type StorageCaps,
  type TownSummary,
} from '@/world/ledger';
import { createEmptyZones, paintZones, type ZoneBrush, type ZonesState } from '@/world/zones';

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

function installFakeDocument() {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => new FakeNode(tag.toUpperCase()),
  };
  return {
    root: new FakeNode('DIV') as unknown as HTMLElement,
    restore() {
      (globalThis as { document?: unknown }).document = prevDoc;
    },
  };
}

function emptySummary(overrides: Partial<TownSummary> = {}): TownSummary {
  return {
    barns: 0,
    warehouses: 0,
    smithies: 0,
    population: 12,
    shutInCount: 0,
    ruinCount: 0,
    hasWell: false,
    hasFishingChain: false,
    hasQuay: false,
    hasMarketPlaza: false,
    hasBreadChain: false,
    hasCathedralOrKeep: false,
    festivalOrWeddingTriggered: false,
    hasMarketStall: false,
    hasGreenery: false,
    hasPavedRoad: false,
    hasSecurity: false,
    ...overrides,
  };
}

function makeFakeBridge(initial?: Partial<LedgerState>) {
  let state: LedgerState = { ...createInitialLedger('charter', 60), ...initial };
  let summary: TownSummary = emptySummary();
  let outcome: CharterOutcome = 'playing';
  const listeners = new Set<(n: CharterNotice) => void>();

  const bridge: CharterBridge & {
    setOutcome(next: CharterOutcome): void;
    setSummary(next: TownSummary): void;
    emitNotice(n: CharterNotice): void;
    listenerCount(): number;
  } = {
    getState: () => ({ ...state }),
    getSummary: () => summary,
    getCaps: (): StorageCaps => ({ provisions: 60, materials: 80 }),
    getOutcome: () => outcome,
    getMetrics: () => ({
      population: summary.population,
      popCap: state.effectiveCap,
      shutInCount: summary.shutInCount,
      ruinCount: summary.ruinCount,
      provisionsInToday: 0,
      provisionsInPrevDay: 0,
      provisionsOutTomorrow: summary.population,
      provisionsNet: -summary.population,
      materialsInToday: 0,
      materialsInPrevDay: 0,
      materialsOutToday: 0,
      materialsNet: 0,
      florinsInToday: 0,
      florinsInPrevDay: 0,
      florinsOutToday: 0,
      florinsNet: 0,
      daysToSeasonSupply: 3,
      isWinter: false,
      projected: {
        foodIn: 0,
        foodOut: summary.population,
        foodNet: -summary.population,
        timberIn: 3,
        timberOut: 0,
        timberNet: 3,
        florinsIn: 0,
        florinsOut: 0,
        florinsNet: 0,
        foodCap: 60,
        timberCap: 80,
        laborNeeded: 0,
        laborAvailable: summary.population,
        laborRatio: 1,
      },
    }),
    getProjectedOutput: () => ({
      foodIn: 0,
      foodOut: summary.population,
      foodNet: -summary.population,
      timberIn: 3,
      timberOut: 0,
      timberNet: 3,
      florinsIn: 0,
      florinsOut: 0,
      florinsNet: 0,
      foodCap: 60,
      timberCap: 80,
      laborNeeded: 0,
      laborAvailable: summary.population,
      laborRatio: 1,
    }),
    getDefenseStatus: () => ({
      level: 'none',
      hasLighthouse: false,
      hasWatchtower: false,
      hasKeep: false,
      keepPaid: false,
      raidActive: false,
      raidBeat: null,
      raidRepelled: false,
      canRepel: false,
      repelCost: 15,
      raidFocus: null,
    }),
    getDecreeStatus: () => ({
      festivalUsedToday: false,
      royalBuildersUsedToday: false,
      royalBuildersActiveToday: false,
      canImportMaterials: true,
      canImportProvisions: true,
      canEnactFestival: true,
      canEnactRoyalBuilders: true,
    }),
    getStewardStatus: () => ({
      unlocked: state.chapter >= 2 || summary.population >= 12,
      config: { ...state.steward },
      advice: 'all_clear',
      log: [],
    }),
    getTierStatus: () => ({
      tier: 1,
      population: summary.population,
      foodMultiplier: 1,
      moraleCap: 100,
      taxMultiplier: 1,
      blockResidentialGrowth: false,
      needsMet: true,
      needs: {
        well: summary.hasWell,
        breadAndStall: false,
        greeneryAndSecurity: false,
        monument: summary.hasCathedralOrKeep,
      },
    }),
    getMonuments: (): CharterMonuments => ({
      castle: { active: false, blocks: 0, height: 0, multiplier: 1 },
      cathedral: { active: false, blocks: 0, height: 0, multiplier: 1 },
      market: { active: false, blocks: 0, height: 0, multiplier: 1 },
    }),
    getUpgradesStatus: (): CharterUpgradesStatus => ({
      paidToday: true,
      totalDailyUpkeep: 0,
      slots: {
        district: {
          kind: 'district',
          level: state.upgrades.district,
          maxLevel: 3,
          nextCost: { materials: 12, florins: 10 },
          canAfford: true,
          currentUpkeep: 0,
          nextUpkeep: 2,
        },
        workshop: {
          kind: 'workshop',
          level: state.upgrades.workshop,
          maxLevel: 3,
          nextCost: { materials: 14, florins: 12 },
          canAfford: true,
          currentUpkeep: 0,
          nextUpkeep: 3,
        },
        artillery: {
          kind: 'artillery',
          level: state.upgrades.artillery,
          maxLevel: 3,
          nextCost: { materials: 15, florins: 14 },
          canAfford: true,
          currentUpkeep: 0,
          nextUpkeep: 3,
        },
      },
    }),
    performUpgrade: () => true,
    setStewardConfig: (patch) => {
      state = { ...state, steward: { ...state.steward, ...patch } };
      return true;
    },
    getZones: () => state.zones,
    setZones: (zones: ZonesState) => {
      state = { ...state, zones };
      return true;
    },
    paintZones: (cols: readonly number[], brush: ZoneBrush) => {
      const next = paintZones(state.zones, cols, brush);
      if (next === state.zones) return false;
      state = { ...state, zones: next };
      return true;
    },
    clearZones: () => {
      state = { ...state, zones: createEmptyZones() };
      return true;
    },
    setMode: (mode) => {
      state = { ...state, mode };
    },
    loadLedger: (next) => {
      state = { ...next };
    },
    applyBlueprintDiff: () => true,
    importMaterials: () => true,
    importProvisions: () => true,
    enactFestivalDecree: () => true,
    enactRoyalBuilders: () => true,
    repelRaid: () => false,
    connectWorldHooks() {},
    keepUpkeepPaidToday: false,
    raidWarningActive: false,
    onNotice(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setOutcome(next) {
      outcome = next;
    },
    setSummary(next) {
      summary = next;
    },
    emitNotice(n) {
      for (const fn of listeners) fn(n);
    },
    listenerCount: () => listeners.size,
  };
  return bridge;
}

describe('CharterScroll 4-Act checklist, Escape priority, and Victory/Defeat modal', () => {
  test('builds chapter titles, goals, and localized notices cleanly', () => {
    expect(chapterTitle(1).length).toBeGreaterThan(0);
    expect(chapterTitle(4).length).toBeGreaterThan(0);

    const st = { ...createInitialLedger('charter', 60), chapter: 1 as const };
    const goals1 = buildChapterGoals(st, emptySummary({ population: 12, hasWell: true, shutInCount: 2 }));
    expect(goals1).toHaveLength(4);
    expect(goals1[0]?.done).toBe(true);
    expect(goals1[1]?.done).toBe(true);
    expect(goals1[2]?.done).toBe(false);
    expect(goals1[3]?.label).toContain('2');
    for (const g of goals1) expect(g.tip.length).toBeGreaterThan(0);

    const goals4 = buildChapterGoals(
      { ...st, chapter: 4, prosperity: 80 },
      emptySummary({ hasCathedralOrKeep: true, festivalOrWeddingTriggered: true }),
    );
    expect(goals4.every((g) => g.done && g.tip.length > 0)).toBe(true);

    expect(formatCharterNotice({ kind: 'raid_warning', day: 8 })).toContain('8');
    expect(formatCharterNotice({ kind: 'chapter_up', day: 5, detail: '2' })).toContain('2');
    expect(formatCharterNotice({ kind: 'tidal_driftwood', day: 2 }).length).toBeGreaterThan(0);
    expect(formatCharterNotice({ kind: 'tidal_fish', day: 4 }).length).toBeGreaterThan(0);
    expect(formatCharterNotice({ kind: 'tidal_tip', day: 6 }).length).toBeGreaterThan(0);
    expect(formatCharterNotice({ kind: 'steward_feed', day: 7 })).toContain('7');
    expect(formatCharterNotice({ kind: 'steward_repair', day: 8 })).toContain('8');
    expect(formatCharterNotice({ kind: 'steward_repel', day: 9 })).toContain('9');
    expect(formatCharterNotice({ kind: 'zone_growth', day: 3, detail: '1,2' })).toContain('3');
    expect(formatCharterNotice({ kind: 'zone_growth', day: 4, detail: '1,0' })).toContain('4');
    expect(formatCharterNotice({ kind: 'zone_growth', day: 5, detail: '0,2' })).toContain('5');
    expect(formatCharterNotice({ kind: 'upgrade_done', day: 6, detail: 'workshop:2' })).toContain('2');
    expect(formatCharterNotice({ kind: 'upgrades_unpaid', day: 7, detail: '8' })).toContain('8');
    expect(formatCharterNotice({ kind: 'tier_up', day: 8, detail: '2' })).toContain('2');
    expect(formatCharterNotice({ kind: 'tier_blocked', day: 9, detail: '3' })).toContain('3');
    expect(formatCharterNotice({ kind: 'pirate_lair_cleared', day: 4, detail: '1:24:16' })).toContain('24');
    expect(formatCharterNotice({ kind: 'city_state_conquered', day: 5, detail: '1:16:7' })).toContain('16');
    expect(formatCharterNotice({ kind: 'city_state_allied', day: 6, detail: '1:18:8' })).toContain('18');
    expect(formatCharterNotice({ kind: 'colony_founded', day: 7, detail: '1:2' })).toContain('7');
    expect(formatCharterNotice({ kind: 'island_switched', day: 8, detail: 'ring-1-0' })).toContain('ring-1-0');
    expect(formatCharterNotice({ kind: 'empire_tribute', day: 9, detail: '22:4:6' })).toContain('22');
  });

  test('renders via textContent only, respects Escape priority, and wires Victory/Defeat actions', () => {
    const dom = installFakeDocument();
    try {
      const bridge = makeFakeBridge({ mode: 'sandbox' });
      let sandboxCalls = 0;
      let restartCalls = 0;
      let activeGoal: CharterGoalId | null = null;
      const selectedGoals: CharterGoalId[] = [];

      const scroll = createCharterScroll({
        root: dom.root,
        getBridge: () => bridge,
        activeGoalId: () => activeGoal,
        onContinueSandbox: () => {
          sandboxCalls++;
        },
        onRestartCharter: () => {
          restartCalls++;
        },
        onSelectGoal: (id) => {
          selectedGoals.push(id);
          activeGoal = id;
          scroll.update();
        },
      });

      // Hidden in sandbox mode
      expect(scroll.scrollEl.hasAttribute('hidden')).toBe(true);
      expect(scroll.modalEl.hasAttribute('hidden')).toBe(true);

      // Visible in charter mode; expanded by default so players see actionable tips immediately
      bridge.setMode('charter');
      scroll.update();
      expect(scroll.scrollEl.hasAttribute('hidden')).toBe(false);
      expect(scroll.isExpanded()).toBe(true);
      expect(bridge.listenerCount()).toBe(1);

      // Toggle collapses, then clicking again re-expands
      const toggle = findByAttr(scroll.scrollEl as unknown as FakeNode, 'data-charter-scroll-toggle');
      expect(toggle).not.toBeNull();
      toggle!.dispatch('click');
      expect(scroll.isExpanded()).toBe(false);
      toggle!.dispatch('click');
      expect(scroll.isExpanded()).toBe(true);

      bridge.emitNotice({ kind: 'season_supply', day: 4 });
      const goalsUl = (scroll.scrollEl as unknown as FakeNode).children[1]!.children[0]!;
      expect(goalsUl.children.length).toBe(4);

      const fishGoalBtn = findByAttr(scroll.scrollEl as unknown as FakeNode, 'data-charter-goal', 'fishing');
      expect(fishGoalBtn).not.toBeNull();
      expect(fishGoalBtn!.getAttribute('aria-pressed')).toBe('false');
      fishGoalBtn!.dispatch('click');
      expect(selectedGoals).toEqual(['fishing']);
      const fishGoalBtnAfter = findByAttr(scroll.scrollEl as unknown as FakeNode, 'data-charter-goal', 'fishing');
      expect(fishGoalBtnAfter!.getAttribute('aria-pressed')).toBe('true');

      // Trigger victory modal: Escape closes modal first, then collapses expanded scroll, then returns false
      bridge.setOutcome('victory');
      scroll.update();
      expect(scroll.hasOpenModal()).toBe(true);
      expect(scroll.closeOnEscape()).toBe(true);
      expect(scroll.hasOpenModal()).toBe(false);
      expect(scroll.isExpanded()).toBe(true);

      expect(scroll.closeOnEscape()).toBe(true);
      expect(scroll.isExpanded()).toBe(false);
      expect(scroll.closeOnEscape()).toBe(false);

      // Re-open on defeat and click restart & sandbox buttons
      bridge.setOutcome('defeat_depopulated');
      scroll.resetDismissed();
      scroll.update();
      expect(scroll.hasOpenModal()).toBe(true);

      const restartBtn = findByAttr(scroll.modalEl as unknown as FakeNode, 'data-charter-restart');
      const sandboxBtn = findByAttr(scroll.modalEl as unknown as FakeNode, 'data-charter-to-sandbox');
      expect(restartBtn).not.toBeNull();
      expect(sandboxBtn).not.toBeNull();

      restartBtn!.dispatch('click');
      expect(restartCalls).toBe(1);

      bridge.setOutcome('victory');
      scroll.resetDismissed();
      scroll.update();
      findByAttr(scroll.modalEl as unknown as FakeNode, 'data-charter-to-sandbox')!.dispatch('click');
      expect(sandboxCalls).toBe(1);

      expect((scroll.scrollEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);
      expect((scroll.modalEl as unknown as FakeNode).innerHtmlWriteCount).toBe(0);

      scroll.dispose();
      expect(bridge.listenerCount()).toBe(0);
    } finally {
      dom.restore();
    }
  });
});
