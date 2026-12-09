import type { ChronicleResult } from '../ai/localPoemEngine';
import type { FocusHintBanner } from '../scenery';
import { TimeOfDay } from '../style/palette';

export type FocusStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface FocusBarOptions {
  initialTimeOfDay: TimeOfDay;
  fastMode: boolean;
  initialProgress: number | null;
}

export interface FocusBarCallbacks {
  onFocusModeChange: (
    active: boolean,
    progress: number,
    immediate: boolean,
  ) => void;
  onFocusProgress: (progress: number, immediate: boolean) => void;
  onRunningStateChange: (running: boolean) => void;
  onFocusComplete?: (focusMinutes: number) => void;
  onOverlayVisibilityChange?: (visible: boolean) => void;
  onToggleRainAudio: (enabled: boolean) => void;
  onToggleWaterAudio: (enabled: boolean) => void;
  getStageLabel: (progress: number) => string;
  isGlobalShortcutBlocked?: () => boolean;
}

export interface FocusAutonomySummaryView {
  readonly badge: string;
  readonly headline: string;
  readonly detail: string;
}

export interface FocusBarController {
  setTheme: (timeOfDay: TimeOfDay) => void;
  syncAudioState: (rainEnabled: boolean, waterEnabled: boolean) => void;
  setChronicle: (chronicle: ChronicleResult) => void;
  setSceneryHint: (banner: FocusHintBanner | null) => void;
  setAutonomySummary: (summary: FocusAutonomySummaryView | null) => void;
  refreshStageLabel: () => void;
  isOverlayOpen: () => boolean;
  dispose: () => void;
}

const MIN_CUSTOM_MINUTES = 1;
const MAX_CUSTOM_MINUTES = 180;
const FAST_CYCLE_SECONDS = 15;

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

function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function clampCustomMinutes(raw: string, fallback: number): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return fallback;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(MIN_CUSTOM_MINUTES, Math.min(MAX_CUSTOM_MINUTES, parsed));
}

/**
 * Top centered Xuan-paper / Night-ink "一炷香" focus timer bar + Web Audio toggles +
 * completion ink modal overlay.
 * Enforces RULES.md macOS IME guard (e.code + compositionstart/end) and global keydown
 * 4-piece protection (editable guard, Space preventDefault, repeat filter, clean dispose).
 */
export function createFocusBar(
  container: HTMLElement,
  options: FocusBarOptions,
  callbacks: FocusBarCallbacks,
): FocusBarController {
  const cleanups: Array<() => void> = [];
  const bind = <K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
  ): void => {
    el.addEventListener(type, handler);
    cleanups.push(() => el.removeEventListener(type, handler));
  };

  let durationMinutes = 25;
  let customMinutes = 40;
  let activePreset: '25' | '15' | 'custom' = '25';
  let status: FocusStatus = 'idle';
  let progress = 0;
  let rainAudioOn = false;
  let waterAudioOn = false;
  let customEditorOpen = false;
  let overlayVisible = false;
  let tickTimer: number | null = null;
  let lastTickMs = 0;
  let elapsedMs = 0;

  const getTotalSeconds = (): number =>
    options.fastMode ? FAST_CYCLE_SECONDS : durationMinutes * 60;

  // ================= Top Focus Bar DOM =================
  const bar = document.createElement('header');
  bar.className = 'ink-focus-bar';
  bar.dataset.theme = options.initialTimeOfDay;
  bar.setAttribute('aria-label', '一炷香专注计时与江南白噪音');

  // 1. Incense visual & countdown display
  const incenseBox = document.createElement('div');
  incenseBox.className = 'ink-incense-box';

  const titleEl = document.createElement('span');
  titleEl.className = 'ink-focus-title';
  titleEl.textContent = options.fastMode ? '一炷香 · 速览' : '一炷香';

  const track = document.createElement('div');
  track.className = 'ink-incense-track';
  track.setAttribute('aria-hidden', 'true');

  const ashBar = document.createElement('div');
  ashBar.className = 'ink-incense-ash';

  const stickBar = document.createElement('div');
  stickBar.className = 'ink-incense-stick';

  const emberDot = document.createElement('span');
  emberDot.className = 'ink-incense-ember';
  stickBar.appendChild(emberDot);

  track.appendChild(ashBar);
  track.appendChild(stickBar);

  const timeDisplay = document.createElement('span');
  timeDisplay.className = 'ink-focus-time';

  const stageLabel = document.createElement('span');
  stageLabel.className = 'ink-focus-stage';

  incenseBox.appendChild(titleEl);
  incenseBox.appendChild(track);
  incenseBox.appendChild(timeDisplay);
  incenseBox.appendChild(stageLabel);
  bar.appendChild(incenseBox);

  const createDivider = (): HTMLSpanElement => {
    const sep = document.createElement('span');
    sep.className = 'ink-control-divider';
    sep.setAttribute('aria-hidden', 'true');
    return sep;
  };

  bar.appendChild(createDivider());

  // 2. Duration presets (25分 / 15分 / 自定义)
  const presetGroup = document.createElement('div');
  presetGroup.className = 'ink-control-group';

  const btn25 = document.createElement('button');
  btn25.type = 'button';
  btn25.className = 'ink-btn ink-btn-compact';
  btn25.textContent = '25分';

  const btn15 = document.createElement('button');
  btn15.type = 'button';
  btn15.className = 'ink-btn ink-btn-compact';
  btn15.textContent = '15分';

  const btnCustom = document.createElement('button');
  btnCustom.type = 'button';
  btnCustom.className = 'ink-btn ink-btn-compact';
  btnCustom.textContent = '自定义';

  const customWrap = document.createElement('div');
  customWrap.className = 'ink-custom-wrap';
  customWrap.hidden = true;

  const customInput = document.createElement('input');
  customInput.type = 'text';
  customInput.inputMode = 'numeric';
  customInput.className = 'ink-custom-input';
  customInput.maxLength = 3;
  customInput.value = String(customMinutes);
  customInput.setAttribute('aria-label', '自定义专注分钟数（1至180分钟）');

  const customUnit = document.createElement('span');
  customUnit.className = 'ink-custom-unit';
  customUnit.textContent = '分';

  customWrap.appendChild(customInput);
  customWrap.appendChild(customUnit);

  presetGroup.appendChild(btn25);
  presetGroup.appendChild(btn15);
  presetGroup.appendChild(btnCustom);
  presetGroup.appendChild(customWrap);
  bar.appendChild(presetGroup);

  bar.appendChild(createDivider());

  // 3. Primary Start/Pause & Reset buttons
  const actionGroup = document.createElement('div');
  actionGroup.className = 'ink-control-group';

  const primaryBtn = document.createElement('button');
  primaryBtn.type = 'button';
  primaryBtn.className = 'ink-btn ink-btn-primary';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'ink-btn ink-btn-compact';
  resetBtn.textContent = '重置';

  actionGroup.appendChild(primaryBtn);
  actionGroup.appendChild(resetBtn);
  bar.appendChild(actionGroup);

  bar.appendChild(createDivider());

  // 4. Independent Web Audio ambient toggles (细雨 / 摇橹)
  const audioGroup = document.createElement('div');
  audioGroup.className = 'ink-control-group';

  const rainAudioBtn = document.createElement('button');
  rainAudioBtn.type = 'button';
  rainAudioBtn.className = 'ink-btn ink-btn-audio';
  rainAudioBtn.textContent = '细雨声';

  const waterAudioBtn = document.createElement('button');
  waterAudioBtn.type = 'button';
  waterAudioBtn.className = 'ink-btn ink-btn-audio';
  waterAudioBtn.textContent = '摇橹声';

  audioGroup.appendChild(rainAudioBtn);
  audioGroup.appendChild(waterAudioBtn);
  bar.appendChild(audioGroup);

  container.appendChild(bar);

  // ================= Completion Ink Overlay DOM =================
  const overlay = document.createElement('div');
  overlay.className = 'ink-focus-overlay';
  overlay.dataset.theme = options.initialTimeOfDay;
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'ink-focus-complete-title');

  const card = document.createElement('div');
  card.className = 'ink-focus-card';

  const cardInner = document.createElement('div');
  cardInner.className = 'ink-focus-card-inner';

  const sealMark = document.createElement('div');
  sealMark.className = 'ink-focus-seal-dot';
  sealMark.textContent = '香尽';

  const cardTitle = document.createElement('h2');
  cardTitle.id = 'ink-focus-complete-title';
  cardTitle.className = 'ink-focus-card-title';
  cardTitle.textContent = '一炷香尽 · 满城灯明';

  const cardQuote = document.createElement('p');
  cardQuote.className = 'ink-focus-card-quote';
  cardQuote.textContent = '烟波渐起粉墙影，一盏莲灯伴晚晴。';

  const cardMeta = document.createElement('p');
  cardMeta.className = 'ink-focus-card-meta';

  const cardHintBox = document.createElement('div');
  cardHintBox.className = 'ink-focus-card-hint';
  cardHintBox.hidden = true;

  const cardHintBadge = document.createElement('span');
  cardHintBadge.className = 'ink-focus-card-hint-badge';

  const cardHintText = document.createElement('p');
  cardHintText.className = 'ink-focus-card-hint-text';

  cardHintBox.appendChild(cardHintBadge);
  cardHintBox.appendChild(cardHintText);

  const cardAutonomyBox = document.createElement('div');
  cardAutonomyBox.className = 'ink-focus-card-autonomy';
  cardAutonomyBox.hidden = true;

  const cardAutonomyBadge = document.createElement('span');
  cardAutonomyBadge.className = 'ink-focus-card-autonomy-badge';

  const cardAutonomyHeadline = document.createElement('p');
  cardAutonomyHeadline.className = 'ink-focus-card-autonomy-headline';

  const cardAutonomyDetail = document.createElement('p');
  cardAutonomyDetail.className = 'ink-focus-card-autonomy-detail';

  cardAutonomyBox.appendChild(cardAutonomyBadge);
  cardAutonomyBox.appendChild(cardAutonomyHeadline);
  cardAutonomyBox.appendChild(cardAutonomyDetail);

  const cardActions = document.createElement('div');
  cardActions.className = 'ink-focus-card-actions';

  const restartBtn = document.createElement('button');
  restartBtn.type = 'button';
  restartBtn.className = 'ink-btn ink-btn-primary';
  restartBtn.textContent = '再启一炷香';

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'ink-btn ink-btn-outline';
  dismissBtn.textContent = '继续赏景';

  cardActions.appendChild(restartBtn);
  cardActions.appendChild(dismissBtn);

  cardInner.appendChild(sealMark);
  cardInner.appendChild(cardTitle);
  cardInner.appendChild(cardQuote);
  cardInner.appendChild(cardMeta);
  cardInner.appendChild(cardAutonomyBox);
  cardInner.appendChild(cardHintBox);
  cardInner.appendChild(cardActions);
  card.appendChild(cardInner);
  overlay.appendChild(card);
  container.appendChild(overlay);

  // ================= Timer & State Logic =================
  const stopTick = (): void => {
    if (tickTimer !== null) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
  };

  const renderUI = (): void => {
    const totalSec = getTotalSeconds();
    const remainingSec =
      status === 'idle' ? totalSec : totalSec * (1 - progress);
    timeDisplay.textContent = formatSeconds(remainingSec);

    // Incense stick shrinks smoothly from 100% -> 0% as progress goes 0 -> 1
    const remainingRatio = status === 'idle' ? 1 : Math.max(0, 1 - progress);
    stickBar.style.width = `${(remainingRatio * 100).toFixed(2)}%`;
    emberDot.style.opacity =
      status === 'running' ? '1' : status === 'paused' ? '0.45' : '0';
    bar.classList.toggle('is-running', status === 'running');

    if (status === 'idle') {
      stageLabel.textContent = '自由漫游';
    } else {
      stageLabel.textContent = callbacks.getStageLabel(progress);
    }

    // Presets
    btn25.classList.toggle('is-active', activePreset === '25');
    btn15.classList.toggle('is-active', activePreset === '15');
    btnCustom.classList.toggle('is-active', activePreset === 'custom');
    btnCustom.textContent =
      activePreset === 'custom' ? `${customMinutes}分` : '自定义';
    customWrap.hidden = !customEditorOpen;

    // Disable duration changes while actively mid-session unless idle/completed
    const locked = status === 'running' || status === 'paused';
    btn25.disabled = locked;
    btn15.disabled = locked;
    btnCustom.disabled = locked;
    if (locked && customEditorOpen) {
      customEditorOpen = false;
      customWrap.hidden = true;
    }

    // Primary button
    if (status === 'idle') {
      primaryBtn.textContent = '燃香专注';
    } else if (status === 'running') {
      primaryBtn.textContent = '暂歇';
    } else if (status === 'paused') {
      primaryBtn.textContent = '续燃';
    } else {
      primaryBtn.textContent = '再启';
    }

    resetBtn.hidden = status === 'idle';

    // Audio toggles
    rainAudioBtn.classList.toggle('is-active', rainAudioOn);
    rainAudioBtn.setAttribute('aria-pressed', String(rainAudioOn));
    waterAudioBtn.classList.toggle('is-active', waterAudioOn);
    waterAudioBtn.setAttribute('aria-pressed', String(waterAudioOn));

    // Completion overlay
    overlay.hidden = !overlayVisible;
    if (overlayVisible && !chronicleLoaded) {
      cardTitle.textContent = '一炷香尽 · 满城灯明';
      cardQuote.textContent = '烟波渐起粉墙影，一盏莲灯伴晚晴。';
      cardMeta.textContent = options.fastMode
        ? '15 秒速测周期已圆满，正在题写《江南风物志》…'
        : `本轮 ${durationMinutes} 分钟专注已圆满，正在题写《江南风物志》…`;
    }
  };

  let chronicleLoaded = false;

  const setChronicle = (chronicle: ChronicleResult): void => {
    chronicleLoaded = true;
    cardTitle.textContent = chronicle.headline;
    cardQuote.textContent = chronicle.poemLines.join('，');
    cardMeta.textContent = chronicle.chatter;
  };

  const setSceneryHint = (banner: FocusHintBanner | null): void => {
    if (!banner) {
      cardHintBox.hidden = true;
      cardHintBox.removeAttribute('data-hint-status');
      cardHintBadge.textContent = '';
      cardHintText.textContent = '';
      return;
    }
    cardHintBox.hidden = false;
    cardHintBox.dataset.hintStatus = banner.status;
    cardHintBadge.textContent = banner.badge;
    cardHintText.textContent = banner.text;
  };

  const setAutonomySummary = (summary: FocusAutonomySummaryView | null): void => {
    if (!summary) {
      cardAutonomyBox.hidden = true;
      cardAutonomyBadge.textContent = '';
      cardAutonomyHeadline.textContent = '';
      cardAutonomyDetail.textContent = '';
      return;
    }
    cardAutonomyBox.hidden = false;
    cardAutonomyBadge.textContent = summary.badge;
    cardAutonomyHeadline.textContent = summary.headline;
    cardAutonomyDetail.textContent = summary.detail;
  };

  const setOverlayVisible = (nextVisible: boolean): void => {
    if (overlayVisible === nextVisible) {
      return;
    }
    overlayVisible = nextVisible;
    callbacks.onOverlayVisibilityChange?.(overlayVisible);
  };

  const finishSession = (): void => {
    stopTick();
    status = 'completed';
    progress = 1;
    chronicleLoaded = false;
    setOverlayVisible(true);
    callbacks.onFocusProgress(1, false);
    callbacks.onRunningStateChange(false);
    renderUI();
    callbacks.onFocusComplete?.(durationMinutes);
  };

  const reconcileTick = (): void => {
    if (status !== 'running') return;
    const now = Date.now();
    elapsedMs += Math.max(0, now - lastTickMs);
    lastTickMs = now;
    const nextProgress = Math.min(1, elapsedMs / (getTotalSeconds() * 1000));
    progress = nextProgress;
    callbacks.onFocusProgress(progress, false);
    if (progress >= 1) {
      finishSession();
    } else {
      renderUI();
    }
  };

  const startTick = (): void => {
    stopTick();
    lastTickMs = Date.now();
    tickTimer = window.setInterval(reconcileTick, 100);
  };
  // Reconcile immediately even if a hidden tab's interval was throttled or frozen.
  document.addEventListener('visibilitychange', reconcileTick);
  cleanups.push(() => document.removeEventListener('visibilitychange', reconcileTick));

  const startOrResume = (): void => {
    if (status === 'idle' || status === 'completed') {
      customEditorOpen = false;
      progress = 0;
      elapsedMs = 0;
      status = 'running';
      setSceneryHint(null);
      setAutonomySummary(null);
      callbacks.onFocusModeChange(true, 0, false);
      setOverlayVisible(false);
      callbacks.onRunningStateChange(true);
      startTick();
      renderUI();
      return;
    }

    if (status === 'running') {
      reconcileTick();
      if (progress >= 1) return;
      stopTick();
      status = 'paused';
      callbacks.onRunningStateChange(false);
      renderUI();
      return;
    }

    if (status === 'paused') {
      status = 'running';
      callbacks.onRunningStateChange(true);
      startTick();
      renderUI();
    }
  };

  const resetToFreeRoam = (): void => {
    stopTick();
    status = 'idle';
    progress = 0;
    elapsedMs = 0;
    setSceneryHint(null);
    setAutonomySummary(null);
    callbacks.onFocusModeChange(false, 1, false);
    setOverlayVisible(false);
    callbacks.onRunningStateChange(false);
    renderUI();
  };

  const commitCustomMinutes = (): void => {
    const validated = clampCustomMinutes(customInput.value, customMinutes);
    customMinutes = validated;
    durationMinutes = validated;
    activePreset = 'custom';
    customInput.value = String(validated);
    customEditorOpen = false;
    renderUI();
  };

  // ================= Event Bindings =================
  bind(btn25, 'click', () => {
    if (status === 'running' || status === 'paused') {
      return;
    }
    activePreset = '25';
    durationMinutes = 25;
    customEditorOpen = false;
    renderUI();
  });

  bind(btn15, 'click', () => {
    if (status === 'running' || status === 'paused') {
      return;
    }
    activePreset = '15';
    durationMinutes = 15;
    customEditorOpen = false;
    renderUI();
  });

  bind(btnCustom, 'click', () => {
    if (status === 'running' || status === 'paused') {
      return;
    }
    if (customEditorOpen) {
      commitCustomMinutes();
    } else {
      activePreset = 'custom';
      durationMinutes = customMinutes;
      customEditorOpen = true;
      customInput.value = String(customMinutes);
      renderUI();
      customInput.focus();
      customInput.select();
    }
  });

  bind(customInput, 'blur', () => {
    if (customEditorOpen) {
      commitCustomMinutes();
    }
  });

  bind(customInput, 'keydown', (event) => {
    if (event.isComposing) {
      return;
    }
    if (event.code === 'Enter') {
      event.preventDefault();
      commitCustomMinutes();
      customInput.blur();
    } else if (event.code === 'Escape') {
      event.preventDefault();
      customInput.value = String(customMinutes);
      customEditorOpen = false;
      renderUI();
      customInput.blur();
    }
  });

  bind(primaryBtn, 'click', startOrResume);
  bind(resetBtn, 'click', resetToFreeRoam);

  bind(rainAudioBtn, 'click', () => {
    rainAudioOn = !rainAudioOn;
    callbacks.onToggleRainAudio(rainAudioOn);
    renderUI();
  });

  bind(waterAudioBtn, 'click', () => {
    waterAudioOn = !waterAudioOn;
    callbacks.onToggleWaterAudio(waterAudioOn);
    renderUI();
  });

  bind(restartBtn, 'click', () => {
    status = 'idle';
    startOrResume();
  });

  bind(dismissBtn, 'click', () => {
    status = 'idle';
    progress = 0;
    elapsedMs = 0;
    callbacks.onFocusModeChange(false, 1, false);
    setOverlayVisible(false);
    callbacks.onRunningStateChange(false);
    renderUI();
  });

  // Global keyboard handler (macOS IME guard + editable guard + Space preventDefault + repeat filter)
  let isComposing = false;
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
    if (event.code === 'Space') {
      event.preventDefault();
      startOrResume();
    } else if (event.code === 'Escape' && overlayVisible) {
      event.preventDefault();
      status = 'idle';
      progress = 0;
      callbacks.onFocusModeChange(false, 1, false);
      setOverlayVisible(false);
      callbacks.onRunningStateChange(false);
      renderUI();
    }
  };

  window.addEventListener('compositionstart', onCompositionStart);
  window.addEventListener('compositionend', onCompositionEnd);
  window.addEventListener('keydown', onKeyDown);

  // Initialize deterministic screenshot / preview progress if ?focusProgress=... is supplied
  if (options.initialProgress !== null) {
    const clamped = Math.max(0, Math.min(1, options.initialProgress));
    progress = clamped;
    elapsedMs = clamped * getTotalSeconds() * 1000;
    if (clamped >= 1) {
      status = 'completed';
      overlayVisible = true;
    } else {
      status = 'paused';
      overlayVisible = false;
    }
    callbacks.onFocusModeChange(true, clamped, true);
  }

  renderUI();
  if (options.initialProgress !== null && options.initialProgress >= 1) {
    callbacks.onFocusComplete?.(durationMinutes);
  }

  const setTheme = (timeOfDay: TimeOfDay): void => {
    bar.dataset.theme = timeOfDay;
    overlay.dataset.theme = timeOfDay;
  };

  const syncAudioState = (rainEnabled: boolean, waterEnabled: boolean): void => {
    rainAudioOn = rainEnabled;
    waterAudioOn = waterEnabled;
    renderUI();
  };

  const dispose = (): void => {
    stopTick();
    for (const fn of cleanups) {
      fn();
    }
    window.removeEventListener('compositionstart', onCompositionStart);
    window.removeEventListener('compositionend', onCompositionEnd);
    window.removeEventListener('keydown', onKeyDown);
    bar.remove();
    overlay.remove();
  };

  return {
    setTheme,
    syncAudioState,
    setChronicle,
    setSceneryHint,
    setAutonomySummary,
    refreshStageLabel: renderUI,
    isOverlayOpen: () => overlayVisible,
    dispose,
  };
}
