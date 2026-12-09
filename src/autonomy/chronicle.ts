import { getChapterLabel } from './chapters';
import { fnv1aHash } from '../ai/localPoemEngine';
import { GRID_COLS, GRID_ROWS, StructureType } from '../world/grid';
import {
  ARTISAN_SPECS,
  ArtisanRole,
  AutonomyDecision,
  AutonomyDecisionKind,
  AutonomyState,
  getWaterwayArchetypeInfo,
} from './types';
import type { SculptBrush } from './sculpt';

export const AUTONOMY_CHRONICLE_CAP = 28;

export interface AutonomyChronicleEntry {
  readonly id: string;
  readonly step: number;
  readonly col: number;
  readonly row: number;
  readonly artisan: ArtisanRole | 'origin';
  readonly kind: AutonomyDecisionKind | 'origin' | 'chapter' | 'sculpt';
  readonly semanticKey?: string;
  readonly count?: number;
  readonly alternatives?: readonly string[];
  readonly tag: string;
  readonly text: string;
}

function pickVariant<T>(list: readonly T[], seed: number, salt: string): T {
  const idx = (fnv1aHash(`${seed}:${salt}`) >>> 0) % list.length;
  return list[idx] ?? list[0]!;
}

function getPersonalityFlavor(state: AutonomyState): string {
  const { marketOpera, secludedGarden, bridgeWaterway } = state.personality;
  if (marketOpera >= secludedGarden && marketOpera >= bridgeWaterway) {
    return '市井烟火渐旺';
  }
  if (secludedGarden >= marketOpera && secludedGarden >= bridgeWaterway) {
    return '竹石园林清幽';
  }
  return '百桥水运通达';
}

function findWaterwayFocusCell(state: AutonomyState): { col: number; row: number } {
  let sumC = 0;
  let sumR = 0;
  let count = 0;
  const cells = state.world.cells;
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const cell = cells[row * GRID_COLS + col];
      if (cell && cell.terrain === 'stoneBank') {
        sumC += col;
        sumR += row;
        count += 1;
      }
    }
  }
  if (count === 0) {
    return { col: Math.floor(GRID_COLS / 2), row: Math.floor(GRID_ROWS / 2) };
  }
  return {
    col: Math.max(0, Math.min(GRID_COLS - 1, Math.round(sumC / count))),
    row: Math.max(0, Math.min(GRID_ROWS - 1, Math.round(sumR / count))),
  };
}

export function createOriginChronicleEntry(
  state: AutonomyState,
): AutonomyChronicleEntry {
  const info = getWaterwayArchetypeInfo(state.waterway);
  const focus = findWaterwayFocusCell(state);
  const flavor = getPersonalityFlavor(state);
  const text =
    state.waterway === 'blankWater'
      ? '一纸澄波初展，待君筑岸塑洲，四匠候于水畔。'
      : state.waterway === 'blankBank'
        ? '一纸素岸平铺，待君开河引渠，四匠静候相地。'
        : pickVariant(
            [
              `${info.label}水脉初定，四匠登岸相地，此镇颇具「${flavor}」气象。`,
              `新水初开，${info.label}曲岸已成，匠人携墨斗石锤入镇谋篇。`,
              `${info.label}碧波微澜，木石园船四匠各择一隅，水乡由此生长。`,
            ] as const,
            state.seed,
            `origin:${state.waterway}`,
          );

  return Object.freeze({
    id: `origin-${state.seed}-${state.waterway}`,
    step: 0,
    col: focus.col,
    row: focus.row,
    artisan: 'origin',
    kind: 'origin',
    tag: '水脉',
    text,
  });
}

export function createSculptChronicleEntry(
  brush: SculptBrush,
  terrainChangedCount: number,
  evictedCount: number,
  col: number,
  row: number,
  step: number,
  seq: number,
): AutonomyChronicleEntry {
  const actionText =
    brush === 'water'
      ? `开河引水 ${terrainChangedCount} 格，水脉流向由此一变`
      : brush === 'islet'
        ? `水中塑洲 ${terrainChangedCount} 格，烟波添一处孤洲高台`
        : `筑起青石岸 ${terrainChangedCount} 格，新岸已成待匠人营屋`;
  const evictSuffix = evictedCount > 0 ? `（清退旧筑 ${evictedCount} 处）` : '';
  return Object.freeze({
    id: `sculpt-${step}-${seq}-${col}-${row}`,
    step,
    col,
    row,
    artisan: 'origin',
    kind: 'sculpt',
    tag: '治水',
    text: `${actionText}${evictSuffix}。`,
  });
}

function getHouseVariantName(variant?: string): string {
  if (variant === 'balcony2F') return '两层挑楼';
  if (variant === 'shopResidence') return '前店后宅';
  if (variant === 'cottage1F') return '临水小屋';
  return '粉墙民居';
}

function getStructureDisplayName(decision: AutonomyDecision): string {
  const t: StructureType = decision.structure.type;
  switch (t) {
    case 'house':
      return getHouseVariantName(decision.structure.houseVariant);
    case 'teahouse':
      return '临水茶楼';
    case 'operaStage':
      return '水畔戏台';
    case 'watersideCorridor':
      return '水榭长廊';
    case 'pagoda':
      return '八角古塔';
    case 'archBridge':
      return '青石拱桥';
    case 'zigzagBridge':
      return '九曲平桥';
    case 'flatBridge':
      return '平石板桥';
    case 'paifang':
      return '青石牌坊';
    case 'dock':
      return '木石码头';
    case 'pavilion':
      return decision.structure.pavilionVariant === 'hexagon' ? '六角攒尖亭' : '四角园林亭';
    case 'willow':
      return '岸边垂柳';
    case 'peach':
      return '淡粉桃树';
    case 'lotus':
      return '碧叶荷塘';
    case 'bamboo':
      return '清雅翠竹';
    case 'taihuRock':
      return '太湖峰石';
    case 'stoneLantern':
      return '青石灯笼';
    case 'courtyardWall':
      return '漏窗粉墙';
    default:
      return '江南雅筑';
  }
}

function getChronicleTag(decision: AutonomyDecision): string {
  if (decision.kind === 'renovate') return '翻新';
  if (decision.kind === 'retireToGarden') return '辟园';
  const t = decision.structure.type;
  if (t === 'archBridge' || t === 'zigzagBridge' || t === 'flatBridge') return '架桥';
  if (t === 'dock') return '开渡';
  if (t === 'pagoda') return '立塔';
  if (t === 'teahouse' || t === 'operaStage' || t === 'paifang') return '成市';
  if (t === 'house' || t === 'watersideCorridor') return '营屋';
  if (t === 'stoneLantern') return '点灯';
  return '植景';
}

/**
 * Generates a 100% original local ancient-style Jiangnan chronicle sentence
 * for an autonomous construction / renovation / garden-retirement event.
 */
export function createChronicleEntryFromDecision(
  decision: AutonomyDecision,
  seed: number,
): AutonomyChronicleEntry {
  const artisanLabel = ARTISAN_SPECS[decision.artisan]?.label ?? '匠人';
  const name = getStructureDisplayName(decision);
  const tag = getChronicleTag(decision);
  const salt = `${decision.step}:${decision.col},${decision.row}:${decision.structure.type}`;

  let text: string;
  let variants: readonly string[] = [];
  if (decision.kind === 'renovate') {
    const lines = [
      `老巷旧舍拆旧换新，${artisanLabel}搭竹架起成一座${name}。`,
      `${artisanLabel}拂去旧瓦，于原址翻造${name}，街巷气象一新。`,
      `烟火渐稠，旧屋退场，${artisanLabel}顺势新构${name}。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (decision.kind === 'retireToGarden') {
    const lines = [
      `退屋还园，${artisanLabel}拆让旧舍半隅，新辟${name}透气留白。`,
      `旧屋让路与清风，${artisanLabel}于巷隅点缀${name}，疏影横斜。`,
      `水镇不求满铺，${artisanLabel}化旧屋为${name}，院落更显清幽。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (
    decision.structure.type === 'archBridge' ||
    decision.structure.type === 'zigzagBridge' ||
    decision.structure.type === 'flatBridge'
  ) {
    const lines = [
      `${artisanLabel}择窄津落石，跨水架起${name}，两岸行人始得通途。`,
      `水巷收束处，${artisanLabel}合榫砌就${name}，桥影映入碧波。`,
      `一桥飞架窄水巷，${artisanLabel}落成${name}，桥头渐聚烟火。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (decision.structure.type === 'dock') {
    const lines = [
      `${artisanLabel}临深水打桩系缆，新开一座${name}，待乌篷停泊。`,
      `外港水阔，${artisanLabel}筑就${name}，水路往来由此贯通。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (decision.structure.type === 'pagoda') {
    const lines = [
      `远岸孤洲起高架，${artisanLabel}层层收分，终成${name}镇守水口。`,
      `孤洲之上竹架渐落，${artisanLabel}立起${name}，翘角飞檐入云端。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (
    decision.structure.type === 'teahouse' ||
    decision.structure.type === 'operaStage'
  ) {
    const lines = [
      `桥畔街市渐熟，${artisanLabel}起杉木架落成${name}，引得邻里驻足。`,
      `${artisanLabel}临水构筑${name}，待暮色掌灯，便有茶香戏韵。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (decision.structure.type === 'house') {
    const lines = [
      `${artisanLabel}依岸相地，架梁覆瓦，新落成一户${name}，炊烟初起。`,
      `粉墙黛瓦错落相接，${artisanLabel}沿巷添置${name}，渐成水乡人家。`,
      `杉木竹架揭去，${artisanLabel}筑就${name}，暖窗临水照青石。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (decision.structure.type === 'stoneLantern') {
    const lines = [
      `${artisanLabel}于水岸石阶旁立起${name}，入夜便添一星暖光。`,
      `青石雕琢成${name}，${artisanLabel}安于河埠转角照亮归舟。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (decision.structure.type === 'paifang') {
    const lines = [
      `${artisanLabel}跨青石街口立起${name}，坊巷格局由此分明。`,
      `四柱三间石坊落成，${artisanLabel}为水镇街口题立${name}。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else if (decision.structure.type === 'watersideCorridor') {
    const lines = [
      `${artisanLabel}临水架空起${name}，凭栏听雨，廊影随波微漾。`,
      `岸边添设一折${name}，${artisanLabel}细作卷棚与美人靠。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  } else {
    const lines = [
      `${artisanLabel}顺势留白，于水岸庭隅点缀${name}，满眼江南生机。`,
      `青苔岸旁，${artisanLabel}悉心布置${name}，与粉墙黛瓦相映成趣。`,
    ] as const;
    variants = lines;
    text = pickVariant(lines, seed, salt);
  }

  return Object.freeze({
    id: `step-${decision.step}-${decision.col}-${decision.row}`,
    step: decision.step,
    col: decision.col,
    row: decision.row,
    artisan: decision.artisan,
    kind: decision.kind,
    tag,
    text,
    alternatives: Object.freeze([...variants,
      `${artisanLabel}循水街旧势，添置${name}，与近旁屋园相映。`,
      `${name}于老街一隅落成，清风与烟火又得安处。`,
      `顺着水势续成${name}，街坊景致渐次丰盈。`,
      `此番营成${name}，仍留小巷通往河埠。`,
      `${artisanLabel}收起墨斗，${name}已入水乡画卷。`,
    ]),
    semanticKey: `${decision.kind}:${decision.structure.type}:${decision.structure.houseVariant ?? ''}`,
    count: 1,
  });
}

/**
 * Reconstructs chronicle entries from an AutonomyState (newest first).
 */
export function buildChronicleHistory(
  state: AutonomyState,
  maxEntries: number = AUTONOMY_CHRONICLE_CAP,
): readonly AutonomyChronicleEntry[] {
  let entries: readonly AutonomyChronicleEntry[] = [createOriginChronicleEntry(state)];
  const milestones = createChapterChronicleEntries(state);
  const events = [...state.recentDecisions.map(d => createChronicleEntryFromDecision(d, state.seed)), ...milestones]
    .sort((a, b) => a.step - b.step || (a.kind === 'chapter' ? -1 : 1));
  for (const entry of events) entries = prependChronicleEntry(entries, entry, maxEntries);
  return entries;
}

export function createChapterChronicleEntries(state: AutonomyState): readonly AutonomyChronicleEntry[] {
  const focus = findWaterwayFocusCell(state);
  return state.chapterEvents.map(event => Object.freeze({
    id: `chapter-${state.seed}-${event.chapter}`,
    step: event.step, col: focus.col, row: focus.row,
    artisan: 'origin' as const, kind: 'chapter' as const, tag: '新章',
    text: getChapterLabel(event.chapter),
  }));
}

export function prependChronicleEntry(
  entries: readonly AutonomyChronicleEntry[],
  nextEntry: AutonomyChronicleEntry,
  maxEntries: number = AUTONOMY_CHRONICLE_CAP,
): readonly AutonomyChronicleEntry[] {
  if (entries.some(entry => entry.id === nextEntry.id)) return entries;
  const limit = Math.max(0, Math.trunc(maxEntries));
  if (!limit) return Object.freeze([]);
  const previous = entries[0];
  const merging = previous && nextEntry.semanticKey && previous.semanticKey === nextEntry.semanticKey;
  const rest = merging ? entries.slice(1) : entries;
  let text = nextEntry.text;
  const recentTexts = new Set(rest.slice(0, 6).map(entry => entry.text.replace(/（沿巷接续 \d+ 记）$/, '')));
  if (recentTexts.has(text)) text = nextEntry.alternatives?.find(line => !recentTexts.has(line)) ?? text;
  const count = merging ? (previous.count ?? 1) + (nextEntry.count ?? 1) : nextEntry.count;
  const next = Object.freeze({ ...nextEntry, count, text: merging ? `${text}（沿巷接续 ${count} 记）` : text });
  const combined = [next, ...rest];
  // Honor small caller caps too; full history keeps all milestones plus the origin.
  const pinned = combined.filter(entry => entry.id !== next.id && (entry.kind === 'chapter' || entry.kind === 'origin'));
  const origin = pinned.find(entry => entry.kind === 'origin');
  const priority = [...(origin ? [origin] : []), ...pinned.filter(entry => entry.kind === 'chapter')];
  const protectedIds = new Set([next.id, ...priority.slice(0, limit - 1).map(entry => entry.id)]);
  let regularBudget = limit - protectedIds.size;
  return Object.freeze(combined.filter(entry => protectedIds.has(entry.id) || (entry.kind !== 'chapter' && entry.kind !== 'origin' && regularBudget-- > 0)).slice(0, limit));
}
