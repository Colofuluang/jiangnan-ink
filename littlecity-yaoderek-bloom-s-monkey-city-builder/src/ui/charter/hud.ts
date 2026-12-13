// Little Harbor Charter HUD (top resource/season/speed strip, recipe bubble, bottom confirm bar).
// Strictly uses el() + textContent (zero innerHTML concatenation) and static literal t('...') keys.

import type { BlueprintErrorCode, BlueprintSession, RecipeId } from '@/app/blueprint';
import { t } from '@/i18n';
import type {
  CharterBridge,
  CharterDefenseLevel,
  CharterDefenseStatus,
  CharterMetrics,
  CharterMonuments,
  CharterUpgradesStatus,
  EmpireCrossIslandSummary,
  StewardAdviceKind,
  StewardLogEntry,
  StewardStatus,
} from '@/life/economy/bridge';
import { REPEL_RAID_COST } from '@/life/economy/bridge';
import { seasonAt, type Season } from '@/life/season';
import { ECONOMY } from '@/style/economy';
import { PALETTE, RAMPS } from '@/style/palette';
import {
  getBlessingDef,
  type BlessingEffects,
} from '@/world/blessings';
import { MOTHER_ISLAND_NODE_ID } from '@/world/empire';
import type {
  CharterSpeed,
  CitizenTier,
  CitizenTierEvaluation,
  StewardConfig,
  UpgradeKind,
} from '@/world/ledger';
import type { ZoneBrush } from '@/world/zones';
import { el } from '../dom';
import { blessingDesc, blessingSchoolLabel, blessingTitle } from './blessings';
import type { CharterGoalId } from './guide';
import { formatCharterNotice } from './scroll';
import { seaNodeName } from './sea-chart';
import './hud.css';

export const SPEED_STEPS: readonly CharterSpeed[] = [0, 1, 2, 4];

/** Step speed down (-1) or up (+1) along [0, 1, 2, 4]. */
export function stepCharterSpeed(current: CharterSpeed, dir: -1 | 1): CharterSpeed {
  const idx = SPEED_STEPS.indexOf(current);
  const pos = idx >= 0 ? idx : 1;
  const next = Math.max(0, Math.min(SPEED_STEPS.length - 1, pos + dir));
  return SPEED_STEPS[next]!;
}

/** Toggle pause (0) <-> last running speed (1, 2, or 4). */
export function toggleCharterPause(
  current: CharterSpeed,
  lastRunning: CharterSpeed,
): { readonly speed: CharterSpeed; readonly lastRunning: CharterSpeed } {
  if (current === 0) {
    return { speed: lastRunning > 0 ? lastRunning : 1, lastRunning: lastRunning > 0 ? lastRunning : 1 };
  }
  return { speed: 0, lastRunning: current };
}

/**
 * Advance simulation in sub-steps so TIME.maxStep (0.1s) never throttles 2x/4x speeds.
 * Returns number of sub-steps executed (0 when paused).
 */
export function advanceCharterFrame(
  rawDt: number,
  speed: CharterSpeed,
  stepFn: (stepDt: number) => void,
): number {
  if (speed <= 0 || rawDt <= 0) return 0;
  for (let i = 0; i < speed; i++) {
    stepFn(rawDt);
  }
  return speed;
}

export function seasonLabel(s: Season): string {
  switch (s) {
    case 'spring':
      return t('Spring');
    case 'summer':
      return t('Summer');
    case 'autumn':
      return t('Autumn');
    case 'winter':
      return t('Winter');
  }
}

export function recipeLabel(id: RecipeId): string {
  switch (id) {
    case 'staple_bread_chain':
      return t('Staple Bread Chain (+6 Food)');
    case 'winter_fishery':
      return t('Winter Fishery (+3 Food)');
    case 'deep_harbour':
      return t('Deep Harbour (+2 Timber/crate)');
    case 'market_square':
      return t('Market Square (2× Retail +15 Tax)');
    case 'smithy_forge':
      return t('Smithy Forge (-15% Timber)');
    case 'coastal_fortress':
      return t('Coastal Fortress (Raid Defense)');
  }
}

export function errorLabel(code: BlueprintErrorCode): string {
  switch (code) {
    case 'empty_draft':
      return t('Draft has no changes.');
    case 'insufficient_materials':
      return t('Not enough timber.');
    case 'insufficient_florins':
      return t('Not enough florins.');
    case 'no_applicable_edits':
      return t('No valid edits in draft.');
  }
}

export function formatRate(net: number): string {
  return net > 0 ? t('+{n}/d', { n: net }) : t('{n}/d', { n: net });
}

export function formatProjectedRate(net: number): string {
  return net > 0 ? t('Est +{n}/d', { n: net }) : t('Est {n}/d', { n: net });
}

export function defenseBadgeLabel(level: CharterDefenseLevel): string {
  switch (level) {
    case 'none':
      return t('Def: None');
    case 'watch':
      return t('Def: Watch');
    case 'garrison':
      return t('Def: Garrison');
    case 'fortified':
      return t('Def: Fortified');
  }
}

export interface CharterKeyEvent {
  readonly code: string;
  readonly key: string;
  readonly repeat?: boolean;
  readonly isComposing?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly target?: EventTarget | null;
  preventDefault(): void;
  stopImmediatePropagation(): void;
}

export interface CharterKeyActions {
  isActive(): boolean;
  hasOpenModal(): boolean;
  isDirty(): boolean;
  togglePause(): void;
  stepSpeed(dir: -1 | 1): void;
  commitDraft(): void;
  clearDraft(): void;
  isSeaChartOpen?(): boolean;
  toggleSeaChart?(): void;
}

function isTypingTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false;
  const tag = (target as { tagName?: string }).tagName;
  const editable = (target as { isContentEditable?: boolean }).isContentEditable === true;
  return tag === 'INPUT' || tag === 'TEXTAREA' || editable;
}

/**
 * Keyboard handler for Charter mode shortcuts using physical e.code:
 * - Capture phase Esc: modal open -> yield; dirty draft -> clear & stopImmediatePropagation; else yield to startRecentre.
 * - Bubble phase: Space (pause), [ / ] (speed), Enter (commit dirty draft).
 */
export function handleCharterKey(
  e: CharterKeyEvent,
  phase: 'capture' | 'bubble',
  actions: CharterKeyActions,
): boolean {
  if (!actions.isActive()) return false;
  if (e.isComposing || e.repeat || isTypingTarget(e.target)) return false;

  if (phase === 'capture') {
    if (e.code !== 'Escape' && e.key !== 'Escape') return false;
    if (actions.hasOpenModal()) return false;
    if (!actions.isDirty()) return false;
    e.preventDefault();
    e.stopImmediatePropagation();
    actions.clearDraft();
    return true;
  }

  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.code === 'Space') {
    e.preventDefault();
    actions.togglePause();
    return true;
  }
  if (e.code === 'BracketLeft') {
    e.preventDefault();
    actions.stepSpeed(-1);
    return true;
  }
  if (e.code === 'BracketRight') {
    e.preventDefault();
    actions.stepSpeed(1);
    return true;
  }
  if (e.code === 'Enter' && actions.isDirty()) {
    e.preventDefault();
    actions.commitDraft();
    return true;
  }
  if (e.code === 'KeyM' && actions.toggleSeaChart) {
    if (actions.hasOpenModal() && !actions.isSeaChartOpen?.()) return false;
    e.preventDefault();
    actions.toggleSeaChart();
    return true;
  }
  return false;
}

export function citizenTierName(tier: CitizenTier): string {
  switch (tier) {
    case 1:
      return t('Drifters (1–12)');
    case 2:
      return t('Townsfolk (13–25)');
    case 3:
      return t('Burghers (26–42)');
    case 4:
      return t('Royal Nobles (43–60)');
  }
}

export function upgradeTitle(kind: UpgradeKind): string {
  switch (kind) {
    case 'district':
      return t('District Renewal');
    case 'workshop':
      return t('Workshop Craftsmanship');
    case 'artillery':
      return t('Heavy Artillery Towers');
  }
}

export function upgradeDesc(kind: UpgradeKind): string {
  switch (kind) {
    case 'district':
      return t('+10% tax/lv, +1 dawn morale/lv, and faster residential growth at Lv.2+.');
    case 'workshop':
      return t('+20% food & timber production from mills, piers, and harbour carts per level.');
    case 'artillery':
      return t('+25% raid defense speed & reduced arson damage per level.');
  }
}

export type CharterResourceKind =
  | 'population'
  | 'tier'
  | 'provisions'
  | 'materials'
  | 'florins'
  | 'prosperity'
  | 'defense';

export interface CharterHudOptions {
  readonly root: HTMLElement;
  readonly getBridge: () => CharterBridge | null;
  readonly blueprint: BlueprintSession;
  readonly hasOpenModal: () => boolean;
  readonly getSpeed: () => CharterSpeed;
  readonly setSpeed: (speed: CharterSpeed) => void;
  readonly onDraftMutated: () => void;
  readonly onDraftCommitted?: () => void;
  readonly onChopTrees?: () => void;
  readonly onLocateRaid?: (pos: readonly [number, number, number]) => void;
  readonly onGuideGoal?: (goalId: CharterGoalId) => void;
  readonly onStewardChanged?: () => void;
  readonly onUpgradesChanged?: () => void;
  readonly onZoneBrushChange?: (brush: ZoneBrush | null) => void;
  readonly onOpenPendingBlessing?: () => void;
  readonly isSeaChartOpen?: () => boolean;
  readonly onToggleSeaChart?: () => void;
  readonly onToast: (msg: string) => void;
  /** When true, bottom blueprint draft bar yields to the active Charter guide confirmation banner. */
  readonly isDraftSuppressed?: () => boolean;
  /** When true, host (interface.ts onEscape) invokes charter Escape handling after closeAll(). */
  readonly handleEscapeInHost?: boolean;
}

export type CharterAffairsTab = 'decrees' | 'steward' | 'upgrades' | 'blessings';

export interface CharterHud {
  readonly topEl: HTMLElement;
  readonly currencyEl: HTMLElement;
  readonly affairsBarEl: HTMLElement;
  readonly affairsCardEl: HTMLElement;
  readonly draftEl: HTMLElement;
  readonly zoneBarEl: HTMLElement;
  readonly resCardEl: HTMLElement;
  readonly decreesCardEl: HTMLElement;
  readonly stewardCardEl: HTMLElement;
  readonly upgradesCardEl: HTMLElement;
  readonly blessingsCardEl: HTMLElement;
  readonly raidAlertEl: HTMLElement;
  getAffairsTab(): CharterAffairsTab;
  openAffairs(tab?: CharterAffairsTab): void;
  getZoneBrush(): ZoneBrush | null;
  setZoneBrush(brush: ZoneBrush | null): void;
  clearZoneBrush(): boolean;
  hasOpenPopover(): boolean;
  closePopover(): boolean;
  update(): void;
  dispose(): void;
}

export function stewardAdviceGoal(kind: StewardAdviceKind): CharterGoalId | null {
  switch (kind) {
    case 'blocked_doors':
      return 'unblock';
    case 'ruins':
    case 'defense_weak':
      return 'raid_defense';
    case 'famine_risk':
      return 'bread_barn';
    case 'timber_low':
      return 'chop_trees';
    case 'morale_low':
      return 'morale';
    case 'grow_pop':
      return 'pop';
    case 'all_clear':
      return null;
  }
}

export function stewardAdviceText(kind: StewardAdviceKind): string {
  switch (kind) {
    case 'blocked_doors':
      return t('Morning report: Some houses have blocked doorways stopping workers.');
    case 'ruins':
      return t('Morning report: Unrepaired ruins are hurting town morale.');
    case 'famine_risk':
      return t('Morning report: Food reserves are thin against dawn rations.');
    case 'defense_weak':
      return t('Morning report: Our coast lacks a lighthouse, watchtower, or keep.');
    case 'timber_low':
      return t('Morning report: Timber reserves are low; harvest trees or build a harbour.');
    case 'morale_low':
      return t('Morning report: Town morale is slipping; add wells, gardens, or lamps.');
    case 'grow_pop':
      return t('Morning report: Room remains for more settlers to expand our workforce.');
    case 'all_clear':
      return t('Morning report: All stores and coastal watches stand in good order.');
  }
}

function stewardLogLine(entry: StewardLogEntry): string {
  switch (entry.action) {
    case 'feed':
      return t('Day {d}: Auto-imported emergency grain (+{n} food).', {
        d: entry.day,
        n: ECONOMY.importProvisionsAmount,
      });
    case 'repair':
      return t('Day {d}: Auto-imported +{n} timber to resume repairs.', {
        d: entry.day,
        n: ECONOMY.importMaterialsAmount,
      });
    case 'repel':
      return t('Day {d}: Auto-repelled coastal raiders ({n}F).', {
        d: entry.day,
        n: REPEL_RAID_COST,
      });
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: SVGElement[] = [],
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  for (const child of children) {
    node.append(child);
  }
  return node;
}

type CurrencyIconKind = 'florins' | 'materials' | 'provisions' | 'prosperity' | 'population';

function makeCurrencyIcon(kind: CurrencyIconKind): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'lc-charter-res-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: PALETTE.ink,
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  switch (kind) {
    case 'florins':
      svg.append(
        svgEl('circle', { cx: '14.2', cy: '9.8', r: '6.2', fill: '#f0c44d' }),
        svgEl('circle', { cx: '10.2', cy: '13.6', r: '6.6', fill: PALETTE.yellow }),
        svgEl('circle', { cx: '10.2', cy: '13.6', r: '4.1', 'stroke-width': '1.1' }),
        svgEl('path', { d: 'M10.2 11.4 L10.2 15.8 M8.5 13.6 L11.9 13.6', 'stroke-width': '1.3' }),
      );
      break;
    case 'materials':
      svg.append(
        svgEl('path', {
          d: 'M4.5 11.4 L15.5 6.4 Q18.2 7.2 18.6 9.8 L7.6 14.8 Z',
          fill: PALETTE.wood,
        }),
        svgEl('ellipse', { cx: '6.1', cy: '13.1', rx: '2.2', ry: '2.1', fill: RAMPS.wood[5]! }),
        svgEl('path', {
          d: 'M6.8 17.8 L17.8 12.8 Q20.4 13.6 20.8 16.2 L9.8 21.2 Z',
          fill: RAMPS.wood[1]!,
        }),
        svgEl('ellipse', { cx: '8.3', cy: '19.5', rx: '2.2', ry: '2.1', fill: RAMPS.wood[5]! }),
        svgEl('path', { d: 'M11.6 10.6 L15.2 9 M13.8 17 L17.4 15.4', 'stroke-width': '1.1' }),
      );
      break;
    case 'provisions':
      svg.append(
        svgEl('path', { d: 'M6.2 19.6 L17.6 5.2', 'stroke-width': '1.5' }),
        svgEl('ellipse', {
          cx: '10.4',
          cy: '14.2',
          rx: '2.1',
          ry: '3.2',
          transform: 'rotate(-24 10.4 14.2)',
          fill: PALETTE.yellow,
        }),
        svgEl('ellipse', {
          cx: '13.6',
          cy: '10.4',
          rx: '2',
          ry: '3',
          transform: 'rotate(-24 13.6 10.4)',
          fill: PALETTE.yellow,
        }),
        svgEl('ellipse', {
          cx: '14.5',
          cy: '14.6',
          rx: '3.1',
          ry: '2',
          transform: 'rotate(-24 14.5 14.6)',
          fill: PALETTE.sand,
        }),
        svgEl('ellipse', {
          cx: '17',
          cy: '7.4',
          rx: '1.8',
          ry: '2.6',
          transform: 'rotate(24 17 7.4)',
          fill: PALETTE.yellow,
        }),
      );
      break;
    case 'prosperity':
      svg.append(
        svgEl('path', {
          d: 'M12 19.6 C7.2 16.4 4.2 13.2 4.2 9.4 C4.2 6.8 6.3 5 8.8 5 C10.3 5 11.4 5.8 12 6.9 C12.6 5.8 13.7 5 15.2 5 C17.7 5 19.8 6.8 19.8 9.4 C19.8 13.2 16.8 16.4 12 19.6 Z',
          fill: PALETTE.pink,
        }),
        svgEl('path', { d: 'M7.4 8.6 Q8.2 7.4 9.6 7.5', 'stroke-width': '1.2', stroke: PALETTE.white }),
      );
      break;
    case 'population':
      svg.append(
        svgEl('circle', { cx: '15.2', cy: '8.6', r: '2.6', fill: PALETTE.white }),
        svgEl('path', {
          d: 'M11.6 18.6 C11.8 14.4 13.4 12.6 15.2 12.6 C17.2 12.6 18.8 14.4 19 18.6 Z',
          fill: RAMPS.wall[4]!,
        }),
        svgEl('circle', { cx: '9.2', cy: '9.4', r: '3', fill: PALETTE.white }),
        svgEl('path', {
          d: 'M4.6 19.6 C4.8 14.8 6.8 13.2 9.2 13.2 C11.6 13.2 13.6 14.8 13.8 19.6 Z',
          fill: RAMPS.wall[0]!,
        }),
      );
      break;
  }
  return svg;
}

export function createCharterHud(opts: CharterHudOptions): CharterHud {
  let lastRunning: CharterSpeed = 1;
  let openResource: CharterResourceKind | null = null;
  let affairsOpen = false;
  let activeAffairsTab: CharterAffairsTab = 'decrees';
  let activeZoneBrush: ZoneBrush | null = null;
  let subscribedBridge: CharterBridge | null = null;
  let unsubNotice: (() => void) | null = null;
  let renderedSignature: string | null = null;
  let stewardSignature: string | null = null;
  let upgradesSignature: string | null = null;
  let blessingsCardSignature: string | null = null;
  let activeAdviceGoal: CharterGoalId | null = null;

  const syncNoticeSubscription = (bridge: CharterBridge | null): void => {
    if (bridge === subscribedBridge) return;
    unsubNotice?.();
    unsubNotice = null;
    subscribedBridge = bridge;
    if (bridge) {
      unsubNotice = bridge.onNotice((n) => {
        if (
          n.kind === 'zone_growth' ||
          n.kind === 'upgrades_unpaid' ||
          n.kind === 'tier_up' ||
          n.kind === 'blessing_convert'
        ) {
          opts.onToast(formatCharterNotice(n));
        }
      });
    }
  };

  const toggleResource = (kind: CharterResourceKind): void => {
    affairsOpen = false;
    openResource = openResource === kind ? null : kind;
    api.update();
  };

  const toggleAffairs = (): void => {
    openResource = null;
    affairsOpen = !affairsOpen;
    api.update();
  };

  const openAffairsTab = (tab?: CharterAffairsTab): void => {
    openResource = null;
    affairsOpen = true;
    if (tab) activeAffairsTab = tab;
    api.update();
  };

  const calendarPill = el('span', { class: 'lc-charter-pill' });
  const islandPill = el('button', {
    class: 'lc-charter-pill lc-charter-pill-btn lc-charter-island-pill',
    attrs: {
      type: 'button',
      'data-charter-island': 'true',
      'data-charter-island-id': MOTHER_ISLAND_NODE_ID,
    },
    on: {
      click: () => {
        api.closePopover();
        opts.onToggleSeaChart?.();
        api.update();
      },
    },
  });
  const popValueEl = el('span', { class: 'lc-charter-cur-val' });
  const popPill = el(
    'button',
    {
      class: 'lc-charter-cur-btn lc-charter-cur-pop',
      attrs: { type: 'button', 'data-charter-res': 'population', 'aria-expanded': 'false' },
      on: { click: () => toggleResource('population') },
    },
    [
      makeCurrencyIcon('population'),
      el('span', { class: 'lc-charter-cur-name', text: t('Pop') }),
      popValueEl,
    ],
  );
  const tierPill = el('button', {
    class: 'lc-charter-cur-tier',
    attrs: {
      type: 'button',
      'data-charter-res': 'tier',
      'data-charter-tier': '1',
      'data-charter-tier-met': 'true',
      'aria-expanded': 'false',
    },
    on: { click: () => toggleResource('tier') },
  });
  const popTierRowEl = el('div', { class: 'lc-charter-cur-split' }, [popPill, tierPill]);

  const foodValueEl = el('span', { class: 'lc-charter-cur-val' });
  const foodRateEl = el('span', {
    class: 'lc-charter-rate',
    attrs: { 'data-charter-rate': 'provisions' },
  });
  const foodPill = el(
    'button',
    {
      class: 'lc-charter-cur-btn',
      attrs: { type: 'button', 'data-charter-res': 'provisions', 'aria-expanded': 'false' },
      on: { click: () => toggleResource('provisions') },
    },
    [
      makeCurrencyIcon('provisions'),
      el('span', { class: 'lc-charter-cur-name', text: t('Food') }),
      foodValueEl,
      foodRateEl,
    ],
  );
  const timberValueEl = el('span', { class: 'lc-charter-cur-val' });
  const timberRateEl = el('span', {
    class: 'lc-charter-rate',
    attrs: { 'data-charter-rate': 'materials' },
  });
  const timberPill = el(
    'button',
    {
      class: 'lc-charter-cur-btn',
      attrs: { type: 'button', 'data-charter-res': 'materials', 'aria-expanded': 'false' },
      on: { click: () => toggleResource('materials') },
    },
    [
      makeCurrencyIcon('materials'),
      el('span', { class: 'lc-charter-cur-name', text: t('Timber') }),
      timberValueEl,
      timberRateEl,
    ],
  );
  const florinValueEl = el('span', { class: 'lc-charter-cur-val' });
  const florinRateEl = el('span', {
    class: 'lc-charter-rate',
    attrs: { 'data-charter-rate': 'florins' },
  });
  const florinPill = el(
    'button',
    {
      class: 'lc-charter-cur-btn',
      attrs: { type: 'button', 'data-charter-res': 'florins', 'aria-expanded': 'false' },
      on: { click: () => toggleResource('florins') },
    },
    [
      makeCurrencyIcon('florins'),
      el('span', { class: 'lc-charter-cur-name', text: t('Florins') }),
      florinValueEl,
      florinRateEl,
    ],
  );
  const moraleValueEl = el('span', { class: 'lc-charter-cur-val' });
  const moralePill = el(
    'button',
    {
      class: 'lc-charter-cur-btn',
      attrs: { type: 'button', 'data-charter-res': 'prosperity', 'aria-expanded': 'false' },
      on: { click: () => toggleResource('prosperity') },
    },
    [
      makeCurrencyIcon('prosperity'),
      el('span', { class: 'lc-charter-cur-name', text: t('Morale') }),
      moraleValueEl,
    ],
  );
  const defensePill = el('button', {
    class: 'lc-charter-cur-btn lc-charter-cur-defense',
    attrs: {
      type: 'button',
      'data-charter-res': 'defense',
      'data-charter-defense-level': 'none',
      'aria-expanded': 'false',
    },
    on: { click: () => toggleResource('defense') },
  });
  const currencyEl = el(
    'div',
    {
      class: 'lc-card lc-charter-currency',
      attrs: {
        'data-ui': 'charter-currency',
        role: 'region',
        'aria-label': t('Charter Resources'),
        hidden: '',
      },
    },
    [florinPill, timberPill, foodPill, moralePill, popTierRowEl, defensePill],
  );
  const affairsBadgeEl = el('span', {
    class: 'lc-charter-affairs-badge',
    attrs: { 'data-charter-affairs-badge': 'true', hidden: '' },
  });
  const affairsBtn = el(
    'button',
    {
      class: 'lc-charter-btn lc-charter-affairs-entry',
      title: t("Open Lord's Affairs (Trade, Steward, Upgrades, Relics & Sea Chart)"),
      attrs: {
        type: 'button',
        'data-charter-affairs': 'true',
        'aria-expanded': 'false',
      },
      on: { click: toggleAffairs },
    },
    [el('span', { class: 'lc-charter-affairs-label', text: t("Lord's Affairs") }), affairsBadgeEl],
  );
  const affairsBarEl = el(
    'div',
    {
      class: 'lc-card lc-charter-affairs-bar',
      attrs: { 'data-ui': 'charter-affairs-bar', hidden: '' },
    },
    [affairsBtn],
  );
  const leftDockEl = el(
    'div',
    {
      class: 'lc-charter-left-dock',
      attrs: { 'data-ui': 'charter-left-dock', hidden: '' },
    },
    [currencyEl, affairsBarEl],
  );
  const wavePill = el('span', {
    class: 'lc-charter-pill',
    attrs: { 'data-charter-wave': 'true' },
  });
  const ringBellBtn = el('button', {
    class: 'lc-charter-btn lc-charter-bell-btn',
    text: t('Ring Bell (+50%)'),
    title: t('Summon next pirate wave immediately for +50% kill & clear bounty!'),
    attrs: { type: 'button', 'data-charter-ring-bell': 'true' },
    on: {
      click: () => {
        const b = opts.getBridge();
        if (!b?.ringRaidBell) return;
        const nextWave = b.getDefenseStatus().nextWave ?? 1;
        if (b.ringRaidBell()) {
          opts.onToast(t('War bell rung! Wave {w} incoming (+50% bounty)!', { w: nextWave }));
          api.update();
        } else {
          opts.onToast(t('Build 3+ buildings along a reachable coast to summon raiders.'));
        }
      },
    },
  });
  const resButtons: ReadonlyArray<readonly [CharterResourceKind, HTMLButtonElement]> = [
    ['population', popPill],
    ['tier', tierPill],
    ['provisions', foodPill],
    ['materials', timberPill],
    ['florins', florinPill],
    ['prosperity', moralePill],
    ['defense', defensePill],
  ];

  const applySpeed = (next: CharterSpeed): void => {
    if (next > 0) lastRunning = next;
    opts.setSpeed(next);
    const bridge = opts.getBridge();
    if (bridge) {
      const cur = bridge.getState();
      if (cur.speed !== next) bridge.loadLedger({ ...cur, speed: next });
    }
    api.update();
  };

  const pauseBtn = el('button', {
    class: 'lc-charter-btn',
    text: '⏸',
    title: t('Pause (Space)'),
    attrs: { type: 'button', 'aria-label': t('Pause (Space)'), 'data-charter-speed': '0' },
    on: { click: () => applySpeed(0) },
  });
  const s1Btn = el('button', {
    class: 'lc-charter-btn',
    text: '1×',
    title: t('Speed {n}×', { n: 1 }),
    attrs: { type: 'button', 'aria-label': t('Speed {n}×', { n: 1 }), 'data-charter-speed': '1' },
    on: { click: () => applySpeed(1) },
  });
  const s2Btn = el('button', {
    class: 'lc-charter-btn',
    text: '2×',
    title: t('Speed {n}×', { n: 2 }),
    attrs: { type: 'button', 'aria-label': t('Speed {n}×', { n: 2 }), 'data-charter-speed': '2' },
    on: { click: () => applySpeed(2) },
  });
  const s4Btn = el('button', {
    class: 'lc-charter-btn',
    text: '4×',
    title: t('Speed {n}×', { n: 4 }),
    attrs: { type: 'button', 'aria-label': t('Speed {n}×', { n: 4 }), 'data-charter-speed': '4' },
    on: { click: () => applySpeed(4) },
  });
  const speedButtons: ReadonlyArray<readonly [CharterSpeed, HTMLButtonElement]> = [
    [0, pauseBtn],
    [1, s1Btn],
    [2, s2Btn],
    [4, s4Btn],
  ];

  const runHarborImport = (): void => {
    const bridge = opts.getBridge();
    if (!bridge) return;
    if (bridge.importMaterials()) {
      opts.onToast(t('Harbor import delivered +{n} timber.', { n: ECONOMY.importMaterialsAmount }));
      api.update();
    } else {
      opts.onToast(t('Need {cost} florins or warehouse space.', { cost: ECONOMY.importMaterialsCostFlorins }));
    }
  };

  const runFoodImport = (): void => {
    const bridge = opts.getBridge();
    if (!bridge) return;
    if (bridge.importProvisions()) {
      opts.onToast(t('Grain ship delivered +{n} food.', { n: ECONOMY.importProvisionsAmount }));
      api.update();
    } else {
      opts.onToast(t('Need {cost} florins or granary space.', { cost: ECONOMY.importProvisionsCostFlorins }));
    }
  };

  const runFestivalDecree = (): void => {
    const bridge = opts.getBridge();
    if (!bridge) return;
    if (bridge.enactFestivalDecree()) {
      opts.onToast(t('Market festival lifted morale by +{n}!', { n: ECONOMY.festivalDecreeProsperity }));
      api.update();
    } else {
      opts.onToast(t('Festival decree unavailable today or insufficient florins.'));
    }
  };

  const runBuildersDecree = (): void => {
    const bridge = opts.getBridge();
    if (!bridge) return;
    if (bridge.enactRoyalBuilders()) {
      opts.onToast(t('Royal builders repaired all ruins and cut build costs by 25% today!'));
      opts.onDraftMutated();
      api.update();
    } else {
      opts.onToast(t('Royal builders decree unavailable today or insufficient florins.'));
    }
  };

  const seaChartBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Sea Chart'),
    title: t('World Sea Chart (M)'),
    attrs: { type: 'button', 'data-charter-sea-chart': 'true', 'aria-expanded': 'false' },
    on: {
      click: () => {
        api.closePopover();
        opts.onToggleSeaChart?.();
        api.update();
      },
    },
  });

  const affairsCloseBtn = el('button', {
    class: 'lc-charter-guide-close',
    text: '×',
    attrs: { type: 'button', 'aria-label': t('Close'), 'data-charter-affairs-close': 'true' },
    on: {
      click: () => {
        affairsOpen = false;
        api.update();
      },
    },
  });

  const makeTabBadge = () =>
    el('span', {
      class: 'lc-charter-tab-badge',
      attrs: { hidden: '' },
    });
  const decreesTabBadge = makeTabBadge();
  const stewardTabBadge = makeTabBadge();
  const upgradesTabBadge = makeTabBadge();
  const blessingsTabBadge = makeTabBadge();

  const decreesTabBtn = el(
    'button',
    {
      class: 'lc-charter-btn lc-charter-affairs-tab',
      title: t('Harbor trade and royal decrees'),
      attrs: {
        type: 'button',
        role: 'tab',
        'data-charter-affairs-tab': 'decrees',
        'data-charter-decrees': 'true',
        'aria-selected': 'true',
      },
      on: { click: () => openAffairsTab('decrees') },
    },
    [el('span', { text: t('Trade & Decrees') }), decreesTabBadge],
  );

  const stewardTabBtn = el(
    'button',
    {
      class: 'lc-charter-btn lc-charter-affairs-tab',
      title: t('Town Steward automation and morning report'),
      attrs: {
        type: 'button',
        role: 'tab',
        'data-charter-affairs-tab': 'steward',
        'data-charter-steward': 'true',
        'aria-selected': 'false',
      },
      on: { click: () => openAffairsTab('steward') },
    },
    [el('span', { text: t('Steward') }), stewardTabBadge],
  );

  const upgradesTabBtn = el(
    'button',
    {
      class: 'lc-charter-btn lc-charter-affairs-tab',
      title: t('Old-town upgrades and modular monument multipliers'),
      attrs: {
        type: 'button',
        role: 'tab',
        'data-charter-affairs-tab': 'upgrades',
        'data-charter-upgrades': 'true',
        'aria-selected': 'false',
      },
      on: { click: () => openAffairsTab('upgrades') },
    },
    [el('span', { text: t('Upgrades') }), upgradesTabBadge],
  );

  const blessingsTabBtn = el(
    'button',
    {
      class: 'lc-charter-btn lc-charter-affairs-tab',
      title: t("Owned relics and Lord's Blessings"),
      attrs: {
        type: 'button',
        role: 'tab',
        'data-charter-affairs-tab': 'blessings',
        'data-charter-blessings': 'true',
        'aria-selected': 'false',
      },
      on: { click: () => openAffairsTab('blessings') },
    },
    [el('span', { text: t('Relics') }), blessingsTabBadge],
  );

  const affairsTabs: ReadonlyArray<readonly [CharterAffairsTab, HTMLButtonElement]> = [
    ['decrees', decreesTabBtn],
    ['steward', stewardTabBtn],
    ['upgrades', upgradesTabBtn],
    ['blessings', blessingsTabBtn],
  ];

  const timberDecreeBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Timber Ship (+{n} Timber · {cost}F)', {
      n: ECONOMY.importMaterialsAmount,
      cost: ECONOMY.importMaterialsCostFlorins,
    }),
    attrs: { type: 'button', 'data-charter-decree': 'timber' },
    on: { click: runHarborImport },
  });
  const foodDecreeBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Grain Ship (+{n} Food · {cost}F)', {
      n: ECONOMY.importProvisionsAmount,
      cost: ECONOMY.importProvisionsCostFlorins,
    }),
    attrs: { type: 'button', 'data-charter-decree': 'food' },
    on: { click: runFoodImport },
  });
  const festivalDecreeBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Market Festival (+{n} Morale · {cost}F)', {
      n: ECONOMY.festivalDecreeProsperity,
      cost: ECONOMY.festivalDecreeCostFlorins,
    }),
    attrs: { type: 'button', 'data-charter-decree': 'festival' },
    on: { click: runFestivalDecree },
  });
  const buildersDecreeBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Royal Builders (Repair & -25% Cost · {cost}F)', {
      cost: ECONOMY.royalBuildersCostFlorins,
    }),
    attrs: { type: 'button', 'data-charter-decree': 'builders' },
    on: { click: runBuildersDecree },
  });

  const decreesCardEl = el(
    'div',
    {
      class: 'lc-charter-affairs-panel',
      attrs: { 'data-ui': 'charter-decrees-card', role: 'tabpanel', hidden: '' },
    },
    [
      el('div', { class: 'lc-charter-panel-sub', text: t('Harbor Trade & Royal Decrees') }),
      el('div', { class: 'lc-charter-decree-list' }, [
        el('div', { class: 'lc-charter-decree-row' }, [
          timberDecreeBtn,
          el('span', {
            class: 'lc-charter-decree-desc',
            text: t('Import bulk timber crates directly to the harbor.'),
          }),
        ]),
        el('div', { class: 'lc-charter-decree-row' }, [
          foodDecreeBtn,
          el('span', {
            class: 'lc-charter-decree-desc',
            text: t('Emergency grain shipment to stave off winter famine.'),
          }),
        ]),
        el('div', { class: 'lc-charter-decree-row' }, [
          festivalDecreeBtn,
          el('span', {
            class: 'lc-charter-decree-desc',
            text: t('Lift morale, restore town cap (+{cap}), and draw settlers (once/day).', {
              cap: ECONOMY.festivalDecreeCapRecovery,
            }),
          }),
        ]),
        el('div', { class: 'lc-charter-decree-row' }, [
          buildersDecreeBtn,
          el('span', {
            class: 'lc-charter-decree-desc',
            text: t('Instantly repair all ruins free of timber and cut build costs by 25% today (once/day).'),
          }),
        ]),
      ]),
    ],
  );

  const stewardAdviceTextEl = el('p', {
    class: 'lc-charter-steward-advice-text',
    attrs: { 'data-charter-steward-advice': 'true' },
  });
  const stewardGuideBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Locate & Build'),
    attrs: { type: 'button', 'data-charter-steward-guide': 'true' },
    on: {
      click: () => {
        if (!activeAdviceGoal) return;
        const goal = activeAdviceGoal;
        affairsOpen = false;
        api.update();
        opts.onGuideGoal?.(goal);
      },
    },
  });
  const stewardLockEl = el('div', {
    class: 'lc-charter-steward-lock',
    text: t('Unlocks at Charter Act 2 or {n} citizens.', { n: ECONOMY.stewardUnlockPop }),
    attrs: { 'data-charter-steward-lock': 'true' },
  });

  const toggleStewardRule = (key: keyof StewardConfig): void => {
    const bridge = opts.getBridge();
    if (!bridge) return;
    const st = bridge.getStewardStatus();
    if (!st.unlocked) return;
    if (bridge.setStewardConfig({ [key]: !st.config[key] })) {
      opts.onStewardChanged?.();
      api.update();
    }
  };

  const autoFeedBtn = el('button', {
    class: 'lc-charter-btn',
    attrs: {
      type: 'button',
      'data-charter-steward-toggle': 'autoFeed',
      'aria-pressed': 'false',
    },
    on: { click: () => toggleStewardRule('autoFeed') },
  });
  const autoRepairBtn = el('button', {
    class: 'lc-charter-btn',
    attrs: {
      type: 'button',
      'data-charter-steward-toggle': 'autoRepair',
      'aria-pressed': 'false',
    },
    on: { click: () => toggleStewardRule('autoRepair') },
  });
  const autoRepelBtn = el('button', {
    class: 'lc-charter-btn',
    attrs: {
      type: 'button',
      'data-charter-steward-toggle': 'autoRepel',
      'aria-pressed': 'false',
    },
    on: { click: () => toggleStewardRule('autoRepel') },
  });

  const stewardLogListEl = el('ul', {
    class: 'lc-charter-steward-log-list',
    attrs: { 'data-charter-steward-log': 'true' },
  });

  const stewardCardEl = el(
    'div',
    {
      class: 'lc-charter-affairs-panel',
      attrs: { 'data-ui': 'charter-steward-card', role: 'tabpanel', hidden: '' },
    },
    [
      el('div', { class: 'lc-charter-panel-sub', text: t('Town Steward') }),
      el('div', { class: 'lc-charter-steward-advice' }, [stewardAdviceTextEl, stewardGuideBtn]),
      stewardLockEl,
      el('div', { class: 'lc-charter-decree-list' }, [
        el('div', { class: 'lc-charter-decree-row' }, [
          autoFeedBtn,
          el('span', {
            class: 'lc-charter-decree-desc',
            text: t('Auto-order grain at dawn if food drops below 1.5× daily ration ({cost}F).', {
              cost: ECONOMY.importProvisionsCostFlorins,
            }),
          }),
        ]),
        el('div', { class: 'lc-charter-decree-row' }, [
          autoRepairBtn,
          el('span', {
            class: 'lc-charter-decree-desc',
            text: t('Auto-import timber at dawn if ruins stall from low timber ({cost}F).', {
              cost: ECONOMY.importMaterialsCostFlorins,
            }),
          }),
        ]),
        el('div', { class: 'lc-charter-decree-row' }, [
          autoRepelBtn,
          el('span', {
            class: 'lc-charter-decree-desc',
            text: t('Auto-mobilize militia ({cost}F) during raids if treasury ≥ {min}F.', {
              cost: REPEL_RAID_COST,
              min: ECONOMY.stewardRaidMinFlorins,
            }),
          }),
        ]),
      ]),
      el('div', { class: 'lc-charter-steward-log' }, [
        el('div', { class: 'lc-charter-steward-log-title', text: t('Recent Steward Log') }),
        stewardLogListEl,
      ]),
    ],
  );

  const renderStewardCard = (st: StewardStatus): void => {
    const logSig = st.log.map((e) => `${e.day}:${e.action}`).join(',');
    const sig = `${st.unlocked}:${st.config.autoFeed}:${st.config.autoRepair}:${st.config.autoRepel}:${st.advice}:${logSig}`;
    if (stewardSignature === sig) return;
    stewardSignature = sig;

    activeAdviceGoal = stewardAdviceGoal(st.advice);
    stewardAdviceTextEl.textContent = stewardAdviceText(st.advice);
    if (activeAdviceGoal) stewardGuideBtn.removeAttribute('hidden');
    else stewardGuideBtn.setAttribute('hidden', '');

    if (st.unlocked) stewardLockEl.setAttribute('hidden', '');
    else stewardLockEl.removeAttribute('hidden');

    autoFeedBtn.disabled = !st.unlocked;
    autoRepairBtn.disabled = !st.unlocked;
    autoRepelBtn.disabled = !st.unlocked;

    autoFeedBtn.setAttribute('aria-pressed', String(st.config.autoFeed));
    autoFeedBtn.textContent = st.config.autoFeed
      ? t('Auto-Feed Famine Guard: ON')
      : t('Auto-Feed Famine Guard: OFF');

    autoRepairBtn.setAttribute('aria-pressed', String(st.config.autoRepair));
    autoRepairBtn.textContent = st.config.autoRepair
      ? t('Auto-Import Repairs: ON')
      : t('Auto-Import Repairs: OFF');

    autoRepelBtn.setAttribute('aria-pressed', String(st.config.autoRepel));
    autoRepelBtn.textContent = st.config.autoRepel
      ? t('Auto-Repel Raiders: ON')
      : t('Auto-Repel Raiders: OFF');

    if (st.log.length === 0) {
      stewardLogListEl.replaceChildren(
        el('li', { class: 'lc-charter-steward-empty', text: t('No automated actions yet.') }),
      );
    } else {
      stewardLogListEl.replaceChildren(
        ...st.log.slice(0, 4).map((entry) => el('li', { text: stewardLogLine(entry) })),
      );
    }
  };

  const upgradesUpkeepEl = el('div', {
    class: 'lc-charter-upgrades-upkeep',
    attrs: { 'data-charter-upgrades-upkeep': 'true' },
  });

  const runUpgrade = (kind: UpgradeKind): void => {
    const bridge = opts.getBridge();
    if (!bridge) return;
    if (bridge.performUpgrade(kind)) {
      const nextLv = bridge.getState().upgrades[kind];
      opts.onToast(t('{name} upgraded to Lv.{lv}!', { name: upgradeTitle(kind), lv: nextLv }));
      opts.onUpgradesChanged?.();
      api.update();
    } else {
      opts.onToast(t('Cannot upgrade: insufficient timber or florins.'));
    }
  };

  const upgradeKinds: readonly UpgradeKind[] = ['district', 'workshop', 'artillery'];
  const makeUpgradeRow = (kind: UpgradeKind) => {
    const lvEl = el('span', {
      class: 'lc-charter-upgrade-lv',
      attrs: { 'data-charter-upgrade-level': kind },
    });
    const upkeepEl = el('span', { class: 'lc-charter-upgrade-cost' });
    const btn = el('button', {
      class: 'lc-charter-btn lc-primary',
      attrs: { type: 'button', 'data-charter-upgrade': kind },
      on: { click: () => runUpgrade(kind) },
    });
    const row = el('div', { class: 'lc-charter-decree-row' }, [
      el('div', { class: 'lc-charter-upgrade-head' }, [
        el('strong', { class: 'lc-charter-upgrade-name', text: upgradeTitle(kind) }),
        lvEl,
      ]),
      el('span', { class: 'lc-charter-decree-desc', text: upgradeDesc(kind) }),
      el('div', { class: 'lc-charter-upgrade-foot' }, [upkeepEl, btn]),
    ]);
    return { row, lvEl, upkeepEl, btn };
  };
  const upgradeRowControls: Record<UpgradeKind, ReturnType<typeof makeUpgradeRow>> = {
    district: makeUpgradeRow('district'),
    workshop: makeUpgradeRow('workshop'),
    artillery: makeUpgradeRow('artillery'),
  };

  const monumentCastleEl = el('div', {
    class: 'lc-charter-monument-row',
    attrs: { 'data-charter-monument': 'castle' },
  });
  const monumentCathedralEl = el('div', {
    class: 'lc-charter-monument-row',
    attrs: { 'data-charter-monument': 'cathedral' },
  });
  const monumentMarketEl = el('div', {
    class: 'lc-charter-monument-row',
    attrs: { 'data-charter-monument': 'market' },
  });

  const upgradesCardEl = el(
    'div',
    {
      class: 'lc-charter-affairs-panel',
      attrs: { 'data-ui': 'charter-upgrades-card', role: 'tabpanel', hidden: '' },
    },
    [
      el('div', { class: 'lc-charter-panel-sub', text: t('Old-Town Upgrades & Monuments') }),
      upgradesUpkeepEl,
      el('div', { class: 'lc-charter-decree-list' }, [
        upgradeRowControls.district.row,
        upgradeRowControls.workshop.row,
        upgradeRowControls.artillery.row,
      ]),
      el(
        'div',
        {
          class: 'lc-charter-monuments-box',
          attrs: { 'data-charter-monuments': 'true' },
        },
        [
          el('div', {
            class: 'lc-charter-steward-log-title',
            text: t('Modular Monument Multipliers'),
          }),
          monumentCastleEl,
          monumentCathedralEl,
          monumentMarketEl,
        ],
      ),
    ],
  );

  const renderUpgradesCard = (
    up: CharterUpgradesStatus,
    mon: CharterMonuments,
    materials: number,
    florins: number,
  ): void => {
    const slotSig = upgradeKinds
      .map((k) => `${k}:${up.slots[k].level}:${up.slots[k].canAfford}`)
      .join('|');
    const monSig = `${mon.castle.blocks}:${mon.castle.height}:${mon.castle.multiplier}|${mon.cathedral.blocks}:${mon.cathedral.height}:${mon.cathedral.multiplier}|${mon.market.blocks}:${mon.market.height}:${mon.market.multiplier}`;
    const sig = `${up.paidToday}:${up.totalDailyUpkeep}:${materials}:${florins}:${slotSig}:${monSig}`;
    if (upgradesSignature === sig) return;
    upgradesSignature = sig;

    upgradesUpkeepEl.textContent = up.paidToday
      ? t('Daily Upkeep: {n}F/d · Status: Active', { n: up.totalDailyUpkeep })
      : t('Daily Upkeep: {n}F/d · Status: Unpaid (bonuses paused)', { n: up.totalDailyUpkeep });
    upgradesUpkeepEl.classList.toggle('lc-warn', !up.paidToday);

    for (const kind of upgradeKinds) {
      const slot = up.slots[kind];
      const ctrl = upgradeRowControls[kind];
      ctrl.lvEl.textContent = t('Lv.{lv}/{max}', { lv: slot.level, max: slot.maxLevel });
      if (slot.nextCost) {
        ctrl.upkeepEl.textContent = t('Upkeep: {cur}F/d → {next}F/d', {
          cur: slot.currentUpkeep,
          next: slot.nextUpkeep,
        });
        ctrl.btn.textContent = t('Upgrade ({mat}T · {fl}F)', {
          mat: slot.nextCost.materials,
          fl: slot.nextCost.florins,
        });
        ctrl.btn.disabled = !slot.canAfford;
      } else {
        ctrl.upkeepEl.textContent = t('Upkeep: {cur}F/d (Max)', { cur: slot.currentUpkeep });
        ctrl.btn.textContent = t('Max Level');
        ctrl.btn.disabled = true;
      }
    }

    monumentCastleEl.textContent = mon.castle.active
      ? t('Castle Fortress: {mult}× Defense ({b} blocks · H{h})', {
          mult: mon.castle.multiplier,
          b: mon.castle.blocks,
          h: mon.castle.height,
        })
      : t('Castle Fortress: Inactive (build Keep + Turrets/Walls)');
    monumentCathedralEl.textContent = mon.cathedral.active
      ? t('Grand Cathedral: {mult}× Morale ({b} blocks · H{h})', {
          mult: mon.cathedral.multiplier,
          b: mon.cathedral.blocks,
          h: mon.cathedral.height,
        })
      : t('Grand Cathedral: Inactive (build Chapel + Steeple)');
    monumentMarketEl.textContent = mon.market.active
      ? t('Grand Market: {mult}× Tax ({b} blocks · H{h})', {
          mult: mon.market.multiplier,
          b: mon.market.blocks,
          h: mon.market.height,
        })
      : t('Grand Market: Inactive (build 3×3 Plaza + 2 Stalls)');
  };

  const resTitleEl = el('h3', { class: 'lc-charter-res-title' });
  const resCloseBtn = el('button', {
    class: 'lc-charter-guide-close',
    text: '×',
    attrs: { type: 'button', 'aria-label': t('Close'), 'data-charter-res-close': 'true' },
    on: {
      click: () => {
        openResource = null;
        api.update();
      },
    },
  });
  const resListEl = el('ul', { class: 'lc-charter-res-list' });
  const chopBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Chop Trees (Erase)'),
    attrs: { type: 'button', 'data-charter-chop': 'true' },
    on: {
      click: () => {
        openResource = null;
        api.update();
        opts.onChopTrees?.();
      },
    },
  });
  const cardImportBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Timber Ship (+{n} Timber · {cost}F)', {
      n: ECONOMY.importMaterialsAmount,
      cost: ECONOMY.importMaterialsCostFlorins,
    }),
    attrs: { type: 'button', 'data-charter-card-import': 'true' },
    on: { click: runHarborImport },
  });
  const cardFoodImportBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Grain Ship (+{n} Food · {cost}F)', {
      n: ECONOMY.importProvisionsAmount,
      cost: ECONOMY.importProvisionsCostFlorins,
    }),
    attrs: { type: 'button', 'data-charter-card-food-import': 'true' },
    on: { click: runFoodImport },
  });
  const cardDecreesBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Trade & Decrees'),
    attrs: { type: 'button', 'data-charter-card-decrees': 'true' },
    on: { click: () => openAffairsTab('decrees') },
  });
  const cardFestivalBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Market Festival (+{n} Morale · {cost}F)', {
      n: ECONOMY.festivalDecreeProsperity,
      cost: ECONOMY.festivalDecreeCostFlorins,
    }),
    attrs: { type: 'button', 'data-charter-card-festival': 'true' },
    on: { click: runFestivalDecree },
  });
  const resActionsEl = el('div', { class: 'lc-charter-res-actions' }, [
    chopBtn,
    cardImportBtn,
    cardFoodImportBtn,
    cardDecreesBtn,
    cardFestivalBtn,
  ]);
  const resCardEl = el(
    'div',
    {
      class: 'lc-card lc-charter-res-card',
      attrs: { 'data-ui': 'charter-resource-card', role: 'dialog', hidden: '' },
    },
    [el('div', { class: 'lc-charter-res-head' }, [resTitleEl, resCloseBtn]), resListEl, resActionsEl],
  );

  const renderResourceCard = (
    kind: CharterResourceKind,
    st: { readonly provisions: number; readonly materials: number; readonly florins: number; readonly prosperity: number },
    caps: { readonly provisions: number; readonly materials: number },
    metrics: CharterMetrics,
    defense: CharterDefenseStatus,
    tier: CitizenTierEvaluation,
    monuments: CharterMonuments,
    empire: EmpireCrossIslandSummary | null,
  ): void => {
    let sig = '';
    let title = '';
    let lines: string[] = [];
    const empireSig = empire
      ? `${empire.activeIslandId}:${empire.islandCount}:${empire.empireTotalNet.foodNet}:${empire.empireTotalNet.timberNet}:${empire.empireTotalNet.florinsNet}:${empire.power.fleetPower}:${empire.power.diplomacy}:${empire.power.raidSuppression}:${empire.power.allyEscortReduction}`
      : 'none';
    switch (kind) {
      case 'population':
        sig = `pop:${metrics.population}:${metrics.popCap}:${metrics.shutInCount}:${metrics.ruinCount}:${metrics.projected.laborNeeded}:${metrics.projected.laborAvailable}:${tier.tier}`;
        if (renderedSignature === sig) return;
        title = t('Population Guide');
        lines = [
          t('Population: {cur}/{cap} · {tier}.', {
            cur: metrics.population,
            cap: metrics.popCap,
            tier: citizenTierName(tier.tier),
          }),
          ...(metrics.projected.laborNeeded > 0
            ? [
                t('Workforce staffing: {have}/{need} active citizens ({pct}% output).', {
                  have: Math.min(metrics.projected.laborAvailable, metrics.projected.laborNeeded),
                  need: metrics.projected.laborNeeded,
                  pct: Math.round(metrics.projected.laborRatio * 100),
                }),
              ]
            : []),
          ...(metrics.shutInCount > 0
            ? [
                t('Blocked doorways: {n} house(s) cannot send workers out.', {
                  n: metrics.shutInCount,
                }),
              ]
            : []),
          ...(metrics.ruinCount > 0
            ? [t('Unrepaired ruins: {n} site(s) hurting morale daily.', { n: metrics.ruinCount })]
            : []),
          t('Build houses with open front doors to attract settlers up to the town cap.'),
          t('Keep morale at 40+ to prevent emigration; 0 population revokes the Charter.'),
        ];
        break;
      case 'tier':
        sig = `tier:${tier.tier}:${tier.foodMultiplier}:${tier.moraleCap}:${tier.taxMultiplier}:${tier.needs.well}:${tier.needs.breadAndStall}:${tier.needs.greeneryAndSecurity}:${tier.needs.monument}:${monuments.castle.multiplier}:${monuments.cathedral.multiplier}:${monuments.market.multiplier}`;
        if (renderedSignature === sig) return;
        title = t('Citizen Tier & Monument Guide');
        lines = [
          t('Current Tier: {name} · Ration {food}× · Morale Cap {cap}.', {
            name: citizenTierName(tier.tier),
            food: tier.foodMultiplier,
            cap: tier.moraleCap,
          }),
          t('Tax Multiplier: {tax}×.', { tax: tier.taxMultiplier }),
          t('{mark} Tier 1 (1–12): Freshwater Well (1.0× food)', {
            mark: tier.needs.well ? '✓' : '○',
          }),
          t('{mark} Tier 2 (13–25): Bakery Chain & Market Stall (1.2× food; else cap 65 & ½ tax)', {
            mark: tier.needs.breadAndStall ? '✓' : '○',
          }),
          t('{mark} Tier 3 (26–42): Gardens/Well, Paved Road & Watch/Smithy (1.35× food; else cap 70 & pause growth)', {
            mark: tier.needs.greeneryAndSecurity ? '✓' : '○',
          }),
          t('{mark} Tier 4 (43–60): Cathedral Steeple or Keep Monument (1.5× food; fulfilled = 2× tax)', {
            mark: tier.needs.monument ? '✓' : '○',
          }),
          t('Monuments: Castle {c}× · Cathedral {k}× · Market {m}×.', {
            c: monuments.castle.multiplier,
            k: monuments.cathedral.multiplier,
            m: monuments.market.multiplier,
          }),
        ];
        break;
      case 'provisions':
        sig = `food:${st.provisions}:${caps.provisions}:${metrics.projected.foodIn}:${metrics.projected.foodOut}:${metrics.projected.foodNet}:${metrics.projected.laborNeeded}:${metrics.projected.laborAvailable}:${metrics.provisionsInToday}:${metrics.isWinter}:${empireSig}`;
        if (renderedSignature === sig) return;
        title = t('Food Guide');
        lines = [
          t('Food Stock: {cur}/{cap}.', { cur: st.provisions, cap: caps.provisions }),
          t('Projected daily: +{in} food · -{out} dawn ration (Est {net}).', {
            in: metrics.projected.foodIn,
            out: metrics.projected.foodOut,
            net: formatRate(metrics.projected.foodNet),
          }),
          ...(empire && (empire.islandCount > 1 || empire.power.dailyAllianceTrade.provisions > 0)
            ? [
                t('Empire Total Food Net: {net} ({n} island(s) + {trade} allied trade).', {
                  net: formatRate(empire.empireTotalNet.foodNet),
                  n: empire.islandCount,
                  trade: empire.power.dailyAllianceTrade.provisions,
                }),
              ]
            : []),
          ...(metrics.projected.laborNeeded > 0
            ? [
                t('Workforce staffing: {have}/{need} active citizens ({pct}% output).', {
                  have: Math.min(metrics.projected.laborAvailable, metrics.projected.laborNeeded),
                  need: metrics.projected.laborNeeded,
                  pct: Math.round(metrics.projected.laborRatio * 100),
                }),
              ]
            : []),
          t('Today delivered so far: +{in} food.', { in: metrics.provisionsInToday }),
          ...(metrics.isWinter
            ? [t('Winter cold active: dawn rations cost 1.5× food.')]
            : []),
          t('Windmills + bakeries (+6), fishing piers + stalls (+3), and berries (+3) stock food.'),
          t('Citizens eat at dawn (1.5× ration in winter). Barns and warehouses expand capacity.'),
          t('Excess food shipped out by trade vessels exports for +{n} florins.', {
            n: ECONOMY.surplusExportFlorins,
          }),
        ];
        break;
      case 'materials':
        sig = `mat:${st.materials}:${caps.materials}:${metrics.projected.timberIn}:${metrics.materialsInToday}:${metrics.materialsOutToday}:${metrics.daysToSeasonSupply}:${empireSig}`;
        if (renderedSignature === sig) return;
        title = t('Timber Guide');
        lines = [
          t('Timber Stock: {cur}/{cap}.', { cur: st.materials, cap: caps.materials }),
          t('Projected daily: +{in} timber (Forest + Supply + Trade, Est {net}).', {
            in: metrics.projected.timberIn,
            net: formatRate(metrics.projected.timberNet),
          }),
          ...(empire && (empire.islandCount > 1 || empire.power.dailyTribute.materials > 0)
            ? [
                t('Empire Total Timber Net: {net} ({n} island(s) + {trib} vassal tribute).', {
                  net: formatRate(empire.empireTotalNet.timberNet),
                  n: empire.islandCount,
                  trib: empire.power.dailyTribute.materials,
                }),
              ]
            : []),
          t('Today delivered/spent: +{in} · -{out} timber.', {
            in: metrics.materialsInToday,
            out: metrics.materialsOutToday,
          }),
          t('Next royal supply ship (+{n} timber) arrives in {d} day(s).', {
            n: ECONOMY.seasonSupplyMaterials,
            d: metrics.daysToSeasonSupply,
          }),
          t('Harvest native trees or demolish pieces using Tools → Erase for a 50% timber refund.'),
          t('Deep Harbour trade carts unload crates at 2+ floor warehouses for +{n} timber per item.', {
            n: ECONOMY.tradeUnloadPerItem,
          }),
          t('At the start of each season, a royal supply ship delivers +{n} timber.', {
            n: ECONOMY.seasonSupplyMaterials,
          }),
          t('Emergency harbor import trades {cost} florins for +{n} timber.', {
            cost: ECONOMY.importMaterialsCostFlorins,
            n: ECONOMY.importMaterialsAmount,
          }),
        ];
        break;
      case 'florins':
        sig = `fl:${st.florins}:${metrics.projected.florinsIn}:${metrics.projected.florinsOut}:${metrics.projected.florinsNet}:${metrics.florinsInToday}:${metrics.florinsOutToday}:${empireSig}`;
        if (renderedSignature === sig) return;
        title = t('Florins Guide');
        lines = [
          t('Treasury: {n} florins.', { n: st.florins }),
          t('Projected daily: +{in} · -{out} florins (Est {net}).', {
            in: metrics.projected.florinsIn,
            out: metrics.projected.florinsOut,
            net: formatRate(metrics.projected.florinsNet),
          }),
          ...(empire &&
          (empire.islandCount > 1 ||
            empire.power.dailyTribute.florins > 0 ||
            empire.power.dailyAllianceTrade.florins > 0)
            ? [
                t('Empire Total Florins Net: {net} (+{trib} tribute · +{trade} allied trade).', {
                  net: formatRate(empire.empireTotalNet.florinsNet),
                  trib: empire.power.dailyTribute.florins,
                  trade: empire.power.dailyAllianceTrade.florins,
                }),
              ]
            : []),
          t('Today delivered/spent: +{in} · -{out} florins.', {
            in: metrics.florinsInToday,
            out: metrics.florinsOutToday,
          }),
          t('Shops, stalls, market-day taxes (+{n}), and surplus exports generate florins.', {
            n: ECONOMY.marketDayTaxFlorins,
          }),
          t('Marble blocks cost +{n} florins each; stone keeps cost {upkeep} florins daily.', {
            n: ECONOMY.costMarbleFlorins,
            upkeep: ECONOMY.keepUpkeepFlorins,
          }),
          t('Use florins for emergency harbor timber imports when reserves run low.'),
        ];
        break;
      case 'prosperity':
        sig = `morale:${st.prosperity}:${tier.moraleCap}:${metrics.shutInCount}:${metrics.ruinCount}`;
        if (renderedSignature === sig) return;
        title = t('Morale Guide');
        lines = [
          t('Morale: {cur}/{cap}.', { cur: st.prosperity, cap: tier.moraleCap }),
          ...(metrics.shutInCount > 0
            ? [
                t('Blocked doorways: {n} house(s) cannot send workers out.', {
                  n: metrics.shutInCount,
                }),
              ]
            : []),
          ...(metrics.ruinCount > 0
            ? [t('Unrepaired ruins: {n} site(s) hurting morale daily.', { n: metrics.ruinCount })]
            : []),
          t('Wells, dusk street lamps, shows, gardens, weddings (+15), and festivals (+10) lift morale.'),
          t('80+ morale accelerates settlers; under 40 causes emigration; 0 population or collapse revokes the Charter.'),
          t('Clear blocked house doorways and repair ruins quickly to avoid daily morale penalties.'),
        ];
        break;
      case 'defense':
        sig = `def:${defense.level}:${defense.hasLighthouse}:${defense.hasWatchtower}:${defense.hasKeep}:${defense.keepPaid}:${defense.clearedWaves ?? 0}:${defense.nextWave ?? 1}:${defense.countdownSec ?? 0}:${defense.killsTotal ?? 0}:${defense.sunkTotal ?? 0}:${empireSig}`;
        if (renderedSignature === sig) return;
        title = t('Coastal Defense Guide');
        lines = [
          t('Wave Progress: Cleared {c} · Next Wave {w} ({s}s).', {
            c: defense.clearedWaves ?? 0,
            w: defense.nextWave ?? 1,
            s: defense.countdownSec ?? 0,
          }),
          t('Combat Record: {k} raiders defeated · {v} vessels sunk.', {
            k: defense.killsTotal ?? 0,
            v: defense.sunkTotal ?? 0,
          }),
          ...(empire
            ? [
                t('Fleet Power: {fp} · Wonder Diplomacy: {dip}.', {
                  fp: empire.power.fleetPower,
                  dip: empire.power.diplomacy,
                }),
                ...(empire.power.raidSuppression > 0
                  ? [
                      t('Pirate Lair Suppression: -{p}% raid wave size & longer cooldown.', {
                        p: Math.round(empire.power.raidSuppression * 100),
                      }),
                    ]
                  : []),
                ...(empire.power.allyEscortReduction > 0
                  ? [
                      t('Allied Fleet Escort: -{p}% raid arson & faster enemy retreat.', {
                        p: Math.round(empire.power.allyEscortReduction * 100),
                      }),
                    ]
                  : []),
              ]
            : []),
          defense.hasLighthouse
            ? t('Lighthouse: Active (early warning & -50% fire morale loss).')
            : t('Lighthouse: Not built yet.'),
          defense.hasWatchtower
            ? t('Watchtower: Active (early warning & -25% raid duration).')
            : t('Watchtower: Not built yet (Tower block).'),
          defense.hasKeep
            ? defense.keepPaid
              ? t('Keep Garrison: Paid (-50% raid duration & -50% arson).')
              : t('Keep Garrison: Unpaid (needs {n} florins at dawn).', {
                  n: ECONOMY.keepUpkeepFlorins,
                })
            : t('Keep Garrison: Not built yet.'),
          t(
            'During a raid, mobilize town militia for {n} florins to suppress fires and force an early retreat.',
            { n: REPEL_RAID_COST },
          ),
        ];
        break;
    }
    renderedSignature = sig;
    resTitleEl.textContent = title;
    resListEl.replaceChildren(...lines.map((line) => el('li', { text: line })));
    const setBtnHidden = (btn: HTMLElement, show: boolean): void => {
      if (show) btn.removeAttribute('hidden');
      else btn.setAttribute('hidden', '');
    };
    setBtnHidden(chopBtn, kind === 'materials');
    setBtnHidden(cardImportBtn, kind === 'materials');
    setBtnHidden(cardFoodImportBtn, kind === 'provisions');
    setBtnHidden(cardDecreesBtn, kind === 'florins');
    setBtnHidden(cardFestivalBtn, kind === 'prosperity');
    if (
      kind === 'materials' ||
      kind === 'provisions' ||
      kind === 'florins' ||
      kind === 'prosperity'
    ) {
      resActionsEl.removeAttribute('hidden');
    } else {
      resActionsEl.setAttribute('hidden', '');
    }
  };

  const raidAlertText = el('span', { class: 'lc-charter-raid-text' });
  const repelBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Repel Raiders ({n}F)', { n: REPEL_RAID_COST }),
    attrs: { type: 'button', 'data-charter-repel': 'true' },
    on: {
      click: () => {
        const b = opts.getBridge();
        if (!b) return;
        if (b.repelRaid()) {
          opts.onToast(t('Militia mobilized! Raiders are retreating.'));
          api.update();
        } else {
          opts.onToast(t('Need {n} florins to mobilize militia.', { n: REPEL_RAID_COST }));
        }
      },
    },
  });
  const locateRaidBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Locate'),
    attrs: { type: 'button', 'data-charter-locate-raid': 'true' },
    on: {
      click: () => {
        const focus = opts.getBridge()?.getDefenseStatus().raidFocus;
        if (focus) opts.onLocateRaid?.(focus);
      },
    },
  });
  const raidAlertEl = el(
    'div',
    {
      class: 'lc-card lc-charter-raid-alert',
      attrs: { 'data-ui': 'charter-raid-alert', role: 'alert', hidden: '' },
    },
    [raidAlertText, el('div', { class: 'lc-charter-raid-actions' }, [repelBtn, locateRaidBtn])],
  );

  const pendingBlessingBtn = el('button', {
    class: 'lc-charter-btn lc-charter-blessing-pending',
    title: t("Open pending Lord's Blessing selection"),
    attrs: { type: 'button', 'data-charter-blessing-pending': 'true', hidden: '' },
    on: {
      click: () => {
        affairsOpen = false;
        api.update();
        opts.onOpenPendingBlessing?.();
      },
    },
  });
  const blessingsSummaryEl = el('div', {
    class: 'lc-charter-blessings-summary',
    attrs: { 'data-charter-blessings-summary': 'true' },
  });
  const blessingsListEl = el('div', {
    class: 'lc-charter-decree-list',
    attrs: { 'data-charter-blessings-list': 'true' },
  });
  const blessingsCardEl = el(
    'div',
    {
      class: 'lc-charter-affairs-panel',
      attrs: { 'data-ui': 'charter-blessings-card', role: 'tabpanel', hidden: '' },
    },
    [
      el('div', { class: 'lc-charter-panel-sub', text: t('Active Relics & Synergies') }),
      pendingBlessingBtn,
      blessingsSummaryEl,
      blessingsListEl,
    ],
  );

  const renderBlessingsCard = (
    owned: readonly ReturnType<typeof getBlessingDef>['id'][],
    effects: BlessingEffects,
    pendingCount: number,
  ): void => {
    const sig = `${owned.join(',')}|${pendingCount}`;
    if (blessingsCardSignature === sig) return;
    blessingsCardSignature = sig;

    if (pendingCount > 0) {
      pendingBlessingBtn.textContent = t('Blessing ({n})', { n: pendingCount });
      pendingBlessingBtn.removeAttribute('hidden');
    } else {
      pendingBlessingBtn.setAttribute('hidden', '');
    }

    blessingsSummaryEl.textContent = t(
      'Relics: {n}/12 · Volley {v} · Gold & Cannon {g} · Sacred {s}',
      {
        n: effects.count,
        v: effects.schoolCounts.volley,
        g: effects.schoolCounts.gold_cannon,
        s: effects.schoolCounts.sacred_monument,
      },
    );
    if (owned.length === 0) {
      blessingsListEl.replaceChildren(
        el('div', {
          class: 'lc-charter-decree-desc',
          text: t('Defeat pirate waves or advance citizen tiers to claim relics.'),
        }),
      );
      return;
    }
    blessingsListEl.replaceChildren(
      ...owned.map((id) => {
        const def = getBlessingDef(id);
        return el(
          'div',
          {
            class: `lc-charter-decree-row lc-school-${def.school}`,
            attrs: { 'data-charter-relic': id },
            title: t('{name}: {desc}', { name: blessingTitle(id), desc: blessingDesc(id) }),
          },
          [
            el('div', { class: 'lc-charter-upgrade-head' }, [
              el('strong', {
                class: 'lc-charter-upgrade-name',
                text: t('{icon} {name}', { icon: def.icon, name: blessingTitle(id) }),
              }),
              el('span', { class: 'lc-charter-upgrade-lv', text: blessingSchoolLabel(def.school) }),
            ]),
            el('span', { class: 'lc-charter-decree-desc', text: blessingDesc(id) }),
          ],
        );
      }),
    );
  };

  const affairsCardEl = el(
    'div',
    {
      class: 'lc-card lc-charter-affairs-drawer',
      attrs: { 'data-ui': 'charter-affairs-drawer', role: 'dialog', hidden: '' },
    },
    [
      el('div', { class: 'lc-charter-res-head' }, [
        el('h3', { class: 'lc-charter-res-title', text: t("Lord's Affairs") }),
        el('div', { class: 'lc-charter-affairs-head-actions' }, [seaChartBtn, affairsCloseBtn]),
      ]),
      el(
        'div',
        {
          class: 'lc-charter-affairs-tabs',
          attrs: { role: 'tablist', 'aria-label': t("Lord's Affairs") },
        },
        [decreesTabBtn, stewardTabBtn, upgradesTabBtn, blessingsTabBtn],
      ),
      el('div', { class: 'lc-charter-affairs-body' }, [
        decreesCardEl,
        stewardCardEl,
        upgradesCardEl,
        blessingsCardEl,
      ]),
    ],
  );

  const topEl = el(
    'div',
    {
      class: 'lc-card lc-charter-top',
      attrs: { 'data-ui': 'charter-top', role: 'region', 'aria-label': t('Charter HUD'), hidden: '' },
    },
    [
      islandPill,
      calendarPill,
      el('div', { class: 'lc-charter-speeds' }, [pauseBtn, s1Btn, s2Btn, s4Btn]),
      el('div', { class: 'lc-charter-wave-group' }, [wavePill, ringBellBtn]),
    ],
  );

  const costText = el('span', { class: 'lc-charter-cost' });
  const projectedEl = el('div', {
    class: 'lc-charter-projected',
    attrs: { 'data-charter-projected': 'true' },
  });
  const recipesEl = el('div', { class: 'lc-charter-recipes' });

  const commitDraft = (): void => {
    const res = opts.blueprint.commit();
    if (res.ok) {
      opts.onToast(t('Construction completed.'));
      opts.onDraftCommitted?.();
      opts.onDraftMutated();
      api.update();
    } else {
      opts.onToast(errorLabel(res.code));
      if (res.code === 'insufficient_materials') {
        openResource = 'materials';
        api.update();
      }
    }
  };

  const clearDraft = (): void => {
    opts.blueprint.clear();
    opts.onDraftMutated();
    api.update();
  };

  const confirmBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Confirm (Enter)'),
    attrs: { type: 'button', 'data-charter-commit': 'true' },
    on: { click: commitDraft },
  });
  const clearBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Clear (Esc)'),
    attrs: { type: 'button', 'data-charter-clear': 'true' },
    on: { click: clearDraft },
  });

  const selectZoneBrush = (brush: ZoneBrush): void => {
    const next = activeZoneBrush === brush ? null : brush;
    activeZoneBrush = next;
    opts.onZoneBrushChange?.(next);
    api.update();
  };

  const zoneResBtn = el(
    'button',
    {
      class: 'lc-charter-btn lc-charter-zone-btn',
      title: t('Paint Residential Zone (auto-grows houses + paths at dawn)'),
      attrs: {
        type: 'button',
        'data-charter-zone-brush': 'residential',
        'aria-pressed': 'false',
      },
      on: { click: () => selectZoneBrush('residential') },
    },
    [
      el('span', { class: 'lc-charter-zone-dot lc-res', attrs: { 'aria-hidden': 'true' } }),
      el('span', { text: t('Residential') }),
    ],
  );
  const zoneAgroBtn = el(
    'button',
    {
      class: 'lc-charter-btn lc-charter-zone-btn',
      title: t('Paint Agro Zone (auto-grows trees & gardens at dawn)'),
      attrs: {
        type: 'button',
        'data-charter-zone-brush': 'agro',
        'aria-pressed': 'false',
      },
      on: { click: () => selectZoneBrush('agro') },
    },
    [
      el('span', { class: 'lc-charter-zone-dot lc-agro', attrs: { 'aria-hidden': 'true' } }),
      el('span', { text: t('Agro') }),
    ],
  );
  const zoneEraseBtn = el('button', {
    class: 'lc-charter-btn lc-charter-zone-btn',
    text: t('Erase Zone'),
    title: t('Erase painted zoning tiles'),
    attrs: {
      type: 'button',
      'data-charter-zone-brush': 'erase',
      'aria-pressed': 'false',
    },
    on: { click: () => selectZoneBrush('erase') },
  });
  const zoneCountEl = el('span', {
    class: 'lc-charter-zone-count',
    attrs: { 'data-charter-zone-count': 'true' },
  });
  const zoneButtons: ReadonlyArray<readonly [ZoneBrush, HTMLButtonElement]> = [
    ['residential', zoneResBtn],
    ['agro', zoneAgroBtn],
    ['erase', zoneEraseBtn],
  ];
  const zoneBarEl = el(
    'div',
    {
      class: 'lc-card lc-charter-zones',
      attrs: {
        'data-ui': 'charter-zones',
        role: 'toolbar',
        'aria-label': t('Charter Zones'),
        hidden: '',
      },
    },
    [
      el('span', { class: 'lc-charter-zone-title', text: t('Zones') }),
      zoneResBtn,
      zoneAgroBtn,
      zoneEraseBtn,
      zoneCountEl,
    ],
  );

  const draftEl = el(
    'div',
    {
      class: 'lc-card lc-charter-draft',
      attrs: { 'data-ui': 'charter-draft', role: 'region', 'aria-label': t('Blueprint draft'), hidden: '' },
    },
    [costText, projectedEl, recipesEl, el('div', { class: 'lc-charter-actions' }, [confirmBtn, clearBtn])],
  );

  opts.root.append(
    topEl,
    leftDockEl,
    zoneBarEl,
    resCardEl,
    affairsCardEl,
    raidAlertEl,
    draftEl,
  );

  const keyActions: CharterKeyActions = {
    isActive: () => opts.getBridge()?.getState().mode === 'charter',
    hasOpenModal: () => opts.hasOpenModal(),
    isDirty: () => opts.blueprint.dirty && !opts.isDraftSuppressed?.(),
    togglePause: () => {
      const toggled = toggleCharterPause(opts.getSpeed(), lastRunning);
      lastRunning = toggled.lastRunning;
      applySpeed(toggled.speed);
    },
    stepSpeed: (dir) => applySpeed(stepCharterSpeed(opts.getSpeed(), dir)),
    commitDraft,
    clearDraft,
    isSeaChartOpen: () => Boolean(opts.isSeaChartOpen?.()),
    toggleSeaChart: () => {
      api.closePopover();
      opts.onToggleSeaChart?.();
      api.update();
    },
  };

  const onKeyCapture = (e: KeyboardEvent): void => {
    handleCharterKey(e, 'capture', keyActions);
  };
  const onKeyBubble = (e: KeyboardEvent): void => {
    handleCharterKey(e, 'bubble', keyActions);
  };

  if (!opts.handleEscapeInHost) {
    window.addEventListener('keydown', onKeyCapture, true);
  }
  window.addEventListener('keydown', onKeyBubble);

  const api: CharterHud = {
    topEl,
    currencyEl,
    affairsBarEl,
    affairsCardEl,
    draftEl,
    zoneBarEl,
    resCardEl,
    decreesCardEl,
    stewardCardEl,
    upgradesCardEl,
    blessingsCardEl,
    raidAlertEl,
    getAffairsTab: () => activeAffairsTab,
    openAffairs(tab) {
      openAffairsTab(tab);
    },
    getZoneBrush: () => activeZoneBrush,
    setZoneBrush(brush) {
      if (activeZoneBrush === brush) return;
      activeZoneBrush = brush;
      opts.onZoneBrushChange?.(brush);
      api.update();
    },
    clearZoneBrush() {
      if (activeZoneBrush === null) return false;
      activeZoneBrush = null;
      opts.onZoneBrushChange?.(null);
      api.update();
      return true;
    },
    hasOpenPopover: () => openResource !== null || affairsOpen,
    closePopover() {
      if (openResource === null && !affairsOpen) {
        return false;
      }
      openResource = null;
      affairsOpen = false;
      api.update();
      return true;
    },
    update() {
      const bridge = opts.getBridge();
      syncNoticeSubscription(bridge);
      if (!bridge || bridge.getState().mode !== 'charter') {
        activeZoneBrush = null;
        openResource = null;
        affairsOpen = false;
        renderedSignature = null;
        stewardSignature = null;
        upgradesSignature = null;
        blessingsCardSignature = null;
        topEl.setAttribute('hidden', '');
        leftDockEl.setAttribute('hidden', '');
        currencyEl.setAttribute('hidden', '');
        affairsBarEl.setAttribute('hidden', '');
        affairsCardEl.setAttribute('hidden', '');
        zoneBarEl.setAttribute('hidden', '');
        draftEl.setAttribute('hidden', '');
        resCardEl.setAttribute('hidden', '');
        decreesCardEl.setAttribute('hidden', '');
        stewardCardEl.setAttribute('hidden', '');
        upgradesCardEl.setAttribute('hidden', '');
        blessingsCardEl.setAttribute('hidden', '');
        raidAlertEl.setAttribute('hidden', '');
        return;
      }
      topEl.removeAttribute('hidden');
      leftDockEl.removeAttribute('hidden');
      currencyEl.removeAttribute('hidden');
      affairsBarEl.removeAttribute('hidden');
      zoneBarEl.removeAttribute('hidden');

      const zones = bridge.getZones();
      for (const [b, btn] of zoneButtons) {
        btn.setAttribute('aria-pressed', String(activeZoneBrush === b));
      }
      zoneCountEl.textContent = t('{r} Res · {a} Agro', {
        r: zones.residential.length,
        a: zones.agro.length,
      });

      const st = bridge.getState();
      const caps = bridge.getCaps();
      const metrics = bridge.getMetrics();
      const defense = bridge.getDefenseStatus();
      const decree = bridge.getDecreeStatus();
      const tier = bridge.getTierStatus();
      const monuments = bridge.getMonuments();
      const upgrades = bridge.getUpgradesStatus();
      const empireSummary = bridge.getEmpireSummary?.() ?? null;
      const season = seasonAt(st.year).season;
      const y = Math.floor((st.day - 1) / 12) + 1;

      calendarPill.textContent = t('Year {y} · {season} · Day {d}', {
        y,
        season: seasonLabel(season),
        d: st.day,
      });
      if (empireSummary) {
        const islandName = seaNodeName({
          kind: empireSummary.activeIslandKind,
          nameVariant: empireSummary.activeIslandNameVariant,
        });
        const icon = empireSummary.activeIslandKind === 'mother_island' ? '⚓' : '🌿';
        islandPill.textContent =
          empireSummary.islandCount > 1
            ? t('{icon} {name} ({n})', { icon, name: islandName, n: empireSummary.islandCount })
            : t('{icon} {name}', { icon, name: islandName });
        islandPill.setAttribute('data-charter-island-id', empireSummary.activeIslandId);
        islandPill.title = t(
          'Click to open Sea Chart · Empire Net: Food {food}/d · Timber {timber}/d · Florins {florins}/d',
          {
            food: formatRate(empireSummary.empireTotalNet.foodNet),
            timber: formatRate(empireSummary.empireTotalNet.timberNet),
            florins: formatRate(empireSummary.empireTotalNet.florinsNet),
          },
        );
        islandPill.removeAttribute('hidden');
      } else {
        islandPill.setAttribute('hidden', '');
      }
      popValueEl.textContent = `${metrics.population}/${metrics.popCap}`;
      popPill.classList.toggle('lc-warn', metrics.shutInCount > 0 || metrics.population === 0);

      tierPill.textContent = tier.needsMet
        ? t('T{n} ✓', { n: tier.tier })
        : t('T{n} !', { n: tier.tier });
      tierPill.title = citizenTierName(tier.tier);
      tierPill.setAttribute('data-charter-tier', String(tier.tier));
      tierPill.setAttribute('data-charter-tier-met', String(tier.needsMet));
      tierPill.classList.toggle('lc-warn', !tier.needsMet && tier.tier >= 2);

      const totalFoodNet = empireSummary ? empireSummary.empireTotalNet.foodNet : metrics.projected.foodNet;
      const totalTimberNet = empireSummary ? empireSummary.empireTotalNet.timberNet : metrics.projected.timberNet;
      const totalFlorinsNet = empireSummary ? empireSummary.empireTotalNet.florinsNet : metrics.projected.florinsNet;

      foodValueEl.textContent = `${st.provisions}/${caps.provisions}`;
      foodRateEl.textContent = formatProjectedRate(totalFoodNet);
      foodRateEl.classList.toggle('lc-pos', totalFoodNet > 0);
      foodRateEl.classList.toggle('lc-neg', totalFoodNet < 0);
      foodPill.classList.toggle('lc-warn', st.provisions === 0 || totalFoodNet < 0);

      timberValueEl.textContent = `${st.materials}/${caps.materials}`;
      timberRateEl.textContent = formatProjectedRate(totalTimberNet);
      timberRateEl.classList.toggle('lc-pos', totalTimberNet > 0);
      timberRateEl.classList.toggle('lc-neg', totalTimberNet < 0);

      florinValueEl.textContent = `${st.florins}`;
      florinRateEl.textContent = formatProjectedRate(totalFlorinsNet);
      florinRateEl.classList.toggle('lc-pos', totalFlorinsNet > 0);
      florinRateEl.classList.toggle('lc-neg', totalFlorinsNet < 0);
      florinPill.classList.toggle('lc-warn', totalFlorinsNet < 0);

      moraleValueEl.textContent = `${st.prosperity}/${tier.moraleCap}`;
      moralePill.classList.toggle('lc-warn', st.prosperity < ECONOMY.emigrationProsperityThreshold);

      defensePill.textContent = defenseBadgeLabel(defense.level);
      defensePill.setAttribute('data-charter-defense-level', defense.level);
      defensePill.classList.toggle('lc-warn', defense.hasKeep && !defense.keepPaid);
      defensePill.classList.toggle('lc-alert', defense.raidActive);

      const nextWave = defense.nextWave ?? 1;
      const curWave = Math.max(1, defense.wave ?? nextWave);
      const countdown = Math.max(0, Math.ceil(defense.countdownSec ?? 0));
      const endless = Boolean(defense.endless);
      if (defense.raidActive) {
        wavePill.textContent = endless
          ? t('Endless {w}!', { w: curWave })
          : t('Wave {w} Active', { w: curWave });
        wavePill.classList.toggle('lc-alert', true);
      } else {
        wavePill.textContent = endless
          ? t('Endless {w} · {s}s', { w: nextWave, s: countdown })
          : t('Wave {w} · {s}s', { w: nextWave, s: countdown });
        wavePill.classList.toggle('lc-alert', countdown <= ECONOMY.raidWarningPreviewSeconds);
      }
      ringBellBtn.disabled = !defense.canRingBell;

      for (const [k, btn] of resButtons) {
        btn.setAttribute('aria-expanded', String(openResource === k));
      }

      const canImport = decree.canImportMaterials;
      cardImportBtn.disabled = !canImport;
      cardFoodImportBtn.disabled = !decree.canImportProvisions;
      cardFestivalBtn.disabled = !decree.canEnactFestival;
      affairsBtn.setAttribute('aria-expanded', String(affairsOpen));
      seaChartBtn.setAttribute('aria-expanded', String(Boolean(opts.isSeaChartOpen?.())));
      timberDecreeBtn.disabled = !decree.canImportMaterials;
      foodDecreeBtn.disabled = !decree.canImportProvisions;
      festivalDecreeBtn.disabled = !decree.canEnactFestival;
      buildersDecreeBtn.disabled = !decree.canEnactRoyalBuilders;

      const stewardStatus = bridge.getStewardStatus();
      const blessingsStatus = bridge.getBlessingsStatus?.();
      const pendingRelicCount = blessingsStatus?.pendingCount ?? 0;
      const foodAlert = st.provisions === 0 || totalFoodNet < 0;
      const issueAlert = metrics.ruinCount > 0 || metrics.shutInCount > 0;
      const stewardAlert = stewardStatus.advice !== 'all_clear';
      const upkeepAlert = !upgrades.paidToday;
      const todoCount =
        pendingRelicCount + (foodAlert ? 1 : 0) + (issueAlert ? 1 : 0) + (upkeepAlert ? 1 : 0);

      affairsBtn.classList.toggle('lc-has-todo', todoCount > 0);
      if (todoCount > 0) {
        affairsBadgeEl.textContent = String(todoCount);
        affairsBadgeEl.removeAttribute('hidden');
        affairsBtn.title = t('{n} pending alert(s)', { n: todoCount });
      } else {
        affairsBadgeEl.setAttribute('hidden', '');
        affairsBtn.title = t("Open Lord's Affairs (Trade, Steward, Upgrades, Relics & Sea Chart)");
      }

      const setBadge = (elBadge: HTMLElement, text: string | null): void => {
        if (text === null) {
          elBadge.setAttribute('hidden', '');
        } else {
          elBadge.textContent = text;
          elBadge.removeAttribute('hidden');
        }
      };
      setBadge(decreesTabBadge, foodAlert ? '!' : null);
      setBadge(stewardTabBadge, stewardAlert ? '!' : null);
      setBadge(upgradesTabBadge, upkeepAlert ? '!' : null);
      setBadge(blessingsTabBadge, pendingRelicCount > 0 ? String(pendingRelicCount) : null);

      for (const [tabId, tabBtn] of affairsTabs) {
        tabBtn.setAttribute('aria-selected', String(affairsOpen && activeAffairsTab === tabId));
      }

      if (affairsOpen) {
        affairsCardEl.removeAttribute('hidden');
        if (activeAffairsTab === 'decrees') {
          decreesCardEl.removeAttribute('hidden');
        } else {
          decreesCardEl.setAttribute('hidden', '');
        }
        if (activeAffairsTab === 'steward') {
          renderStewardCard(stewardStatus);
          stewardCardEl.removeAttribute('hidden');
        } else {
          stewardSignature = null;
          stewardCardEl.setAttribute('hidden', '');
        }
        if (activeAffairsTab === 'upgrades') {
          renderUpgradesCard(upgrades, monuments, st.materials, st.florins);
          upgradesCardEl.removeAttribute('hidden');
        } else {
          upgradesSignature = null;
          upgradesCardEl.setAttribute('hidden', '');
        }
        if (activeAffairsTab === 'blessings' && blessingsStatus) {
          renderBlessingsCard(blessingsStatus.owned, blessingsStatus.effects, pendingRelicCount);
          blessingsCardEl.removeAttribute('hidden');
        } else {
          blessingsCardSignature = null;
          blessingsCardEl.setAttribute('hidden', '');
        }
      } else {
        affairsCardEl.setAttribute('hidden', '');
        decreesCardEl.setAttribute('hidden', '');
        stewardSignature = null;
        stewardCardEl.setAttribute('hidden', '');
        upgradesSignature = null;
        upgradesCardEl.setAttribute('hidden', '');
        blessingsCardSignature = null;
        blessingsCardEl.setAttribute('hidden', '');
      }

      if (openResource === null) {
        renderedSignature = null;
        resCardEl.setAttribute('hidden', '');
      } else {
        renderResourceCard(openResource, st, caps, metrics, defense, tier, monuments, empireSummary);
        resCardEl.removeAttribute('hidden');
      }

      if (!defense.raidActive) {
        raidAlertEl.setAttribute('hidden', '');
      } else {
        raidAlertEl.removeAttribute('hidden');
        if (defense.raidRepelled) {
          raidAlertText.textContent = t('Militia mobilized — raiders are pulling back!');
        } else if (defense.raidBeat === 'recall' || defense.raidBeat === 'away') {
          raidAlertText.textContent = t('Raiders are retreating to their vessels.');
        } else if (defense.earlyBonusActive) {
          raidAlertText.textContent =
            defense.raidBeat === 'ashore'
              ? t('Wave {w} (+50% Bounty): Raiders attacking!', { w: curWave })
              : t('Wave {w} (+50% Bounty): Raiders approaching!', { w: curWave });
        } else if (defense.hasLighthouse || defense.hasWatchtower) {
          raidAlertText.textContent = t('Coastal alert! Raiders spotted approaching.');
        } else {
          raidAlertText.textContent = t('Raiders are attacking the harbor!');
        }
        repelBtn.disabled = !defense.canRepel;
        locateRaidBtn.disabled = defense.raidFocus === null;
      }

      const curSpeed = opts.getSpeed();
      for (const [val, btn] of speedButtons) {
        btn.setAttribute('aria-pressed', String(curSpeed === val));
      }

      if (!opts.blueprint.dirty || opts.isDraftSuppressed?.()) {
        draftEl.setAttribute('hidden', '');
        return;
      }
      draftEl.removeAttribute('hidden');

      const snap = opts.blueprint.snapshot();
      const parts: string[] = [];
      if (snap.cost.netMaterials > 0) {
        parts.push(t('Blueprint: {mat} timber', { mat: snap.cost.netMaterials }));
      } else if (snap.cost.netMaterials < 0) {
        parts.push(t('Refund +{n} timber', { n: -snap.cost.netMaterials }));
      } else if (snap.cost.florins === 0) {
        parts.push(t('Free adjustment (no timber cost)'));
      }
      if (snap.cost.florins > 0) {
        parts.push(t('Surcharge +{n} florins', { n: snap.cost.florins }));
      }
      costText.textContent = parts.join(' · ');
      costText.classList.toggle('lc-refuse', !snap.affordable);
      confirmBtn.disabled = !snap.affordable;

      const d = snap.projectedDelta;
      projectedEl.replaceChildren();
      if (d.foodNet > 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge lc-pos', text: t('Est Food +{n}/d ↑', { n: d.foodNet }) }),
        );
      } else if (d.foodNet < 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge lc-neg', text: t('Est Food {n}/d ↓', { n: d.foodNet }) }),
        );
      }
      if (d.timberNet > 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge lc-pos', text: t('Est Timber +{n}/d ↑', { n: d.timberNet }) }),
        );
      } else if (d.timberNet < 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge lc-neg', text: t('Est Timber {n}/d ↓', { n: d.timberNet }) }),
        );
      }
      if (d.florinsNet > 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge lc-pos', text: t('Est Florins +{n}/d ↑', { n: d.florinsNet }) }),
        );
      } else if (d.florinsNet < 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge lc-neg', text: t('Est Florins {n}/d ↓', { n: d.florinsNet }) }),
        );
      }
      if (d.foodCap > 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge', text: t('Food Cap +{n}', { n: d.foodCap }) }),
        );
      }
      if (d.timberCap > 0) {
        projectedEl.append(
          el('span', { class: 'lc-charter-projected-badge', text: t('Timber Cap +{n}', { n: d.timberCap }) }),
        );
      }

      recipesEl.replaceChildren();
      for (const id of snap.recipes.unlocked) {
        recipesEl.append(
          el('span', { class: 'lc-charter-recipe', text: t('Unlocked: {list}', { list: recipeLabel(id) }) }),
        );
      }
      for (const id of snap.recipes.upgraded) {
        recipesEl.append(
          el('span', { class: 'lc-charter-recipe', text: t('Upgraded: {list}', { list: recipeLabel(id) }) }),
        );
      }
    },
    dispose() {
      unsubNotice?.();
      unsubNotice = null;
      subscribedBridge = null;
      if (!opts.handleEscapeInHost) {
        window.removeEventListener('keydown', onKeyCapture, true);
      }
      window.removeEventListener('keydown', onKeyBubble);
      topEl.remove();
      leftDockEl.remove();
      zoneBarEl.remove();
      resCardEl.remove();
      affairsCardEl.remove();
      raidAlertEl.remove();
      draftEl.remove();
    },
  };

  api.update();
  return api;
}
