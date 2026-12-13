// Hover/selected tray piece economic encyclopedia card for Charter mode.
// Strictly uses el() + textContent (zero innerHTML concatenation) and static literal t('...') keys.

import { t } from '@/i18n';
import { ECONOMY, blockCost, floorCost } from '@/style/economy';
import { el } from '../dom';
import { isFloorPiece, isLandTool, isToolId, trayItem, type ItemId } from '../pieces';
import type { Tray } from '../tray';

export interface PieceEconomyInfo {
  readonly title: string;
  readonly cost: string;
  readonly role: string;
  readonly recipe: string;
}

function formatItemCost(id: ItemId): string {
  if (isToolId(id)) return t('Cost: Free tool');
  if (isLandTool(id)) {
    return t('Cost: {mat} timber / level (non-refundable)', { mat: ECONOMY.costTerrainPerLevel });
  }
  if (isFloorPiece(id)) {
    return t('Cost: {mat} timber / tile', { mat: floorCost(id).materials });
  }
  const c = blockCost(id);
  if (c.florins > 0) {
    return t('Cost: {mat} timber + {fl} florins', { mat: c.materials, fl: c.florins });
  }
  return t('Cost: {mat} timber', { mat: c.materials });
}

/** Return Charter economic role, cost, and spatial recipe guidance for any tray item. */
export function pieceEconomyInfo(id: ItemId): PieceEconomyInfo {
  const title = trayItem(id).label;
  const cost = formatItemCost(id);

  switch (id) {
    case 'auto':
      return {
        title,
        cost,
        role: t('Resolves contextually into houses, docks, arches, or towers.'),
        recipe: t('Quick builder: places houses on open land or piers over water.'),
      };
    case 'house':
      return {
        title,
        cost,
        role: t('Houses citizens; 2+ storey houses or clusters expand food & timber storage.'),
        recipe: t('Combo: Farm cluster → Barn (+80 Food Cap) · Quay + 2F House → Warehouse (+120 Food/+150 Timber).'),
      };
    case 'tower':
      return {
        title,
        cost,
        role: t('Acts as a coastal Watchtower (early warning & -25% raid duration).'),
        recipe: t('Combo: Short Tower + 1F House → Smithy (-15% Timber) · Tall Towers + Walls → Keep (+Defense).'),
      };
    case 'lighthouse':
      return {
        title,
        cost,
        role: t('Spots incoming raiders early and halves fire morale loss (-50%).'),
        recipe: t('Combo: Lighthouse + Keep → Fortified Coastal Defense.'),
      };
    case 'arch':
      return {
        title,
        cost,
        role: t('Spans roads or water to connect islands and raise walkable bridges.'),
        recipe: t('Combo: Connects isolated plateaus so citizens & carts reach docks and shops.'),
      };
    case 'dock':
      return {
        title,
        cost,
        role: t('Extends piers and deep-water quays over open sea tiles.'),
        recipe: t('Combo: 3+ Pier tiles + Stall → Winter Fishery (+3 Food/trip) · Deep Quay + 2F Warehouse → Trade Carts.'),
      };
    case 'marble':
      return {
        title,
        cost,
        role: t('Monument masonry for grand cathedrals and fortified stone keeps.'),
        recipe: t('Combo: Chapel + Steeple or Keep fulfills Act 4 Royal Charter landmark.'),
      };
    case 'pillar':
      return {
        title,
        cost,
        role: t('Architectural support column for colonnades, halls, and bridges.'),
        recipe: t('Combo: Pairs with arches, plazas, and cathedral facades.'),
      };
    case 'stairs':
      return {
        title,
        cost,
        role: t('Connects 1-level height steps so citizens never get stuck.'),
        recipe: t('Tip: Laying Path across both ends of a 1-step cliff also carves stairs automatically.'),
      };
    case 'windmill':
      return {
        title,
        cost,
        role: t('Mills grain to boost bread output from +2 to +6 food per delivery.'),
        recipe: t('Combo: Windmill + Shop/Inn/Stall → Staple Bread Chain (+6 Food/trip).'),
      };
    case 'path':
      return {
        title,
        cost,
        role: t('Links house doors to workplaces, wells, and piers; auto-carves 1-step stairs.'),
        recipe: t('Essential: Open house doorways prevent shut-in workers and -3 daily morale loss.'),
      };
    case 'plaza':
      return {
        title,
        cost,
        role: t('Hosts festivals (+10 morale) and anchors bustling market squares.'),
        recipe: t('Combo: 3×3 Plaza + 2 Stalls on outer edge → Market Square (2× Retail +15 Tax).'),
      };
    case 'field':
      return {
        title,
        cost,
        role: t('Marks open town lawns and sports fields for citizen leisure.'),
        recipe: t('Combo: Pairs with parks and windmills to frame village green.'),
      };
    case 'fence':
      return {
        title,
        cost,
        role: t('Light wooden boundary; avoid blocking house front doors.'),
        recipe: t('Combo: Frames farms, gardens, and pastures cheaply (1 timber).'),
      };
    case 'wall':
      return {
        title,
        cost,
        role: t('Stone curtain wall for fortifying coastal castles and keeps.'),
        recipe: t('Combo: Enclose Keep + Towers to strengthen coastal fortress.'),
      };
    case 'stall':
      return {
        title,
        cost,
        role: t('Sells bread or fish (+2F retail, +4F on market days) and distributes food.'),
        recipe: t('Combo: Near Pier → Fish Stall · Beside 3×3 Plaza → Market Day (+15 Tax) · Near Mill → Bakery.'),
      };
    case 'tree':
      return {
        title,
        cost,
        role: t('Forestry reserve: every 3 trees yield +1 timber at dawn (max +4/day).'),
        recipe: t('Regrows naturally on grass in non-winter dawns when < 18 trees exist.'),
      };
    case 'garden':
      return {
        title,
        cost,
        role: t('Kitchen garden: every 2 tiles yield +1 food (max +6) and +1 morale (max +3) at dawn.'),
        recipe: t('Cheap passive food + morale buffer that requires zero worker errands.'),
      };
    case 'fountain':
      return {
        title,
        cost,
        role: t('Fresh water well: citizens drawing water lift morale (+1, up to +5/day).'),
        recipe: t('Required for Act 1 Harbor Foothold and enables town fire brigade.'),
      };
    case 'raise':
      return {
        title,
        cost,
        role: t('Raises terrain 1 level to create building plateaus or piers.'),
        recipe: t('Tip: Connect 1-level steps with Path to carve stairs cleanly.'),
      };
    case 'dig':
      return {
        title,
        cost,
        role: t('Lowers terrain 1 level; digging to 0 creates shallow coastal water.'),
        recipe: t('Use carefully near cliffs to carve shallow beaches for docks.'),
      };
    case 'level':
      return {
        title,
        cost,
        role: t('Flattens terrain to the clicked height for 3×3 plazas or neighborhoods.'),
        recipe: t('Best tool for preparing flat connected land before placing plazas.'),
      };
    case 'change':
      return {
        title,
        cost,
        role: t('Cycles existing block kind or rotates stairs without extra blueprint fee.'),
        recipe: t('Use in draft mode to adjust silhouettes freely before committing.'),
      };
    case 'paint':
      return {
        title,
        cost,
        role: t('Recolours blocks freely to unify or separate merged buildings.'),
        recipe: t('Tip: Different colours keep adjacent blocks from merging into one structure.'),
      };
    case 'erase':
      return {
        title,
        cost,
        role: t('Clears doorway obstacles, chops native trees, or demolishes for 50% timber refund.'),
        recipe: t('Emergency timber source: chopping native trees refunds 50% timber.'),
      };
    case 'torch':
    case 'bomb':
    case 'nuke':
    case 'raid':
    case 'mallet':
    case 'hand':
    case 'ufo':
    case 'mend':
      return {
        title,
        cost,
        role: t('Sandbox mischief tool (disabled in Charter mode).'),
        recipe: t('Switch to Sandbox mode to experiment freely.'),
      };
  }
}

export interface CharterPieceCardOptions {
  readonly root: HTMLElement;
  readonly tray: Tray;
  readonly isCharter: () => boolean;
  readonly isDraftOpen: () => boolean;
  readonly isGuideOpen?: () => boolean;
}

export interface CharterPieceCard {
  readonly el: HTMLElement;
  update(): void;
  dispose(): void;
}

export function createCharterPieceCard(opts: CharterPieceCardOptions): CharterPieceCard {
  let hoveredItem: ItemId | null = null;
  let lastKey = '';

  const titleEl = el('span', { class: 'lc-charter-piece-title' });
  const costEl = el('span', { class: 'lc-charter-piece-cost' });
  const roleEl = el('div', { class: 'lc-charter-piece-role' });
  const recipeEl = el('div', { class: 'lc-charter-piece-recipe' });

  const cardEl = el(
    'div',
    {
      class: 'lc-card lc-charter-piece-card',
      attrs: { 'data-ui': 'charter-piece-card', role: 'note', hidden: '' },
    },
    [el('div', { class: 'lc-charter-piece-head' }, [titleEl, costEl]), roleEl, recipeEl],
  );

  opts.root.append(cardEl);

  const update = (): void => {
    const active = opts.isCharter();
    const item = hoveredItem ?? (opts.tray.state.idle ? null : opts.tray.state.item);
    if (!active || item === null) {
      lastKey = '';
      cardEl.setAttribute('hidden', '');
      return;
    }

    const draftOpen = opts.isDraftOpen();
    const guideOpen = opts.isGuideOpen?.() ?? false;
    cardEl.removeAttribute('hidden');
    cardEl.classList.toggle('lc-above-draft', draftOpen);
    cardEl.classList.toggle('lc-above-guide', guideOpen);
    cardEl.classList.toggle('lc-compact', draftOpen || guideOpen);

    const key = item;
    if (lastKey === key) return;
    lastKey = key;

    const info = pieceEconomyInfo(item);
    cardEl.setAttribute('data-piece-card-item', item);
    titleEl.textContent = info.title;
    costEl.textContent = info.cost;
    roleEl.textContent = info.role;
    recipeEl.textContent = info.recipe;
  };

  const offHover = opts.tray.onHover((item) => {
    hoveredItem = item;
    update();
  });
  const offChange = opts.tray.onChange(() => {
    update();
  });

  update();

  return {
    el: cardEl,
    update,
    dispose() {
      offHover();
      offChange();
      cardEl.remove();
    },
  };
}
