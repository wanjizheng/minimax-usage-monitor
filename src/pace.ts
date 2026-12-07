/**
 * "Pace" analysis: compares how much of a window's time has elapsed with how much of its
 * allowance has been consumed, and projects when the allowance would run out at the
 * current burn rate. Pure functions — no `vscode` imports.
 */

import { QuotaWindow } from './types';

export type PaceStatus =
  /** Nothing consumed yet. */
  | 'idle'
  /** Consuming slower than the window elapses. */
  | 'comfortable'
  /** Roughly keeping pace with the window. */
  | 'on-track'
  /** Projected to run out shortly before the window resets. */
  | 'fast'
  /** Projected to run out well before the window resets. */
  | 'critical'
  | 'unknown';

export interface PaceInfo {
  /** Share of the window that has elapsed, 0..100. */
  elapsedPercent: number | null;
  elapsedMs: number | null;
  usedPercent: number | null;
  /** usedPercent / elapsedPercent. Above 1 means burning faster than time passes. */
  ratio: number | null;
  /** Projected moment of exhaustion, only when it falls before the reset. */
  exhaustAt: number | null;
  timeToResetMs: number | null;
  status: PaceStatus;
}

/**
 * A projection needs some history: at least this much elapsed time, and this share of the
 * window, before the ratio is treated as meaningful. Without it a single early request
 * would project exhaustion of a week-long window.
 */
const MIN_ELAPSED_MS = 10 * 60 * 1000;
const MIN_ELAPSED_SHARE = 0.005;

const FAST_RATIO = 1.25;
const ON_TRACK_RATIO = 0.85;
/** Exhausting within this share of the window before the reset counts as a close call. */
const CLOSE_CALL_SLACK = 0.15;

export function computePace(window: QuotaWindow, now: number): PaceInfo {
  const usedPercent = window.remainingPercent === null ? null : 100 - window.remainingPercent;
  const timeToResetMs =
    window.endTime !== null ? Math.max(0, window.endTime - now) : null;

  let elapsedMs: number | null = null;
  let elapsedPercent: number | null = null;
  if (window.startTime !== null && window.endTime !== null && window.windowMs !== null) {
    elapsedMs = Math.max(0, Math.min(window.windowMs, now - window.startTime));
    elapsedPercent = (elapsedMs / window.windowMs) * 100;
  }

  const info: PaceInfo = {
    elapsedPercent,
    elapsedMs,
    usedPercent,
    ratio: null,
    exhaustAt: null,
    timeToResetMs,
    status: 'unknown',
  };

  if (usedPercent === null || elapsedMs === null || elapsedPercent === null) {
    return info;
  }
  if (usedPercent <= 0) {
    info.status = 'idle';
    return info;
  }
  const minElapsed =
    window.windowMs !== null
      ? Math.max(MIN_ELAPSED_MS, window.windowMs * MIN_ELAPSED_SHARE)
      : MIN_ELAPSED_MS;
  if (elapsedMs < minElapsed || elapsedPercent <= 0) {
    return info;
  }

  info.ratio = usedPercent / elapsedPercent;

  // Burning faster than the clock always exhausts the allowance before the reset; how
  // much sooner decides between "cutting it close" and "critical".
  const burnPerMs = usedPercent / elapsedMs;
  const exhaustAt = now + (100 - usedPercent) / burnPerMs;
  if (window.endTime !== null && exhaustAt < window.endTime) {
    info.exhaustAt = exhaustAt;
    const slackMs = window.endTime - exhaustAt;
    const closeCall = window.windowMs !== null && slackMs < window.windowMs * CLOSE_CALL_SLACK;
    info.status = closeCall ? 'fast' : 'critical';
  } else if (info.ratio >= FAST_RATIO) {
    info.status = 'fast';
  } else if (info.ratio >= ON_TRACK_RATIO) {
    info.status = 'on-track';
  } else {
    info.status = 'comfortable';
  }

  return info;
}
