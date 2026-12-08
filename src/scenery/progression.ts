import { getSceneDefinition, SCENERY_CATALOG } from './catalog';
import { recordSceneHits } from './storage';
import type {
  GridCoord,
  SceneHit,
  SceneId,
  ScenerySaveData,
} from './types';

export type CeremonyKind = 'unlock' | 'revisit';

export interface CeremonyQueueItem {
  readonly sceneId: SceneId;
  readonly name: string;
  readonly poem: readonly [string, string];
  readonly anchor: GridCoord;
  readonly kind: CeremonyKind;
}

export interface SceneryTransitionResult {
  readonly nextSave: ScenerySaveData;
  readonly nextActiveIds: ReadonlySet<SceneId>;
  readonly ceremonyEvents: readonly CeremonyQueueItem[];
  readonly newlyRecordedIds: readonly SceneId[];
}

export interface PostcardSceneOption {
  readonly id: 'current' | SceneId;
  readonly label: string;
  readonly title: string;
  readonly poemLines: readonly string[];
  readonly seal: string;
  readonly isActiveNow: boolean;
}

/**
 * Only normal sessions (no ?scenery=reset|all, no ?town=... debug override, no ?people=...)
 * are allowed to persist to localStorage key `jiangnan-ink:scenery`.
 */
export function isSceneryPersistAllowed(
  sessionPersistAllowed: boolean,
  townParam: string | null,
  peopleParam: string | null = null,
): boolean {
  return sessionPersistAllowed && townParam === null && peopleParam === null;
}

/**
 * Pure transition diff between previous active scene IDs and newly detected hits.
 * - Initial baseline (`isInitialBaseline: true`): establishes `nextActiveIds` without
 *   emitting any ceremony events (anti-spam on page open). When `seedFoundOnBaseline`
 *   is true, currently present scenes are silently recorded into `nextSave`.
 * - Subsequent user actions: any scene transitioning from absent -> present emits a
 *   deterministic FIFO CeremonyQueueItem (`'unlock'` if first-time, `'revisit'` if
 *   already recorded). Same-frame multiple scenes keep catalog/hit order.
 */
export function diffSceneryTransitions(
  prevActiveIds: ReadonlySet<SceneId>,
  hits: readonly SceneHit[],
  save: ScenerySaveData,
  nowIso: string,
  options: {
    readonly isInitialBaseline: boolean;
    readonly seedFoundOnBaseline?: boolean;
  },
): SceneryTransitionResult {
  const nextActiveIds = new Set<SceneId>();
  const firstHitById = new Map<SceneId, SceneHit>();

  for (const hit of hits) {
    nextActiveIds.add(hit.sceneId);
    if (!firstHitById.has(hit.sceneId)) {
      firstHitById.set(hit.sceneId, hit);
    }
  }

  if (options.isInitialBaseline) {
    if (options.seedFoundOnBaseline && hits.length > 0) {
      const { next, newlyFound } = recordSceneHits(save, hits, nowIso);
      return {
        nextSave: next,
        nextActiveIds,
        ceremonyEvents: [],
        newlyRecordedIds: newlyFound.map((h) => h.sceneId),
      };
    }
    return {
      nextSave: save,
      nextActiveIds,
      ceremonyEvents: [],
      newlyRecordedIds: [],
    };
  }

  const unlockHits: SceneHit[] = [];
  const ceremonyEvents: CeremonyQueueItem[] = [];

  for (const [sceneId, hit] of firstHitById.entries()) {
    if (prevActiveIds.has(sceneId)) {
      continue;
    }
    const def = getSceneDefinition(sceneId);
    const alreadyFound = Object.prototype.hasOwnProperty.call(save.found, sceneId);
    if (!alreadyFound) {
      unlockHits.push(hit);
      ceremonyEvents.push({
        sceneId,
        name: def.name,
        poem: def.poem,
        anchor: hit.anchor,
        kind: 'unlock',
      });
    } else {
      ceremonyEvents.push({
        sceneId,
        name: def.name,
        poem: def.poem,
        anchor: hit.anchor,
        kind: 'revisit',
      });
    }
  }

  if (unlockHits.length === 0) {
    return {
      nextSave: save,
      nextActiveIds,
      ceremonyEvents,
      newlyRecordedIds: [],
    };
  }

  const { next, newlyFound } = recordSceneHits(save, unlockHits, nowIso);
  return {
    nextSave: next,
    nextActiveIds,
    ceremonyEvents,
    newlyRecordedIds: newlyFound.map((h) => h.sceneId),
  };
}

/**
 * Formats an ISO timestamp for the Scenery Album's "初得时间" display.
 */
export function formatSceneryFoundTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    return '初见江南';
  }
  const date = new Date(parsed);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${year}.${month}.${day} ${hour}:${minute}`;
}

/**
 * Builds deterministic postcard title/poem options:
 * 1) Current inscription ("当前题跋")
 * 2) Currently active scenes (marked with "· 现景"), ordered by catalog
 * 3) Other collected scenes in `save.found`, ordered by catalog
 */
export function buildPostcardSceneOptions(
  currentInscription: {
    readonly title: string;
    readonly poemLines: readonly string[];
    readonly seal: string;
  },
  activeHits: readonly SceneHit[],
  save: ScenerySaveData,
): readonly PostcardSceneOption[] {
  const activeSet = new Set<SceneId>(activeHits.map((h) => h.sceneId));
  const options: PostcardSceneOption[] = [
    {
      id: 'current',
      label: `当前题跋 · ${currentInscription.title}`,
      title: currentInscription.title,
      poemLines: currentInscription.poemLines,
      seal: currentInscription.seal,
      isActiveNow: false,
    },
  ];

  const activeItems: PostcardSceneOption[] = [];
  const collectedOnlyItems: PostcardSceneOption[] = [];

  for (const def of SCENERY_CATALOG) {
    const isActive = activeSet.has(def.id);
    const isFound = Object.prototype.hasOwnProperty.call(save.found, def.id);
    if (!isActive && !isFound) {
      continue;
    }
    const item: PostcardSceneOption = {
      id: def.id,
      label: isActive ? `${def.name} · 现景` : def.name,
      title: def.name,
      poemLines: [def.poem[0], def.poem[1]],
      seal: def.name,
      isActiveNow: isActive,
    };
    if (isActive) {
      activeItems.push(item);
    } else {
      collectedOnlyItems.push(item);
    }
  }

  return [...options, ...activeItems, ...collectedOnlyItems];
}
