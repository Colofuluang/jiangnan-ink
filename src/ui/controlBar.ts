import { Season, TimeOfDay, WeatherType } from '../style/palette';

export type ViewMode = 'bridge' | 'overview';

export interface ControlBarState {
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  season: Season;
  viewMode: ViewMode;
  buildMode: boolean;
  autonomyMode?: boolean;
  sculptMode?: boolean;
  readOnly?: boolean;
  lanternCount: number;
  sceneryFoundCount: number;
  sceneryTotalCount: number;
}

export interface ControlBarCallbacks {
  onTimeChange: (timeOfDay: TimeOfDay) => void;
  onWeatherChange: (weather: WeatherType) => void;
  onSeasonChange: (season: Season) => void;
  onReleaseLantern: () => void;
  onViewChange: (viewMode: ViewMode) => void;
  onToggleBuildMode: () => void;
  onToggleAutonomyMode: () => void;
  onShareScroll: () => void;
  onOpenSceneryAlbum: () => void;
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
  const seasonButtons = new Map<Season, HTMLButtonElement>();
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

  // 2b. 春 | 夏 | 秋 | 冬
  const seasonGroup = createGroup();
  seasonGroup.classList.add('ink-season-group');
  seasonGroup.setAttribute('aria-label', '四季切换');
  const seasonItems: Array<[Season, string]> = [
    ['spring', '春'],
    ['summer', '夏'],
    ['autumn', '秋'],
    ['winter', '冬'],
  ];
  for (const [value, label] of seasonItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-btn ink-btn-season';
    btn.dataset.season = value;
    btn.textContent = label;
    bindClick(btn, () => callbacks.onSeasonChange(value));
    seasonButtons.set(value, btn);
    seasonGroup.appendChild(btn);
  }
  nav.appendChild(seasonGroup);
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

  // 5. 营造模式开关 & 自治江南双画卷切换
  const buildGroup = createGroup();
  const buildBtn = document.createElement('button');
  buildBtn.type = 'button';
  buildBtn.className = 'ink-btn ink-btn-build';
  buildBtn.dataset.action = 'toggle-build';
  buildBtn.textContent = '营造';
  bindClick(buildBtn, () => callbacks.onToggleBuildMode());
  buildGroup.appendChild(buildBtn);

  const autonomyBtn = document.createElement('button');
  autonomyBtn.type = 'button';
  autonomyBtn.className = 'ink-btn ink-btn-autonomy';
  autonomyBtn.dataset.action = 'toggle-autonomy';
  autonomyBtn.textContent = '自治江南';
  bindClick(autonomyBtn, () => callbacks.onToggleAutonomyMode());
  buildGroup.appendChild(autonomyBtn);

  nav.appendChild(buildGroup);
  nav.appendChild(createDivider());

  // 6. 景谱册页
  const sceneryGroup = createGroup();
  const sceneryBtn = document.createElement('button');
  sceneryBtn.type = 'button';
  sceneryBtn.className = 'ink-btn ink-btn-scenery';
  sceneryBtn.dataset.action = 'open-scenery-album';
  const sceneryLabel = document.createElement('span');
  sceneryLabel.textContent = '景谱';
  const sceneryBadge = document.createElement('span');
  sceneryBadge.className = 'ink-scenery-count';
  sceneryBtn.appendChild(sceneryLabel);
  sceneryBtn.appendChild(sceneryBadge);
  bindClick(sceneryBtn, () => callbacks.onOpenSceneryAlbum());
  sceneryGroup.appendChild(sceneryBtn);
  nav.appendChild(sceneryGroup);
  nav.appendChild(createDivider());

  // 7. 以诗造景
  const poemGroup = createGroup();
  const poemBtn = document.createElement('button');
  poemBtn.type = 'button';
  poemBtn.className = 'ink-btn ink-btn-poem';
  poemBtn.textContent = '以诗造景';
  bindClick(poemBtn, () => callbacks.onOpenPoemModal());
  poemGroup.appendChild(poemBtn);
  nav.appendChild(poemGroup);
  nav.appendChild(createDivider());

  // 7. 明信片
  const postcardGroup = createGroup();
  const postcardBtn = document.createElement('button');
  postcardBtn.type = 'button';
  postcardBtn.className = 'ink-btn ink-btn-postcard';
  postcardBtn.textContent = '明信片';
  bindClick(postcardBtn, () => callbacks.onOpenPostcardModal());
  postcardGroup.appendChild(postcardBtn);
  nav.appendChild(postcardGroup);

  const shareGroup = createGroup();
  const shareBtn = document.createElement('button');
  shareBtn.type = 'button'; shareBtn.className = 'ink-btn ink-btn-share';
  shareBtn.dataset.action = 'share-scroll'; shareBtn.textContent = '分享画卷';
  bindClick(shareBtn, () => callbacks.onShareScroll());
  shareGroup.appendChild(shareBtn);
  nav.appendChild(shareGroup);
  container.appendChild(nav);

  // Global keyboard shortcuts with full IME & editable-field protection
  let isComposing = false;
  let currentWeather: WeatherType = initialState.weather;
  let currentBuildMode = initialState.buildMode;
  let currentAutonomyMode = initialState.autonomyMode ?? false;
  let currentSculptMode = initialState.sculptMode ?? false;
  let currentReadOnly = initialState.readOnly ?? false;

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
    if (event.code === 'KeyL') {
      callbacks.onReleaseLantern();
      return;
    }
    if (event.code === 'KeyB' && currentAutonomyMode && !currentReadOnly) {
      event.preventDefault();
      callbacks.onToggleBuildMode();
      return;
    }
    // In build mode or water-sculpt mode, Digit1-5 & KeyR belong to the toolbar
    if (currentBuildMode || currentSculptMode) {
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
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  const syncState = (state: ControlBarState): void => {
    currentWeather = state.weather;
    currentBuildMode = state.buildMode;
    currentAutonomyMode = state.autonomyMode ?? false;
    currentSculptMode = state.sculptMode ?? false;
    currentReadOnly = state.readOnly ?? false;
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
    for (const [val, btn] of seasonButtons.entries()) {
      const active = val === state.season;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [val, btn] of viewButtons.entries()) {
      const active = !state.buildMode && val === state.viewMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const isAutonomy = state.autonomyMode ?? false;
    const isSculpt = isAutonomy && Boolean(state.sculptMode);
    buildBtn.disabled = state.readOnly ?? false;
    buildBtn.textContent = isAutonomy ? '治水' : '营造';
    buildBtn.title = state.readOnly
      ? '只读游览，复刻后可营造'
      : isAutonomy
        ? '治水改道（开河／筑岸／塑洲，快捷键 B）'
        : '';
    buildBtn.classList.toggle('is-active', isAutonomy ? isSculpt : state.buildMode);
    buildBtn.setAttribute('aria-pressed', String(isAutonomy ? isSculpt : state.buildMode));

    autonomyBtn.disabled = state.readOnly ?? false;
    autonomyBtn.title = state.readOnly
      ? '只读游览中不可切换自治画卷'
      : isAutonomy
        ? '切回自由营造画卷（双画卷互不干扰）'
        : '切换至独立自治江南画卷';
    autonomyBtn.textContent = isAutonomy ? '自由画卷' : '自治江南';
    autonomyBtn.classList.toggle('is-active', isAutonomy);
    autonomyBtn.setAttribute('aria-pressed', String(isAutonomy));

    lanternBadge.textContent =
      state.lanternCount > 0 ? String(state.lanternCount) : '';
    lanternBadge.style.display = state.lanternCount > 0 ? 'inline-block' : 'none';

    sceneryBadge.textContent = `${state.sceneryFoundCount}/${state.sceneryTotalCount}`;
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
