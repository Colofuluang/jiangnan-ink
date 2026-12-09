import type { TimeOfDay } from '../style/palette';

/** Paper UI owns only clipboard/confirmation presentation; main owns storage and navigation. */
export function createShareScroll(container: HTMLElement, options: {
  readonly: boolean;
  valid: boolean;
  timeOfDay: TimeOfDay;
  onClone: () => boolean;
  onReturn: () => void;
}) {
  const cleanups: Array<() => void> = [];
  let timer = 0, copying = false, disposed = false, composing = false;
  const panel = document.createElement('section');
  panel.className = 'ink-share-panel';
  panel.dataset.theme = options.timeOfDay;
  panel.hidden = !options.readonly;
  panel.setAttribute('aria-label', '画卷分享与只读游览');
  const row = document.createElement('div'); row.className = 'ink-share-row';
  const label = document.createElement('span'); label.className = 'ink-share-label';
  label.textContent = options.valid ? '游览他人画卷 · 只读' : '分享画卷未能展开 · 只读';
  row.append(label);
  const button = (text: string, action: string, fn: () => void): HTMLButtonElement => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'ink-btn';
    el.textContent = text; el.dataset.action = action; el.addEventListener('click', fn);
    cleanups.push(() => el.removeEventListener('click', fn)); return el;
  };
  const confirm = document.createElement('div'); confirm.className = 'ink-share-confirm'; confirm.hidden = true;
  const confirmText = document.createElement('p');
  confirmText.textContent = '将替换你的本地画卷，已有景谱收录保留；是否复刻？';
  const confirmActions = document.createElement('div'); confirmActions.className = 'ink-share-row';
  const cancelConfirm = (): void => { confirm.hidden = true; container.removeAttribute('data-share-confirm'); clone.focus(); };
  const clone = button('复刻到我的画卷', 'clone-scroll', () => {
    confirm.hidden = false; container.dataset.shareConfirm = 'true'; confirmButton.focus();
  });
  clone.disabled = !options.valid;
  const confirmButton = button('确认复刻', 'confirm-clone-scroll', () => {
    if (!confirm.hidden && options.onClone()) cancelConfirm();
  });
  confirmActions.append(confirmButton, button('暂不复刻', 'cancel-clone-scroll', cancelConfirm));
  confirm.append(confirmText, confirmActions);
  row.append(clone, button('回到我的画卷', 'return-scroll', options.onReturn));
  panel.append(row, confirm);
  const toast = document.createElement('div'); toast.className = 'ink-share-toast'; toast.hidden = true;
  toast.dataset.theme = options.timeOfDay; toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite');
  const message = document.createElement('p');
  const manual = document.createElement('textarea'); manual.className = 'ink-share-link'; manual.readOnly = true;
  manual.setAttribute('aria-label', '分享链接，复制后可发送给朋友'); manual.hidden = true;
  const closeToast = (): void => { toast.hidden = true; manual.value = ''; };
  toast.append(message, manual, button('收起', 'dismiss-share-toast', closeToast));
  container.append(panel, toast);
  container.toggleAttribute('data-share-readonly', options.readonly);
  const notice = (text: string, link?: string): void => {
    if (disposed) return;
    window.clearTimeout(timer); toast.hidden = false; message.textContent = text;
    manual.hidden = !link; manual.value = link ?? '';
    if (link) { manual.focus(); manual.select(); }
    else timer = window.setTimeout(closeToast, 7000);
  };
  const copy = async (link: string): Promise<void> => {
    if (copying || disposed) return;
    copying = true;
    try {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(link);
        notice('画卷链接已复制 · 朋友可免登录只读入画');
        return;
      } catch { /* Fall through to the browser's selection-based copy. */ }
      if (disposed) return;
      const previousFocus = document.activeElement;
      notice('正在复制画卷链接…', link);
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { /* Manual copy remains available. */ }
      if (copied) {
        notice('画卷链接已复制 · 朋友可免登录只读入画');
        if (previousFocus instanceof HTMLElement) previousFocus.focus();
      } else notice('未能自动复制，请选中下方链接手动复制', link);
    } finally { copying = false; }
  };
  const keydown = (event: KeyboardEvent): void => {
    if (composing || event.isComposing || event.repeat || event.code !== 'Escape') return;
    const target = event.target;
    if (target instanceof HTMLElement && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
    if (!confirm.hidden) { event.preventDefault(); cancelConfirm(); }
    else if (!toast.hidden) closeToast();
  };
  const compositionStart = (): void => { composing = true; };
  const compositionEnd = (): void => { composing = false; };
  window.addEventListener('compositionstart', compositionStart);
  window.addEventListener('compositionend', compositionEnd);
  window.addEventListener('keydown', keydown);
  return {
    notice, copy,
    dismissNotice: closeToast,
    isConfirming: () => !confirm.hidden,
    setTheme: (theme: TimeOfDay): void => { panel.dataset.theme = theme; toast.dataset.theme = theme; },
    dispose: (): void => {
      disposed = true; window.clearTimeout(timer); window.removeEventListener('keydown', keydown);
      window.removeEventListener('compositionstart', compositionStart);
      window.removeEventListener('compositionend', compositionEnd);
      cleanups.forEach(fn => fn()); panel.remove(); toast.remove();
      container.removeAttribute('data-share-readonly'); container.removeAttribute('data-share-confirm');
    },
  };
}
