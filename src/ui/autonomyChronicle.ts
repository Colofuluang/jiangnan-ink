import type { AutonomyChronicleEntry } from '../autonomy/chronicle';
import {
  GROUND_LURE_ORDER,
  GROUND_LURE_SPECS,
  GroundLureKind,
} from '../autonomy/intervention';
import type { TimeOfDay } from '../style/palette';

export interface AutonomyChronicleViewState {
  readonly visible: boolean;
  readonly timeOfDay: TimeOfDay;
  readonly waterwayLabel: string;
  readonly step: number;
  readonly chapterLabel: string;
  readonly statusText: string;
  readonly audioEnabled: boolean;
  readonly paused: boolean;
  readonly inspirationActive: boolean;
  readonly armedLureKind: GroundLureKind | null;
  readonly activeLureKind: GroundLureKind | null;
  readonly entries: readonly AutonomyChronicleEntry[];
}

export interface AutonomyChronicleCallbacks {
  readonly onSelectEntry: (entry: AutonomyChronicleEntry) => void;
  readonly onResetWaterway: () => void;
  readonly onStartBlankWaterway: (kind: 'blankWater' | 'blankBank') => void;
  readonly onTogglePaused: () => void;
  readonly onStampToFreeScroll: () => void;
  readonly onShareAutonomyScroll: () => void;
  readonly onToggleAudio: (nextEnabled: boolean) => void;
  readonly onSelectLureKind: (kind: GroundLureKind | null) => void;
  readonly onClearLure: () => void;
  readonly isGlobalShortcutBlocked?: () => boolean;
}

export interface AutonomyChronicleController {
  syncState: (state: AutonomyChronicleViewState) => void;
  setCollapsed: (collapsed: boolean) => void;
  isCollapsed: () => boolean;
  openConfirm: (kind: 'reset' | 'stamp' | 'custom' | null) => void;
  dispose: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Collapsible Xuan-paper「水乡记事」floating panel for Autonomy Mode.
 * - 100% textContent rendering (strict anti-XSS).
 * - Inline double confirmation for「另起水脉」and「拓印至自由画卷」.
 * - Defaults to collapsed on narrow mobile viewports (<= 640px) to guarantee zero overlap.
 */
export function createAutonomyChronicle(
  container: HTMLElement,
  initialState: AutonomyChronicleViewState,
  callbacks: AutonomyChronicleCallbacks,
): AutonomyChronicleController {
  const root = document.createElement('aside');
  root.className = 'ink-chronicle';
  root.setAttribute('aria-label', '水乡记事');

  let collapsed = typeof window !== 'undefined' ? window.innerWidth <= 640 : false;
  let pendingConfirm: 'reset' | 'stamp' | 'custom' | null = null;
  let audioEnabled = initialState.audioEnabled;
  let paused = initialState.paused;
  let armedLureKind: GroundLureKind | null = initialState.armedLureKind;
  let isComposing = false;
  let lastEntriesRef: readonly AutonomyChronicleEntry[] | null = null;
  let activeEntryId: string | null = null;
  const cleanups: Array<() => void> = [];

  const bindClick = (el: HTMLElement, fn: () => void): void => {
    el.addEventListener('click', fn);
    cleanups.push(() => el.removeEventListener('click', fn));
  };

  // Collapsed pill toggle
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'ink-chronicle-toggle';
  toggleBtn.dataset.action = 'toggle-chronicle';
  root.appendChild(toggleBtn);

  // Expanded Xuan-paper body
  const card = document.createElement('div');
  card.className = 'ink-chronicle-card';

  const header = document.createElement('div');
  header.className = 'ink-chronicle-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'ink-chronicle-title-wrap';

  const titleEl = document.createElement('span');
  titleEl.className = 'ink-chronicle-title';
  titleEl.textContent = '水乡记事';

  const metaEl = document.createElement('span');
  metaEl.className = 'ink-chronicle-meta';

  titleWrap.appendChild(titleEl);
  titleWrap.appendChild(metaEl);

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'ink-btn ink-chronicle-collapse';
  collapseBtn.dataset.action = 'collapse-chronicle';
  collapseBtn.textContent = '收起';

  header.appendChild(titleWrap);
  header.appendChild(collapseBtn);
  card.appendChild(header);

  // Live artisan status line
  const statusEl = document.createElement('div');
  statusEl.className = 'ink-chronicle-status';
  card.appendChild(statusEl);

  // Micro-intervention ground lure row (桥渡 / 茶市 / 园林引子)
  const lureRow = document.createElement('div');
  lureRow.className = 'ink-chronicle-lures';

  const lureLabel = document.createElement('span');
  lureLabel.className = 'ink-chronicle-lure-label';
  lureLabel.textContent = '点地引子';
  lureRow.appendChild(lureLabel);

  const lureButtons = new Map<GroundLureKind, HTMLButtonElement>();
  for (const kind of GROUND_LURE_ORDER) {
    const spec = GROUND_LURE_SPECS[kind];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn ink-btn-compact ink-chronicle-lure-btn';
    btn.dataset.action = `arm-lure-${kind}`;
    btn.dataset.lureKind = kind;
    btn.textContent = spec.shortLabel;
    bindClick(btn, () => {
      const next = armedLureKind === kind ? null : kind;
      armedLureKind = next;
      callbacks.onSelectLureKind(next);
    });
    lureRow.appendChild(btn);
    lureButtons.set(kind, btn);
  }

  const clearLureBtn = document.createElement('button');
  clearLureBtn.type = 'button';
  clearLureBtn.className = 'ink-btn ink-btn-compact ink-chronicle-lure-clear';
  clearLureBtn.dataset.action = 'clear-lure';
  clearLureBtn.textContent = '撤引';
  clearLureBtn.hidden = true;
  bindClick(clearLureBtn, () => {
    armedLureKind = null;
    callbacks.onSelectLureKind(null);
    callbacks.onClearLure();
  });
  lureRow.appendChild(clearLureBtn);
  card.appendChild(lureRow);

  // Action row
  const actionRow = document.createElement('div');
  actionRow.className = 'ink-chronicle-actions';

  const audioBtn = document.createElement('button');
  audioBtn.type = 'button';
  audioBtn.className = 'ink-btn ink-btn-compact';
  audioBtn.dataset.action = 'toggle-autonomy-audio';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'ink-btn ink-btn-compact';
  resetBtn.dataset.action = 'autonomy-reset-waterway';
  resetBtn.textContent = '另起水脉';

  const customWaterwayBtn = document.createElement('button');
  customWaterwayBtn.type = 'button';
  customWaterwayBtn.className = 'ink-btn ink-btn-compact';
  customWaterwayBtn.dataset.action = 'autonomy-custom-waterway';
  customWaterwayBtn.textContent = '自绘水系';

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'ink-btn ink-btn-compact ink-chronicle-pause-btn';
  pauseBtn.dataset.action = 'autonomy-toggle-pause';
  pauseBtn.textContent = '暂停营城';

  const stampBtn = document.createElement('button');
  stampBtn.type = 'button';
  stampBtn.className = 'ink-btn ink-btn-compact ink-chronicle-stamp-btn';
  stampBtn.dataset.action = 'autonomy-stamp-free';
  stampBtn.textContent = '拓印至自由画卷';

  const shareBtn = document.createElement('button');
  shareBtn.type = 'button';
  shareBtn.className = 'ink-btn ink-btn-compact';
  shareBtn.dataset.action = 'autonomy-share';
  shareBtn.textContent = '分享画卷';

  actionRow.appendChild(audioBtn);
  actionRow.appendChild(resetBtn);
  actionRow.appendChild(customWaterwayBtn);
  actionRow.appendChild(pauseBtn);
  actionRow.appendChild(stampBtn);
  actionRow.appendChild(shareBtn);
  card.appendChild(actionRow);

  // Inline Xuan-paper confirmation box (for reset waterway / stamp to free scroll)
  const confirmBox = document.createElement('div');
  confirmBox.className = 'ink-chronicle-confirm';
  confirmBox.hidden = true;

  const confirmMsg = document.createElement('p');
  confirmMsg.className = 'ink-chronicle-confirm-msg';

  const confirmBtns = document.createElement('div');
  confirmBtns.className = 'ink-chronicle-confirm-btns';

  const confirmOk = document.createElement('button');
  confirmOk.type = 'button';
  confirmOk.className = 'ink-btn ink-btn-compact ink-chronicle-confirm-ok';
  confirmOk.dataset.action = 'autonomy-confirm-ok';

  const confirmAlt = document.createElement('button');
  confirmAlt.type = 'button';
  confirmAlt.className = 'ink-btn ink-btn-compact ink-chronicle-confirm-ok';
  confirmAlt.dataset.action = 'autonomy-confirm-blank-bank';
  confirmAlt.textContent = '素岸开局';
  confirmAlt.hidden = true;

  const confirmCancel = document.createElement('button');
  confirmCancel.type = 'button';
  confirmCancel.className = 'ink-btn ink-btn-compact';
  confirmCancel.dataset.action = 'autonomy-confirm-cancel';
  confirmCancel.textContent = '取消';

  confirmBtns.appendChild(confirmOk);
  confirmBtns.appendChild(confirmAlt);
  confirmBtns.appendChild(confirmCancel);
  confirmBox.appendChild(confirmMsg);
  confirmBox.appendChild(confirmBtns);
  card.appendChild(confirmBox);

  // Scrollable entries list
  const listEl = document.createElement('div');
  listEl.className = 'ink-chronicle-list';
  listEl.setAttribute('role', 'list');
  card.appendChild(listEl);

  root.appendChild(card);
  container.appendChild(root);

  const renderConfirm = (): void => {
    if (pendingConfirm === null) {
      confirmBox.hidden = true;
      confirmAlt.hidden = true;
      return;
    }
    confirmBox.hidden = false;
    if (pendingConfirm === 'reset') {
      confirmMsg.textContent = '确认另起水脉？将重开一片新水乡，自由营造画卷不受影响。';
      confirmOk.textContent = '确认另起';
      confirmOk.dataset.action = 'autonomy-confirm-ok';
      confirmAlt.hidden = true;
    } else if (pendingConfirm === 'custom') {
      confirmMsg.textContent =
        '选择自绘开局底稿：将替换当前自治水乡，自由画卷不受影响。';
      confirmOk.textContent = '净水开局';
      confirmOk.dataset.action = 'autonomy-confirm-blank-water';
      confirmAlt.hidden = false;
    } else {
      confirmMsg.textContent =
        '确认拓印至自由画卷？将覆盖自由画卷当前视图（可按撤销还原），且不改动景谱。';
      confirmOk.textContent = '确认拓印';
      confirmOk.dataset.action = 'autonomy-confirm-ok';
      confirmAlt.hidden = true;
    }
  };

  const renderCollapsed = (entryCount: number): void => {
    root.classList.toggle('is-collapsed', collapsed);
    toggleBtn.hidden = !collapsed;
    card.hidden = collapsed;
    toggleBtn.textContent = entryCount > 0 ? `水乡记事 · ${entryCount}` : '水乡记事';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  };

  const renderEntries = (entries: readonly AutonomyChronicleEntry[]): void => {
    listEl.textContent = '';
    for (const entry of entries) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ink-chronicle-item';
      btn.setAttribute('role', 'listitem');
      btn.dataset.entryId = entry.id;
      btn.dataset.col = String(entry.col);
      btn.dataset.row = String(entry.row);
      if (entry.id === activeEntryId) {
        btn.classList.add('is-selected');
      }

      const tagSpan = document.createElement('span');
      tagSpan.className = `ink-chronicle-tag is-${entry.kind}`;
      tagSpan.textContent = entry.tag;

      const textSpan = document.createElement('span');
      textSpan.className = 'ink-chronicle-text';
      textSpan.textContent = entry.text;

      btn.appendChild(tagSpan);
      btn.appendChild(textSpan);
      btn.addEventListener('click', () => {
        activeEntryId = entry.id;
        for (const child of listEl.children) {
          child.classList.toggle(
            'is-selected',
            (child as HTMLElement).dataset.entryId === entry.id,
          );
        }
        callbacks.onSelectEntry(entry);
      });
      listEl.appendChild(btn);
    }
  };

  bindClick(toggleBtn, () => {
    collapsed = false;
    renderCollapsed(lastEntriesRef?.length ?? 0);
  });

  bindClick(collapseBtn, () => {
    collapsed = true;
    pendingConfirm = null;
    renderConfirm();
    renderCollapsed(lastEntriesRef?.length ?? 0);
  });

  bindClick(audioBtn, () => {
    audioEnabled = !audioEnabled;
    callbacks.onToggleAudio(audioEnabled);
    audioBtn.classList.toggle('is-active', audioEnabled);
    audioBtn.setAttribute('aria-pressed', String(audioEnabled));
    audioBtn.textContent = audioEnabled ? '营造音 · 开' : '营造音 · 关';
  });

  bindClick(resetBtn, () => {
    pendingConfirm = pendingConfirm === 'reset' ? null : 'reset';
    renderConfirm();
  });

  bindClick(customWaterwayBtn, () => {
    pendingConfirm = pendingConfirm === 'custom' ? null : 'custom';
    renderConfirm();
  });

  bindClick(pauseBtn, () => {
    callbacks.onTogglePaused();
  });

  bindClick(stampBtn, () => {
    pendingConfirm = pendingConfirm === 'stamp' ? null : 'stamp';
    renderConfirm();
  });

  bindClick(shareBtn, () => {
    pendingConfirm = null;
    renderConfirm();
    callbacks.onShareAutonomyScroll();
  });

  bindClick(confirmCancel, () => {
    pendingConfirm = null;
    renderConfirm();
  });

  bindClick(confirmOk, () => {
    const action = pendingConfirm;
    pendingConfirm = null;
    renderConfirm();
    if (action === 'reset') {
      callbacks.onResetWaterway();
    } else if (action === 'custom') {
      callbacks.onStartBlankWaterway('blankWater');
    } else if (action === 'stamp') {
      callbacks.onStampToFreeScroll();
    }
  });

  bindClick(confirmAlt, () => {
    pendingConfirm = null;
    renderConfirm();
    callbacks.onStartBlankWaterway('blankBank');
  });

  const onCompositionStart = (): void => {
    isComposing = true;
  };
  const onCompositionEnd = (): void => {
    isComposing = false;
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (root.hidden || isComposing || event.isComposing || event.repeat) {
      return;
    }
    if (callbacks.isGlobalShortcutBlocked?.() || isEditableElement(event.target)) {
      return;
    }
    if (event.code === 'Escape' && pendingConfirm !== null) {
      event.preventDefault();
      pendingConfirm = null;
      renderConfirm();
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  const syncState = (state: AutonomyChronicleViewState): void => {
    root.hidden = !state.visible;
    root.dataset.theme = state.timeOfDay;
    if (!state.visible) {
      pendingConfirm = null;
      renderConfirm();
      return;
    }

    audioEnabled = state.audioEnabled;
    paused = state.paused;
    armedLureKind = state.armedLureKind;
    titleEl.textContent = `水乡记事 · ${state.chapterLabel}`;
    metaEl.textContent = state.inspirationActive
      ? `${state.waterwayLabel} · 第 ${state.step} 记 · 灵感态`
      : `${state.waterwayLabel} · 第 ${state.step} 记`;
    statusEl.textContent = state.statusText;
    statusEl.classList.toggle('is-inspired', state.inspirationActive);
    audioBtn.classList.toggle('is-active', audioEnabled);
    audioBtn.setAttribute('aria-pressed', String(audioEnabled));
    audioBtn.textContent = audioEnabled ? '营造音 · 开' : '营造音 · 关';
    pauseBtn.classList.toggle('is-active', paused);
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.textContent = paused ? '继续营城' : '暂停营城';

    for (const [kind, btn] of lureButtons.entries()) {
      const isArmed = state.armedLureKind === kind;
      const isPlaced = state.activeLureKind === kind;
      btn.classList.toggle('is-active', isArmed);
      btn.classList.toggle('is-placed', isPlaced && !isArmed);
      btn.setAttribute('aria-pressed', String(isArmed));
    }
    clearLureBtn.hidden =
      state.activeLureKind === null && state.armedLureKind === null;

    if (lastEntriesRef !== state.entries) {
      lastEntriesRef = state.entries;
      renderEntries(state.entries);
    }
    renderCollapsed(state.entries.length);
  };

  syncState(initialState);

  const dispose = (): void => {
    for (const fn of cleanups) {
      fn();
    }
    window.removeEventListener('compositionstart', onCompositionStart);
    window.removeEventListener('compositionend', onCompositionEnd);
    window.removeEventListener('keydown', onKeyDown);
    root.remove();
  };

  return {
    syncState,
    setCollapsed: (next: boolean) => {
      collapsed = next;
      if (collapsed) {
        pendingConfirm = null;
        renderConfirm();
      }
      renderCollapsed(lastEntriesRef?.length ?? 0);
    },
    isCollapsed: () => collapsed,
    openConfirm: (kind) => {
      pendingConfirm = kind;
      if (kind !== null && collapsed) {
        collapsed = false;
        renderCollapsed(lastEntriesRef?.length ?? 0);
      }
      renderConfirm();
    },
    dispose,
  };
}
