import { TimeOfDay, WeatherType } from '../style/palette';

export type ViewMode = 'bridge' | 'overview';

export interface ControlBarState {
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  viewMode: ViewMode;
  lanternCount: number;
}

export interface ControlBarCallbacks {
  onTimeChange: (timeOfDay: TimeOfDay) => void;
  onWeatherChange: (weather: WeatherType) => void;
  onReleaseLantern: () => void;
  onViewChange: (viewMode: ViewMode) => void;
  onOpenPoemModal: () => void;
  onOpenPostcardModal: () => void;
  isGlobalShortcutBlocked?: () => boolean;
}

export interface ControlBarController {
  syncState: (state: ControlBarState) => void;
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
 * Minimalist Xuan-paper & Huizhou-ink bottom control bar (原生 DOM/CSS).
 * Follows RULES.md keyboard protection (IME composition, editable guard, e.repeat, e.code, clean dispose).
 */
export function createControlBar(
  container: HTMLElement,
  initialState: ControlBarState,
  callbacks: ControlBarCallbacks,
): ControlBarController {
  const nav = document.createElement('nav');
  nav.className = 'ink-control-bar';
  nav.setAttribute('aria-label', '水墨江南场景控制');

  const timeButtons = new Map<TimeOfDay, HTMLButtonElement>();
  const weatherButtons = new Map<WeatherType, HTMLButtonElement>();
  const viewButtons = new Map<ViewMode, HTMLButtonElement>();
  const cleanups: Array<() => void> = [];

  const createGroup = (): HTMLDivElement => {
    const div = document.createElement('div');
    div.className = 'ink-control-group';
    return div;
  };

  const createDivider = (): HTMLSpanElement => {
    const sep = document.createElement('span');
    sep.className = 'ink-control-divider';
    sep.setAttribute('aria-hidden', 'true');
    return sep;
  };

  const bindClick = (btn: HTMLButtonElement, handler: () => void): void => {
    btn.addEventListener('click', handler);
    cleanups.push(() => btn.removeEventListener('click', handler));
  };

  // 1. 昼 | 暮 | 夜
  const timeGroup = createGroup();
  const timeItems: Array<[TimeOfDay, string]> = [
    ['day', '昼'],
    ['dusk', '暮'],
    ['night', '夜'],
  ];
  for (const [value, label] of timeItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn';
    btn.textContent = label;
    bindClick(btn, () => callbacks.onTimeChange(value));
    timeButtons.set(value, btn);
    timeGroup.appendChild(btn);
  }
  nav.appendChild(timeGroup);
  nav.appendChild(createDivider());

  // 2. 晴 | 雨
  const weatherGroup = createGroup();
  const weatherItems: Array<[WeatherType, string]> = [
    ['clear', '晴'],
    ['rain', '雨'],
  ];
  for (const [value, label] of weatherItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn';
    btn.textContent = label;
    bindClick(btn, () => callbacks.onWeatherChange(value));
    weatherButtons.set(value, btn);
    weatherGroup.appendChild(btn);
  }
  nav.appendChild(weatherGroup);
  nav.appendChild(createDivider());

  // 3. 放河灯
  const lanternGroup = createGroup();
  const lanternBtn = document.createElement('button');
  lanternBtn.type = 'button';
  lanternBtn.className = 'ink-btn ink-btn-lantern';
  const lanternLabel = document.createElement('span');
  lanternLabel.textContent = '放河灯';
  const lanternBadge = document.createElement('span');
  lanternBadge.className = 'ink-lantern-count';
  lanternBtn.appendChild(lanternLabel);
  lanternBtn.appendChild(lanternBadge);
  bindClick(lanternBtn, () => callbacks.onReleaseLantern());
  lanternGroup.appendChild(lanternBtn);
  nav.appendChild(lanternGroup);
  nav.appendChild(createDivider());

  // 4. 桥畔 | 俯瞰
  const viewGroup = createGroup();
  const viewItems: Array<[ViewMode, string]> = [
    ['bridge', '桥畔'],
    ['overview', '俯瞰'],
  ];
  for (const [value, label] of viewItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn';
    btn.textContent = label;
    bindClick(btn, () => callbacks.onViewChange(value));
    viewButtons.set(value, btn);
    viewGroup.appendChild(btn);
  }
  nav.appendChild(viewGroup);
  nav.appendChild(createDivider());

  // 5. 以诗造景
  const poemGroup = createGroup();
  const poemBtn = document.createElement('button');
  poemBtn.type = 'button';
  poemBtn.className = 'ink-btn ink-btn-poem';
  poemBtn.textContent = '以诗造景';
  bindClick(poemBtn, () => callbacks.onOpenPoemModal());
  poemGroup.appendChild(poemBtn);
  nav.appendChild(poemGroup);
  nav.appendChild(createDivider());

  // 6. 明信片
  const postcardGroup = createGroup();
  const postcardBtn = document.createElement('button');
  postcardBtn.type = 'button';
  postcardBtn.className = 'ink-btn ink-btn-postcard';
  postcardBtn.textContent = '明信片';
  bindClick(postcardBtn, () => callbacks.onOpenPostcardModal());
  postcardGroup.appendChild(postcardBtn);
  nav.appendChild(postcardGroup);

  container.appendChild(nav);

  // Global keyboard shortcuts with full IME & editable-field protection
  let isComposing = false;
  let currentWeather: WeatherType = initialState.weather;

  const onCompositionStart = (): void => {
    isComposing = true;
  };
  const onCompositionEnd = (): void => {
    isComposing = false;
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (isComposing || event.isComposing || event.repeat) {
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    if (callbacks.isGlobalShortcutBlocked?.()) {
      return;
    }
    if (isEditableElement(event.target)) {
      return;
    }
    if (event.code === 'Digit1') {
      callbacks.onTimeChange('day');
    } else if (event.code === 'Digit2') {
      callbacks.onTimeChange('dusk');
    } else if (event.code === 'Digit3') {
      callbacks.onTimeChange('night');
    } else if (event.code === 'KeyR') {
      callbacks.onWeatherChange(currentWeather === 'rain' ? 'clear' : 'rain');
    } else if (event.code === 'KeyL') {
      callbacks.onReleaseLantern();
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  const syncState = (state: ControlBarState): void => {
    currentWeather = state.weather;
    nav.dataset.theme = state.timeOfDay;

    for (const [val, btn] of timeButtons.entries()) {
      const active = val === state.timeOfDay;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [val, btn] of weatherButtons.entries()) {
      const active = val === state.weather;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [val, btn] of viewButtons.entries()) {
      const active = val === state.viewMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    lanternBadge.textContent =
      state.lanternCount > 0 ? String(state.lanternCount) : '';
    lanternBadge.style.display = state.lanternCount > 0 ? 'inline-block' : 'none';
  };

  syncState(initialState);

  const dispose = (): void => {
    for (const fn of cleanups) {
      fn();
    }
    window.removeEventListener('compositionstart', onCompositionStart);
    window.removeEventListener('compositionend', onCompositionEnd);
    window.removeEventListener('keydown', onKeyDown);
    nav.remove();
  };

  return { syncState, dispose };
}
