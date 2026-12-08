import type { SceneDefinition, SceneId } from './types';

/**
 * First 12 original Jiangnan scenery definitions (100% original names, poems & hints).
 *
 * Progression gradient on createDefaultTown():
 * - Daytime clear hits (4): bridge-willow-stream, zigzag-lotus-breeze, bamboo-rock-pavilion, waterside-opera-echo
 * - Ambience-gated hits (5): islet-pagoda-dusk (dusk), rainy-waterside-stage (rain),
 *   night-dock-lantern (night), corridor-listening-rain (rain), moonlit-canal-houses (night)
 * - Player-built / layout-specific hits (3): paifang-tea-street, peach-blossom-bank, misty-flat-bridge
 */
export const SCENERY_CATALOG: readonly SceneDefinition[] = Object.freeze([
  {
    id: 'bridge-willow-stream',
    name: '小桥柳影',
    poem: ['石虹卧碧水', '细柳拂清波'],
    hint: '单孔石桥跨绿水，两岸翠柳伴行舟。',
    conditionSummary: '单孔拱桥跨水 + 2 格内有垂柳 + 邻接河道（全时段）',
    rule: {
      anchorTypes: ['archBridge'],
      groupByComponent: '4-way',
      requireWater: { radius: 1, minCount: 2 },
      neighbors: [{ types: ['willow'], radius: 2, minCount: 1 }],
    },
  },
  {
    id: 'islet-pagoda-dusk',
    name: '孤洲夕塔',
    poem: ['寒洲浮晚照', '宝刹入霞烟'],
    hint: '四面环水起孤洲，暮色垂照古塔檐。',
    conditionSummary: '孤立水洲上的八角古塔 + 暮色（dusk）',
    rule: {
      anchorTypes: ['pagoda'],
      anchorTerrain: 'islet',
      anchorRequiresIsolatedIslet: true,
      ambience: { timeOfDay: ['dusk'] },
    },
  },
  {
    id: 'rainy-waterside-stage',
    name: '烟雨戏楼',
    poem: ['微雨湿飞檐', '临波闻管弦'],
    hint: '临水起茶楼或戏台，待江南细雨落下。',
    conditionSummary: '临水茶楼或临水戏台 + 细雨（rain）',
    rule: {
      anchorTypes: ['operaStage', 'teahouse'],
      anchorRequiresWaterAdjacent: true,
      ambience: { weather: ['rain'] },
    },
  },
  {
    id: 'zigzag-lotus-breeze',
    name: '曲水荷风',
    poem: ['九折通幽渚', '风来十里香'],
    hint: '水湾架起九曲桥，桥畔铺开碧荷塘。',
    conditionSummary: '九曲平桥（多格连通归并）+ 2 格内有荷塘（全时段）',
    rule: {
      anchorTypes: ['zigzagBridge'],
      groupByComponent: '4-way',
      neighbors: [{ types: ['lotus'], radius: 2, minCount: 1 }],
    },
  },
  {
    id: 'bamboo-rock-pavilion',
    name: '竹石清亭',
    poem: ['修篁摇冷石', '孤亭纳清阴'],
    hint: '园林亭畔植翠竹，更须瘦石作清供。',
    conditionSummary: '园林亭 + 2 格内有翠竹 + 2 格内有太湖石（全时段）',
    rule: {
      anchorTypes: ['pavilion'],
      neighbors: [
        { types: ['bamboo'], radius: 2, minCount: 1 },
        { types: ['taihuRock'], radius: 2, minCount: 1 },
      ],
    },
  },
  {
    id: 'night-dock-lantern',
    name: '灯影夜泊',
    poem: ['石灯照寒渡', '夜泊一溪星'],
    hint: '临水木石码头旁立青石灯，入夜自有灯影泊舟。',
    conditionSummary: '临水码头 + 2 格内有青石灯笼 + 夜色（night）',
    rule: {
      anchorTypes: ['dock'],
      requireWater: { radius: 1, minCount: 1 },
      neighbors: [{ types: ['stoneLantern'], radius: 2, minCount: 1 }],
      ambience: { timeOfDay: ['night'] },
    },
  },
  {
    id: 'corridor-listening-rain',
    name: '长廊听雨',
    poem: ['临水三折廊', '凭栏听雨声'],
    hint: '三格以上水榭连成长廊，细雨时分最宜凭栏。',
    conditionSummary: '≥3 格连通临水水榭长廊 + 细雨（rain）',
    rule: {
      anchorTypes: ['watersideCorridor'],
      groupByComponent: '4-way',
      minComponentSize: 3,
      componentWaterAdjacentOnly: true,
      ambience: { weather: ['rain'] },
    },
  },
  {
    id: 'paifang-tea-street',
    name: '牌坊茶肆',
    poem: ['石坊开长巷', '茶烟出画楼'],
    hint: '青石牌坊跨街立，近旁茶楼与屋舍相映成肆。',
    conditionSummary: '青石牌坊 + 2 格内有茶楼且含 ≥2 处茶楼/民居（全时段）',
    rule: {
      anchorTypes: ['paifang'],
      neighbors: [
        { types: ['teahouse'], radius: 2, minCount: 1 },
        { types: ['teahouse', 'house'], radius: 2, minCount: 2 },
      ],
    },
  },
  {
    id: 'peach-blossom-bank',
    name: '桃岸临波',
    poem: ['芳桃映浅水', '春色满河湾'],
    hint: '白昼或暮色里，沿水岸连栽两株以上桃花。',
    conditionSummary: '≥2 株 8-相邻临水桃花 + 白昼或暮色（day / dusk）',
    rule: {
      anchorTypes: ['peach'],
      groupByComponent: '8-way',
      minComponentSize: 2,
      componentWaterAdjacentOnly: true,
      ambience: { timeOfDay: ['day', 'dusk'] },
    },
  },
  {
    id: 'moonlit-canal-houses',
    name: '枕河夜灯',
    poem: ['粉墙临碧水', '万户起渔灯'],
    hint: '三间以上民居枕河连排，入夜便见灯火映水。',
    conditionSummary: '≥3 格连通临水民居 + 夜色（night）',
    rule: {
      anchorTypes: ['house'],
      groupByComponent: '4-way',
      minComponentSize: 3,
      componentWaterAdjacentOnly: true,
      ambience: { timeOfDay: ['night'] },
    },
  },
  {
    id: 'waterside-opera-echo',
    name: '水台清音',
    poem: ['戏台临水起', '廊亭共赏音'],
    hint: '临水戏台近旁若有水榭或亭台相望，便成清音水台。',
    conditionSummary: '临水戏台 + 3 格内有水榭长廊或园林亭（全时段）',
    rule: {
      anchorTypes: ['operaStage'],
      anchorRequiresWaterAdjacent: true,
      neighbors: [{ types: ['watersideCorridor', 'pavilion'], radius: 3, minCount: 1 }],
    },
  },
  {
    id: 'misty-flat-bridge',
    name: '青溪平渡',
    poem: ['青石平溪渡', '翠竹映残荷'],
    hint: '平石板桥跨清溪，桥畔既有翠竹，水间亦有荷塘。',
    conditionSummary: '平石板桥跨水 + 2 格内有翠竹 + 2 格内有荷塘（全时段）',
    rule: {
      anchorTypes: ['flatBridge'],
      groupByComponent: '4-way',
      requireWater: { radius: 1, minCount: 1 },
      neighbors: [
        { types: ['bamboo'], radius: 2, minCount: 1 },
        { types: ['lotus'], radius: 2, minCount: 1 },
      ],
    },
  },
]);

export const SCENE_ID_LIST: readonly SceneId[] = Object.freeze(
  SCENERY_CATALOG.map((def) => def.id),
);

export const SCENE_ID_SET: ReadonlySet<string> = new Set<string>(SCENE_ID_LIST);

const SCENE_BY_ID = new Map<SceneId, SceneDefinition>(
  SCENERY_CATALOG.map((def) => [def.id, def]),
);

export function isValidSceneId(value: unknown): value is SceneId {
  return typeof value === 'string' && SCENE_ID_SET.has(value);
}

export function getSceneDefinition(id: SceneId): SceneDefinition {
  const def = SCENE_BY_ID.get(id);
  if (!def) {
    throw new Error(`Unknown sceneId: ${String(id)}`);
  }
  return def;
}
