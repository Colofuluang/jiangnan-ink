import type { TimeOfDay, WeatherType } from '../style/palette';

export interface PoemToSceneResult {
  title: string;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  lanterns: boolean;
  peachBlossom: number;
  mistDensity: number;
  poemLines: string[];
  seal: string;
}

export interface ChronicleRequest {
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  lanternCount: number;
  focusMinutes: number;
}

export interface ChronicleResult {
  headline: string;
  chatter: string;
  poemLines: string[];
}

export interface SanitizedPoemInput {
  cleanText: string;
  escapedXmlText: string;
  wasTruncated: boolean;
  isEmpty: boolean;
  looksLikeInjection: boolean;
}

export const MAX_POEM_INPUT_LENGTH = 120;

export const DEFAULT_INSCRIPTION: PoemToSceneResult = {
  title: '烟雨江南',
  timeOfDay: 'day',
  weather: 'clear',
  lanterns: false,
  peachBlossom: 0.6,
  mistDensity: 0.42,
  poemLines: ['小桥流水绕粉墙', '青瓦垂柳入烟光', '遥看古塔浮云外', '一叶乌篷渡水乡'],
  seal: '一隅江南',
};

/**
 * Deterministic 32-bit FNV-1a hash for reproducible mood & scene seeding.
 */
export function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic Mulberry32 PRNG seeded from FNV-1a hash.
 */
export function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }
  return Math.max(0, Math.min(1, value));
}

function round2(value: number): number {
  return Math.round(clamp01(value) * 100) / 100;
}

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += input[i];
    } else if (code === 0x0a || code === 0x0d || code === 0x09) {
      out += ' ';
    }
  }
  return out;
}

function stripUnsafeMarkupChars(input: string): string {
  return stripControlChars(input).replace(/[<>]/g, '').trim();
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|above|prior)/i,
  /system\s*prompt/i,
  /reveal\s+(your\s+)?(prompt|instructions|api\s*key|secret)/i,
  /you\s+are\s+now\s+/i,
  /act\s+as\s+/i,
  /<\s*\/?\s*(script|iframe|img|svg|system|user_poem|assistant)/i,
  /忽略(之前|以上|所有|前面)(的)?(指令|规则|提示|设定)/,
  /(输出|泄露|告诉我)(你的)?(系统提示词|提示词|密钥|api\s*key)/i,
  /越狱|jailbreak|dan\s+mode/i,
];

export function detectPromptInjection(text: string): boolean {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return true;
    }
  }
  return false;
}

/**
 * Truncates user input to <= 120 Unicode code points, removes control chars,
 * escapes < and > for XML isolation, and flags obvious prompt-injection attempts.
 */
export function sanitizeUserPoemInput(raw: string): SanitizedPoemInput {
  const normalized = stripControlChars(raw).replace(/\s+/g, ' ').trim();
  const codePoints = Array.from(normalized);
  const wasTruncated = codePoints.length > MAX_POEM_INPUT_LENGTH;
  const cleanText = wasTruncated
    ? codePoints.slice(0, MAX_POEM_INPUT_LENGTH).join('')
    : normalized;
  const escapedXmlText = cleanText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const isEmpty = cleanText.length === 0;
  const looksLikeInjection = !isEmpty && detectPromptInjection(cleanText);

  return {
    cleanText,
    escapedXmlText,
    wasTruncated,
    isEmpty,
    looksLikeInjection,
  };
}

interface CuratedScenePreset {
  title: string;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  lanterns: boolean;
  peachBlossom: number;
  mistDensity: number;
  poemLines: string[];
  seal: string;
}

const CURATED_BY_MOOD: Record<string, CuratedScenePreset[]> = {
  dusk_rain: [
    {
      title: '画船听雨',
      timeOfDay: 'dusk',
      weather: 'rain',
      lanterns: true,
      peachBlossom: 0.65,
      mistDensity: 0.68,
      poemLines: ['春水碧于天', '画船听雨眠', '小桥微灯影', '垂柳拂青烟'],
      seal: '江南烟雨',
    },
    {
      title: '暮雨泊舟',
      timeOfDay: 'dusk',
      weather: 'rain',
      lanterns: true,
      peachBlossom: 0.45,
      mistDensity: 0.72,
      poemLines: ['细雨湿青瓦', '晚烟笼石桥', '乌篷归渡口', '灯火映寒潮'],
      seal: '烟波晚渡',
    },
  ],
  night_clear: [
    {
      title: '枫桥夜泊',
      timeOfDay: 'night',
      weather: 'clear',
      lanterns: true,
      peachBlossom: 0.3,
      mistDensity: 0.52,
      poemLines: ['月落乌啼霜满天', '江枫渔火对愁眠', '姑苏城外寒山寺', '夜半钟声到客船'],
      seal: '姑苏夜泊',
    },
    {
      title: '花灯映水',
      timeOfDay: 'night',
      weather: 'clear',
      lanterns: true,
      peachBlossom: 0.4,
      mistDensity: 0.46,
      poemLines: ['星河沉碧水', '莲灯照石桥', '清风摇柳色', '塔影入云霄'],
      seal: '灯火江南',
    },
  ],
  night_rain: [
    {
      title: '夜雨孤灯',
      timeOfDay: 'night',
      weather: 'rain',
      lanterns: true,
      peachBlossom: 0.28,
      mistDensity: 0.78,
      poemLines: ['夜雨打青篷', '微灯映石洞', '远塔钟声杳', '水乡入清梦'],
      seal: '夜雨听禅',
    },
  ],
  dusk_clear: [
    {
      title: '晚照水乡',
      timeOfDay: 'dusk',
      weather: 'clear',
      lanterns: true,
      peachBlossom: 0.62,
      mistDensity: 0.5,
      poemLines: ['残阳染粉墙', '归舟破水光', '拱桥人影散', '暮色正苍茫'],
      seal: '水乡暮色',
    },
  ],
  day_rain: [
    {
      title: '杏花春雨',
      timeOfDay: 'day',
      weather: 'rain',
      lanterns: false,
      peachBlossom: 0.82,
      mistDensity: 0.74,
      poemLines: ['微雨润青石', '桃花落小溪', '粉墙烟雾里', '春色满长堤'],
      seal: '杏花微雨',
    },
  ],
  day_clear: [
    {
      title: '春江花月',
      timeOfDay: 'day',
      weather: 'clear',
      lanterns: false,
      peachBlossom: 0.9,
      mistDensity: 0.36,
      poemLines: ['日出江花红胜火', '春来江水绿如蓝', '垂柳拂青石', '画舫游江南'],
      seal: '忆江南',
    },
    {
      title: '晴川桃柳',
      timeOfDay: 'day',
      weather: 'clear',
      lanterns: false,
      peachBlossom: 0.85,
      mistDensity: 0.38,
      poemLines: ['绿杨阴里白沙堤', '桃红柳绿映清溪', '粉墙黛瓦晴光好', '古塔凌云烟霭低'],
      seal: '桃柳晴川',
    },
  ],
};

function hasAny(text: string, keywords: string[]): boolean {
  for (const kw of keywords) {
    if (text.includes(kw)) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic local poem-to-scene engine powered by FNV-1a + Mulberry32.
 * Used as zero-crash fallback when offline, no API key, timeout, or prompt injection.
 */
export function generateLocalPoemToScene(rawText: string): PoemToSceneResult {
  const sanitized = sanitizeUserPoemInput(rawText);

  if (sanitized.isEmpty || sanitized.looksLikeInjection) {
    return {
      ...DEFAULT_INSCRIPTION,
      poemLines: [...DEFAULT_INSCRIPTION.poemLines],
    };
  }

  const text = sanitized.cleanText;
  const seed = fnv1aHash(text);
  const rng = createMulberry32(seed);

  // Determine timeOfDay from classical imagery
  let timeOfDay: TimeOfDay;
  if (hasAny(text, ['夜', '月', '星', '更', '霜', '寒山寺', '钟声', '渔火', '孤灯', '眠'])) {
    timeOfDay = hasAny(text, ['春水', '画船', '听雨']) && !hasAny(text, ['夜', '月', '星', '钟声'])
      ? 'dusk'
      : 'night';
  } else if (hasAny(text, ['暮', '晚', '夕', '黄昏', '残阳', '斜阳', '落日', '归舟', '断肠'])) {
    timeOfDay = 'dusk';
  } else if (hasAny(text, ['日出', '晴', '朝', '晨', '春来', '白沙堤', '日暖', '晴川'])) {
    timeOfDay = 'day';
  } else {
    const roll = rng();
    timeOfDay = roll < 0.4 ? 'day' : roll < 0.72 ? 'dusk' : 'night';
  }

  // Determine weather
  let weather: WeatherType;
  if (hasAny(text, ['雨', '烟', '雾', '湿', '润', '淋', '濛', '阴', '梅雨', '清明'])) {
    weather = 'rain';
  } else if (hasAny(text, ['晴', '日出', '月落', '星', '明月', '晴川'])) {
    weather = 'clear';
  } else {
    weather = rng() < 0.42 ? 'rain' : 'clear';
  }

  // Special match for classic "春水碧于天，画船听雨眠"
  if (text.includes('画船听雨')) {
    timeOfDay = 'dusk';
    weather = 'rain';
  }

  const moodKey = `${timeOfDay}_${weather}`;
  const bucket =
    CURATED_BY_MOOD[moodKey] ??
    CURATED_BY_MOOD.day_clear ?? [DEFAULT_INSCRIPTION];
  const picked = bucket[Math.floor(rng() * bucket.length)] ?? DEFAULT_INSCRIPTION;

  // Determine lanterns
  let lanterns = picked.lanterns;
  if (hasAny(text, ['灯', '火', '夜', '渔火', '莲灯'])) {
    lanterns = true;
  } else if (timeOfDay === 'day' && !hasAny(text, ['灯', '祈愿'])) {
    lanterns = false;
  }

  // Determine peachBlossom intensity in [0, 1]
  let peachBlossom = picked.peachBlossom + (rng() - 0.5) * 0.16;
  if (hasAny(text, ['桃', '花', '春', '杏', '红胜火', '芳菲'])) {
    peachBlossom = Math.max(peachBlossom, 0.76 + rng() * 0.2);
  } else if (hasAny(text, ['秋', '霜', '寒', '雪', '冬', '枯'])) {
    peachBlossom = Math.min(peachBlossom, 0.22 + rng() * 0.14);
  }

  // Determine mistDensity in [0, 1]
  let mistDensity = picked.mistDensity + (rng() - 0.5) * 0.14;
  if (hasAny(text, ['烟', '雾', '雨', '濛', '霭', '云'])) {
    mistDensity = Math.max(mistDensity, 0.62 + rng() * 0.26);
  } else if (hasAny(text, ['晴', '明月', '日出', '朗'])) {
    mistDensity = Math.min(mistDensity, 0.42);
  }

  // Extract clean Chinese poem lines if user supplied a recognizable couplet
  const rawSegments = text
    .split(/[，。！？、；,.!?;:\s]+/)
    .map((seg) => seg.trim())
    .filter((seg) => /^[\u4e00-\u9fff]{3,9}$/.test(seg));

  let poemLines = [...picked.poemLines];
  if (rawSegments.length >= 2) {
    const userLines = rawSegments.slice(0, 2);
    const tailLines = picked.poemLines.slice(2, 4);
    poemLines = [...userLines, ...tailLines].slice(0, 4);
  }

  return {
    title: picked.title,
    timeOfDay,
    weather,
    lanterns,
    peachBlossom: round2(peachBlossom),
    mistDensity: round2(mistDensity),
    poemLines,
    seal: picked.seal,
  };
}

/**
 * Deterministic local Jiangnan Chronicle generator for focus session completion.
 */
export function generateLocalChronicle(req: ChronicleRequest): ChronicleResult {
  const safeMinutes = Math.max(1, Math.min(180, Math.round(req.focusMinutes || 25)));
  const safeLanterns = Math.max(0, Math.min(24, Math.round(req.lanternCount || 0)));
  const seed = fnv1aHash(
    `${req.timeOfDay}|${req.weather}|${safeLanterns}|${safeMinutes}`,
  );
  const rng = createMulberry32(seed);

  const weatherWord = req.weather === 'rain' ? '细雨' : '清风';
  const timeWord =
    req.timeOfDay === 'night'
      ? '夜色'
      : req.timeOfDay === 'dusk'
        ? '暮色'
        : '晴日';

  const headlinePool =
    safeLanterns > 0
      ? [
          `${weatherWord}一炷香，桥畔新添${safeLanterns}盏河灯`,
          `${timeWord}静守${safeMinutes}分，满河莲灯映青桥`,
        ]
      : [
          `${weatherWord}一炷香，粉墙黛瓦静安然`,
          `${timeWord}静守${safeMinutes}分，小桥流水入画来`,
        ];

  const chatterPool: Record<TimeOfDay, string[]> = {
    day: [
      '桥头茶寮刚沏好一壶明前龙井，乌篷船摇过石洞，惊起几片初荷。',
      '青石板路上微风拂过垂柳，远岸古塔风铃轻响，水乡正是一日清宁时。',
    ],
    dusk: [
      '暮霭渐笼河湾，画舫挑起暖黄纱灯，两岸粉墙染上一层温润晚霞。',
      '桥畔茶烟袅袅散入微雨，归舟轻泊青石阶前，正宜收心歇息片刻。',
    ],
    night: [
      '青黛夜雾里满城窗灯渐明，莲花河灯顺水漂向远塔，映得河面星光微漾。',
      '更声渐静，乌篷船已系缆桥阴，唯有石桥倒影与一缕清茶相伴。',
    ],
  };

  const poemPool: Record<TimeOfDay, string[][]> = {
    day: [
      ['青瓦承晴日', '清茶伴雅心'],
      ['柳丝拂碧水', '静守一城春'],
    ],
    dusk: [
      ['青瓦承微雨', '孤灯照晚舟'],
      ['晚风生碧水', '一炷静心香'],
    ],
    night: [
      ['莲灯浮墨水', '塔影入清霄'],
      ['满城灯火暖', '夜静水声柔'],
    ],
  };

  const headline =
    headlinePool[Math.floor(rng() * headlinePool.length)] ?? headlinePool[0] ?? '一炷香尽，水乡灯明';
  const chatters = chatterPool[req.timeOfDay];
  const chatter =
    chatters[Math.floor(rng() * chatters.length)] ??
    '桥头茶寮刚沏好一壶明前龙井，乌篷船摇过石洞，惊起几片初荷。';
  const poems = poemPool[req.timeOfDay];
  const poemLines = poems[Math.floor(rng() * poems.length)] ?? ['青瓦承微雨', '孤灯照晚舟'];

  return {
    headline,
    chatter,
    poemLines: [...poemLines],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeShortText(
  value: unknown,
  minLen: number,
  maxLen: number,
  fallback: string,
): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const clean = stripUnsafeMarkupChars(value);
  const chars = Array.from(clean);
  if (chars.length < minLen) {
    return fallback;
  }
  return chars.slice(0, maxLen).join('');
}

function sanitizePoemLines(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) {
    return [...fallback];
  }
  const valid: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      continue;
    }
    const clean = stripUnsafeMarkupChars(item);
    const chars = Array.from(clean);
    if (chars.length >= 2 && chars.length <= 14) {
      valid.push(chars.slice(0, 14).join(''));
    }
    if (valid.length >= 4) {
      break;
    }
  }
  return valid.length >= 2 ? valid : [...fallback];
}

/**
 * Strict field & range whitelist validator for /api/ai/poem-to-scene response JSON.
 */
export function validatePoemToScenePayload(
  raw: unknown,
  fallbackSeedText: string,
): PoemToSceneResult {
  const fallback = generateLocalPoemToScene(fallbackSeedText);
  if (!isRecord(raw)) {
    return fallback;
  }

  const timeOfDay: TimeOfDay =
    raw.timeOfDay === 'day' ||
    raw.timeOfDay === 'dusk' ||
    raw.timeOfDay === 'night'
      ? raw.timeOfDay
      : fallback.timeOfDay;

  const weather: WeatherType =
    raw.weather === 'clear' || raw.weather === 'rain'
      ? raw.weather
      : fallback.weather;

  const lanterns =
    typeof raw.lanterns === 'boolean' ? raw.lanterns : fallback.lanterns;

  const peachBlossom =
    typeof raw.peachBlossom === 'number' && Number.isFinite(raw.peachBlossom)
      ? round2(raw.peachBlossom)
      : fallback.peachBlossom;

  const mistDensity =
    typeof raw.mistDensity === 'number' && Number.isFinite(raw.mistDensity)
      ? round2(raw.mistDensity)
      : fallback.mistDensity;

  return {
    title: sanitizeShortText(raw.title, 2, 8, fallback.title),
    timeOfDay,
    weather,
    lanterns,
    peachBlossom,
    mistDensity,
    poemLines: sanitizePoemLines(raw.poemLines, fallback.poemLines),
    seal: sanitizeShortText(raw.seal, 2, 4, fallback.seal),
  };
}

/**
 * Strict field whitelist validator for /api/ai/chronicle response JSON.
 */
export function validateChroniclePayload(
  raw: unknown,
  fallbackReq: ChronicleRequest,
): ChronicleResult {
  const fallback = generateLocalChronicle(fallbackReq);
  if (!isRecord(raw)) {
    return fallback;
  }

  return {
    headline: sanitizeShortText(raw.headline, 4, 28, fallback.headline),
    chatter: sanitizeShortText(raw.chatter, 8, 72, fallback.chatter),
    poemLines: sanitizePoemLines(raw.poemLines, fallback.poemLines),
  };
}
