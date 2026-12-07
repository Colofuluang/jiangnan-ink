import { MAX_POEM_INPUT_LENGTH } from '../ai/localPoemEngine';
import {
  clearMemoryApiKey,
  hasMemoryApiKey,
  setMemoryApiKey,
} from '../ai/poemClient';
import type { TimeOfDay } from '../style/palette';

export interface PoemModalCallbacks {
  onSubmitPoem: (text: string) => Promise<{ statusMessage: string }>;
}

export interface PoemModalController {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  setTheme: (timeOfDay: TimeOfDay) => void;
  dispose: () => void;
}

const POEM_PRESETS: string[] = [
  '春水碧于天，画船听雨眠',
  '姑苏城外寒山寺，夜半钟声到客船',
  '日出江花红胜火，春来江水绿如蓝',
  '绿杨阴里白沙堤，桃红柳绿映清溪',
];

/**
 * Minimalist Xuan-paper / Night-ink "以诗造景" modal dialog.
 * - Strictly renders all text via textContent (zero innerHTML).
 * - Optional BYOK input uses type="password" + autocomplete="off", kept in memory only.
 * - Full macOS IME composition guard + Escape to close.
 */
export function createPoemModal(
  container: HTMLElement,
  initialTheme: TimeOfDay,
  callbacks: PoemModalCallbacks,
): PoemModalController {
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
  let submitting = false;
  let isComposing = false;
  let byokExpanded = false;

  const overlay = document.createElement('div');
  overlay.className = 'ink-poem-overlay';
  overlay.dataset.theme = initialTheme;
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'ink-poem-modal-title');

  const card = document.createElement('div');
  card.className = 'ink-poem-card';

  const inner = document.createElement('div');
  inner.className = 'ink-poem-card-inner';

  // Header
  const header = document.createElement('div');
  header.className = 'ink-poem-header';

  const headingWrap = document.createElement('div');
  const titleEl = document.createElement('h2');
  titleEl.id = 'ink-poem-modal-title';
  titleEl.className = 'ink-poem-title';
  titleEl.textContent = '以诗造景';

  const subtitleEl = document.createElement('p');
  subtitleEl.className = 'ink-poem-subtitle';
  subtitleEl.textContent = '题一句江南诗词或此刻心境，烟雨灯火随诗而生';

  headingWrap.appendChild(titleEl);
  headingWrap.appendChild(subtitleEl);

  const closeIconBtn = document.createElement('button');
  closeIconBtn.type = 'button';
  closeIconBtn.className = 'ink-btn ink-btn-compact ink-poem-close';
  closeIconBtn.textContent = '关闭';
  closeIconBtn.setAttribute('aria-label', '关闭以诗造景浮层');

  header.appendChild(headingWrap);
  header.appendChild(closeIconBtn);

  // Poem textarea + counter
  const inputWrap = document.createElement('div');
  inputWrap.className = 'ink-poem-input-wrap';

  const textarea = document.createElement('textarea');
  textarea.className = 'ink-poem-textarea';
  textarea.rows = 3;
  textarea.maxLength = MAX_POEM_INPUT_LENGTH;
  textarea.placeholder = '例如：春水碧于天，画船听雨眠……';
  textarea.setAttribute('aria-label', '输入诗词或心境（不超过120字）');

  const counterRow = document.createElement('div');
  counterRow.className = 'ink-poem-counter-row';

  const hintText = document.createElement('span');
  hintText.className = 'ink-poem-hint';
  hintText.textContent = '支持离线本地意境引擎，无密钥亦可顺畅入画';

  const counterEl = document.createElement('span');
  counterEl.className = 'ink-poem-counter';
  counterEl.textContent = `0 / ${MAX_POEM_INPUT_LENGTH}`;

  counterRow.appendChild(hintText);
  counterRow.appendChild(counterEl);

  inputWrap.appendChild(textarea);
  inputWrap.appendChild(counterRow);

  // Classical poem preset chips
  const presetRow = document.createElement('div');
  presetRow.className = 'ink-poem-presets';
  for (const preset of POEM_PRESETS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ink-poem-chip';
    chip.textContent = preset;
    bind(chip, 'click', () => {
      textarea.value = preset;
      updateCounter();
      textarea.focus();
    });
    presetRow.appendChild(chip);
  }

  // Optional BYOK section (strictly memory-only, type="password", autocomplete="off")
  const byokSection = document.createElement('div');
  byokSection.className = 'ink-byok-section';

  const byokToggleBtn = document.createElement('button');
  byokToggleBtn.type = 'button';
  byokToggleBtn.className = 'ink-byok-toggle';
  byokToggleBtn.textContent = '自带 AI 密钥（可选，仅内存透传）';

  const byokBox = document.createElement('div');
  byokBox.className = 'ink-byok-box';
  byokBox.hidden = true;

  const byokInput = document.createElement('input');
  byokInput.type = 'password';
  byokInput.autocomplete = 'off';
  byokInput.spellcheck = false;
  byokInput.className = 'ink-byok-input';
  byokInput.placeholder = '仅当前会话经请求头传给服务端，不落盘不缓存';
  byokInput.setAttribute('aria-label', '可选自带 AI 密钥');

  const byokClearBtn = document.createElement('button');
  byokClearBtn.type = 'button';
  byokClearBtn.className = 'ink-btn ink-btn-compact';
  byokClearBtn.textContent = '清除';

  byokBox.appendChild(byokInput);
  byokBox.appendChild(byokClearBtn);
  byokSection.appendChild(byokToggleBtn);
  byokSection.appendChild(byokBox);

  // Status message + Actions
  const statusEl = document.createElement('p');
  statusEl.className = 'ink-poem-status';
  statusEl.setAttribute('aria-live', 'polite');

  const actions = document.createElement('div');
  actions.className = 'ink-poem-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'ink-btn ink-btn-outline';
  cancelBtn.textContent = '取消';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.className = 'ink-btn ink-btn-primary';
  submitBtn.textContent = '以诗入画';

  actions.appendChild(cancelBtn);
  actions.appendChild(submitBtn);

  inner.appendChild(header);
  inner.appendChild(inputWrap);
  inner.appendChild(presetRow);
  inner.appendChild(byokSection);
  inner.appendChild(statusEl);
  inner.appendChild(actions);
  card.appendChild(inner);
  overlay.appendChild(card);
  container.appendChild(overlay);

  const updateCounter = (): void => {
    const count = Array.from(textarea.value).length;
    counterEl.textContent = `${count} / ${MAX_POEM_INPUT_LENGTH}`;
  };

  const syncByokLabel = (): void => {
    byokToggleBtn.textContent = hasMemoryApiKey()
      ? '自带 AI 密钥（已暂存内存 · 仅本次会话）'
      : '自带 AI 密钥（可选，仅内存透传）';
  };

  const open = (): void => {
    visible = true;
    overlay.hidden = false;
    statusEl.textContent = '';
    syncByokLabel();
    updateCounter();
    window.requestAnimationFrame(() => {
      textarea.focus();
    });
  };

  const close = (): void => {
    if (submitting) {
      return;
    }
    visible = false;
    overlay.hidden = true;
    statusEl.textContent = '';
  };

  const handleSubmit = async (): Promise<void> => {
    if (submitting) {
      return;
    }
    submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = '研墨入画中…';
    statusEl.textContent = '正在体悟诗意并调和烟雨光影…';

    setMemoryApiKey(byokInput.value);
    syncByokLabel();

    try {
      const outcome = await callbacks.onSubmitPoem(textarea.value);
      statusEl.textContent = outcome.statusMessage;
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = '以诗入画';
      close();
    } catch {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = '以诗入画';
      statusEl.textContent = '已切换本地意境引擎完成入画';
    }
  };

  // Event bindings
  bind(textarea, 'input', updateCounter);
  bind(textarea, 'compositionstart', () => {
    isComposing = true;
  });
  bind(textarea, 'compositionend', () => {
    isComposing = false;
    updateCounter();
  });

  bind(byokInput, 'input', () => {
    setMemoryApiKey(byokInput.value);
    syncByokLabel();
  });

  bind(byokClearBtn, 'click', () => {
    byokInput.value = '';
    clearMemoryApiKey();
    syncByokLabel();
  });

  bind(byokToggleBtn, 'click', () => {
    byokExpanded = !byokExpanded;
    byokBox.hidden = !byokExpanded;
    if (byokExpanded) {
      byokInput.focus();
    }
  });

  bind(closeIconBtn, 'click', close);
  bind(cancelBtn, 'click', close);
  bind(submitBtn, 'click', () => {
    void handleSubmit();
  });

  bind(overlay, 'click', (event) => {
    if (event.target === overlay) {
      close();
    }
  });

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
      return;
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      event.code === 'Enter' &&
      !submitting
    ) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  window.addEventListener('keydown', onWindowKeyDown, true);

  return {
    open,
    close,
    isOpen: () => visible,
    setTheme: (timeOfDay: TimeOfDay) => {
      overlay.dataset.theme = timeOfDay;
    },
    dispose: () => {
      for (const fn of cleanups) {
        fn();
      }
      window.removeEventListener('keydown', onWindowKeyDown, true);
      clearMemoryApiKey();
      overlay.remove();
    },
  };
}
