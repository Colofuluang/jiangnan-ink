// Non-blocking Charter overlay for sea raid landing direction warnings and floating kill/loot popups.
// Strictly uses el() + textContent (zero innerHTML concatenation) and static literal t('...') keys.

import { CELL_H, SIZE_X, SIZE_Z } from '@/core/grid';
import { t } from '@/i18n';
import type { Signals } from '@/life/api';
import type { CharterBridge } from '@/life/economy/bridge';
import type { RaidLootDroppedEvent } from '@/life/economy/events';
import type { TownView } from '@/render/api';
import { ECONOMY } from '@/style/economy';
import { el } from '../dom';

export interface CharterRaidFxOptions {
  readonly root: HTMLElement;
  readonly view: Pick<TownView, 'worldToScreen' | 'canvas'>;
  readonly getBridge: () => CharterBridge | null;
  readonly signals: Signals;
}

export interface CharterRaidFx {
  readonly el: HTMLElement;
  readonly warningEl: HTMLElement;
  update(): void;
  setSignals(next: Signals): void;
  dispose(): void;
}

interface LootPopup {
  readonly node: HTMLElement;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly startSec: number;
}

const MAX_POPUPS = 24;
const POPUP_LIFETIME_SEC = 1.35;

function setHidden(node: HTMLElement, hidden: boolean): void {
  if (hidden) node.setAttribute('hidden', '');
  else node.removeAttribute('hidden');
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatLootText(ev: RaidLootDroppedEvent): string {
  if (ev.florins > 0 && ev.materials > 0) {
    return t('+{f}F +{m}T', { f: ev.florins, m: ev.materials });
  }
  if (ev.florins > 0) {
    return t('+{f}F', { f: ev.florins });
  }
  return t('+{m}T', { m: ev.materials });
}

export function createCharterRaidFx(opts: CharterRaidFxOptions): CharterRaidFx {
  let activeSignals: Signals = opts.signals;
  let unsubLoot: (() => void) | null = null;
  const popups: LootPopup[] = [];

  const arrowEl = el('span', { class: 'lc-charter-raid-arrow', text: '➤' });
  const warningLabelEl = el('span', { class: 'lc-charter-raid-warning-label' });
  const warningEl = el(
    'div',
    {
      class: 'lc-charter-raid-warning',
      attrs: { 'data-ui': 'charter-raid-warning', 'aria-hidden': 'true', hidden: '' },
    },
    [arrowEl, warningLabelEl],
  );

  const rootEl = el(
    'div',
    {
      class: 'lc-charter-raid-fx',
      attrs: { 'data-ui': 'charter-raid-fx', 'aria-hidden': 'true', hidden: '' },
    },
    [warningEl],
  );

  opts.root.append(rootEl);

  const clearPopups = (): void => {
    for (const p of popups) p.node.remove();
    popups.length = 0;
  };

  const onLootDropped = (ev: RaidLootDroppedEvent): void => {
    const bridge = opts.getBridge();
    if (!bridge || bridge.getState().mode !== 'charter') return;
    if (ev.florins <= 0 && ev.materials <= 0) return;

    while (popups.length >= MAX_POPUPS) {
      const oldest = popups.shift();
      oldest?.node.remove();
    }

    const classes = ['lc-charter-loot-pop'];
    if (ev.kind === 'vessel') classes.push('lc-loot-vessel');
    else if (ev.kind === 'wave_clear') classes.push('lc-loot-clear');
    if (ev.earlyBonus) classes.push('lc-loot-bonus');

    const node = el('div', {
      class: classes.join(' '),
      text: formatLootText(ev),
      attrs: { 'data-raid-loot': 'true', 'data-loot-kind': ev.kind },
    });
    rootEl.append(node);
    popups.push({
      node,
      x: ev.x,
      y: ev.y,
      z: ev.z,
      startSec: activeSignals.time.seconds,
    });
    positionPopup(popups[popups.length - 1]!, 0);
  };

  const subscribe = (sig: Signals): void => {
    unsubLoot?.();
    activeSignals = sig;
    unsubLoot = sig.on('raidLootDropped', onLootDropped);
  };

  const positionPopup = (p: LootPopup, age: number): void => {
    const progress = clamp(age / POPUP_LIFETIME_SEC, 0, 1);
    const [sx, sy] = opts.view.worldToScreen([p.x, p.y + 0.5 + progress * 1.15, p.z]);
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) {
      setHidden(p.node, true);
      return;
    }
    setHidden(p.node, false);
    p.node.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%) scale(${(1 + (1 - progress) * 0.12).toFixed(2)})`;
    p.node.style.opacity = String(progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3));
  };

  subscribe(opts.signals);

  const api: CharterRaidFx = {
    el: rootEl,
    warningEl,
    setSignals(next: Signals): void {
      clearPopups();
      subscribe(next);
    },
    update(): void {
      const bridge = opts.getBridge();
      if (!bridge || bridge.getState().mode !== 'charter') {
        setHidden(warningEl, true);
        setHidden(rootEl, true);
        if (popups.length > 0) clearPopups();
        return;
      }
      setHidden(rootEl, false);

      const defense = bridge.getDefenseStatus();
      const landing = defense.predictedLanding ?? null;
      const w = opts.view.canvas.clientWidth || 1280;
      const h = opts.view.canvas.clientHeight || 800;

      if (landing) {
        const [rawX, rawY] = opts.view.worldToScreen([landing[0], landing[1], landing[2]]);
        if (Number.isFinite(rawX) && Number.isFinite(rawY)) {
          const sx = clamp(rawX, 52, Math.max(52, w - 52));
          const sy = clamp(rawY, 64, Math.max(64, h - 76));
          const [cx, cy] = opts.view.worldToScreen([SIZE_X / 2, CELL_H, SIZE_Z / 2]);
          const targetX = Number.isFinite(cx) ? cx : w / 2;
          const targetY = Number.isFinite(cy) ? cy : h / 2;
          const deg = (Math.atan2(targetY - sy, targetX - sx) * 180) / Math.PI;
          arrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;

          const nextWave = defense.nextWave ?? 1;
          const curWave = Math.max(1, defense.wave ?? nextWave);
          const countdown = Math.max(0, Math.ceil(defense.countdownSec ?? 0));
          const imminent = defense.raidActive || countdown <= ECONOMY.raidWarningPreviewSeconds;
          warningEl.classList.toggle('lc-imminent', imminent);
          if (defense.raidActive) {
            warningLabelEl.textContent = t('Wave {w} Landing', { w: curWave });
          } else if (imminent) {
            warningLabelEl.textContent = t('Wave {w} in {s}s!', { w: nextWave, s: countdown });
          } else {
            warningLabelEl.textContent = t('Next Wave {w} · {s}s', { w: nextWave, s: countdown });
          }
          warningEl.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
          setHidden(warningEl, false);
        } else {
          setHidden(warningEl, true);
        }
      } else {
        setHidden(warningEl, true);
      }

      const nowSec = activeSignals.time.seconds;
      for (let i = popups.length - 1; i >= 0; i--) {
        const p = popups[i]!;
        const age = nowSec - p.startSec;
        if (age < 0 || age >= POPUP_LIFETIME_SEC) {
          p.node.remove();
          popups.splice(i, 1);
          continue;
        }
        positionPopup(p, age);
      }
    },
    dispose(): void {
      unsubLoot?.();
      unsubLoot = null;
      clearPopups();
      setHidden(warningEl, true);
      setHidden(rootEl, true);
      rootEl.remove();
    },
  };

  api.update();
  return api;
}
