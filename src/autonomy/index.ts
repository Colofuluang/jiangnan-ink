export {
  ALL_WATERWAY_ARCHETYPES,
  ARTISAN_SPECS,
  AUTONOMY_PREVIEW_MAX_STEPS,
  AUTONOMY_RECENT_DECISIONS_CAP,
  AUTONOMY_SCHEMA_VERSION,
  AUTONOMY_STORAGE_KEY,
  clampAutonomyPreviewSteps,
  createCityPersonality,
  CUSTOM_WATERWAY_ARCHETYPES,
  getArtisanForStructure,
  getWaterwayArchetypeInfo,
  normalizeAutonomySeed,
  normalizePersonality,
  parseAutonomyPreviewParams,
  parsePersonalityPreset,
  parseWaterwayArchetype,
  selectWaterwayFromSeed,
  VALID_ARTISAN_ROLES,
  VALID_DECISION_KINDS,
  VALID_PERSONALITY_PRESETS,
  VALID_WATERWAY_ARCHETYPES,
  WATERWAY_ARCHETYPES,
} from './types';
export type {
  ArtisanRole,
  ArtisanSpec,
  AutonomyDecision,
  AutonomyDecisionKind,
  AutonomyPreviewParams,
  AutonomyState,
  CityPersonality,
  CustomWaterwayArchetype,
  PersonalityPreset,
  ProceduralWaterwayArchetype,
  WaterwayArchetype,
  WaterwayArchetypeInfo,
} from './types';

export { analyzeWaterwayGeometry, generateWaterwayWorld } from './waterways';
export type { WaterwayGeometryStats } from './waterways';

export {
  computeMaxSameFacingHouseRun,
  computeSameFacingHouseRunIfPlaced,
  createAutonomyState,
  runAutonomySteps,
  stepAutonomy,
} from './planner';
export type { CreateAutonomyOptions } from './planner';

export {
  clearAutonomyState,
  loadAutonomyState,
  saveAutonomyState,
  validateAutonomyPayload,
} from './storage';
export type { LoadAutonomyResult, StorageLike } from './storage';

export {
  advanceDropFocusOnDecision,
  advanceGroundLureOnDecision,
  buildAutonomyFocusSummary,
  computeInterventionScoreBonus,
  createArtisanDropFocus,
  createGroundLure,
  doesDecisionAdoptLure,
  getAutonomyFocusStageLabel,
  GROUND_LURE_ORDER,
  GROUND_LURE_SPECS,
  isElegantInspirationStructure,
  matchLureStructureStrength,
  resolveArtisanDropCell,
  resolveLurePlacementCell,
  tickDropFocus,
  tickGroundLure,
} from './intervention';
export type {
  ArtisanDropFocus,
  AutonomyStepContext,
  FocusAutonomySummary,
  GroundLureKind,
  GroundLureSpec,
  GroundLureState,
  ResolvedDropCell,
} from './intervention';

export { analyzeTownSpace, getTownFacings, isSpatiallyLegal, findTownSpaceViolations } from './spatial';
export { getChapterLabel, getLandOpenRatio } from './chapters';
export {
  applySculptStroke,
  applySculptWorldToAutonomyState,
  diffWorlds,
  enforceWorldStructuralIntegrity,
  getExpandedStructureCells,
  hasAnyLandCell,
  interpolateGridLine,
  previewSculptCell,
  verifyWorldSculptLegality,
} from './sculpt';
export type {
  SculptBrush,
  SculptCellCoord,
  SculptCellDiff,
  SculptCellPreview,
  SculptStrokeResult,
} from './sculpt';
export {
  canRedoSculpt,
  canUndoSculpt,
  createSculptHistory,
  pushSculptHistory,
  redoSculptHistory,
  SCULPT_HISTORY_LIMIT,
  undoSculptHistory,
} from './sculptHistory';
export type {
  SculptHistoryApplyResult,
  SculptHistoryEntry,
  SculptHistoryStack,
} from './sculptHistory';
