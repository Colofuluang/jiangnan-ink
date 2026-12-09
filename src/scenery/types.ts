import type { StructureType, TerrainType } from '../world/grid';

export type SceneryTimeOfDay = 'day' | 'dusk' | 'night';
export type SceneryWeather = 'clear' | 'rain';

export interface SceneryAmbience {
  readonly timeOfDay: SceneryTimeOfDay;
  readonly weather: SceneryWeather;
}

export type GridCoord = readonly [col: number, row: number];

export type SceneId =
  | 'bridge-willow-stream'
  | 'islet-pagoda-dusk'
  | 'rainy-waterside-stage'
  | 'zigzag-lotus-breeze'
  | 'bamboo-rock-pavilion'
  | 'night-dock-lantern'
  | 'corridor-listening-rain'
  | 'paifang-tea-street'
  | 'peach-blossom-bank'
  | 'moonlit-canal-houses'
  | 'waterside-opera-echo'
  | 'misty-flat-bridge';

export interface SceneNeighborRequirement {
  /** Matching structure types in the local neighborhood. */
  readonly types: readonly StructureType[];
  /** Search radius in grid cells (Chebyshev by default). */
  readonly radius: number;
  /** Minimum number of distinct matching cells required. */
  readonly minCount: number;
  /** Distance metric for neighborhood check (defaults to 'chebyshev'). */
  readonly metric?: 'chebyshev' | 'manhattan';
  /** Whether matched cells must be outside the anchor/component cells (defaults to true). */
  readonly excludeSelf?: boolean;
  /** Whether matched neighbor cells must also touch water (4-way). */
  readonly requireWaterAdjacent?: boolean;
}

export interface SceneRule {
  /** Candidate anchor structure types. */
  readonly anchorTypes: readonly StructureType[];
  /** Optional required terrain for the anchor cell(s). */
  readonly anchorTerrain?: TerrainType;
  /** Anchor cell must be 4-adjacent to at least one water cell. */
  readonly anchorRequiresWaterAdjacent?: boolean;
  /** Anchor must sit on an isolated islet (4-connected islet surrounded solely by water). */
  readonly anchorRequiresIsolatedIslet?: boolean;
  /**
   * When set, connected anchor cells of matching types are grouped into a single
   * deterministic hit (1 anchor per connected structure).
   */
  readonly groupByComponent?: '4-way' | '8-way';
  /** Minimum cell count of the grouped connected component (defaults to 1). */
  readonly minComponentSize?: number;
  /** When grouping a component, require every cell in the component to be 4-adjacent to water. */
  readonly componentWaterAdjacentOnly?: boolean;
  /** Optional local water presence requirement around the anchor/component. */
  readonly requireWater?: {
    readonly radius: number;
    readonly minCount: number;
  };
  /** Declarative neighborhood structure requirements (all must pass). */
  readonly neighbors?: readonly SceneNeighborRequirement[];
  /** Optional time-of-day / weather gate. */
  readonly ambience?: {
    readonly timeOfDay?: readonly SceneryTimeOfDay[];
    readonly weather?: readonly SceneryWeather[];
  };
}

export interface SceneDefinition {
  readonly id: SceneId;
  readonly name: string;
  readonly poem: readonly [string, string];
  readonly hint: string;
  readonly conditionSummary: string;
  readonly rule: SceneRule;
}

export interface SceneHit {
  readonly sceneId: SceneId;
  readonly anchor: GridCoord;
  readonly cells: readonly GridCoord[];
}

export interface SceneryFoundRecord {
  readonly at: string;
  readonly anchor: GridCoord;
}

export const SCENERY_SCHEMA_VERSION = 1 as const;

export interface ScenerySaveData {
  readonly gridSize?: number;
  readonly version: typeof SCENERY_SCHEMA_VERSION;
  readonly found: Readonly<Record<string, SceneryFoundRecord>>;
  readonly hints: readonly SceneId[];
}
