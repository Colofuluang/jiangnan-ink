import type { PostcardSceneOption } from '../scenery';
import { type FestivalId, formatPostcardMoodTag } from '../style/festival';
import type { Season, TimeOfDay, WeatherType } from '../style/palette';
import type { InscriptionData } from './poemInscription';

export interface PostcardSnapshotData {
  sourceCanvas: HTMLCanvasElement;
  inscription: InscriptionData;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  season?: Season;
  festival?: FestivalId;
}

export interface PostcardModalCallbacks {
  onCaptureSnapshot: () => PostcardSnapshotData;
  getSceneOptions?: () => readonly PostcardSceneOption[];
}

export interface PostcardModalController {
  open: (initialOptionId?: string) => void;
  close: () => void;
  isOpen: () => boolean;
  setTheme: (timeOfDay: TimeOfDay) => void;
  selectSceneOption: (optionId: string) => boolean;
  dispose: () => void;
}

const POSTCARD_WIDTH = 1600;
const POSTCARD_HEIGHT = 1000;
const XUAN_PAPER_BG = '#f4efe6';
const INK_DARK = '#262321';
const CINNABAR_RED = '#b84438';
const SERIF_FONT_STACK = '"Songti SC", "STSong", "Noto Serif SC", serif';

const VERTICAL_PUNCTUATION = new Set(['，', '。', '、', '；', '：', '？', '！']);

function formatChineseDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}年${month}月${day}日`;
}

function formatFileTimestamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  const second = String(date.getSeconds()).padStart(2, '0');
  return `${year}${month}${day}-${hour}${minute}${second}`;
}

function formatMoodTag(
  timeOfDay: TimeOfDay,
  weather: WeatherType,
  season: Season = 'spring',
  festival: FestivalId = 'none',
): string {
  return formatPostcardMoodTag(timeOfDay, weather, season, festival);
}

/**
 * Adds a subtle, deterministic Xuan-paper fiber warmth onto the #f4efe6 base
 * without introducing transparency or washing out ink contrast.
 */
function paintXuanPaperTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.save();
  ctx.fillStyle = XUAN_PAPER_BG;
  ctx.fillRect(0, 0, width, height);

  // Subtle warm paper fibers (deterministic, zero external assets)
  let seed = 0x51a7c3;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  ctx.strokeStyle = 'rgba(138, 122, 102, 0.045)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 220; i += 1) {
    const x = nextRand() * width;
    const y = nextRand() * height;
    const len = 18 + nextRand() * 54;
    const angle = (nextRand() - 0.5) * 0.45;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(92, 82, 70, 0.035)';
  for (let i = 0; i < 420; i += 1) {
    const x = nextRand() * width;
    const y = nextRand() * height;
    const r = 0.6 + nextRand() * 1.1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws a crisp cinnabar red seal (朱砂印章) with 2~4 characters in traditional grid order.
 */
function drawCinnabarSeal(
  ctx: CanvasRenderingContext2D,
  sealText: string,
  centerX: number,
  topY: number,
): number {
  const chars = Array.from(sealText.trim()).slice(0, 4);
  if (chars.length === 0) {
    return topY;
  }

  ctx.save();
  const isTwoChar = chars.length <= 2;
  const boxW = isTwoChar ? 36 : 50;
  const boxH = isTwoChar ? 56 : 50;
  const leftX = Math.round(centerX - boxW / 2);

  // Outer stamp fill & border
  ctx.fillStyle = 'rgba(184, 68, 56, 0.09)';
  ctx.strokeStyle = CINNABAR_RED;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(leftX, topY, boxW, boxH, 4);
  ctx.fill();
  ctx.stroke();

  // Inner hairline frame
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(184, 68, 56, 0.45)';
  ctx.strokeRect(leftX + 3, topY + 3, boxW - 6, boxH - 6);

  ctx.fillStyle = CINNABAR_RED;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (isTwoChar) {
    ctx.font = `600 18px ${SERIF_FONT_STACK}`;
    chars.forEach((ch, idx) => {
      const cy =
        chars.length === 1 ? topY + boxH / 2 : topY + 16 + idx * 24;
      ctx.fillText(ch, centerX, cy);
    });
  } else {
    // Traditional Chinese seal reading order: right column top-to-bottom, then left column
    ctx.font = `600 17px ${SERIF_FONT_STACK}`;
    const positions: Array<[number, number]> = [
      [leftX + boxW * 0.72, topY + boxH * 0.29],
      [leftX + boxW * 0.72, topY + boxH * 0.73],
      [leftX + boxW * 0.28, topY + boxH * 0.29],
      [leftX + boxW * 0.28, topY + boxH * 0.73],
    ];
    chars.forEach((ch, idx) => {
      const pos = positions[idx];
      if (pos) {
        ctx.fillText(ch, pos[0], pos[1]);
      }
    });
  }

  ctx.restore();
  return topY + boxH;
}

/**
 * Pure Canvas 2D ink-wash postcard synthesizer (1600x1000).
 * - Explicit #f4efe6 Xuan-paper base (zero transparent edges, zero white-wash).
 * - Left 3D artwork cropped via aspect-ratio-preserving centered `cover` (zero stretch).
 * - Right Xuan-paper margin with traditional right-to-left vertical poem, title,
 *   cinnabar seal, and "一隅江南" date colophon.
 */
export function renderPostcardCanvas(
  snapshot: PostcardSnapshotData,
  now: Date = new Date(),
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = POSTCARD_WIDTH;
  canvas.height = POSTCARD_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D context for postcard synthesis');
  }

  // 1. Solid Xuan-paper background + subtle fiber warmth
  paintXuanPaperTexture(ctx, POSTCARD_WIDTH, POSTCARD_HEIGHT);

  // 2. Outer postcard hairline border
  ctx.save();
  ctx.strokeStyle = 'rgba(38, 35, 33, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, POSTCARD_WIDTH - 48, POSTCARD_HEIGHT - 48);
  ctx.strokeStyle = 'rgba(38, 35, 33, 0.09)';
  ctx.lineWidth = 1;
  ctx.strokeRect(30, 30, POSTCARD_WIDTH - 60, POSTCARD_HEIGHT - 60);
  ctx.restore();

  // 3. Left 3D artwork panel with aspect-ratio-preserving centered cover crop
  const artX = 56;
  const artY = 56;
  const artW = 1132;
  const artH = 888;

  const srcW = snapshot.sourceCanvas.width;
  const srcH = snapshot.sourceCanvas.height;

  ctx.save();
  ctx.fillStyle = snapshot.timeOfDay === 'night' ? '#1c2a36' : '#e6e1d7';
  ctx.fillRect(artX, artY, artW, artH);

  if (srcW > 0 && srcH > 0) {
    const srcAspect = srcW / srcH;
    const dstAspect = artW / artH;
    let sx = 0;
    let sy = 0;
    let sWidth = srcW;
    let sHeight = srcH;

    if (srcAspect > dstAspect) {
      sWidth = srcH * dstAspect;
      sx = (srcW - sWidth) * 0.5;
    } else {
      sHeight = srcW / dstAspect;
      sy = (srcH - sHeight) * 0.5;
    }

    ctx.beginPath();
    ctx.rect(artX, artY, artW, artH);
    ctx.clip();
    ctx.drawImage(
      snapshot.sourceCanvas,
      sx,
      sy,
      sWidth,
      sHeight,
      artX,
      artY,
      artW,
      artH,
    );
  }
  ctx.restore();

  // Crisp double ink inner frame around artwork
  ctx.save();
  ctx.strokeStyle = 'rgba(38, 35, 33, 0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(artX, artY, artW, artH);
  ctx.strokeStyle = 'rgba(244, 239, 230, 0.52)';
  ctx.lineWidth = 1;
  ctx.strokeRect(artX + 4, artY + 4, artW - 8, artH - 8);
  ctx.restore();

  // 4. Right Xuan-paper inscription area (x: 1218 .. 1546)
  const panelLeft = 1218;
  const panelRight = 1546;
  const poemTopY = 108;
  const poemMaxBottomY = 740;

  const lines = snapshot.inscription.poemLines
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 4);

  const maxLineChars = lines.reduce(
    (max, line) => Math.max(max, Array.from(line).length),
    1,
  );
  const availPoemH = poemMaxBottomY - poemTopY;
  const charStep = Math.min(48, Math.max(24, Math.floor(availPoemH / Math.max(5, maxLineChars))));
  const poemFontSize = Math.min(34, Math.max(20, Math.round(charStep * 0.76)));

  const colCount = Math.max(1, lines.length);
  const colStep = colCount <= 2 ? 62 : colCount === 3 ? 56 : 50;
  const firstColX = panelRight - 44;

  // Draw vertical poem lines from right to left
  ctx.save();
  ctx.fillStyle = INK_DARK;
  ctx.font = `400 ${poemFontSize}px ${SERIF_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  lines.forEach((line, colIdx) => {
    const colX = firstColX - colIdx * colStep;
    const chars = Array.from(line);
    chars.forEach((ch, charIdx) => {
      const cy = poemTopY + charIdx * charStep + poemFontSize * 0.5;
      if (cy > poemMaxBottomY) {
        return;
      }
      if (VERTICAL_PUNCTUATION.has(ch)) {
        ctx.fillText(ch, colX + poemFontSize * 0.24, cy - poemFontSize * 0.14);
      } else {
        ctx.fillText(ch, colX, cy);
      }
    });
  });
  ctx.restore();

  // Subtle vertical hairline separating poem from title & seal
  const metaX = panelLeft + 46;
  const dividerX = metaX + 42;
  ctx.save();
  ctx.strokeStyle = 'rgba(38, 35, 33, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(dividerX, poemTopY + 6);
  ctx.lineTo(dividerX, 710);
  ctx.stroke();
  ctx.restore();

  // Vertical title (题名)
  const titleChars = Array.from(snapshot.inscription.title.trim()).slice(0, 10);
  const titleFontSize = 22;
  const titleCharStep = 30;
  let cursorY = poemTopY + 18;

  ctx.save();
  ctx.fillStyle = 'rgba(38, 35, 33, 0.76)';
  ctx.font = `500 ${titleFontSize}px ${SERIF_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ch of titleChars) {
    ctx.fillText(ch, metaX, cursorY + titleFontSize * 0.5);
    cursorY += titleCharStep;
  }
  ctx.restore();

  // Cinnabar red seal (朱砂红印章) directly below title
  const sealTopY = Math.min(640, cursorY + 24);
  drawCinnabarSeal(ctx, snapshot.inscription.seal || '一隅江南', metaX, sealTopY);

  // 5. Bottom-right colophon: "一隅江南" + mood tag + date
  const colophonTopY = 812;
  ctx.save();
  ctx.strokeStyle = 'rgba(38, 35, 33, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(panelLeft + 10, colophonTopY);
  ctx.lineTo(panelRight - 10, colophonTopY);
  ctx.stroke();

  // Small cinnabar mark + brand title
  const brandY = colophonTopY + 42;
  ctx.fillStyle = CINNABAR_RED;
  ctx.beginPath();
  ctx.arc(panelLeft + 20, brandY - 1, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = INK_DARK;
  ctx.font = `600 24px ${SERIF_FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('一隅江南', panelLeft + 34, brandY);

  // Mood tag on the right of brand row
  ctx.fillStyle = 'rgba(38, 35, 33, 0.64)';
  ctx.font = `400 17px ${SERIF_FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(
    formatMoodTag(
      snapshot.timeOfDay,
      snapshot.weather,
      snapshot.season ?? 'spring',
      snapshot.festival ?? 'none',
    ),
    panelRight - 12,
    brandY + 1,
  );

  // Date & subtitle line
  ctx.fillStyle = 'rgba(38, 35, 33, 0.58)';
  ctx.font = `400 16px ${SERIF_FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText(formatChineseDate(now), panelLeft + 34, colophonTopY + 84);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(38, 35, 33, 0.45)';
  ctx.font = `400 14px ${SERIF_FONT_STACK}`;
  ctx.fillText('水墨微缩水乡留念', panelRight - 12, colophonTopY + 84);
  ctx.restore();

  return canvas;
}

/**
 * Xuan-paper ink-wash postcard preview & PNG download modal.
 * - Independent preview stage separated from action buttons, zero backdrop-filter.
 * - Strict ObjectURL revocation on regenerate, close, and dispose.
 * - Escape to close + blocks global shortcuts while open; strictly uses textContent.
 */
export function createPostcardModal(
  container: HTMLElement,
  initialTheme: TimeOfDay,
  callbacks: PostcardModalCallbacks,
): PostcardModalController {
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
  let currentObjectUrl: string | null = null;
  let currentFilename = 'jiangnan-postcard.png';
  let renderSeq = 0;
  let sceneOptions: readonly PostcardSceneOption[] = [];
  let selectedOptionId = 'current';

  const overlay = document.createElement('div');
  overlay.className = 'ink-postcard-overlay';
  overlay.dataset.theme = initialTheme;
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'ink-postcard-modal-title');

  const card = document.createElement('div');
  card.className = 'ink-postcard-card';

  const inner = document.createElement('div');
  inner.className = 'ink-postcard-card-inner';

  // Header
  const header = document.createElement('div');
  header.className = 'ink-postcard-header';

  const headingWrap = document.createElement('div');
  const titleEl = document.createElement('h2');
  titleEl.id = 'ink-postcard-modal-title';
  titleEl.className = 'ink-postcard-title';
  titleEl.textContent = '水墨明信片';

  const subtitleEl = document.createElement('p');
  subtitleEl.className = 'ink-postcard-subtitle';
  subtitleEl.textContent = '熟宣装裱 · 1600×1000 高清 PNG 一键留念';

  headingWrap.appendChild(titleEl);
  headingWrap.appendChild(subtitleEl);

  const closeIconBtn = document.createElement('button');
  closeIconBtn.type = 'button';
  closeIconBtn.className = 'ink-btn ink-btn-compact ink-postcard-close';
  closeIconBtn.textContent = '关闭';
  closeIconBtn.setAttribute('aria-label', '关闭水墨明信片浮层');

  header.appendChild(headingWrap);
  header.appendChild(closeIconBtn);

  // Scenery title selector strip (outside the pure Canvas 2D stage, zero backdrop-filter)
  const scenePickerRow = document.createElement('div');
  scenePickerRow.className = 'ink-postcard-scene-picker';
  scenePickerRow.hidden = true;

  const scenePickerLabel = document.createElement('label');
  scenePickerLabel.className = 'ink-postcard-scene-label';
  scenePickerLabel.htmlFor = 'ink-postcard-scene-select';
  scenePickerLabel.textContent = '题名景致';

  const sceneSelect = document.createElement('select');
  sceneSelect.id = 'ink-postcard-scene-select';
  sceneSelect.className = 'ink-postcard-scene-select';
  sceneSelect.setAttribute('aria-label', '选择明信片景名与题诗');

  scenePickerRow.appendChild(scenePickerLabel);
  scenePickerRow.appendChild(sceneSelect);

  // Independent preview stage container (separated from action buttons, zero backdrop-filter)
  const stage = document.createElement('div');
  stage.className = 'ink-postcard-stage';

  const previewImg = document.createElement('img');
  previewImg.className = 'ink-postcard-preview';
  previewImg.alt = '一隅江南水墨明信片预览';
  previewImg.decoding = 'async';

  stage.appendChild(previewImg);

  // Status + independent action bar
  const footer = document.createElement('div');
  footer.className = 'ink-postcard-footer';

  const statusEl = document.createElement('p');
  statusEl.className = 'ink-postcard-status';
  statusEl.setAttribute('aria-live', 'polite');

  const actions = document.createElement('div');
  actions.className = 'ink-postcard-actions';

  const recaptureBtn = document.createElement('button');
  recaptureBtn.type = 'button';
  recaptureBtn.className = 'ink-btn ink-btn-outline';
  recaptureBtn.textContent = '重新取景';

  const downloadBtn = document.createElement('button');
  downloadBtn.type = 'button';
  downloadBtn.className = 'ink-btn ink-btn-primary ink-postcard-download';
  downloadBtn.textContent = '下载高清 PNG';
  downloadBtn.disabled = true;

  actions.appendChild(recaptureBtn);
  actions.appendChild(downloadBtn);

  footer.appendChild(statusEl);
  footer.appendChild(actions);

  inner.appendChild(header);
  inner.appendChild(scenePickerRow);
  inner.appendChild(stage);
  inner.appendChild(footer);
  card.appendChild(inner);
  overlay.appendChild(card);
  container.appendChild(overlay);

  const revokeCurrentUrl = (): void => {
    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
    }
    previewImg.removeAttribute('src');
    downloadBtn.disabled = true;
  };

  const syncScenePicker = (preferredOptionId?: string): void => {
    sceneOptions = callbacks.getSceneOptions ? callbacks.getSceneOptions() : [];
    while (sceneSelect.firstChild) {
      sceneSelect.removeChild(sceneSelect.firstChild);
    }
    if (sceneOptions.length <= 1) {
      scenePickerRow.hidden = true;
      selectedOptionId = 'current';
      return;
    }

    scenePickerRow.hidden = false;
    for (const opt of sceneOptions) {
      const optEl = document.createElement('option');
      optEl.value = opt.id;
      optEl.textContent = opt.label;
      sceneSelect.appendChild(optEl);
    }

    if (
      preferredOptionId &&
      sceneOptions.some((opt) => opt.id === preferredOptionId)
    ) {
      selectedOptionId = preferredOptionId;
    } else if (!sceneOptions.some((opt) => opt.id === selectedOptionId)) {
      selectedOptionId = sceneOptions[0]?.id ?? 'current';
    }
    sceneSelect.value = selectedOptionId;
  };

  const resolveEffectiveSnapshot = (
    baseSnapshot: PostcardSnapshotData,
  ): PostcardSnapshotData => {
    const chosen = sceneOptions.find((opt) => opt.id === selectedOptionId);
    if (!chosen || chosen.id === 'current') {
      return baseSnapshot;
    }
    return {
      ...baseSnapshot,
      inscription: {
        title: chosen.title,
        poemLines: [...chosen.poemLines],
        seal: chosen.seal,
      },
    };
  };

  const renderFromSnapshot = (baseSnapshot: PostcardSnapshotData): void => {
    const seq = ++renderSeq;
    revokeCurrentUrl();
    statusEl.textContent = '正在研墨装裱宣纸明信片…';

    try {
      const effectiveSnapshot = resolveEffectiveSnapshot(baseSnapshot);
      const now = new Date();
      currentFilename = `jiangnan-postcard-${formatFileTimestamp(now)}.png`;
      const composedCanvas = renderPostcardCanvas(effectiveSnapshot, now);

      composedCanvas.toBlob((blob) => {
        if (seq !== renderSeq || !visible) {
          return;
        }
        if (!blob) {
          statusEl.textContent = '明信片生成失败，请重试';
          return;
        }
        const nextUrl = URL.createObjectURL(blob);
        currentObjectUrl = nextUrl;
        previewImg.src = nextUrl;
        downloadBtn.disabled = false;
        statusEl.textContent = `已生成「${effectiveSnapshot.inscription.title}」· ${POSTCARD_WIDTH}×${POSTCARD_HEIGHT} PNG`;
      }, 'image/png');
    } catch {
      statusEl.textContent = '取景失败，请稍后重试';
    }
  };

  const generatePostcard = (): void => {
    try {
      const snapshot = callbacks.onCaptureSnapshot();
      renderFromSnapshot(snapshot);
    } catch {
      statusEl.textContent = '取景失败，请稍后重试';
    }
  };

  const open = (initialOptionId?: string): void => {
    visible = true;
    overlay.hidden = false;
    syncScenePicker(initialOptionId);
    generatePostcard();
    window.requestAnimationFrame(() => {
      downloadBtn.focus();
    });
  };

  const close = (): void => {
    visible = false;
    overlay.hidden = true;
    renderSeq += 1;
    revokeCurrentUrl();
    statusEl.textContent = '';
  };

  const selectSceneOption = (optionId: string): boolean => {
    if (!sceneOptions.some((opt) => opt.id === optionId)) {
      return false;
    }
    selectedOptionId = optionId;
    sceneSelect.value = optionId;
    if (visible) {
      generatePostcard();
    }
    return true;
  };

  const triggerDownload = (): void => {
    if (!currentObjectUrl) {
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = currentObjectUrl;
    anchor.download = currentFilename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    statusEl.textContent = `已开始下载 ${currentFilename}`;
  };

  bind(closeIconBtn, 'click', close);
  bind(sceneSelect, 'change', () => {
    selectSceneOption(sceneSelect.value);
  });
  bind(recaptureBtn, 'click', () => {
    if (visible) {
      syncScenePicker(selectedOptionId);
      generatePostcard();
    }
  });
  bind(downloadBtn, 'click', triggerDownload);

  bind(overlay, 'click', (event) => {
    if (event.target === overlay) {
      close();
    }
  });

  const onWindowKeyDown = (event: KeyboardEvent): void => {
    if (!visible) {
      return;
    }
    if (event.isComposing || event.repeat) {
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.code === 'Space') {
      // Prevent Space from leaking to background focus/camera shortcuts while modal is open
      if (event.target === document.body) {
        event.preventDefault();
      }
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
    selectSceneOption,
    dispose: () => {
      for (const fn of cleanups) {
        fn();
      }
      window.removeEventListener('keydown', onWindowKeyDown, true);
      revokeCurrentUrl();
      overlay.remove();
    },
  };
}
