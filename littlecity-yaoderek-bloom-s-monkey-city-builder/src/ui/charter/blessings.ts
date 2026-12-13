// Pause-state 3-choice Lord's Blessing modal and localization helpers for Little Harbor Charter.
// Strictly uses el() + textContent (zero innerHTML concatenation) and static literal t('...') keys.

import { t } from '@/i18n';
import type { CharterBridge } from '@/life/economy/bridge';
import {
  getBlessingDef,
  type BlessingId,
  type BlessingSchool,
} from '@/world/blessings';
import { el } from '../dom';

export interface CharterBlessingsModalOptions {
  readonly root: HTMLElement;
  readonly getBridge: () => CharterBridge | null;
  readonly onChosen?: (id: BlessingId) => void;
  readonly onToast?: (msg: string) => void;
}

export interface CharterBlessingsModal {
  readonly modalEl: HTMLElement;
  hasOpenModal(): boolean;
  closeOnEscape(): boolean;
  openPending(): void;
  reset(): void;
  update(): void;
  dispose(): void;
}

function setHidden(node: HTMLElement, hidden: boolean): void {
  if (hidden) node.setAttribute('hidden', '');
  else node.removeAttribute('hidden');
}

export function blessingSchoolLabel(school: BlessingSchool): string {
  switch (school) {
    case 'volley':
      return t('Arrow Volley');
    case 'gold_cannon':
      return t('Golden Artillery');
    case 'sacred_monument':
      return t('Sacred Monument');
  }
}

export function blessingTitle(id: BlessingId): string {
  switch (id) {
    case 'twin_volley':
      return t('Twin Arrow Volley');
    case 'tempered_hullbreaker':
      return t('Tempered Hullbreakers');
    case 'eagle_watch':
      return t('Eagle-Eye Ramparts');
    case 'blood_bounty':
      return t('Double Plunder Bounty');
    case 'heavy_blast_cannon':
      return t('Heavy Blast Shells');
    case 'gilded_barrage':
      return t('Gilded Rapid Cannon');
    case 'bazaar_mint':
      return t('Golden Bazaar Mint');
    case 'trade_leverage':
      return t('Maritime Trade Leverage');
    case 'monument_resonance':
      return t('Monument Resonance');
    case 'bell_conversion':
      return t('Sacred Bell Conversion');
    case 'rapid_districts':
      return t('Rapid District Growth');
    case 'sacred_sanctuary':
      return t('Sacred Sanctuary');
  }
}

export function blessingDesc(id: BlessingId): string {
  switch (id) {
    case 'twin_volley':
      return t('Watchtowers & lighthouses fire +1 extra arrow per salvo and +15% arrow rate.');
    case 'tempered_hullbreaker':
      return t('Arrows deal 200% damage to pirate ships (+35% dmg) and towers target ships.');
    case 'eagle_watch':
      return t('+40% tower & lighthouse arrow range and +45% arrow fire rate.');
    case 'blood_bounty':
      return t('2× florins loot from defeating raiders & sinking ships; +50% wave clear bonus.');
    case 'heavy_blast_cannon':
      return t('2× cannon blast splash radius and +60% cannonball damage.');
    case 'gilded_barrage':
      return t('+50% cannon fire rate and +1 bonus cannonball per salvo.');
    case 'bazaar_mint':
      return t('2× florins from retail stalls, shops, and dusk market taxes.');
    case 'trade_leverage':
      return t('+60% harbor trade & import yields and 2× surplus food export florins.');
    case 'monument_resonance':
      return t('Castle, Cathedral & Market monument scaling +50% (max cap raised to 4.5×).');
    case 'bell_conversion':
      return t('War bell & defeated pirates convert raiders into town citizens.');
    case 'rapid_districts':
      return t('+2 residential & +2 agro dawn growth, -15 morale threshold, and +8 pop cap.');
    case 'sacred_sanctuary':
      return t('+5 dawn morale, 1.5× morale gains, and -50% Keep & Upgrades upkeep.');
  }
}

export function createCharterBlessingsModal(
  opts: CharterBlessingsModalOptions,
): CharterBlessingsModal {
  let dismissedSig: string | null = null;
  let renderedSig = '';

  const titleEl = el('h2', {
    class: 'lc-charter-modal-title',
    text: t("Lord's Blessing — Choose 1 Relic"),
  });
  const pauseNoteEl = el('p', {
    class: 'lc-charter-blessing-sub',
    text: t('Paused · Choose a relic to shape your island build:'),
  });
  const queueBadgeEl = el('span', {
    class: 'lc-charter-blessing-queue',
    attrs: { hidden: '' },
  });
  const closeBtn = el('button', {
    class: 'lc-charter-guide-close',
    text: '×',
    attrs: {
      type: 'button',
      'aria-label': t('Close'),
      'data-charter-blessing-close': 'true',
    },
    on: {
      click: () => {
        api.closeOnEscape();
      },
    },
  });

  const cardsRowEl = el('div', {
    class: 'lc-charter-blessing-cards',
    attrs: { 'data-charter-blessing-cards': 'true' },
  });

  const laterBtn = el('button', {
    class: 'lc-charter-btn',
    text: t('Choose Later (Esc)'),
    attrs: { type: 'button', 'data-charter-blessing-later': 'true' },
    on: {
      click: () => {
        api.closeOnEscape();
      },
    },
  });

  const cardDialog = el(
    'div',
    {
      class: 'lc-card lc-charter-blessing-modal',
      attrs: {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t("Lord's Blessing"),
        'data-ui': 'charter-blessings-dialog',
      },
    },
    [
      el('div', { class: 'lc-charter-res-head' }, [titleEl, queueBadgeEl, closeBtn]),
      pauseNoteEl,
      cardsRowEl,
      el('div', { class: 'lc-charter-blessing-foot' }, [laterBtn]),
    ],
  );

  const modalEl = el(
    'div',
    {
      class: 'lc-charter-modal-backdrop lc-charter-blessing-backdrop',
      attrs: { 'data-ui': 'charter-blessings-modal', hidden: '' },
    },
    [cardDialog],
  );

  opts.root.append(modalEl);

  const pickBlessing = (id: BlessingId): void => {
    const bridge = opts.getBridge();
    if (!bridge?.chooseBlessing) return;
    if (bridge.chooseBlessing(id)) {
      dismissedSig = null;
      renderedSig = '';
      opts.onToast?.(t('Blessed! {name} activated.', { name: blessingTitle(id) }));
      opts.onChosen?.(id);
      api.update();
    }
  };

  const renderCards = (offer: readonly BlessingId[]): void => {
    cardsRowEl.replaceChildren(
      ...offer.map((id) => {
        const def = getBlessingDef(id);
        return el(
          'button',
          {
            class: `lc-charter-blessing-card lc-school-${def.school}`,
            attrs: {
              type: 'button',
              'data-charter-blessing-pick': id,
              'data-blessing-school': def.school,
            },
            on: { click: () => pickBlessing(id) },
          },
          [
            el('div', { class: 'lc-charter-blessing-card-head' }, [
              el('span', { class: 'lc-charter-blessing-icon', text: def.icon, attrs: { 'aria-hidden': 'true' } }),
              el('span', { class: 'lc-charter-blessing-school', text: blessingSchoolLabel(def.school) }),
            ]),
            el('strong', { class: 'lc-charter-blessing-name', text: blessingTitle(id) }),
            el('span', { class: 'lc-charter-blessing-desc', text: blessingDesc(id) }),
            el('span', { class: 'lc-charter-blessing-cta', text: t('Choose Blessing') }),
          ],
        );
      }),
    );
  };

  const api: CharterBlessingsModal = {
    modalEl,
    hasOpenModal: () => !modalEl.hasAttribute('hidden'),
    closeOnEscape() {
      if (modalEl.hasAttribute('hidden')) return false;
      dismissedSig = renderedSig || 'dismissed';
      setHidden(modalEl, true);
      return true;
    },
    openPending() {
      dismissedSig = null;
      api.update();
    },
    reset() {
      dismissedSig = null;
      renderedSig = '';
      setHidden(modalEl, true);
    },
    update() {
      const bridge = opts.getBridge();
      if (!bridge || bridge.getState().mode !== 'charter') {
        dismissedSig = null;
        renderedSig = '';
        setHidden(modalEl, true);
        return;
      }

      const status = bridge.getBlessingsStatus?.();
      const offer = status?.pendingOffer;
      if (!status || !offer || offer.length === 0) {
        dismissedSig = null;
        renderedSig = '';
        setHidden(modalEl, true);
        return;
      }

      const sig = `${status.pendingCount}|${offer.join(',')}`;
      if (dismissedSig === sig) {
        setHidden(modalEl, true);
        return;
      }

      if (sig !== renderedSig) {
        renderedSig = sig;
        renderCards(offer);
      }
      if (status.pendingCount > 1) {
        queueBadgeEl.textContent = t('Pending choices: {n}', { n: status.pendingCount });
        setHidden(queueBadgeEl, false);
      } else {
        setHidden(queueBadgeEl, true);
      }
      setHidden(modalEl, false);
    },
    dispose() {
      modalEl.remove();
    },
  };

  api.update();
  return api;
}
