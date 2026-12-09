import type { SculptBrush } from '../autonomy/sculpt';
import type { TimeOfDay } from '../style/palette';
import './sculpt.css';

export interface SculptToolbarState {
  readonly visible: boolean;
  readonly timeOfDay: TimeOfDay;
  readonly brush: SculptBrush;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export interface SculptToolbarCallbacks {
  readonly onSelectBrush: (brush: SculptBrush) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onExit: () => void;
  readonly onCancelStrokeOrExit: () => void;
  readonly isGlobalShortcutBlocked?: () => boolean;
}

export interface SculptToolbarController {
  syncState: (state: SculptToolbarState) => void;
  dispose: () => void;
}

const BRUSH_ITEMS: ReadonlyArray<{
  readonly id: SculptBrush;
  readonly label: string;
  readonly sub: string;
  readonly keyCode: 'Digit1' | 'Digit2' | 'Digit3';
}> = [
  { id: 'water', label: '开河', sub: '水面', keyCode: 'Digit1' },
  { id: 'stoneBank', label: '筑岸', sub: '青石岸', keyCode: 'Digit2' },
  { id: 'islet', label: '塑洲', sub: '孤洲', keyCode: 'Digit3' },
];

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
 * Lazy-loaded Xuan-paper Water-Sculpting Toolbar for Autonomy Mode.
 * - Strictly textContent rendering (anti-XSS).
 * - Full physical `e.code`, IME composition, editable-field, `e.repeat`, and Space guards.
 */
export function createSculptToolbar(
  container: HTMLElement,
  initialState: SculptToolbarState,
  callbacks: SculptToolbarCallbacks,
): SculptToolbarController {
  const root = document.createElement('div');
  root.className = 'ink-sculpt-toolbar';
  root.setAttribute('role', 'toolbar');
  root.setAttribute('aria-label', '治水画笔');
  root.hidden = !initialState.visible;

  const cleanups: Array<() => void> = [];
  const bindClick = (el: HTMLElement, fn: () => void): void => {
    el.addEventListener('click', fn);
    cleanups.push(() => el.removeEventListener('click', fn));
  };

  const titleEl = document.createElement('span');
  titleEl.className = 'ink-sculpt-title';
  titleEl.textContent = '治水';
  root.appendChild(titleEl);

  const brushGroup = document.createElement('div');
  brushGroup.className = 'ink-sculpt-group';
  const brushButtons = new Map<SculptBrush, HTMLButtonElement>();

  for (const item of BRUSH_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn ink-sculpt-brush';
    btn.dataset.action = `sculpt-brush-${item.id}`;
    btn.dataset.brush = item.id;
    btn.title = `${item.label}（${item.sub}）`;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'ink-sculpt-brush-name';
    nameSpan.textContent = item.label;

    const subSpan = document.createElement('span');
    subSpan.className = 'ink-sculpt-brush-sub';
    subSpan.textContent = item.sub;

    btn.appendChild(nameSpan);
    btn.appendChild(subSpan);
    bindClick(btn, () => callbacks.onSelectBrush(item.id));
    brushButtons.set(item.id, btn);
    brushGroup.appendChild(btn);
  }
  root.appendChild(brushGroup);

  const sep1 = document.createElement('span');
  sep1.className = 'ink-sculpt-divider';
  sep1.setAttribute('aria-hidden', 'true');
  root.appendChild(sep1);

  const histGroup = document.createElement('div');
  histGroup.className = 'ink-sculpt-group';

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'ink-btn ink-btn-compact';
  undoBtn.dataset.action = 'sculpt-undo';
  undoBtn.textContent = '撤销';
  undoBtn.title = '撤销上一笔治水（Ctrl/⌘+Z）';
  bindClick(undoBtn, () => callbacks.onUndo());

  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.className = 'ink-btn ink-btn-compact';
  redoBtn.dataset.action = 'sculpt-redo';
  redoBtn.textContent = '重做';
  redoBtn.title = '重做治水（Ctrl/⌘+Shift+Z）';
  bindClick(redoBtn, () => callbacks.onRedo());

  const exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'ink-btn ink-btn-compact ink-sculpt-exit';
  exitBtn.dataset.action = 'sculpt-exit';
  exitBtn.textContent = '完成';
  exitBtn.title = '退出治水（Esc / B）';
  bindClick(exitBtn, () => callbacks.onExit());

  histGroup.appendChild(undoBtn);
  histGroup.appendChild(redoBtn);
  histGroup.appendChild(exitBtn);
  root.appendChild(histGroup);

  container.appendChild(root);

  let isComposing = false;
  let visible = initialState.visible;

  const onCompositionStart = (): void => {
    isComposing = true;
  };
  const onCompositionEnd = (): void => {
    isComposing = false;
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!visible || isComposing || event.isComposing || event.repeat) {
      return;
    }
    if (callbacks.isGlobalShortcutBlocked?.() || isEditableElement(event.target)) {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      callbacks.onCancelStrokeOrExit();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && !event.altKey) {
      if (event.code === 'KeyZ') {
        event.preventDefault();
        if (event.shiftKey) {
          callbacks.onRedo();
        } else {
          callbacks.onUndo();
        }
        return;
      }
      if (event.code === 'KeyY') {
        event.preventDefault();
        callbacks.onRedo();
        return;
      }
      return;
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    for (const item of BRUSH_ITEMS) {
      if (event.code === item.keyCode) {
        event.preventDefault();
        callbacks.onSelectBrush(item.id);
        return;
      }
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  const syncState = (state: SculptToolbarState): void => {
    visible = state.visible;
    root.hidden = !state.visible;
    root.dataset.theme = state.timeOfDay;
    for (const [id, btn] of brushButtons.entries()) {
      const isSelected = state.brush === id;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    }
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
