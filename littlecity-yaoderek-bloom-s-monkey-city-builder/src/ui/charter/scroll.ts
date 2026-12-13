// Top-right 4-Act Charter progress scroll and Victory/Defeat modal overlay.
// Strictly uses el() + textContent (zero innerHTML concatenation) and static literal t('...') keys.

import { t } from '@/i18n';
import { REPEL_RAID_COST, type CharterBridge, type CharterNotice } from '@/life/economy/bridge';
import { ECONOMY } from '@/style/economy';
import { isBlessingId } from '@/world/blessings';
import type { CharterChapter, CharterOutcome, LedgerState, TownSummary } from '@/world/ledger';
import { el } from '../dom';
import { blessingTitle } from './blessings';
import type { CharterGoalId } from './guide';

export interface CharterScrollOptions {
  readonly root: HTMLElement;
  readonly getBridge: () => CharterBridge | null;
  readonly activeGoalId?: () => CharterGoalId | null;
  readonly onContinueSandbox: () => void;
  readonly onRestartCharter: () => void;
  readonly onSelectGoal?: (id: CharterGoalId) => void;
}

export interface CharterScroll {
  readonly scrollEl: HTMLElement;
  readonly modalEl: HTMLElement;
  isExpanded(): boolean;
  hasOpenModal(): boolean;
  closeOnEscape(): boolean;
  resetDismissed(): void;
  update(): void;
  dispose(): void;
}

interface GoalItem {
  readonly id: CharterGoalId;
  readonly done: boolean;
  readonly label: string;
  readonly tip: string;
}

function setHidden(node: HTMLElement, hidden: boolean): void {
  if (hidden) node.setAttribute('hidden', '');
  else node.removeAttribute('hidden');
}

export function chapterTitle(ch: CharterChapter): string {
  switch (ch) {
    case 1:
      return t('Harbor Foothold');
    case 2:
      return t('Market & Harbor');
    case 3:
      return t('Autumn & Defense');
    case 4:
      return t('Royal Charter');
  }
}

export function formatCharterNotice(notice: CharterNotice): string {
  switch (notice.kind) {
    case 'raid_warning':
      return t('Day {d}: Lighthouse spotted incoming raiders!', { d: notice.day });
    case 'keep_unpaid':
      return t('Day {d}: Garrison upkeep unpaid; keep defense offline.', { d: notice.day });
    case 'famine':
      return t('Day {d}: Granaries empty — citizens are starving!', { d: notice.day });
    case 'rebuild_paused':
      return t('Day {d}: Auto-repairs paused (insufficient timber).', { d: notice.day });
    case 'surplus_export':
      return t('Day {d}: Merchant ship exported surplus food for +{n} florins.', {
        d: notice.day,
        n: ECONOMY.surplusExportFlorins,
      });
    case 'season_supply':
      return t('Day {d}: Seasonal trade ship delivered +{n} timber.', {
        d: notice.day,
        n: ECONOMY.seasonSupplyMaterials,
      });
    case 'chapter_up':
      return t('Day {d}: Charter Act {n} unlocked!', { d: notice.day, n: notice.detail ?? '' });
    case 'tidal_driftwood':
      return t('Day {d}: Driftwood washed ashore (+{n} timber).', {
        d: notice.day,
        n: ECONOMY.tidalGiftAmount,
      });
    case 'tidal_fish':
      return t('Day {d}: Coastal fish run arrived (+{n} food).', {
        d: notice.day,
        n: ECONOMY.tidalGiftAmount,
      });
    case 'tidal_tip':
      return t('Day {d}: Passing merchants left a harbor gift (+{n} florins).', {
        d: notice.day,
        n: ECONOMY.tidalGiftAmount,
      });
    case 'steward_feed':
      return t('Day {d}: Steward ordered emergency grain (+{n} food).', {
        d: notice.day,
        n: ECONOMY.importProvisionsAmount,
      });
    case 'steward_repair':
      return t('Day {d}: Steward imported +{n} timber to repair ruins.', {
        d: notice.day,
        n: ECONOMY.importMaterialsAmount,
      });
    case 'steward_repel':
      return t('Day {d}: Steward mobilized militia to repel raiders ({n}F).', {
        d: notice.day,
        n: REPEL_RAID_COST,
      });
    case 'zone_growth': {
      const [houses = 0, agro = 0] = (notice.detail ?? '')
        .split(',')
        .map((v) => Math.max(0, Number(v) || 0));
      if (houses > 0 && agro > 0) {
        return t(
          'Day {d}: Settlers raised {h} home(s) and tended {a} agro plot(s) in your zones.',
          { d: notice.day, h: houses, a: agro },
        );
      }
      if (houses > 0) {
        return t('Day {d}: Settlers raised {h} home(s) in your residential zone.', {
          d: notice.day,
          h: houses,
        });
      }
      return t('Day {d}: Your agro zone sprouted {a} new tree/garden plot(s).', {
        d: notice.day,
        a: agro,
      });
    }
    case 'upgrade_done': {
      const [kind = 'district', lv = '1'] = (notice.detail ?? '').split(':');
      if (kind === 'workshop') {
        return t('Day {d}: Workshop Craftsmanship upgraded to Lv.{lv}!', { d: notice.day, lv });
      }
      if (kind === 'artillery') {
        return t('Day {d}: Heavy Artillery Towers upgraded to Lv.{lv}!', { d: notice.day, lv });
      }
      return t('Day {d}: District Renewal upgraded to Lv.{lv}!', { d: notice.day, lv });
    }
    case 'upgrades_unpaid':
      return t('Day {d}: Short on {n}F upkeep; old-town upgrade bonuses paused today.', {
        d: notice.day,
        n: notice.detail ?? '0',
      });
    case 'tier_up':
      return t('Day {d}: Citizens advanced to Tier {n} — check new civic needs!', {
        d: notice.day,
        n: notice.detail ?? '2',
      });
    case 'tier_blocked':
      return t('Day {d}: Tier {n} needs unmet — morale capped!', {
        d: notice.day,
        n: notice.detail ?? '2',
      });
    case 'blessing_offered':
      return t("Day {d}: A Lord's Blessing awaits your choice!", { d: notice.day });
    case 'blessing_chosen':
      return t('Day {d}: Relic activated — {name}.', {
        d: notice.day,
        name: isBlessingId(notice.detail) ? blessingTitle(notice.detail) : (notice.detail ?? ''),
      });
    case 'blessing_convert':
      return t('Day {d}: Sacred bell converted a coastal pirate into a citizen!', {
        d: notice.day,
      });
    case 'sea_explored': {
      const [kind = 'fertile_island', ring = '1'] = (notice.detail ?? '').split(':');
      if (kind === 'pirate_lair') {
        return t('Day {d}: Scouts charted a Pirate Lair in Ring {r}!', { d: notice.day, r: ring });
      }
      if (kind === 'city_state') {
        return t('Day {d}: Fleet contacted a Foreign City-State in Ring {r}!', { d: notice.day, r: ring });
      }
      return t('Day {d}: Expeditions mapped a Fertile New Island in Ring {r}!', {
        d: notice.day,
        r: ring,
      });
    }
    case 'pirate_lair_cleared': {
      const [ring = '1', florins = '0', materials = '0'] = (notice.detail ?? '').split(':');
      return t(
        'Day {d}: Fleet cleared a Ring {r} Pirate Lair (+{fl}F, +{mat}T) and weakened future raids!',
        { d: notice.day, r: ring, fl: florins, mat: materials },
      );
    }
    case 'city_state_conquered': {
      const [ring = '1', florins = '0', materials = '0'] = (notice.detail ?? '').split(':');
      return t(
        'Day {d}: Ring {r} City-State conquered — paying +{fl}F +{mat}T daily tribute!',
        { d: notice.day, r: ring, fl: florins, mat: materials },
      );
    }
    case 'city_state_allied': {
      const [ring = '1', florins = '0', food = '0'] = (notice.detail ?? '').split(':');
      return t(
        'Day {d}: Allied with Ring {r} City-State (+{fl}F +{food} food/d & raid escort)!',
        { d: notice.day, r: ring, fl: florins, food },
      );
    }
    case 'colony_founded': {
      const [ring = '1'] = (notice.detail ?? '').split(':');
      return t('Day {d}: Founded a new Charter colony island in Ring {r}!', {
        d: notice.day,
        r: ring,
      });
    }
    case 'island_switched':
      return t('Day {d}: Fleet arrived at {id}.', {
        d: notice.day,
        id: notice.detail ?? '',
      });
    case 'empire_tribute': {
      const [florins = '0', materials = '0', food = '0'] = (notice.detail ?? '').split(':');
      return t('Day {d}: Overseas tribute & trade arrived (+{fl}F, +{mat}T, +{food} food).', {
        d: notice.day,
        fl: florins,
        mat: materials,
        food,
      });
    }
  }
}

export function buildChapterGoals(st: Readonly<LedgerState>, summary: TownSummary): GoalItem[] {
  switch (st.chapter) {
    case 1:
      return [
        {
          id: 'pop',
          done: summary.population >= ECONOMY.chapter1PopTarget,
          label: t('Population {cur}/{target}', { cur: summary.population, target: ECONOMY.chapter1PopTarget }),
          tip: t('Build → House: place houses with open front doors so settlers move in.'),
        },
        {
          id: 'well',
          done: summary.hasWell,
          label: t('Build a fresh water well'),
          tip: t('Nature → Fountain: place a single fountain block on flat ground.'),
        },
        {
          id: 'fishing',
          done: summary.hasFishingChain,
          label: t('Build a pier and fish stall'),
          tip: t('Build → Dock (3+ tiles into water) + Ground → Stall within 20 steps.'),
        },
        {
          id: 'unblock',
          done: summary.shutInCount === 0,
          label: t('Unblock all house doorways ({n} blocked)', { n: summary.shutInCount }),
          tip: t('Keep at least one open tile in front of every house entrance.'),
        },
      ];
    case 2:
      return [
        {
          id: 'quay_market',
          done: summary.hasQuay || summary.hasMarketPlaza,
          label: t('Open a harbor quay or market square'),
          tip: t('Build → Dock (4+ along coast) or Ground → 3×3 Plaza + 2 edge Stalls.'),
        },
        {
          id: 'treasury',
          done: st.florins >= ECONOMY.chapter2FlorinsTarget,
          label: t('Treasury {cur}/{target} florins', { cur: st.florins, target: ECONOMY.chapter2FlorinsTarget }),
          tip: t('Shops, stalls, and harbor trade ships earn florins automatically.'),
        },
      ];
    case 3:
      return [
        {
          id: 'bread_barn',
          done: summary.hasBreadChain || summary.barns > 0,
          label: t('Establish a bakery chain or barn'),
          tip: t('Build → Mill near a House/Stall, or cluster houses into a farm barn.'),
        },
        {
          id: 'food_stockpile',
          done: st.provisions >= ECONOMY.chapter3ProvisionsTarget,
          label: t('Stockpile {cur}/{target} food', {
            cur: st.provisions,
            target: ECONOMY.chapter3ProvisionsTarget,
          }),
          tip: t('Build warehouses or barns to raise food storage before winter.'),
        },
        {
          id: 'raid_defense',
          done: st.raidedOnce && summary.ruinCount === 0,
          label: t('Weather the autumn raid with zero ruins'),
          tip: t('Build → Light (warning) + Tower/Keep (defense); keep timber for repairs.'),
        },
      ];
    case 4:
      return [
        {
          id: 'monument',
          done: summary.hasCathedralOrKeep,
          label: t('Raise a cathedral steeple or stone keep'),
          tip: t('Build → Marble + Tower to form a cathedral steeple or stone keep.'),
        },
        {
          id: 'morale',
          done: st.prosperity >= ECONOMY.chapter4ProsperityTarget,
          label: t('Morale {cur}/{target}', { cur: st.prosperity, target: ECONOMY.chapter4ProsperityTarget }),
          tip: t('Keep granaries stocked, paths lit, and add wells or gardens.'),
        },
        {
          id: 'festival',
          done: summary.festivalOrWeddingTriggered,
          label: t('Celebrate a festival or harbor wedding'),
          tip: t('Keep morale high in winter or build a chapel and market square.'),
        },
      ];
  }
}

export function createCharterScroll(opts: CharterScrollOptions): CharterScroll {
  let expanded = true;
  let dismissedOutcome: CharterOutcome | null = null;
  let latestNoticeText = '';
  let subscribedBridge: CharterBridge | null = null;
  let unsubNotice: (() => void) | null = null;

  const badgeSpan = el('span', { class: 'lc-charter-scroll-badge' });
  const titleSpan = el('span', { class: 'lc-charter-scroll-title' });
  const arrowSpan = el('span', { class: 'lc-charter-scroll-arrow', text: '▴' });

  const toggleBtn = el(
    'button',
    {
      class: 'lc-charter-scroll-toggle',
      attrs: {
        type: 'button',
        'aria-expanded': 'true',
        'data-charter-scroll-toggle': 'true',
      },
      on: {
        click: () => {
          expanded = !expanded;
          api.update();
        },
      },
    },
    [badgeSpan, titleSpan, arrowSpan],
  );

  const goalsList = el('ul', { class: 'lc-charter-goals' });
  const noticeEl = el('div', { class: 'lc-charter-notice', attrs: { hidden: '' } });

  const bodyEl = el(
    'div',
    {
      class: 'lc-charter-scroll-body',
      attrs: { 'data-charter-scroll-body': 'true' },
    },
    [goalsList, noticeEl],
  );

  const scrollEl = el(
    'aside',
    {
      class: 'lc-card lc-charter-scroll',
      attrs: { 'data-ui': 'charter-scroll', role: 'region', 'aria-label': t('Charter Scroll'), hidden: '' },
    },
    [toggleBtn, bodyEl],
  );

  const modalTitle = el('h2', { class: 'lc-charter-modal-title' });
  const modalDesc = el('p', { class: 'lc-charter-modal-desc' });
  const modalActions = el('div', { class: 'lc-charter-modal-actions' });

  const modalCard = el(
    'div',
    {
      class: 'lc-card lc-charter-modal',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'data-ui': 'charter-outcome-dialog' },
    },
    [modalTitle, modalDesc, modalActions],
  );

  const modalEl = el(
    'div',
    {
      class: 'lc-charter-modal-backdrop',
      attrs: { 'data-ui': 'charter-outcome', hidden: '' },
    },
    [modalCard],
  );

  const sandboxBtn = el('button', {
    class: 'lc-charter-btn lc-primary',
    text: t('Continue in Sandbox'),
    attrs: { type: 'button', 'data-charter-to-sandbox': 'true' },
    on: {
      click: () => {
        dismissedOutcome = null;
        setHidden(modalEl, true);
        opts.onContinueSandbox();
      },
    },
  });

  const restartBtn = el('button', {
    class: 'lc-charter-btn',
    attrs: { type: 'button', 'data-charter-restart': 'true' },
    on: {
      click: () => {
        dismissedOutcome = null;
        setHidden(modalEl, true);
        opts.onRestartCharter();
      },
    },
  });

  const closeModalBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Close'),
    attrs: { type: 'button', 'data-charter-modal-close': 'true' },
    on: {
      click: () => {
        const outcome = opts.getBridge()?.getOutcome() ?? 'playing';
        if (outcome !== 'playing') dismissedOutcome = outcome;
        setHidden(modalEl, true);
      },
    },
  });

  opts.root.append(scrollEl, modalEl);

  const syncBridgeSubscription = (bridge: CharterBridge | null): void => {
    if (bridge === subscribedBridge) return;
    unsubNotice?.();
    unsubNotice = null;
    subscribedBridge = bridge;
    latestNoticeText = '';
    if (bridge) {
      unsubNotice = bridge.onNotice((n) => {
        latestNoticeText = formatCharterNotice(n);
        api.update();
      });
    }
  };

  let renderedOutcome: CharterOutcome = 'playing';
  let renderedGoalsSig = '';

  const api: CharterScroll = {
    scrollEl,
    modalEl,
    isExpanded: () => expanded,
    hasOpenModal: () => !modalEl.hasAttribute('hidden'),
    closeOnEscape() {
      if (!modalEl.hasAttribute('hidden')) {
        const outcome = opts.getBridge()?.getOutcome() ?? 'playing';
        if (outcome !== 'playing') dismissedOutcome = outcome;
        setHidden(modalEl, true);
        return true;
      }
      if (expanded) {
        expanded = false;
        api.update();
        return true;
      }
      return false;
    },
    resetDismissed() {
      dismissedOutcome = null;
      renderedOutcome = 'playing';
      renderedGoalsSig = '';
    },
    update() {
      const bridge = opts.getBridge();
      syncBridgeSubscription(bridge);
      if (!bridge || bridge.getState().mode !== 'charter') {
        renderedGoalsSig = '';
        setHidden(scrollEl, true);
        setHidden(modalEl, true);
        return;
      }
      setHidden(scrollEl, false);

      const st = bridge.getState();
      const summary = bridge.getSummary();

      badgeSpan.textContent = t('Act {n}/4', { n: st.chapter });
      titleSpan.textContent = chapterTitle(st.chapter);
      arrowSpan.textContent = expanded ? '▴' : '▾';
      toggleBtn.setAttribute('aria-expanded', String(expanded));
      setHidden(bodyEl, !expanded);

      if (expanded) {
        const goals = buildChapterGoals(st, summary);
        const activeGoal = opts.activeGoalId?.() ?? null;
        const sig = `${st.chapter}|${activeGoal ?? ''}|${goals.map((g) => `${g.id}:${g.done}:${g.label}`).join('|')}`;
        if (sig !== renderedGoalsSig) {
          renderedGoalsSig = sig;
          goalsList.replaceChildren(
            ...goals.map((g) => {
              const isActive = !g.done && activeGoal === g.id;
              const mainEl = el('span', { class: 'lc-charter-goal-main', text: `${g.done ? '✓ ' : '○ '}${g.label}` });
              const tipEl = el('small', { class: 'lc-charter-goal-tip', text: g.tip });
              if (g.done) {
                return el('li', { class: 'lc-charter-goal lc-done' }, [mainEl, tipEl]);
              }
              const ctaEl = el('span', {
                class: 'lc-charter-goal-cta',
                text: isActive ? t('Planned') : t('Auto-Plan'),
              });
              const headEl = el('span', { class: 'lc-charter-goal-head' }, [mainEl, ctaEl]);
              return el('li', { class: 'lc-charter-goal' }, [
                el(
                  'button',
                  {
                    class: isActive ? 'lc-charter-goal-btn lc-active' : 'lc-charter-goal-btn',
                    attrs: {
                      type: 'button',
                      'data-charter-goal': g.id,
                      'aria-pressed': String(isActive),
                      title: t('Click to plan build area, preview 3D blueprint, and auto-build'),
                    },
                    on: { click: () => opts.onSelectGoal?.(g.id) },
                  },
                  [headEl, tipEl],
                ),
              ]);
            }),
          );
        }
        if (latestNoticeText) {
          noticeEl.textContent = latestNoticeText;
          setHidden(noticeEl, false);
        } else {
          setHidden(noticeEl, true);
        }
      }

      const outcome = bridge.getOutcome();
      if (outcome === 'playing') {
        dismissedOutcome = null;
        renderedOutcome = 'playing';
        setHidden(modalEl, true);
        return;
      }
      if (dismissedOutcome === outcome) {
        setHidden(modalEl, true);
        return;
      }

      setHidden(modalEl, false);
      if (renderedOutcome !== outcome) {
        renderedOutcome = outcome;
        if (outcome === 'victory') {
          modalTitle.textContent = t('Royal Charter Granted!');
          modalDesc.textContent = t(
            'Your island prospered with {pop} citizens and {florins} florins.',
            { pop: summary.population, florins: st.florins },
          );
          restartBtn.textContent = t('Start New Charter');
          modalActions.replaceChildren(sandboxBtn, restartBtn, closeModalBtn);
        } else {
          modalTitle.textContent = t('Charter Revoked');
          modalDesc.textContent = t('The settlement could not endure. Morale fell or the island was abandoned.');
          restartBtn.textContent = t('Try Again');
          modalActions.replaceChildren(restartBtn, sandboxBtn);
        }
      } else if (outcome === 'victory') {
        modalDesc.textContent = t(
          'Your island prospered with {pop} citizens and {florins} florins.',
          { pop: summary.population, florins: st.florins },
        );
      }
    },
    dispose() {
      unsubNotice?.();
      unsubNotice = null;
      subscribedBridge = null;
      scrollEl.remove();
      modalEl.remove();
    },
  };

  api.update();
  return api;
}
