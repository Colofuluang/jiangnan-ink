import { TimeOfDay } from '../style/palette';
import { Facing, TerrainType } from '../world/grid';

export type BuildBrush = 'terrain' | 'house' | 'bridge' | 'foliage' | 'demolish' | 'move';

export type HouseToolVariant =
  | 'cottage1F'
  | 'balcony2F'
  | 'shopResidence'
  | 'teahouse'
  | 'operaStage'
  | 'watersideCorridor'
  | 'pavilionSquare'
  | 'pavilionHexagon'
  | 'pagoda';

export type BridgeToolVariant =
  | 'archBridge'
  | 'zigzagBridge'
  | 'flatBridge'
  | 'paifang'
  | 'dock';

export type FoliageVariant =
  | 'willow'
  | 'peach'
  | 'lotus'
  | 'bamboo'
  | 'taihuRock'
  | 'stoneLantern'
  | 'courtyardWall';

export interface BuildToolSelection {
  brush: BuildBrush;
  terrainVariant: TerrainType;
  houseVariant: HouseToolVariant;
  bridgeVariant: BridgeToolVariant;
  foliageVariant: FoliageVariant;
  facing: Facing;
}

export interface BuildToolbarState extends BuildToolSelection {
  visible: boolean;
  carrying: boolean;
  timeOfDay: TimeOfDay;
  canUndo: boolean;
  canRedo: boolean;
}

export interface BuildToolbarCallbacks {
  onSelectBrush: (brush: BuildBrush) => void;
  onSelectTerrainVariant: (variant: TerrainType) => void;
  onSelectHouseVariant: (variant: HouseToolVariant) => void;
  onSelectBridgeVariant: (variant: BridgeToolVariant) => void;
  onSelectFoliageVariant: (variant: FoliageVariant) => void;
  onRotate: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onGenerateTown: () => void;
  onRestoreDefaultTown: () => void;
  onClearTown: () => void;
  onExitBuildMode: () => void;
  onCancelPickup: () => boolean;
  onBeforeTownAction: () => void;
  isGlobalShortcutBlocked?: () => boolean;
}

export interface BuildToolbarController {
  syncState: (state: BuildToolbarState) => void;
  showNotice: (message: string) => void;
  dispose: () => void;
}

interface SubItem<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly icon: string;
}

const BRUSH_ITEMS: ReadonlyArray<{
  id: BuildBrush;
  label: string;
  keyHint: string;
}> = [
  { id: 'terrain', label: '水岸', keyHint: '1' },
  { id: 'house', label: '屋宇', keyHint: '2' },
  { id: 'bridge', label: '桥坊', keyHint: '3' },
  { id: 'foliage', label: '园林', keyHint: '4' },
  { id: 'demolish', label: '拆除', keyHint: '5' },
  { id: 'move', label: '移屋', keyHint: 'M' },
];

const TERRAIN_VARIANTS: ReadonlyArray<SubItem<TerrainType>> = [
  { id: 'stoneBank', label: '陆地', icon: 'M2 9h10M3 9v3h8V9' },
  { id: 'water', label: '水面', icon: 'M2 7c2-2 4 2 6 0s4 2 4 0M2 11c2-2 4 2 6 0s4 2 4 0' },
  { id: 'islet', label: '水洲', icon: 'M2 10c2-4 8-4 10 0M2 12h10' },
];

const HOUSE_VARIANTS: ReadonlyArray<SubItem<HouseToolVariant>> = [
  { id: 'cottage1F', label: '小屋', icon: 'M2 7l5-4 5 4M3.5 7v5h7V7' },
  { id: 'balcony2F', label: '挑楼', icon: 'M2 5.5l5-3 5 3M3 5.5v6.5h8V5.5M2.5 8.5h9' },
  { id: 'shopResidence', label: '店宅', icon: 'M2 6l4-3 6 3M3 6v6h8V6M6 12V8.5h3V12' },
  { id: 'teahouse', label: '茶楼', icon: 'M1.5 5l5.5-2.5L12.5 5M2.5 5v7h9V5M2 8.5h10M11 6v4' },
  { id: 'operaStage', label: '戏台', icon: 'M1.5 5.5Q7 2 12.5 5.5M3 5.5v5.5M11 5.5v5.5M2 11h10v1.5H2z' },
  { id: 'watersideCorridor', label: '水榭', icon: 'M2 6Q7 3.5 12 6M3 6v5M7 6v5M11 6v5M2 9.5h10' },
  { id: 'pavilionSquare', label: '四角亭', icon: 'M7 2L2 6.5h10L7 2zM3.5 6.5v5.5M10.5 6.5v5.5M2.5 12h9' },
  { id: 'pavilionHexagon', label: '六角亭', icon: 'M7 2L2 6l1 1h8l1-1L7 2zM4 7v5M7 7v5M10 7v5' },
  { id: 'pagoda', label: '古塔', icon: 'M7 1.5v1.5M4.5 5h5M3.5 8h7M2.5 11h9M5 3.5l2-1 2 1v8.5H5z' },
];

const BRIDGE_VARIANTS: ReadonlyArray<SubItem<BridgeToolVariant>> = [
  { id: 'archBridge', label: '拱桥', icon: 'M1.5 10.5Q7 3.5 12.5 10.5M3.5 11.5Q7 7.5 10.5 11.5' },
  { id: 'zigzagBridge', label: '曲桥', icon: 'M1.5 9.5h3l2.5-3h2.5l3 3M3 9.5v2.5M7 6.5v5.5M11 9.5v2.5' },
  { id: 'flatBridge', label: '平桥', icon: 'M1.5 7.5h11M3.5 7.5v4.5M10.5 7.5v4.5M2 6h10' },
  { id: 'paifang', label: '牌坊', icon: 'M2 4.5h10M4 2.5h6M3 4.5v7.5M5.5 4.5v7.5M8.5 4.5v7.5M11 4.5v7.5' },
  { id: 'dock', label: '码头', icon: 'M2 5v6M2 7h9.5M6 7v4.5M10.5 5.5v6' },
];

const FOLIAGE_VARIANTS: ReadonlyArray<SubItem<FoliageVariant>> = [
  { id: 'willow', label: '垂柳', icon: 'M7 12V6M7 4.5c-3 0-4.5 2-4.5 5M7 4.5c3 0 4.5 2 4.5 5M7 4.5c-1.2 1.5-1.5 3.5-1.5 5.5' },
  { id: 'peach', label: '桃花', icon: 'M7 12V7M5 6.5a2 2 0 1 1 2-2.5a2 2 0 1 1 2 2.5' },
  { id: 'lotus', label: '荷塘', icon: 'M2.5 10.5h9M7 9.5c-2.5-1-3-3.5 0-5.5c3 2 2.5 4.5 0 5.5z' },
  { id: 'bamboo', label: '竹林', icon: 'M4.5 12V2.5M9.5 12V3.5M4.5 6l-2-1M9.5 7l2-1M4.5 9h1M9.5 9h-1' },
  { id: 'taihuRock', label: '太湖石', icon: 'M4 12l1-5 2-4 2.5 2.5L11 12H4zM7 7.5a1 1 0 1 0 0 2a1 1 0 1 0 0-2z' },
  { id: 'stoneLantern', label: '石灯笼', icon: 'M3.5 5.5L7 3l3.5 2.5h-7zM5.5 5.5h3v3h-3zM7 8.5v3M4.5 12h5' },
  { id: 'courtyardWall', label: '漏窗墙', icon: 'M2 5.5h10M2.5 5.5v6.5h9V5.5M5.5 7.5h3v2.5h-3z' },
];

const FACING_LABELS: Record<Facing, string> = {
  N: '北',
  E: '东',
  S: '南',
  W: '西',
};

function createMiniIcon(pathData: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('ink-build-icon');

  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', pathData);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.35');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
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
 * Minimalist Xuan-paper & night-ink 5-group + floating secondary style capsule toolbar.
 * Zero long copy, full 21-style coverage, horizontal smooth scroll on narrow mobile screens,
 * and strict IME / input / modal keyboard shortcut isolation.
 */
export function createBuildToolbar(
  container: HTMLElement,
  initialState: BuildToolbarState,
  callbacks: BuildToolbarCallbacks,
): BuildToolbarController {
  const root = document.createElement('aside');
  root.className = 'ink-build-toolbar';
  root.setAttribute('aria-label', '江南分组营造工具栏');

  const cleanups: Array<() => void> = [];
  const bindClick = (btn: HTMLButtonElement, handler: () => void): void => {
    btn.addEventListener('click', handler);
    cleanups.push(() => btn.removeEventListener('click', handler));
  };

  // Inline Xuan-paper confirmation / status banner (zero modal blocking, narrow-screen safe)
  const confirmBar = document.createElement('div');
  confirmBar.className = 'ink-build-confirm';
  confirmBar.hidden = true;
  confirmBar.setAttribute('role', 'status');
  confirmBar.setAttribute('aria-live', 'polite');

  const confirmText = document.createElement('span');
  confirmText.className = 'ink-build-confirm-text';
  confirmBar.appendChild(confirmText);

  const confirmActions = document.createElement('div');
  confirmActions.className = 'ink-build-confirm-actions';

  const confirmOkBtn = document.createElement('button');
  confirmOkBtn.type = 'button';
  confirmOkBtn.className = 'ink-btn ink-btn-compact ink-build-confirm-ok';
  confirmOkBtn.dataset.action = 'confirm-ok';
  confirmOkBtn.textContent = '确认';

  const confirmCancelBtn = document.createElement('button');
  confirmCancelBtn.type = 'button';
  confirmCancelBtn.className = 'ink-btn ink-btn-compact';
  confirmCancelBtn.dataset.action = 'confirm-cancel';
  confirmCancelBtn.textContent = '取消';

  confirmActions.appendChild(confirmOkBtn);
  confirmActions.appendChild(confirmCancelBtn);
  confirmBar.appendChild(confirmActions);
  root.appendChild(confirmBar);

  type PendingConfirmKind = 'restoreDefault' | 'clearTown' | null;
  let pendingConfirm: PendingConfirmKind = null;
  let noticeTimer: number | null = null;

  const clearNoticeTimer = (): void => {
    if (noticeTimer !== null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
  };

  const hideBanner = (): void => {
    clearNoticeTimer();
    pendingConfirm = null;
    confirmBar.hidden = true;
    confirmBar.dataset.mode = '';
  };

  const openConfirm = (kind: Exclude<PendingConfirmKind, null>): void => {
    callbacks.onBeforeTownAction();
    clearNoticeTimer();
    pendingConfirm = kind;
    confirmBar.dataset.mode = 'confirm';
    confirmText.textContent =
      kind === 'restoreDefault'
        ? '恢复默认江南大画卷？（可撤销）'
        : '清空当前画布为烟波水岸？（可撤销）';
    confirmActions.hidden = false;
    confirmBar.hidden = false;
  };

  const showNotice = (message: string): void => {
    clearNoticeTimer();
    pendingConfirm = null;
    confirmBar.dataset.mode = 'notice';
    confirmText.textContent = message;
    confirmActions.hidden = true;
    confirmBar.hidden = false;
    noticeTimer = window.setTimeout(() => {
      if (pendingConfirm === null) {
        confirmBar.hidden = true;
      }
      noticeTimer = null;
    }, 3200);
  };

  bindClick(confirmOkBtn, () => {
    const kind = pendingConfirm;
    hideBanner();
    if (kind === 'restoreDefault') {
      callbacks.onRestoreDefaultTown();
    } else if (kind === 'clearTown') {
      callbacks.onClearTown();
    }
  });

  bindClick(confirmCancelBtn, () => {
    hideBanner();
  });

  // Floating secondary style capsule row (above main 5-group bar)
  const subRow = document.createElement('div');
  subRow.className = 'ink-build-subrow';
  subRow.setAttribute('role', 'toolbar');
  subRow.setAttribute('aria-label', '样式胶囊');

  const buildSubGroup = <T extends string>(
    groupId: BuildBrush,
    items: ReadonlyArray<SubItem<T>>,
    onSelect: (id: T) => void,
  ): { group: HTMLDivElement; buttons: Map<T, HTMLButtonElement> } => {
    const group = document.createElement('div');
    group.className = 'ink-build-subgroup';
    group.dataset.subgroup = groupId;
    const buttons = new Map<T, HTMLButtonElement>();
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ink-btn ink-btn-compact ink-build-capsule';
      btn.dataset.subtool = item.id;
      btn.appendChild(createMiniIcon(item.icon));
      const label = document.createElement('span');
      label.textContent = item.label;
      btn.appendChild(label);
      bindClick(btn, () => onSelect(item.id));
      buttons.set(item.id, btn);
      group.appendChild(btn);
    }
    subRow.appendChild(group);
    return { group, buttons };
  };

  const terrainSub = buildSubGroup('terrain', TERRAIN_VARIANTS, callbacks.onSelectTerrainVariant);
  const houseSub = buildSubGroup('house', HOUSE_VARIANTS, callbacks.onSelectHouseVariant);
  const bridgeSub = buildSubGroup('bridge', BRIDGE_VARIANTS, callbacks.onSelectBridgeVariant);
  const foliageSub = buildSubGroup('foliage', FOLIAGE_VARIANTS, callbacks.onSelectFoliageVariant);

  root.appendChild(subRow);

  // Main 5-group row + rotate + undo/redo
  const mainRow = document.createElement('div');
  mainRow.className = 'ink-build-mainrow';

  const brushGroup = document.createElement('div');
  brushGroup.className = 'ink-control-group';
  const brushButtons = new Map<BuildBrush, HTMLButtonElement>();

  for (const item of BRUSH_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      item.id === 'demolish'
        ? 'ink-btn ink-build-brush ink-build-demolish'
        : 'ink-btn ink-build-brush';
    btn.dataset.brush = item.id;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = item.label;
    const keySpan = document.createElement('span');
    keySpan.className = 'ink-build-key';
    keySpan.textContent = item.keyHint;

    btn.appendChild(labelSpan);
    btn.appendChild(keySpan);
    bindClick(btn, () => callbacks.onSelectBrush(item.id));
    brushButtons.set(item.id, btn);
    brushGroup.appendChild(btn);
  }
  mainRow.appendChild(brushGroup);

  const divA = document.createElement('span');
  divA.className = 'ink-control-divider';
  mainRow.appendChild(divA);

  const actionGroup = document.createElement('div');
  actionGroup.className = 'ink-control-group';

  const rotateBtn = document.createElement('button');
  rotateBtn.type = 'button';
  rotateBtn.className = 'ink-btn ink-build-action';
  rotateBtn.dataset.action = 'rotate';
  const rotateLabel = document.createElement('span');
  const rotateKey = document.createElement('span');
  rotateKey.className = 'ink-build-key';
  rotateKey.textContent = 'R';
  rotateBtn.appendChild(rotateLabel);
  rotateBtn.appendChild(rotateKey);
  bindClick(rotateBtn, () => callbacks.onRotate());
  actionGroup.appendChild(rotateBtn);

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'ink-btn ink-build-action';
  undoBtn.dataset.action = 'undo';
  undoBtn.textContent = '撤销';
  bindClick(undoBtn, () => callbacks.onUndo());
  actionGroup.appendChild(undoBtn);

  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.className = 'ink-btn ink-build-action';
  redoBtn.dataset.action = 'redo';
  redoBtn.textContent = '重做';
  bindClick(redoBtn, () => callbacks.onRedo());
  actionGroup.appendChild(redoBtn);

  mainRow.appendChild(actionGroup);

  const divB = document.createElement('span');
  divB.className = 'ink-control-divider';
  mainRow.appendChild(divB);

  const townGroup = document.createElement('div');
  townGroup.className = 'ink-control-group ink-build-town-group';

  const newTownBtn = document.createElement('button');
  newTownBtn.type = 'button';
  newTownBtn.className = 'ink-btn ink-build-action';
  newTownBtn.dataset.action = 'new-town';
  newTownBtn.textContent = '另起一镇';
  bindClick(newTownBtn, () => {
    hideBanner();
    callbacks.onGenerateTown();
  });
  townGroup.appendChild(newTownBtn);

  const restoreDefaultBtn = document.createElement('button');
  restoreDefaultBtn.type = 'button';
  restoreDefaultBtn.className = 'ink-btn ink-build-action';
  restoreDefaultBtn.dataset.action = 'restore-default';
  restoreDefaultBtn.textContent = '默认画卷';
  bindClick(restoreDefaultBtn, () => {
    if (pendingConfirm === 'restoreDefault') {
      hideBanner();
    } else {
      openConfirm('restoreDefault');
    }
  });
  townGroup.appendChild(restoreDefaultBtn);

  const clearTownBtn = document.createElement('button');
  clearTownBtn.type = 'button';
  clearTownBtn.className = 'ink-btn ink-build-action ink-build-demolish';
  clearTownBtn.dataset.action = 'clear-town';
  clearTownBtn.textContent = '清空';
  bindClick(clearTownBtn, () => {
    if (pendingConfirm === 'clearTown') {
      hideBanner();
    } else {
      openConfirm('clearTown');
    }
  });
  townGroup.appendChild(clearTownBtn);

  mainRow.appendChild(townGroup);
  root.appendChild(mainRow);
  container.appendChild(root);

  let currentState: BuildToolbarState = { ...initialState };
  let isComposing = false;

  const onCompositionStart = (): void => {
    isComposing = true;
  };
  const onCompositionEnd = (): void => {
    isComposing = false;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!currentState.visible) {
      return;
    }
    if (isComposing || event.isComposing) {
      return;
    }
    if (isEditableElement(event.target)) {
      return;
    }
    if (callbacks.isGlobalShortcutBlocked?.()) {
      return;
    }

    if (event.repeat) return;
    if (event.code === 'Space') event.preventDefault();
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.code === 'KeyZ') {
      event.preventDefault();
      if (event.shiftKey) {
        callbacks.onRedo();
      } else {
        callbacks.onUndo();
      }
      return;
    }
    if (mod && event.code === 'KeyY') {
      event.preventDefault();
      callbacks.onRedo();
      return;
    }

    if (event.repeat || mod || event.altKey) {
      return;
    }

    switch (event.code) {
      case 'Digit1':
        callbacks.onSelectBrush('terrain');
        break;
      case 'Digit2':
        callbacks.onSelectBrush('house');
        break;
      case 'Digit3':
        callbacks.onSelectBrush('bridge');
        break;
      case 'Digit4':
        callbacks.onSelectBrush('foliage');
        break;
      case 'Digit5':
        callbacks.onSelectBrush('demolish');
        break;
      case 'KeyM':
        callbacks.onSelectBrush('move');
        break;
      case 'KeyR':
        callbacks.onRotate();
        break;
      case 'Escape':
        event.preventDefault();
        if (callbacks.onCancelPickup()) return;
        if (pendingConfirm !== null) {
          hideBanner();
        } else {
          callbacks.onExitBuildMode();
        }
        break;
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  const syncState = (state: BuildToolbarState): void => {
    currentState = { ...state };
    root.hidden = !state.visible;
    if (!state.visible && pendingConfirm !== null) {
      hideBanner();
    }
    root.dataset.theme = state.timeOfDay;

    for (const [brush, btn] of brushButtons) {
      const active = brush === state.brush;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const showTerrain = state.brush === 'terrain';
    const showHouse = state.brush === 'house';
    const showBridge = state.brush === 'bridge';
    const showFoliage = state.brush === 'foliage';
    subRow.hidden = !(showTerrain || showHouse || showBridge || showFoliage);

    terrainSub.group.hidden = !showTerrain;
    houseSub.group.hidden = !showHouse;
    bridgeSub.group.hidden = !showBridge;
    foliageSub.group.hidden = !showFoliage;

    for (const [variant, btn] of terrainSub.buttons) {
      const active = variant === state.terrainVariant;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [variant, btn] of houseSub.buttons) {
      const active = variant === state.houseVariant;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [variant, btn] of bridgeSub.buttons) {
      const active = variant === state.bridgeVariant;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [variant, btn] of foliageSub.buttons) {
      const active = variant === state.foliageVariant;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    rotateLabel.textContent = state.brush === 'move' && !state.carrying ? '拾起后旋转' : `朝向·${FACING_LABELS[state.facing]}`;
    rotateBtn.disabled =
      (state.brush === 'move' && !state.carrying) ||
      state.brush === 'terrain' ||
      state.brush === 'demolish' ||
      (state.brush === 'foliage' && state.foliageVariant !== 'courtyardWall' && state.foliageVariant !== 'willow') ||
      (state.brush === 'house' && (state.houseVariant === 'pavilionSquare' || state.houseVariant === 'pavilionHexagon' || state.houseVariant === 'pagoda'));
    undoBtn.disabled = !state.canUndo;
    redoBtn.disabled = !state.canRedo;
  };

  syncState(initialState);

  const dispose = (): void => {
    clearNoticeTimer();
    window.removeEventListener('compositionstart', onCompositionStart);
    window.removeEventListener('compositionend', onCompositionEnd);
    window.removeEventListener('keydown', onKeyDown);
    for (const fn of cleanups) {
      fn();
    }
    root.remove();
  };

  return { syncState, showNotice, dispose };
}
