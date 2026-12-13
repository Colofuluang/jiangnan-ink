import { describe, expect, test } from 'vitest';
import { ALL_RECIPE_IDS, createBlueprintSession } from '@/app/blueprint';
import { createGame } from '@/app/game';
import { key } from '@/core/grid';
import type { InstanceHandle, LifeStage } from '@/life/api';
import { charterOf } from '@/life/economy/bridge';
import economySystem from '@/life/economy/economy.system';
import type { Raid } from '@/life/raid/raid';
import { raidsOf } from '@/life/raid/raids';
import { createSignals } from '@/life/signals';
import { flatTerrain } from '@/scenario';
import {
  advanceCharterFrame,
  createCharterHud,
  defenseBadgeLabel,
  errorLabel,
  formatProjectedRate,
  formatRate,
  handleCharterKey,
  recipeLabel,
  stepCharterSpeed,
  toggleCharterPause,
  type CharterKeyActions,
  type CharterKeyEvent,
} from '@/ui/charter/hud';
import type { CharterSpeed } from '@/world/ledger';
import { emptyWorld } from '@/world/world';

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

  const winListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const prevDoc = (globalThis as { document?: unknown }).document;
  const prevWin = (globalThis as { window?: unknown }).window;

  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => new FakeNode(tag.toUpperCase()),
    createElementNS: (_ns: string, tag: string) => new FakeNode(tag.toLowerCase()),
  };
  (globalThis as { window?: unknown }).window = {
    addEventListener(type: string, fn: EventListenerOrEventListenerObject, capture?: boolean) {
      const k = `${type}:${Boolean(capture)}`;
      const set = winListeners.get(k) ?? new Set();
      set.add(fn);
      winListeners.set(k, set);
    },
    removeEventListener(type: string, fn: EventListenerOrEventListenerObject, capture?: boolean) {
      const k = `${type}:${Boolean(capture)}`;
      winListeners.get(k)?.delete(fn);
    },
  };

  return {
    root: new FakeNode('DIV') as unknown as HTMLElement,
    winListeners,
    restore() {
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
    },
  };
}

describe('sub-step speed loop and controls', () => {
  test('advanceCharterFrame bypasses TIME.maxStep 0.1s clipping at 2x and 4x', () => {
    const signals1 = createSignals(5);
    const signals4 = createSignals(5);

    // 10 frames of 80ms: 1x advances 0.8s, 4x advances 3.2s without 0.1s clipping
    for (let i = 0; i < 10; i++) {
      advanceCharterFrame(0.08, 1, (dt) => {
        signals1.advance(dt);
      });
      advanceCharterFrame(0.08, 4, (dt) => {
        signals4.advance(dt);
      });
    }
    expect(signals1.time.seconds).toBeCloseTo(0.8, 6);
    expect(signals4.time.seconds).toBeCloseTo(3.2, 6);

    // 0x paused runs 0 sub-steps
    let steps = 0;
    expect(advanceCharterFrame(0.08, 0, () => steps++)).toBe(0);
    expect(steps).toBe(0);
  });

  test('stepCharterSpeed and toggleCharterPause preserve speed ladder', () => {
    expect(stepCharterSpeed(1, 1)).toBe(2);
    expect(stepCharterSpeed(2, 1)).toBe(4);
    expect(stepCharterSpeed(4, 1)).toBe(4);
    expect(stepCharterSpeed(1, -1)).toBe(0);
    expect(stepCharterSpeed(0, -1)).toBe(0);

    const p1 = toggleCharterPause(4, 1);
    expect(p1).toEqual({ speed: 0, lastRunning: 4 });
    const p2 = toggleCharterPause(p1.speed, p1.lastRunning);
    expect(p2).toEqual({ speed: 4, lastRunning: 4 });
  });
});

describe('handleCharterKey priority, IME/input guards, and tray 0-9 safety', () => {
  const makeKey = (code: string, extra: Partial<CharterKeyEvent> = {}): CharterKeyEvent & {
    prevented: boolean;
    stopped: boolean;
  } => {
    const ev = {
      code,
      key: code,
      prevented: false,
      stopped: false,
      preventDefault() {
        ev.prevented = true;
      },
      stopImmediatePropagation() {
        ev.stopped = true;
      },
      ...extra,
    };
    return ev;
  };

  test('handles Space, [, ], Enter, and layered Escape while leaving 0-9 and typing untouched', () => {
    const calls: string[] = [];
    let active = true;
    let modal = false;
    let seaChartOpen = false;
    let dirty = false;

    const actions: CharterKeyActions = {
      isActive: () => active,
      hasOpenModal: () => modal || seaChartOpen,
      isDirty: () => dirty,
      togglePause: () => calls.push('pause'),
      stepSpeed: (d) => calls.push(`speed:${d}`),
      commitDraft: () => calls.push('commit'),
      clearDraft: () => calls.push('clear'),
      isSeaChartOpen: () => seaChartOpen,
      toggleSeaChart: () => {
        seaChartOpen = !seaChartOpen;
        calls.push(`sea:${seaChartOpen}`);
      },
    };

    // Space prevents page scroll & toggles pause
    const space = makeKey('Space');
    expect(handleCharterKey(space, 'bubble', actions)).toBe(true);
    expect(space.prevented).toBe(true);

    // KeyM opens Sea Chart when no other modal is open, and toggles it closed when open
    const mOpen = makeKey('KeyM');
    expect(handleCharterKey(mOpen, 'bubble', actions)).toBe(true);
    expect(mOpen.prevented).toBe(true);
    expect(seaChartOpen).toBe(true);

    const mClose = makeKey('KeyM');
    expect(handleCharterKey(mClose, 'bubble', actions)).toBe(true);
    expect(seaChartOpen).toBe(false);

    // KeyM yields when another modal (not Sea Chart) is open, and ignores repeat/IME/typing
    modal = true;
    expect(handleCharterKey(makeKey('KeyM'), 'bubble', actions)).toBe(false);
    modal = false;
    expect(handleCharterKey(makeKey('KeyM', { repeat: true }), 'bubble', actions)).toBe(false);
    expect(handleCharterKey(makeKey('KeyM', { isComposing: true }), 'bubble', actions)).toBe(false);
    expect(handleCharterKey(makeKey('KeyM', { target: { tagName: 'INPUT' } as unknown as EventTarget }), 'bubble', actions)).toBe(false);

    // BracketLeft / BracketRight step speed
    expect(handleCharterKey(makeKey('BracketLeft'), 'bubble', actions)).toBe(true);
    expect(handleCharterKey(makeKey('BracketRight'), 'bubble', actions)).toBe(true);

    // Enter only commits when draft is dirty
    expect(handleCharterKey(makeKey('Enter'), 'bubble', actions)).toBe(false);
    dirty = true;
    expect(handleCharterKey(makeKey('Enter'), 'bubble', actions)).toBe(true);

    // Escape capture priority: modal open yields -> dirty draft clears & stops propagation -> clean yields
    modal = true;
    const escModal = makeKey('Escape');
    expect(handleCharterKey(escModal, 'capture', actions)).toBe(false);
    expect(escModal.stopped).toBe(false);

    modal = false;
    const escDirty = makeKey('Escape');
    expect(handleCharterKey(escDirty, 'capture', actions)).toBe(true);
    expect(escDirty.stopped).toBe(true);

    dirty = false;
    const escClean = makeKey('Escape');
    expect(handleCharterKey(escClean, 'capture', actions)).toBe(false);

    // Guards: repeat, IME composing, INPUT/TEXTAREA/isContentEditable, Digit1, inactive sandbox
    expect(handleCharterKey(makeKey('Space', { repeat: true }), 'bubble', actions)).toBe(false);
    expect(handleCharterKey(makeKey('Space', { isComposing: true }), 'bubble', actions)).toBe(false);
    expect(handleCharterKey(makeKey('Space', { target: { tagName: 'INPUT' } as unknown as EventTarget }), 'bubble', actions)).toBe(false);
    expect(handleCharterKey(makeKey('Space', { target: { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget }), 'bubble', actions)).toBe(false);
    expect(handleCharterKey(makeKey('Digit1'), 'bubble', actions)).toBe(false);
    active = false;
    expect(handleCharterKey(makeKey('Space'), 'bubble', actions)).toBe(false);
    expect(handleCharterKey(makeKey('KeyM'), 'bubble', actions)).toBe(false);

    expect(calls).toEqual(['pause', 'sea:true', 'sea:false', 'speed:-1', 'speed:1', 'commit', 'clear']);
  });
});

describe('createCharterHud DOM safety, labels, and disposal', () => {
  test('renders via textContent only, updates on charter draft, and cleans listeners on dispose', () => {
    const dom = makeFakeDom();
    try {
      const stage = makeFakeStage();
      const signals = createSignals(9);
      const state = economySystem.create({ stage, signals, seed: 9 });
      const bridge = charterOf(stage)!;
      const terrain = flatTerrain(4);
      const game = createGame({ world: emptyWorld(9), terrain }, { show() {} });
      const blueprint = createBlueprintSession(game, terrain, bridge);
      let speed: CharterSpeed = 1;
      let suppressed = false;

      const guidedGoals: string[] = [];
      let stewardChangedCalls = 0;
      let upgradesChangedCalls = 0;
      let seaChartToggles = 0;

      const zoneSelections: Array<string | null> = [];

      const hud = createCharterHud({
        root: dom.root,
        getBridge: () => bridge,
        blueprint,
        hasOpenModal: () => false,
        isDraftSuppressed: () => suppressed,
        getSpeed: () => speed,
        setSpeed: (s) => {
          speed = s;
        },
        onDraftMutated() {},
        onGuideGoal(goalId) {
          guidedGoals.push(goalId);
        },
        onStewardChanged() {
          stewardChangedCalls++;
        },
        onUpgradesChanged() {
          upgradesChangedCalls++;
        },
        onZoneBrushChange(brush) {
          zoneSelections.push(brush);
        },
        onToggleSeaChart() {
          seaChartToggles++;
        },
        onToast() {},
      });

      const leftDockEl = (hud.currencyEl as unknown as {
        parent?: {
          getAttribute(k: string): string | null;
          hasAttribute(k: string): boolean;
          children: unknown[];
        } | null;
      }).parent;
      expect(leftDockEl?.getAttribute('data-ui')).toBe('charter-left-dock');
      expect(leftDockEl?.children).toEqual([hud.currencyEl, hud.affairsBarEl]);

      // Sandbox mode: HUD stays hidden
      expect(hud.topEl.hasAttribute('hidden')).toBe(true);
      expect(leftDockEl?.hasAttribute('hidden')).toBe(true);
      expect(hud.currencyEl.hasAttribute('hidden')).toBe(true);
      expect(hud.affairsBarEl.hasAttribute('hidden')).toBe(true);
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.draftEl.hasAttribute('hidden')).toBe(true);
      expect(hud.upgradesCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.raidAlertEl.hasAttribute('hidden')).toBe(true);

      // Charter mode: top bar, currency panel & single Lord's Affairs entry show; draft bar hides until dirty
      bridge.setMode('charter');
      hud.update();
      expect(hud.topEl.hasAttribute('hidden')).toBe(false);
      expect(leftDockEl?.hasAttribute('hidden')).toBe(false);
      expect(hud.currencyEl.hasAttribute('hidden')).toBe(false);
      expect(hud.affairsBarEl.hasAttribute('hidden')).toBe(false);
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.zoneBarEl.hasAttribute('hidden')).toBe(false);
      expect(hud.draftEl.hasAttribute('hidden')).toBe(true);
      expect(hud.raidAlertEl.hasAttribute('hidden')).toBe(true);

      const findByAttr = (node: unknown, attr: string, val?: string): unknown => {
        const n = node as { getAttribute?(k: string): string | null; children?: unknown[] };
        if (n.getAttribute?.(attr) !== null && (val === undefined || n.getAttribute?.(attr) === val)) {
          return n;
        }
        for (const c of n.children ?? []) {
          const hit = findByAttr(c, attr, val);
          if (hit) return hit;
        }
        return null;
      };
      const countByTag = (node: unknown, tag: string): number => {
        const n = node as { tagName?: string; children?: unknown[] };
        let count = n.tagName?.toLowerCase() === tag.toLowerCase() ? 1 : 0;
        for (const c of n.children ?? []) count += countByTag(c, tag);
        return count;
      };

      expect(countByTag(hud.currencyEl, 'svg')).toBe(5);
      // Independent left currency panel holds all 5 resource pills + tier + defense; minimal top bar stays clutter-free
      for (const resKey of ['florins', 'materials', 'provisions', 'prosperity', 'population', 'tier', 'defense']) {
        expect(findByAttr(hud.currencyEl, 'data-charter-res', resKey)).not.toBeNull();
      }
      expect(findByAttr(hud.topEl, 'data-charter-res')).toBeNull();
      expect(findByAttr(hud.topEl, 'data-charter-decrees')).toBeNull();
      expect(findByAttr(hud.topEl, 'data-charter-steward')).toBeNull();
      expect(findByAttr(hud.topEl, 'data-charter-upgrades')).toBeNull();
      expect(findByAttr(hud.topEl, 'data-charter-sea-chart')).toBeNull();
      expect(findByAttr(hud.topEl, 'data-charter-relics')).toBeNull();
      for (const sp of ['0', '1', '2', '4']) {
        expect(findByAttr(hud.topEl, 'data-charter-speed', sp)).not.toBeNull();
      }

      // Bottom zone bar toggles brushes and reflects painted counts
      const resZoneBtn = findByAttr(hud.zoneBarEl, 'data-charter-zone-brush', 'residential') as {
        getAttribute(k: string): string | null;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      const agroZoneBtn = findByAttr(hud.zoneBarEl, 'data-charter-zone-brush', 'agro') as {
        getAttribute(k: string): string | null;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      const zoneCountNode = findByAttr(hud.zoneBarEl, 'data-charter-zone-count', 'true') as {
        textContent: string;
      } | null;
      expect(resZoneBtn).not.toBeNull();
      expect(agroZoneBtn).not.toBeNull();
      resZoneBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.getZoneBrush()).toBe('residential');
      expect(resZoneBtn?.getAttribute('aria-pressed')).toBe('true');
      agroZoneBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.getZoneBrush()).toBe('agro');
      expect(resZoneBtn?.getAttribute('aria-pressed')).toBe('false');
      expect(agroZoneBtn?.getAttribute('aria-pressed')).toBe('true');
      expect(hud.clearZoneBrush()).toBe(true);
      expect(zoneSelections).toEqual(['residential', 'agro', null]);
      expect(zoneCountNode?.textContent).toContain('0');

      const popBtn = findByAttr(hud.currencyEl, 'data-charter-res', 'population') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      const defBtn = findByAttr(hud.currencyEl, 'data-charter-res', 'defense') as {
        getAttribute(k: string): string | null;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(popBtn).not.toBeNull();
      expect(defBtn).not.toBeNull();
      expect(defBtn?.getAttribute('data-charter-defense-level')).toBe('none');
      const wavePill = findByAttr(hud.topEl, 'data-charter-wave', 'true') as {
        textContent: string;
      } | null;
      const bellBtn = findByAttr(hud.topEl, 'data-charter-ring-bell', 'true') as {
        disabled: boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(wavePill).not.toBeNull();
      expect(wavePill?.textContent).toContain('1');
      expect(bellBtn).not.toBeNull();
      expect(bellBtn?.disabled).toBe(true);
      expect(findByAttr(hud.currencyEl, 'data-charter-rate', 'provisions')).not.toBeNull();
      expect(findByAttr(hud.currencyEl, 'data-charter-rate', 'materials')).not.toBeNull();
      expect(findByAttr(hud.currencyEl, 'data-charter-rate', 'florins')).not.toBeNull();
      const islandBtn = findByAttr(hud.topEl, 'data-charter-island', 'true') as {
        getAttribute(k: string): string | null;
        textContent: string;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(islandBtn).not.toBeNull();
      expect(islandBtn?.getAttribute('data-charter-island-id')).toBe('ring-0-0');
      islandBtn?.listeners.get('click')?.[0]?.({});
      expect(seaChartToggles).toBe(1);

      // Clicking Population & Defense pills opens resource encyclopedia with zero innerHTML
      popBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(false);
      defBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(false);
      expect((hud.resCardEl as unknown as { innerHtmlWriteCount: number }).innerHtmlWriteCount).toBe(0);

      // Quick actions on currency card popovers: Grain Ship on provisions, Timber Ship on materials, Trade & Decrees on florins
      bridge.loadLedger({ ...bridge.getState(), provisions: 10, materials: 10, florins: 40 });
      hud.update();
      const foodBtn = findByAttr(hud.currencyEl, 'data-charter-res', 'provisions') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      foodBtn?.listeners.get('click')?.[0]?.({});
      const cardFoodBtn = findByAttr(hud.resCardEl, 'data-charter-card-food-import', 'true') as {
        hasAttribute(k: string): boolean;
        disabled: boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(cardFoodBtn?.hasAttribute('hidden')).toBe(false);
      expect(cardFoodBtn?.disabled).toBe(false);
      cardFoodBtn?.listeners.get('click')?.[0]?.({});
      expect(bridge.getState().provisions).toBeGreaterThan(10);

      const timberBtn = findByAttr(hud.currencyEl, 'data-charter-res', 'materials') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      timberBtn?.listeners.get('click')?.[0]?.({});
      const cardTimberBtn = findByAttr(hud.resCardEl, 'data-charter-card-import', 'true') as {
        hasAttribute(k: string): boolean;
        disabled: boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(cardTimberBtn?.hasAttribute('hidden')).toBe(false);
      cardTimberBtn?.listeners.get('click')?.[0]?.({});
      expect(bridge.getState().materials).toBeGreaterThan(10);

      const florinsBtn = findByAttr(hud.currencyEl, 'data-charter-res', 'florins') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      florinsBtn?.listeners.get('click')?.[0]?.({});
      const cardDecreesShortcut = findByAttr(hud.resCardEl, 'data-charter-card-decrees', 'true') as {
        hasAttribute(k: string): boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(cardDecreesShortcut?.hasAttribute('hidden')).toBe(false);
      cardDecreesShortcut?.listeners.get('click')?.[0]?.({});
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.decreesCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.closePopover()).toBe(true);

      // Todo badge updates on food shortage and pending blessings
      const affairsBadge = findByAttr(hud.affairsBarEl, 'data-charter-affairs-badge', 'true') as {
        hasAttribute(k: string): boolean;
        textContent: string;
      } | null;
      expect(affairsBadge).not.toBeNull();
      bridge.loadLedger({ ...bridge.getState(), provisions: 0, materials: 45, florins: 20 });
      hud.update();
      expect(affairsBadge?.hasAttribute('hidden')).toBe(false);
      expect(Number(affairsBadge?.textContent)).toBeGreaterThanOrEqual(1);

      bridge.loadLedger({ ...bridge.getState(), provisions: 40, materials: 45, florins: 20 });
      hud.update();

      // Opening Lord's Affairs drawer via single entry button closes resource card & supports Sea Chart shortcut + Esc
      const affairsEntryBtn = findByAttr(hud.affairsBarEl, 'data-charter-affairs', 'true') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(affairsEntryBtn).not.toBeNull();
      popBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(false);
      affairsEntryBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.decreesCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.hasOpenPopover()).toBe(true);
      expect((hud.affairsCardEl as unknown as { innerHtmlWriteCount: number }).innerHtmlWriteCount).toBe(0);

      // Sea Chart entry inside drawer closes drawer & toggles Sea Chart
      const drawerSeaChartBtn = findByAttr(hud.affairsCardEl, 'data-charter-sea-chart', 'true') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(drawerSeaChartBtn).not.toBeNull();
      drawerSeaChartBtn?.listeners.get('click')?.[0]?.({});
      expect(seaChartToggles).toBe(2);
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(true);

      // Reopen drawer on Decrees tab and enact Festival decree (12F -> +15 morale, disables once used today)
      affairsEntryBtn?.listeners.get('click')?.[0]?.({});
      const festBtn = findByAttr(hud.decreesCardEl, 'data-charter-decree', 'festival') as {
        disabled: boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(festBtn?.disabled).toBe(false);
      festBtn?.listeners.get('click')?.[0]?.({});
      expect(festBtn?.disabled).toBe(true);
      expect(bridge.getState().prosperity).toBe(75);
      // Restore florins to 20 so raid repel test below can run
      bridge.loadLedger({ ...bridge.getState(), florins: 20 });

      // Switch to Steward tab inside unified drawer: mutually exclusive panels, toggles automation in Act 2+, triggers guide
      const stewardTabBtn = findByAttr(hud.affairsCardEl, 'data-charter-affairs-tab', 'steward') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(stewardTabBtn).not.toBeNull();
      bridge.loadLedger({ ...bridge.getState(), chapter: 2 });
      stewardTabBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.getAffairsTab()).toBe('steward');
      expect(hud.stewardCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.decreesCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.hasOpenPopover()).toBe(true);

      const autoFeedToggle = findByAttr(hud.stewardCardEl, 'data-charter-steward-toggle', 'autoFeed') as {
        disabled: boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(autoFeedToggle?.disabled).toBe(false);
      autoFeedToggle?.listeners.get('click')?.[0]?.({});
      expect(bridge.getStewardStatus().config.autoFeed).toBe(true);
      expect(stewardChangedCalls).toBe(1);

      const stewardGuideBtn = findByAttr(hud.stewardCardEl, 'data-charter-steward-guide', 'true') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      stewardGuideBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(true);
      expect(guidedGoals.length).toBe(1);

      // Esc closes unified drawer when open
      affairsEntryBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.closePopover()).toBe(true);
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(true);

      // Tier pill opens Citizen Tier & Monument Guide
      const tierBtn = findByAttr(hud.currencyEl, 'data-charter-res', 'tier') as {
        getAttribute(k: string): string | null;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(tierBtn).not.toBeNull();
      expect(tierBtn?.getAttribute('data-charter-tier')).toBe('1');
      tierBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(false);

      // Upgrades tab inside unified drawer opens Old-Town Upgrades & Monuments, runs upgrade & closes on Esc
      const upgradesTabBtn = findByAttr(hud.affairsCardEl, 'data-charter-affairs-tab', 'upgrades') as {
        getAttribute(k: string): string | null;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(upgradesTabBtn).not.toBeNull();
      upgradesTabBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.getAffairsTab()).toBe('upgrades');
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.upgradesCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.resCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.hasOpenPopover()).toBe(true);

      bridge.loadLedger({ ...bridge.getState(), materials: 40, florins: 30 });
      hud.update();
      const districtUpgradeBtn = findByAttr(hud.upgradesCardEl, 'data-charter-upgrade', 'district') as {
        disabled: boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(districtUpgradeBtn?.disabled).toBe(false);
      districtUpgradeBtn?.listeners.get('click')?.[0]?.({});
      expect(bridge.getState().upgrades.district).toBe(1);
      expect(upgradesChangedCalls).toBe(1);
      const upkeepEl = findByAttr(hud.upgradesCardEl, 'data-charter-upgrades-upkeep', 'true') as {
        textContent: string;
      } | null;
      expect(upkeepEl?.textContent).toContain('2');
      expect(findByAttr(hud.upgradesCardEl, 'data-charter-monument', 'castle')).not.toBeNull();

      // Relics tab switches cleanly inside the unified drawer and close button dismisses it
      const blessingsTabBtn = findByAttr(hud.affairsCardEl, 'data-charter-affairs-tab', 'blessings') as {
        getAttribute(k: string): string | null;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(blessingsTabBtn).not.toBeNull();
      blessingsTabBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.getAffairsTab()).toBe('blessings');
      expect(blessingsTabBtn?.getAttribute('aria-selected')).toBe('true');
      expect(upgradesTabBtn?.getAttribute('aria-selected')).toBe('false');
      expect(hud.blessingsCardEl.hasAttribute('hidden')).toBe(false);
      expect(hud.upgradesCardEl.hasAttribute('hidden')).toBe(true);
      const affairsCloseBtn = findByAttr(hud.affairsCardEl, 'data-charter-affairs-close', 'true') as {
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(affairsCloseBtn).not.toBeNull();
      affairsCloseBtn?.listeners.get('click')?.[0]?.({});
      expect(hud.affairsCardEl.hasAttribute('hidden')).toBe(true);
      expect(hud.hasOpenPopover()).toBe(false);

      // Restore materials & florins to 20 for raid repel test below
      bridge.loadLedger({ ...bridge.getState(), materials: 45, florins: 20 });

      // Active raid reveals raid alert banner and enables Repel button; clicking repels once
      const raids = raidsOf(stage);
      raids.current = {
        n: 1,
        beat: 'ashore',
        t: 0,
        burnWant: 4,
        burnt: 0,
        focus: () => ({ x: 12, y: 1, z: 12 }),
      } as unknown as Raid;
      hud.update();
      expect(hud.raidAlertEl.hasAttribute('hidden')).toBe(false);
      const repelBtn = findByAttr(hud.raidAlertEl, 'data-charter-repel', 'true') as {
        disabled: boolean;
        listeners: Map<string, Array<(e: unknown) => void>>;
      } | null;
      expect(repelBtn?.disabled).toBe(false);
      repelBtn?.listeners.get('click')?.[0]?.({});
      expect(repelBtn?.disabled).toBe(true);
      expect(bridge.getState().florins).toBe(5);
      raids.current = null;
      hud.update();
      expect(hud.raidAlertEl.hasAttribute('hidden')).toBe(true);

      // Stage 2 gardens to produce projectedDelta (+1 food/d) on bottom draft bar
      blueprint.stage({ type: 'placeFloor', cell: key(10, 1, 10), floor: 'garden' });
      blueprint.stage({ type: 'placeFloor', cell: key(11, 1, 10), floor: 'garden' });
      suppressed = true;
      hud.update();
      expect(hud.draftEl.hasAttribute('hidden')).toBe(true);
      suppressed = false;
      hud.update();
      expect(hud.draftEl.hasAttribute('hidden')).toBe(false);
      const projectedNode = findByAttr(hud.draftEl, 'data-charter-projected', 'true') as {
        children: unknown[];
      } | null;
      expect(projectedNode).not.toBeNull();
      expect(projectedNode!.children.length).toBeGreaterThan(0);
      expect((hud.topEl as unknown as { innerHtmlWriteCount: number }).innerHtmlWriteCount).toBe(0);
      expect((hud.currencyEl as unknown as { innerHtmlWriteCount: number }).innerHtmlWriteCount).toBe(0);
      expect((hud.affairsCardEl as unknown as { innerHtmlWriteCount: number }).innerHtmlWriteCount).toBe(0);
      expect((hud.draftEl as unknown as { innerHtmlWriteCount: number }).innerHtmlWriteCount).toBe(0);
      expect((hud.raidAlertEl as unknown as { innerHtmlWriteCount: number }).innerHtmlWriteCount).toBe(0);

      for (const id of ALL_RECIPE_IDS) expect(recipeLabel(id).length).toBeGreaterThan(0);
      expect(errorLabel('insufficient_materials').length).toBeGreaterThan(0);
      expect(formatRate(3)).toContain('3');
      expect(formatRate(-2)).toContain('-2');
      expect(formatProjectedRate(4)).toContain('4');
      expect(formatProjectedRate(-1)).toContain('-1');
      expect(defenseBadgeLabel('fortified').length).toBeGreaterThan(0);

      expect(dom.winListeners.get('keydown:true')?.size).toBe(1);
      expect(dom.winListeners.get('keydown:false')?.size).toBe(1);

      hud.dispose();
      expect(dom.winListeners.get('keydown:true')?.size).toBe(0);
      expect(dom.winListeners.get('keydown:false')?.size).toBe(0);

      economySystem.dispose?.(state, { stage, signals, seed: 9 });
    } finally {
      dom.restore();
    }
  });
});
