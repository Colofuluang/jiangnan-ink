import type { PoemToSceneResult } from '../ai/localPoemEngine';
import type { TimeOfDay } from '../style/palette';

export interface InscriptionData {
  title: string;
  poemLines: string[];
  seal: string;
}

export interface PoemInscriptionController {
  setTheme: (timeOfDay: TimeOfDay) => void;
  setContent: (data: InscriptionData) => void;
  getContent: () => InscriptionData;
  setCollapsed: (collapsed: boolean) => void;
  dispose: () => void;
}

const NARROW_VIEWPORT_MEDIA = '(max-width: 640px)';

/**
 * Top-right traditional Chinese painting vertical poem inscription + cinnabar red seal.
 * Positioned tightly in the right-edge margin with restrained width so it never occludes
 * the golden pagoda spire on the far-right bank in default bridge view.
 * Defaults to collapsed on narrow mobile viewports (<= 640px) to keep the 3D scene unobstructed.
 * Strictly uses textContent (never innerHTML) for DOM XSS safety.
 */
export function createPoemInscription(
  container: HTMLElement,
  initialTheme: TimeOfDay,
  initialData: Pick<PoemToSceneResult, 'title' | 'poemLines' | 'seal'>,
): PoemInscriptionController {
  let collapsed =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(NARROW_VIEWPORT_MEDIA).matches;
  let currentData: InscriptionData = {
    title: initialData.title,
    poemLines: [...initialData.poemLines],
    seal: initialData.seal,
  };

  const aside = document.createElement('aside');
  aside.className = 'ink-inscription';
  aside.dataset.theme = initialTheme;
  aside.setAttribute('aria-label', '画卷竖排题诗与朱砂印章');

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'ink-inscription-toggle';
  toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  toggleBtn.textContent = collapsed ? '题诗' : '收起';

  const scrollBody = document.createElement('div');
  scrollBody.className = 'ink-inscription-body';

  const linesWrap = document.createElement('div');
  linesWrap.className = 'ink-inscription-lines';

  const metaCol = document.createElement('div');
  metaCol.className = 'ink-inscription-meta';

  const titleEl = document.createElement('div');
  titleEl.className = 'ink-inscription-title';

  const sealEl = document.createElement('div');
  sealEl.className = 'ink-cinnabar-seal';
  sealEl.setAttribute('aria-label', '朱砂印章');

  metaCol.appendChild(titleEl);
  metaCol.appendChild(sealEl);

  scrollBody.appendChild(linesWrap);
  scrollBody.appendChild(metaCol);

  aside.appendChild(toggleBtn);
  aside.appendChild(scrollBody);
  container.appendChild(aside);

  const renderContent = (data: InscriptionData): void => {
    currentData = {
      title: data.title,
      poemLines: [...data.poemLines],
      seal: data.seal,
    };
    titleEl.textContent = currentData.title;

    // Rebuild poem line nodes strictly via textContent
    linesWrap.replaceChildren();
    const lines = currentData.poemLines.slice(0, 4);
    for (const line of lines) {
      const p = document.createElement('p');
      p.className = 'ink-inscription-line';
      p.textContent = line;
      linesWrap.appendChild(p);
    }

    // Format 2~4 char seal cleanly into a square cinnabar stamp using textContent
    sealEl.replaceChildren();
    const sealChars = Array.from(currentData.seal).slice(0, 4);
    sealEl.dataset.len = String(sealChars.length);
    for (const ch of sealChars) {
      const span = document.createElement('span');
      span.className = 'ink-seal-char';
      span.textContent = ch;
      sealEl.appendChild(span);
    }
  };

  const applyCollapsed = (next: boolean): void => {
    collapsed = next;
    aside.classList.toggle('is-collapsed', collapsed);
    scrollBody.hidden = collapsed;
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    toggleBtn.textContent = collapsed ? '题诗' : '收起';
  };

  const onToggleClick = (): void => {
    applyCollapsed(!collapsed);
  };
  toggleBtn.addEventListener('click', onToggleClick);

  renderContent(initialData);
  applyCollapsed(collapsed);

  return {
    setTheme: (timeOfDay: TimeOfDay) => {
      aside.dataset.theme = timeOfDay;
    },
    setContent: (data: InscriptionData) => {
      renderContent(data);
    },
    getContent: () => ({
      title: currentData.title,
      poemLines: [...currentData.poemLines],
      seal: currentData.seal,
    }),
    setCollapsed: (next: boolean) => {
      applyCollapsed(next);
    },
    dispose: () => {
      toggleBtn.removeEventListener('click', onToggleClick);
      aside.remove();
    },
  };
}
