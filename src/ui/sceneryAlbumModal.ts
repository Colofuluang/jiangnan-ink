import {
  formatSceneryFoundTime,
  getSceneHintVisibility,
  GridCoord,
  SCENERY_CATALOG,
  SceneDefinition,
  SceneHit,
  SceneId,
  ScenerySaveData,
  UNREVEALED_HINT_PLACEHOLDER,
} from '../scenery';
import type { TimeOfDay } from '../style/palette';

export interface SceneryAlbumData {
  readonly save: ScenerySaveData;
  readonly activeHits: readonly SceneHit[];
}

export interface SceneryAlbumModalCallbacks {
  readonly getAlbumData: () => SceneryAlbumData;
  readonly onGoToAnchor: (sceneId: SceneId, anchor: GridCoord) => void;
}

export interface SceneryAlbumModalController {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  setTheme: (timeOfDay: TimeOfDay) => void;
  refresh: () => void;
  dispose: () => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Creates a minimalist ink-wash silhouette emblem (pure SVG DOM, zero innerHTML)
 * for unfound scenery cards in the album.
 */
function createSilhouetteEmblem(sceneId: SceneId): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 42');
  svg.setAttribute('width', '64');
  svg.setAttribute('height', '42');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('ink-album-silhouette-svg');

  const addPath = (d: string, opacity = '0.55', strokeOnly = false): void => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    if (strokeOnly) {
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.8');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
    } else {
      path.setAttribute('fill', 'currentColor');
    }
    path.setAttribute('opacity', opacity);
    svg.appendChild(path);
  };

  // Waterline baseline shared across Jiangnan motifs
  addPath('M4 35 Q18 32 32 35 T60 35', '0.32', true);

  if (sceneId === 'islet-pagoda-dusk') {
    addPath('M32 5 L25 13 H39 Z M24 17 H40 L37 13 H27 Z M22 23 H42 L39 17 H25 Z M20 31 H44 L41 23 H23 Z', '0.45');
  } else if (sceneId === 'bridge-willow-stream' || sceneId === 'zigzag-lotus-breeze' || sceneId === 'misty-flat-bridge') {
    addPath('M8 33 Q32 13 56 33', '0.48', true);
    addPath('M12 33 Q32 21 52 33', '0.28', true);
  } else if (sceneId === 'bamboo-rock-pavilion') {
    addPath('M18 19 L32 10 L46 19 Z', '0.45');
    addPath('M23 19 V32 M41 19 V32', '0.45', true);
    addPath('M11 33 Q12 20 14 12 M52 33 Q51 22 49 14', '0.34', true);
  } else if (sceneId === 'night-dock-lantern' || sceneId === 'moonlit-canal-houses') {
    addPath('M12 29 H36 V20 L24 13 L12 20 Z', '0.42');
    addPath('M47 16 A6 6 0 1 0 53 23 A4.5 4.5 0 1 1 47 16 Z', '0.45');
  } else {
    addPath('M10 28 Q22 14 34 22 T56 26 L56 33 L10 33 Z', '0.32');
    addPath('M20 22 L32 13 L44 22', '0.5', true);
  }

  return svg;
}

/**
 * Xuan-paper / night-ink adaptive 《景谱》 Scenery Album modal.
 * - Desktop (>760px): two-page open-book spread (left leaf: 1~6, right leaf: 7~12).
 * - Mobile (<=760px, e.g. 390x844): single-column scrollable sheet.
 * - All user-visible text rendered strictly via textContent (zero innerHTML).
 * - Escape & backdrop click close, IME & global shortcut guard, clean dispose().
 */
export function createSceneryAlbumModal(
  container: HTMLElement,
  initialTheme: TimeOfDay,
  callbacks: SceneryAlbumModalCallbacks,
): SceneryAlbumModalController {
  const cleanups: Array<() => void> = [];
  const bind = <K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
  ): void => {
    el.addEventListener(type, handler);
    cleanups.push(() => el.removeEventListener(type, handler));
  };

  let visible = false;
  let isComposing = false;

  const overlay = document.createElement('div');
  overlay.className = 'ink-album-overlay';
  overlay.dataset.theme = initialTheme;
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'ink-album-modal-title');

  const book = document.createElement('div');
  book.className = 'ink-album-book';

  const inner = document.createElement('div');
  inner.className = 'ink-album-book-inner';

  // Header
  const header = document.createElement('div');
  header.className = 'ink-album-header';

  const headingWrap = document.createElement('div');
  headingWrap.className = 'ink-album-heading';

  const sealMark = document.createElement('span');
  sealMark.className = 'ink-album-header-seal';
  sealMark.textContent = '景谱';

  const titleGroup = document.createElement('div');
  const titleEl = document.createElement('h2');
  titleEl.id = 'ink-album-modal-title';
  titleEl.className = 'ink-album-title';
  titleEl.textContent = '一隅江南 · 景谱册页';

  const progressEl = document.createElement('p');
  progressEl.className = 'ink-album-progress';

  titleGroup.appendChild(titleEl);
  titleGroup.appendChild(progressEl);
  headingWrap.appendChild(sealMark);
  headingWrap.appendChild(titleGroup);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ink-btn ink-btn-compact ink-album-close';
  closeBtn.textContent = '合册';
  closeBtn.setAttribute('aria-label', '关闭景谱册页');

  header.appendChild(headingWrap);
  header.appendChild(closeBtn);

  // Two-page spread container (collapses to single column on mobile <= 760px)
  const spread = document.createElement('div');
  spread.className = 'ink-album-spread';

  const leftPage = document.createElement('section');
  leftPage.className = 'ink-album-page ink-album-page-left';
  leftPage.setAttribute('aria-label', '景谱上卷');

  const spine = document.createElement('div');
  spine.className = 'ink-album-spine';
  spine.setAttribute('aria-hidden', 'true');

  const rightPage = document.createElement('section');
  rightPage.className = 'ink-album-page ink-album-page-right';
  rightPage.setAttribute('aria-label', '景谱下卷');

  spread.appendChild(leftPage);
  spread.appendChild(spine);
  spread.appendChild(rightPage);

  inner.appendChild(header);
  inner.appendChild(spread);
  book.appendChild(inner);
  overlay.appendChild(book);
  container.appendChild(overlay);

  const buildCard = (
    def: SceneDefinition,
    index: number,
    data: SceneryAlbumData,
    activeAnchorById: ReadonlyMap<SceneId, GridCoord>,
  ): HTMLElement => {
    const foundRecord = Object.prototype.hasOwnProperty.call(data.save.found, def.id)
      ? data.save.found[def.id]
      : undefined;
    const isFound = Boolean(foundRecord);
    const hintState = getSceneHintVisibility(data.save, def.id);
    const hasHint = hintState === 'hinted';
    const activeAnchor = activeAnchorById.get(def.id);

    const card = document.createElement('article');
    card.className = isFound
      ? 'ink-album-card is-found'
      : `ink-album-card is-unfound ${hasHint ? 'is-hinted' : 'is-unhinted'}`;
    card.dataset.sceneId = def.id;
    card.dataset.hintState = hintState;

    const topRow = document.createElement('div');
    topRow.className = 'ink-album-card-top';

    const indexSpan = document.createElement('span');
    indexSpan.className = 'ink-album-card-index';
    indexSpan.textContent = `景${String(index + 1).padStart(2, '0')}`;

    const nameEl = document.createElement('h3');
    nameEl.className = 'ink-album-card-name';
    nameEl.textContent = isFound ? def.name : '未得之景';

    const statusBadge = document.createElement('span');
    statusBadge.className = 'ink-album-card-badge';
    if (isFound) {
      statusBadge.textContent = activeAnchor ? '现景 · 已录' : '已收录';
    } else if (hasHint) {
      statusBadge.textContent = '已得线索';
    } else {
      statusBadge.textContent = '待寻';
    }

    topRow.appendChild(indexSpan);
    topRow.appendChild(nameEl);
    topRow.appendChild(statusBadge);
    card.appendChild(topRow);

    if (isFound && foundRecord) {
      const poemWrap = document.createElement('div');
      poemWrap.className = 'ink-album-card-poem';
      const line1 = document.createElement('span');
      line1.textContent = def.poem[0];
      const line2 = document.createElement('span');
      line2.textContent = def.poem[1];
      poemWrap.appendChild(line1);
      poemWrap.appendChild(line2);
      card.appendChild(poemWrap);

      const bottomRow = document.createElement('div');
      bottomRow.className = 'ink-album-card-foot';

      const timeEl = document.createElement('span');
      timeEl.className = 'ink-album-card-time';
      timeEl.textContent = `初得 · ${formatSceneryFoundTime(foundRecord.at)}`;

      const gotoBtn = document.createElement('button');
      gotoBtn.type = 'button';
      gotoBtn.className = 'ink-btn ink-btn-compact ink-album-goto';
      gotoBtn.dataset.sceneGoto = def.id;
      gotoBtn.textContent = '前往';
      const targetAnchor = activeAnchor ?? foundRecord.anchor;
      gotoBtn.setAttribute('aria-label', `前往${def.name}`);
      gotoBtn.addEventListener('click', () => {
        close();
        callbacks.onGoToAnchor(def.id, targetAnchor);
      });

      bottomRow.appendChild(timeEl);
      bottomRow.appendChild(gotoBtn);
      card.appendChild(bottomRow);
    } else {
      const silhouetteRow = document.createElement('div');
      silhouetteRow.className = 'ink-album-unfound-body';

      const emblemWrap = document.createElement('div');
      emblemWrap.className = 'ink-album-silhouette-wrap';
      emblemWrap.appendChild(createSilhouetteEmblem(def.id));

      const hintEl = document.createElement('p');
      hintEl.className = hasHint
        ? 'ink-album-card-hint is-revealed'
        : 'ink-album-card-hint is-placeholder';
      hintEl.textContent = hasHint ? def.hint : UNREVEALED_HINT_PLACEHOLDER;

      silhouetteRow.appendChild(emblemWrap);
      silhouetteRow.appendChild(hintEl);
      card.appendChild(silhouetteRow);
    }

    return card;
  };

  const renderPages = (): void => {
    const data = callbacks.getAlbumData();
    const total = SCENERY_CATALOG.length;
    const foundCount = Object.keys(data.save.found).length;
    const revealedUnfoundCount = SCENERY_CATALOG.filter(
      (def) => getSceneHintVisibility(data.save, def.id) === 'hinted',
    ).length;
    const activeUnique = new Set(data.activeHits.map((h) => h.sceneId)).size;
    progressEl.textContent =
      revealedUnfoundCount > 0
        ? `已收录 ${foundCount} / ${total} 景 · 已得线索 ${revealedUnfoundCount} 条 · 现景 ${activeUnique} 处`
        : `已收录 ${foundCount} / ${total} 景 · 当前画卷现景 ${activeUnique} 处`;

    const activeAnchorById = new Map<SceneId, GridCoord>();
    for (const hit of data.activeHits) {
      if (!activeAnchorById.has(hit.sceneId)) {
        activeAnchorById.set(hit.sceneId, hit.anchor);
      }
    }

    while (leftPage.firstChild) leftPage.removeChild(leftPage.firstChild);
    while (rightPage.firstChild) rightPage.removeChild(rightPage.firstChild);

    const splitIdx = Math.ceil(total / 2);
    for (let i = 0; i < total; i += 1) {
      const def = SCENERY_CATALOG[i];
      if (!def) continue;
      const card = buildCard(def, i, data, activeAnchorById);
      if (i < splitIdx) {
        leftPage.appendChild(card);
      } else {
        rightPage.appendChild(card);
      }
    }
  };

  const open = (): void => {
    visible = true;
    overlay.hidden = false;
    renderPages();
    window.requestAnimationFrame(() => {
      closeBtn.focus();
    });
  };

  const close = (): void => {
    visible = false;
    overlay.hidden = true;
  };

  const refresh = (): void => {
    if (visible) {
      renderPages();
    }
  };

  bind(closeBtn, 'click', close);
  bind(overlay, 'click', (event) => {
    if (event.target === overlay) {
      close();
    }
  });

  const onCompositionStart = (): void => {
    isComposing = true;
  };
  const onCompositionEnd = (): void => {
    isComposing = false;
  };

  const onWindowKeyDown = (event: KeyboardEvent): void => {
    if (!visible) {
      return;
    }
    if (isComposing || event.isComposing || event.repeat) {
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.code === 'Space') {
      const target = event.target;
      const isInteractive =
        target instanceof HTMLElement &&
        (target.tagName === 'BUTTON' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (!isInteractive) {
        event.preventDefault();
      }
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onWindowKeyDown, true);

  return {
    open,
    close,
    isOpen: () => visible,
    setTheme: (timeOfDay: TimeOfDay) => {
      overlay.dataset.theme = timeOfDay;
    },
    refresh,
    dispose: () => {
      for (const fn of cleanups) {
        fn();
      }
      window.removeEventListener('compositionstart', onCompositionStart);
      window.removeEventListener('compositionend', onCompositionEnd);
      window.removeEventListener('keydown', onWindowKeyDown, true);
      overlay.remove();
    },
  };
}
