import { RESIDENT_ROLE_META, ResidentRole } from '../models/people';
import { TimeOfDay, WeatherType } from '../style/palette';

export interface ResidentBubbleTarget {
  readonly id: string;
  readonly role: ResidentRole;
  readonly seed: number;
}

export interface ResidentBubbleContext {
  readonly timeOfDay: TimeOfDay;
  readonly weather: WeatherType;
}

export interface ResidentBubbleController {
  show: (target: ResidentBubbleTarget, ctx: ResidentBubbleContext) => void;
  close: () => void;
  isOpen: () => boolean;
  getActiveResidentId: () => string | null;
  getCurrentText: () => string;
  setTheme: (timeOfDay: TimeOfDay) => void;
  updateScreenPosition: (
    screenX: number,
    screenY: number,
    inFront: boolean,
  ) => void;
  dispose: () => void;
}

/**
 * 100% original local Jiangnan chatter lines (no AI calls, rendered strictly via textContent).
 */
export const RESIDENT_CHATTER_LINES: Record<ResidentRole, readonly string[]> = {
  umbrellaWalker: [
    '青石板刚落过一阵细雨，踩上去润润的，倒不滑脚。',
    '桥头那树垂柳今年抽条格外早，风一吹满袖清气。',
    '慢些走，听着河里摇橹声，心也就静下来了。',
    '前头巷口刚出炉的桂花糕，隔着半条街都能闻见甜香。',
  ],
  peddler: [
    '新采的藕粉、糖桂花，还有手扎的竹篾小灯笼哟！',
    '担子虽沉，跨过这孔石拱桥，东岸茶客正等着呢。',
    '今儿个街巷热闹，一担零嘴怕是未到申时就要卖空。',
    '竹篮里还压着几把新糊的油纸伞，下雨天最紧俏。',
  ],
  washerwoman: [
    '趁着早潮河水清，把这盆素布衣裳槌洗干净。',
    '石阶上青苔滑，浣衣可得踩稳了再俯身。',
    '乌篷船刚摇过去，水波一圈圈漾开，倒省了揉搓力气。',
    '晒在竹竿上的蓝布衫，傍晚收进来准带着日头暖香。',
  ],
  fisherman: [
    '浮漂动了半寸，莫急，越急越惊了水底那尾青鲫。',
    '临水坐上一晌，钓不钓得着鱼倒在其次，图个清闲。',
    '柳荫底下凉快，连风掠过水面都是软的。',
    '方才画舫缓缓经过，惊起几朵荷花瓣落在钓线旁。',
  ],
  teaGuest: [
    '明前新茶头泡最鲜，坐着听半折水袖戏，再舒坦不过。',
    '这壶龙井冲得火候刚好，茶烟混着河风，格外清润。',
    '临河茶座最妙，抬眼就是拱桥行舟，低头是一盏温茶。',
    '歇歇脚吧，小镇的日子本就不必赶着往前跑。',
  ],
  operaActor: [
    '水袖起落要顺着河风走，唱腔传过水面才更清亮。',
    '今日台上排的是一折烟雨游园，台下茶客听得正入神。',
    '临水搭台最讲回音，一板一眼都衬着波光。',
    '妆发刚整好，待锣鼓轻起，便请诸位看官赏一段好戏。',
  ],
  boatman: [
    '摇橹讲究腕上借水势，船身稳，舱里客人才好听雨。',
    '穿过石拱桥洞时记着低头，水波映着桥影好看得很。',
    '前头木码头水深好靠岸，慢摇两桨就到了。',
    '河道弯弯绕绕通四方，摇上一圈正好逛遍整座水镇。',
  ],
};

const RAIN_CHATTER_LINES: readonly string[] = [
  '江南的雨细得像丝，撑把油纸伞正好慢慢逛。',
  '雨点打在伞面上沙沙响，倒比晴天更添几分诗意。',
  '烟雨蒙蒙的，远岸那座古塔瞧着像浸在淡墨里。',
];

const NIGHT_CHATTER_LINES: readonly string[] = [
  '夜里提盏小灯走石板路，桥下水光一闪一闪的真暖和。',
  '满街红灯笼都点起来了，茶楼里还飘着热茶香呢。',
  '夜色清凉，趁着灯火沿着河岸走一走，最解乏。',
];

function hashSeed(n: number): number {
  let h = (n ^ 0x811c9dc5) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x01000193) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

export function pickResidentChatter(
  role: ResidentRole,
  seed: number,
  ctx: ResidentBubbleContext,
  clickSeq: number,
): string {
  const roll = hashSeed(seed + clickSeq * 131) % 10;
  if (ctx.weather === 'rain' && role !== 'operaActor' && roll < 4) {
    return RAIN_CHATTER_LINES[hashSeed(seed + clickSeq * 37) % RAIN_CHATTER_LINES.length]!;
  }
  if (ctx.timeOfDay === 'night' && roll < 4) {
    return NIGHT_CHATTER_LINES[hashSeed(seed + clickSeq * 53) % NIGHT_CHATTER_LINES.length]!;
  }
  const pool = RESIDENT_CHATTER_LINES[role];
  return pool[hashSeed(seed + clickSeq * 71) % pool.length]!;
}

const STYLE_ID = 'jiangnan-resident-bubble-style';

function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .jn-resident-bubble {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 36;
      max-width: min(268px, calc(100vw - 24px));
      padding: 10px 13px 11px;
      border-radius: 10px;
      border: 1px solid rgba(58, 52, 46, 0.22);
      background: rgba(246, 241, 232, 0.94);
      color: #2b2622;
      box-shadow: 0 8px 24px rgba(34, 30, 26, 0.16);
      font-family: "Songti SC", "STSong", "Noto Serif SC", serif;
      pointer-events: auto;
      user-select: none;
      transition: opacity 140ms ease;
    }
    .jn-resident-bubble[hidden] {
      display: none !important;
    }
    .jn-resident-bubble[data-theme="night"] {
      background: rgba(26, 36, 52, 0.93);
      color: #ece6d8;
      border-color: rgba(214, 198, 168, 0.28);
      box-shadow: 0 10px 26px rgba(6, 12, 24, 0.42);
    }
    .jn-resident-bubble[data-theme="dusk"] {
      background: rgba(247, 237, 224, 0.94);
      border-color: rgba(126, 86, 62, 0.26);
    }
    .jn-resident-bubble__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 5px;
    }
    .jn-resident-bubble__role {
      font-size: 12px;
      letter-spacing: 0.08em;
      color: #9e3f34;
      font-weight: 600;
    }
    .jn-resident-bubble[data-theme="night"] .jn-resident-bubble__role {
      color: #e6a96b;
    }
    .jn-resident-bubble__close {
      border: none;
      background: transparent;
      color: inherit;
      opacity: 0.62;
      font-size: 15px;
      line-height: 1;
      padding: 2px 4px;
      cursor: pointer;
    }
    .jn-resident-bubble__close:hover {
      opacity: 1;
    }
    .jn-resident-bubble__text {
      margin: 0;
      font-size: 13px;
      line-height: 1.55;
      letter-spacing: 0.02em;
    }
  `;
  document.head.appendChild(style);
}

export function createResidentBubble(
  container: HTMLElement,
  initialTheme: TimeOfDay,
): ResidentBubbleController {
  ensureStyles();

  const root = document.createElement('div');
  root.className = 'jn-resident-bubble';
  root.dataset.theme = initialTheme;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '居民闲话');
  root.hidden = true;

  const head = document.createElement('div');
  head.className = 'jn-resident-bubble__head';

  const roleEl = document.createElement('span');
  roleEl.className = 'jn-resident-bubble__role';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'jn-resident-bubble__close';
  closeBtn.setAttribute('aria-label', '关闭闲话');
  closeBtn.textContent = '×';

  head.appendChild(roleEl);
  head.appendChild(closeBtn);

  const textEl = document.createElement('p');
  textEl.className = 'jn-resident-bubble__text';

  root.appendChild(head);
  root.appendChild(textEl);
  container.appendChild(root);

  let activeResidentId: string | null = null;
  let currentText = '';
  let clickSeq = 0;
  let isComposing = false;
  let autoCloseTimer: number | null = null;

  const clearAutoClose = (): void => {
    if (autoCloseTimer !== null) {
      window.clearTimeout(autoCloseTimer);
      autoCloseTimer = null;
    }
  };

  const close = (): void => {
    clearAutoClose();
    activeResidentId = null;
    root.hidden = true;
  };

  const show = (
    target: ResidentBubbleTarget,
    ctx: ResidentBubbleContext,
  ): void => {
    clearAutoClose();
    clickSeq += 1;
    activeResidentId = target.id;
    const roleLabel = RESIDENT_ROLE_META[target.role].label;
    currentText = pickResidentChatter(target.role, target.seed, ctx, clickSeq);

    // Strictly textContent rendering (zero XSS)
    roleEl.textContent = roleLabel;
    textEl.textContent = currentText;
    root.hidden = false;

    autoCloseTimer = window.setTimeout(() => {
      close();
    }, 9000);
  };

  const updateScreenPosition = (
    screenX: number,
    screenY: number,
    inFront: boolean,
  ): void => {
    if (!activeResidentId || root.hidden) {
      return;
    }
    if (!inFront) {
      root.style.opacity = '0';
      return;
    }
    root.style.opacity = '1';
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = root.getBoundingClientRect();
    const width = rect.width || 220;
    const height = rect.height || 76;
    const margin = 12;

    // Position above resident head, strictly clamped inside viewport (compatible with 390x844)
    const rawLeft = screenX - width * 0.5;
    const rawTop = screenY - height - 18;
    const clampedLeft = Math.max(margin, Math.min(vw - width - margin, rawLeft));
    const clampedTop = Math.max(
      margin + 44,
      Math.min(vh - height - margin - 64, rawTop),
    );
    root.style.left = `${Math.round(clampedLeft)}px`;
    root.style.top = `${Math.round(clampedTop)}px`;
  };

  // Stop pointer propagation inside bubble so clicking close/text doesn't hit canvas
  const handleBubblePointerDown = (e: PointerEvent): void => {
    e.stopPropagation();
  };
  const handleCloseClick = (e: MouseEvent): void => {
    e.stopPropagation();
    close();
  };

  const handleCompositionStart = (): void => {
    isComposing = true;
  };
  const handleCompositionEnd = (): void => {
    isComposing = false;
  };

  // Global keydown with 4-piece guard: INPUT/TEXTAREA, e.repeat, IME composition, e.code
  const handleKeyDown = (e: KeyboardEvent): void => {
    if (root.hidden || !activeResidentId) {
      return;
    }
    if (isComposing || e.isComposing || e.repeat) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  root.addEventListener('pointerdown', handleBubblePointerDown);
  closeBtn.addEventListener('click', handleCloseClick);
  window.addEventListener('compositionstart', handleCompositionStart);
  window.addEventListener('compositionend', handleCompositionEnd);
  window.addEventListener('keydown', handleKeyDown);

  return {
    show,
    close,
    isOpen: () => !root.hidden && activeResidentId !== null,
    getActiveResidentId: () => activeResidentId,
    getCurrentText: () => currentText,
    setTheme: (timeOfDay) => {
      root.dataset.theme = timeOfDay;
    },
    updateScreenPosition,
    dispose: () => {
      clearAutoClose();
      root.removeEventListener('pointerdown', handleBubblePointerDown);
      closeBtn.removeEventListener('click', handleCloseClick);
      window.removeEventListener('compositionstart', handleCompositionStart);
      window.removeEventListener('compositionend', handleCompositionEnd);
      window.removeEventListener('keydown', handleKeyDown);
      root.remove();
    },
  };
}
