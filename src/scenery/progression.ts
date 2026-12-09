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
 * Only normal sessions (no ?scenery=reset|all, no ?town=... debug override, no ?people=...,
 * no ?season=..., no ?festival=...) are allowed to persist to localStorage key `jiangnan-ink:scenery`.
 */
export function isSceneryPersistAllowed(
  sessionPersistAllowed: boolean,
  townParam: string | null,
  peopleParam: string | null = null,
  seasonParam: string | null = null,
  festivalParam: string | null = null,
  scaffoldParam: string | null = null,
): boolean {
  return (
    sessionPersistAllowed &&
    townParam === null &&
    peopleParam === null &&
    scaffoldParam === null &&
    (seasonParam === null || seasonParam.trim().length === 0) &&
    (festivalParam === null || festivalParam.trim().length === 0)
  );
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

// ================= Step 24: Focus Hint Reveal, Deferred Ceremony & Gathering Hotspots =================

export const SCENERY_HOTSPOT_TTL_SECONDS = 35;
export const MAX_ACTIVE_SCENERY_HOTSPOTS = 6;
export const UNREVEALED_HINT_PLACEHOLDER = '燃一炷香，可闻此景诗韵线索。';

export interface SceneryHintRevealResult {
  readonly nextSave: ScenerySaveData;
  readonly status: 'revealed' | 'all-hints-revealed' | 'all-found';
  readonly revealedSceneId: SceneId | null;
  readonly hintText: string | null;
  readonly remainingUnfoundCount: number;
  readonly remainingUnrevealedCount: number;
}

export interface FocusHintBanner {
  readonly badge: string;
  readonly text: string;
  readonly status: SceneryHintRevealResult['status'];
}

export interface SceneryHotspotEntry {
  readonly id: string;
  readonly sceneId: SceneId;
  readonly col: number;
  readonly row: number;
  readonly label: string;
  readonly createdAtSec: number;
  readonly expiresAtSec: number;
}

export interface SceneryHotspotWalkTarget {
  readonly id: string;
  readonly col: number;
  readonly row: number;
  readonly weight: number;
  readonly label: string;
}

/**
 * Picks 1 unfound AND unrevealed scene from SCENERY_CATALOG and appends its ID to `save.hints`.
 * - Pure function, never mutates `save`.
 * - Gracefully handles all-found (12/12) or all-hints-revealed without error.
 */
export function revealNextSceneryHint(
  save: ScenerySaveData,
  seed = 0,
): SceneryHintRevealResult {
  const unfound = SCENERY_CATALOG.filter(
    (def) => !Object.prototype.hasOwnProperty.call(save.found, def.id),
  );
  if (unfound.length === 0) {
    return {
      nextSave: save,
      status: 'all-found',
      revealedSceneId: null,
      hintText: null,
      remainingUnfoundCount: 0,
      remainingUnrevealedCount: 0,
    };
  }

  const revealedSet = new Set<SceneId>(save.hints);
  const unrevealed = unfound.filter((def) => !revealedSet.has(def.id));
  if (unrevealed.length === 0) {
    return {
      nextSave: save,
      status: 'all-hints-revealed',
      revealedSceneId: null,
      hintText: null,
      remainingUnfoundCount: unfound.length,
      remainingUnrevealedCount: 0,
    };
  }

  const safeSeed = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) : 0;
  const chosen = unrevealed[safeSeed % unrevealed.length]!;
  const nextSave: ScenerySaveData = {
    ...save,
    hints: [...save.hints, chosen.id],
  };

  return {
    nextSave,
    status: 'revealed',
    revealedSceneId: chosen.id,
    hintText: chosen.hint,
    remainingUnfoundCount: unfound.length,
    remainingUnrevealedCount: unrevealed.length - 1,
  };
}

/**
 * Formats a safe plain-text banner for the focus completion modal.
 */
export function formatFocusHintBanner(result: SceneryHintRevealResult): FocusHintBanner {
  if (result.status === 'revealed' && result.hintText) {
    return {
      badge: '新得景谱线索',
      text: result.hintText,
      status: 'revealed',
    };
  }
  if (result.status === 'all-found') {
    return {
      badge: '景谱圆满',
      text: '十二景俱已入谱，满城风雅尽收卷中。',
      status: 'all-found',
    };
  }
  return {
    badge: '线索已全',
    text: '未得之景线索均已悉数揭示，待君亲手营造入谱。',
    status: 'all-hints-revealed',
  };
}

/**
 * Returns whether a given scene is already found, has its hint revealed, or is still hidden.
 */
export function getSceneHintVisibility(
  save: ScenerySaveData,
  sceneId: SceneId,
): 'found' | 'hinted' | 'hidden' {
  if (Object.prototype.hasOwnProperty.call(save.found, sceneId)) {
    return 'found';
  }
  if (save.hints.includes(sceneId)) {
    return 'hinted';
  }
  return 'hidden';
}

/**
 * True whenever focus flow is active (running/paused) OR the focus completion modal is open,
 * so new scenery naming ceremonies are deferred instead of interrupting focus.
 */
export function shouldDeferSceneryCeremony(
  focusActive: boolean,
  focusOverlayOpen: boolean,
): boolean {
  return focusActive || focusOverlayOpen;
}

/**
 * Pure FIFO append with sceneId deduplication for deferred ceremonies during focus.
 * If the same sceneId is already queued as 'revisit' and an 'unlock' arrives, upgrades in place.
 */
export function appendDeferredCeremonies(
  queue: readonly CeremonyQueueItem[],
  incoming: readonly CeremonyQueueItem[],
): readonly CeremonyQueueItem[] {
  if (incoming.length === 0) {
    return queue;
  }
  const next = [...queue];
  for (const item of incoming) {
    const existingIdx = next.findIndex((q) => q.sceneId === item.sceneId);
    if (existingIdx >= 0) {
      if (next[existingIdx]!.kind === 'revisit' && item.kind === 'unlock') {
        next[existingIdx] = item;
      }
      continue;
    }
    next.push(item);
  }
  return next;
}

/**
 * Registers newly formed scenes as timed gathering hotspots (default 35s TTL).
 * Deduplicates by anchor/scene ID, prunes expired entries, and caps active count.
 */
export function registerSceneryHotspots(
  current: readonly SceneryHotspotEntry[],
  events: readonly CeremonyQueueItem[],
  nowSec: number,
  ttlSec = SCENERY_HOTSPOT_TTL_SECONDS,
): readonly SceneryHotspotEntry[] {
  const safeTtl = Math.max(1, ttlSec);
  const active = current.filter((entry) => entry.expiresAtSec > nowSec);
  if (events.length === 0) {
    return active;
  }
  const byId = new Map<string, SceneryHotspotEntry>();
  for (const entry of active) {
    byId.set(entry.id, entry);
  }
  for (const ev of events) {
    const id = `scenery:${ev.sceneId}:${ev.anchor[0]},${ev.anchor[1]}`;
    byId.set(id, {
      id,
      sceneId: ev.sceneId,
      col: ev.anchor[0],
      row: ev.anchor[1],
      label: ev.name,
      createdAtSec: nowSec,
      expiresAtSec: nowSec + safeTtl,
    });
  }
  const merged = Array.from(byId.values());
  if (merged.length > MAX_ACTIVE_SCENERY_HOTSPOTS) {
    merged.sort((a, b) => b.createdAtSec - a.createdAtSec);
    return merged.slice(0, MAX_ACTIVE_SCENERY_HOTSPOTS);
  }
  return merged;
}

/**
 * Pure expiration filter for timed scenery hotspots.
 */
export function pruneExpiredSceneryHotspots(
  current: readonly SceneryHotspotEntry[],
  nowSec: number,
): { readonly next: readonly SceneryHotspotEntry[]; readonly changed: boolean } {
  if (current.length === 0) {
    return { next: current, changed: false };
  }
  const next = current.filter((entry) => entry.expiresAtSec > nowSec);
  return {
    next: next.length === current.length ? current : next,
    changed: next.length !== current.length,
  };
}

/**
 * Projects active SceneryHotspotEntry items to WalkHotspotInput-compatible targets.
 */
export function toWalkHotspotTargets(
  entries: readonly SceneryHotspotEntry[],
): readonly SceneryHotspotWalkTarget[] {
  return entries.map((entry) => ({
    id: entry.id,
    col: entry.col,
    row: entry.row,
    weight: 2.2,
    label: entry.label,
  }));
}
