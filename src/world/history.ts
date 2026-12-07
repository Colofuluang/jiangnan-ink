import { JiangnanWorld } from './grid';

export const DEFAULT_HISTORY_LIMIT = 150;
const MIN_HISTORY_LIMIT = 100;
const MAX_HISTORY_LIMIT = 200;

export interface WorldHistory {
  readonly past: readonly JiangnanWorld[];
  readonly present: JiangnanWorld;
  readonly future: readonly JiangnanWorld[];
  readonly maxSteps: number;
}

function clampHistoryLimit(limit: number): number {
  if (!Number.isFinite(limit)) {
    return DEFAULT_HISTORY_LIMIT;
  }
  return Math.max(
    MIN_HISTORY_LIMIT,
    Math.min(MAX_HISTORY_LIMIT, Math.floor(limit)),
  );
}

export function createHistory(
  initial: JiangnanWorld,
  maxSteps = DEFAULT_HISTORY_LIMIT,
): WorldHistory {
  return Object.freeze({
    past: Object.freeze([]),
    present: initial,
    future: Object.freeze([]),
    maxSteps: clampHistoryLimit(maxSteps),
  });
}

export function canUndo(history: WorldHistory): boolean {
  return history.past.length > 0;
}

export function canRedo(history: WorldHistory): boolean {
  return history.future.length > 0;
}

export function pushHistory(
  history: WorldHistory,
  next: JiangnanWorld,
): WorldHistory {
  if (next === history.present) {
    return history;
  }

  const nextPast = [...history.past, history.present];
  const overflow = nextPast.length - history.maxSteps;
  const trimmedPast = overflow > 0 ? nextPast.slice(overflow) : nextPast;

  return Object.freeze({
    past: Object.freeze(trimmedPast),
    present: next,
    future: Object.freeze([]),
    maxSteps: history.maxSteps,
  });
}

export function undoHistory(history: WorldHistory): WorldHistory {
  if (history.past.length === 0) {
    return history;
  }

  const previous = history.past[history.past.length - 1];
  if (!previous) {
    return history;
  }

  const nextPast = history.past.slice(0, -1);
  const nextFuture = [history.present, ...history.future].slice(
    0,
    history.maxSteps,
  );

  return Object.freeze({
    past: Object.freeze(nextPast),
    present: previous,
    future: Object.freeze(nextFuture),
    maxSteps: history.maxSteps,
  });
}

export function redoHistory(history: WorldHistory): WorldHistory {
  if (history.future.length === 0) {
    return history;
  }

  const next = history.future[0];
  if (!next) {
    return history;
  }

  const nextPast = [...history.past, history.present];
  const overflow = nextPast.length - history.maxSteps;
  const trimmedPast = overflow > 0 ? nextPast.slice(overflow) : nextPast;
  const nextFuture = history.future.slice(1);

  return Object.freeze({
    past: Object.freeze(trimmedPast),
    present: next,
    future: Object.freeze(nextFuture),
    maxSteps: history.maxSteps,
  });
}

export function resetHistory(
  initial: JiangnanWorld,
  maxSteps = DEFAULT_HISTORY_LIMIT,
): WorldHistory {
  return createHistory(initial, maxSteps);
}
