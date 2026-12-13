import { describe, expect, test } from 'vitest';
import type { CharterBridge, CharterDefenseStatus } from '@/life/economy/bridge';
import { createSignals, type TownSignals } from '@/life/signals';
import { createCharterRaidFx } from '@/ui/charter/raid-fx';
import { createInitialLedger, type CharterMode } from '@/world/ledger';

class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = '';
  title = '';
  private _text = '';
  private _innerHtmlCalls = 0;
  attrs = new Map<string, string>();
  style: Record<string, string> = {};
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

function makeStubBridge(initialMode: CharterMode = 'sandbox') {
  let mode: CharterMode = initialMode;
  let defense: CharterDefenseStatus = {
    level: 'watch',
    hasLighthouse: true,
    hasWatchtower: true,
    hasKeep: false,
    keepPaid: false,
    raidActive: false,
    raidBeat: null,
    raidRepelled: false,
    canRepel: false,
    repelCost: 15,
    raidFocus: null,
    wave: 0,
    nextWave: 1,
    endless: false,
    clearedWaves: 0,
    countdownSec: 25,
    earlyBonusActive: false,
    canRingBell: true,
    predictedLanding: [4, 0.4, 24],
    killsTotal: 0,
    sunkTotal: 0,
  };
  const bridge = {
    getState: () => ({ ...createInitialLedger(mode) }),
    getDefenseStatus: () => defense,
    setMode(next: CharterMode) {
      mode = next;
    },
    setDefense(patch: Partial<CharterDefenseStatus>) {
      defense = { ...defense, ...patch };
    },
  };
  return bridge as unknown as CharterBridge & {
    setMode(next: CharterMode): void;
    setDefense(patch: Partial<CharterDefenseStatus>): void;
  };
}

describe('createCharterRaidFx sea landing warning & floating loot popups', () => {
  test('projects world coordinates cleanly, ignores sandbox mode, spawns/expires loot popups, and disposes', () => {
    const dom = installFakeDocument();
    try {
      const signals: TownSignals = createSignals(13);
      const bridge = makeStubBridge('sandbox');
      const fx = createCharterRaidFx({
        root: dom.root,
        view: {
          canvas: { clientWidth: 1280, clientHeight: 800 } as HTMLCanvasElement,
          worldToScreen: ([x, y, z]) => [x * 20, z * 20 - y * 10],
        },
        getBridge: () => bridge,
        signals,
      });

      // Sandbox: hidden and ignores loot signals
      expect(fx.el.hasAttribute('hidden')).toBe(true);
      expect(fx.warningEl.hasAttribute('hidden')).toBe(true);
      signals.emit('raidLootDropped', {
        kind: 'raider',
        x: 10,
        y: 1,
        z: 10,
        florins: 6,
        materials: 2,
        wave: 1,
        earlyBonus: true,
      });
      expect((fx.el as unknown as FakeNode).children).toHaveLength(1); // only warningEl

      // Charter mode: sea landing warning marker projects & clamps cleanly
      bridge.setMode('charter');
      fx.update();
      expect(fx.el.hasAttribute('hidden')).toBe(false);
      expect(fx.warningEl.hasAttribute('hidden')).toBe(false);
      expect(fx.warningEl.style.transform).toContain('80.0px');
      expect((fx.warningEl as unknown as FakeNode).classList.set.has('lc-imminent')).toBe(true);
      expect((fx.el as unknown as FakeNode).innerHtmlWriteCount).toBe(0);

      // Off-screen predicted landing clamps to viewport edge margins
      bridge.setDefense({ predictedLanding: [-100, 0.4, 24] });
      fx.update();
      expect(fx.warningEl.style.transform).toContain('52.0px');

      // Emit loot popup in Charter mode -> creates popup, floats upward, expires after lifetime
      signals.emit('raidLootDropped', {
        kind: 'vessel',
        x: 12,
        y: 0.8,
        z: 15,
        florins: 23,
        materials: 12,
        wave: 1,
        earlyBonus: true,
      });
      const rootNode = fx.el as unknown as FakeNode;
      expect(rootNode.children.length).toBe(2);
      const popup = rootNode.children[1]!;
      expect(popup.textContent).toContain('23');
      expect(popup.textContent).toContain('12');
      expect(popup.innerHtmlWriteCount).toBe(0);

      // Advance 0.5s -> popup moves upward (smaller screen y)
      const yBefore = popup.style.transform;
      signals.advance(0.1);
      signals.advance(0.1);
      signals.advance(0.1);
      fx.update();
      expect(popup.style.transform).not.toBe(yBefore);

      // Advance past 1.35s lifetime -> popup is removed cleanly
      for (let i = 0; i < 15; i++) signals.advance(0.1);
      fx.update();
      expect(rootNode.children.length).toBe(1);

      // Dispose removes overlay and detaches signal listener
      fx.dispose();
      expect((dom.root as unknown as FakeNode).children.length).toBe(0);
      signals.emit('raidLootDropped', {
        kind: 'raider',
        x: 10,
        y: 1,
        z: 10,
        florins: 4,
        materials: 1,
        wave: 1,
        earlyBonus: false,
      });
      expect(rootNode.children.length).toBe(1); // only warningEl, no new loot popups spawned
    } finally {
      dom.restore();
    }
  });
});
