import { TimeOfDay } from '../style/palette';
import { Facing, TerrainType } from '../world/grid';

export type BuildBrush = 'house' | 'terrain' | 'bridge' | 'foliage' | 'demolish';
export type FoliageVariant = 'willow' | 'peach' | 'lotus';

export interface BuildToolSelection {
  brush: BuildBrush;
  terrainVariant: TerrainType;
  foliageVariant: FoliageVariant;
  facing: Facing;
}

export interface BuildToolbarState extends BuildToolSelection {
  visible: boolean;
  timeOfDay: TimeOfDay;
  canUndo: boolean;
  canRedo: boolean;
}

export interface BuildToolbarCallbacks {
  onSelectBrush: (brush: BuildBrush) => void;
  onSelectTerrainVariant: (variant: TerrainType) => void;
  onSelectFoliageVariant: (variant: FoliageVariant) => void;
  onRotate: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExitBuildMode: () => void;
  isGlobalShortcutBlocked?: () => boolean;
}

export interface BuildToolbarController {
  syncState: (state: BuildToolbarState) => void;
  dispose: () => void;
}

const BRUSH_ITEMS: ReadonlyArray<{
  id: BuildBrush;
  label: string;
  keyHint: string;
}> = [
  { id: 'house', label: '造屋', keyHint: '1' },
  { id: 'terrain', label: '水岸', keyHint: '2' },
  { id: 'bridge', label: '架桥', keyHint: '3' },
  { id: 'foliage', label: '植景', keyHint: '4' },
  { id: 'demolish', label: '拆除', keyHint: '5' },
];

const TERRAIN_VARIANTS: ReadonlyArray<{ id: TerrainType; label: string }> = [
  { id: 'stoneBank', label: '青石岸' },
  { id: 'water', label: '水面' },
  { id: 'islet', label: '水洲' },
];

const FOLIAGE_VARIANTS: ReadonlyArray<{ id: FoliageVariant; label: string }> = [
  { id: 'willow', label: '垂柳' },
  { id: 'peach', label: '桃花' },
  { id: 'lotus', label: '荷塘' },
];

const FACING_LABELS: Record<Facing, string> = {
  N: '北',
  E: '东',
  S: '南',
  W: '西',
};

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
 * Minimalist Xuan-paper & night-ink 5-brush builder toolbar (原生 DOM/CSS).
 * Positioned cleanly above the bottom control bar, with full IME + modal + editable-field
 * keyboard protection (1~5 brushes, R rotate, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Esc exit).
 */
export function createBuildToolbar(
  container: HTMLElement,
  initialState: BuildToolbarState,
  callbacks: BuildToolbarCallbacks,
): BuildToolbarController {
  const root = document.createElement('aside');
  root.className = 'ink-build-toolbar';
  root.setAttribute('aria-label', '江南营造五笔工具栏');

  const cleanups: Array<() => void> = [];
  const bindClick = (btn: HTMLButtonElement, handler: () => void): void => {
    btn.addEventListener('click', handler);
    cleanups.push(() => btn.removeEventListener('click', handler));
  };

  // Secondary sub-tool pill row (appears above main row for 水岸 / 植景)
  const subRow = document.createElement('div');
  subRow.className = 'ink-build-subrow';

  const terrainButtons = new Map<TerrainType, HTMLButtonElement>();
  const terrainSubGroup = document.createElement('div');
  terrainSubGroup.className = 'ink-build-subgroup';
  for (const item of TERRAIN_VARIANTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn ink-btn-compact';
    btn.dataset.subtool = item.id;
    btn.textContent = item.label;
    bindClick(btn, () => callbacks.onSelectTerrainVariant(item.id));
    terrainButtons.set(item.id, btn);
    terrainSubGroup.appendChild(btn);
  }
  subRow.appendChild(terrainSubGroup);

  const foliageButtons = new Map<FoliageVariant, HTMLButtonElement>();
  const foliageSubGroup = document.createElement('div');
  foliageSubGroup.className = 'ink-build-subgroup';
  for (const item of FOLIAGE_VARIANTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn ink-btn-compact';
    btn.dataset.subtool = item.id;
    btn.textContent = item.label;
    bindClick(btn, () => callbacks.onSelectFoliageVariant(item.id));
    foliageButtons.set(item.id, btn);
    foliageSubGroup.appendChild(btn);
  }
  subRow.appendChild(foliageSubGroup);
  root.appendChild(subRow);

  // Main 5-brush + rotate + undo/redo row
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

  const div1 = document.createElement('span');
  div1.className = 'ink-control-divider';
  div1.setAttribute('aria-hidden', 'true');
  mainRow.appendChild(div1);

  // Rotate button (R) + facing badge
  const rotateGroup = document.createElement('div');
  rotateGroup.className = 'ink-control-group';
  const rotateBtn = document.createElement('button');
  rotateBtn.type = 'button';
  rotateBtn.className = 'ink-btn ink-build-action';
  rotateBtn.dataset.action = 'rotate';
  const rotateLabel = document.createElement('span');
  rotateLabel.textContent = '旋转';
  const facingBadge = document.createElement('span');
  facingBadge.className = 'ink-build-key';
  rotateBtn.appendChild(rotateLabel);
  rotateBtn.appendChild(facingBadge);
  bindClick(rotateBtn, () => callbacks.onRotate());
  rotateGroup.appendChild(rotateBtn);
  mainRow.appendChild(rotateGroup);

  const div2 = document.createElement('span');
  div2.className = 'ink-control-divider';
  div2.setAttribute('aria-hidden', 'true');
  mainRow.appendChild(div2);

  // Undo & Redo buttons
  const historyGroup = document.createElement('div');
  historyGroup.className = 'ink-control-group';

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'ink-btn ink-build-action';
  undoBtn.dataset.action = 'undo';
  undoBtn.textContent = '撤销';
  bindClick(undoBtn, () => callbacks.onUndo());

  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.className = 'ink-btn ink-build-action';
  redoBtn.dataset.action = 'redo';
  redoBtn.textContent = '重做';
  bindClick(redoBtn, () => callbacks.onRedo());

  historyGroup.appendChild(undoBtn);
  historyGroup.appendChild(redoBtn);
  mainRow.appendChild(historyGroup);

  root.appendChild(mainRow);
  container.appendChild(root);

  let currentState = initialState;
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
    if (isComposing || event.isComposing || event.repeat) {
      return;
    }
    if (callbacks.isGlobalShortcutBlocked?.()) {
      return;
    }
    if (isEditableElement(event.target)) {
      return;
    }

    const hasCmdOrCtrl = event.metaKey || event.ctrlKey;

    if (hasCmdOrCtrl && !event.altKey && event.code === 'KeyZ') {
      event.preventDefault();
      if (event.shiftKey) {
        if (currentState.canRedo) {
          callbacks.onRedo();
        }
      } else if (currentState.canUndo) {
        callbacks.onUndo();
      }
      return;
    }

    if (hasCmdOrCtrl || event.altKey) {
      return;
    }

    if (event.code === 'Escape') {
      event.preventDefault();
      callbacks.onExitBuildMode();
      return;
    }

    if (event.code === 'Digit1') {
      callbacks.onSelectBrush('house');
    } else if (event.code === 'Digit2') {
      callbacks.onSelectBrush('terrain');
    } else if (event.code === 'Digit3') {
      callbacks.onSelectBrush('bridge');
    } else if (event.code === 'Digit4') {
      callbacks.onSelectBrush('foliage');
    } else if (event.code === 'Digit5') {
      callbacks.onSelectBrush('demolish');
    } else if (event.code === 'KeyR') {
      callbacks.onRotate();
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  const syncState = (state: BuildToolbarState): void => {
    currentState = state;
    root.hidden = !state.visible;
    root.dataset.theme = state.timeOfDay;

    for (const [id, btn] of brushButtons.entries()) {
      const active = id === state.brush;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const showTerrainSub = state.brush === 'terrain';
    const showFoliageSub = state.brush === 'foliage';
    subRow.hidden = !showTerrainSub && !showFoliageSub;
    terrainSubGroup.hidden = !showTerrainSub;
    foliageSubGroup.hidden = !showFoliageSub;

    for (const [id, btn] of terrainButtons.entries()) {
      const active = id === state.terrainVariant;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    for (const [id, btn] of foliageButtons.entries()) {
      const active = id === state.foliageVariant;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const rotatable =
      state.brush === 'house' ||
      state.brush === 'bridge' ||
      (state.brush === 'foliage' && state.foliageVariant === 'willow');
    rotateBtn.disabled = !rotatable;
    facingBadge.textContent = `R·${FACING_LABELS[state.facing]}`;

    undoBtn.disabled = !state.canUndo;
    redoBtn.disabled = !state.canRedo;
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

  return { syncState, dispose };
}
