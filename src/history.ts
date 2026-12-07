/**
 * Local usage history: one sample per successful refresh, kept in extension global state.
 * Used for the dashboard trend chart and the "change since last refresh" figures.
 * Pure functions — no `vscode` imports.
 */

import { ModelQuota, WindowKind } from './types';

export interface HistorySample {
  /** Epoch ms. */
  t: number;
  /** model name -> [interval remaining %, weekly remaining %] */
  v: Record<string, [number | null, number | null]>;
}

export interface UsageHistory {
  version: 1;
  samples: HistorySample[];
}

export const HISTORY_VERSION = 1;
export const DEFAULT_MAX_SAMPLES = 4000;

export function createHistory(): UsageHistory {
  return { version: HISTORY_VERSION, samples: [] };
}

/** Accepts whatever was persisted; returns an empty history for anything malformed. */
export function sanitizeHistory(raw: unknown): UsageHistory {
  if (typeof raw !== 'object' || raw === null) {
    return createHistory();
  }
  const candidate = raw as Partial<UsageHistory>;
  if (candidate.version !== HISTORY_VERSION || !Array.isArray(candidate.samples)) {
    return createHistory();
  }
  const samples: HistorySample[] = [];
  for (const sample of candidate.samples) {
    if (typeof sample !== 'object' || sample === null) {
      continue;
    }
    const t = (sample as HistorySample).t;
    const v = (sample as HistorySample).v;
    if (typeof t !== 'number' || !Number.isFinite(t) || typeof v !== 'object' || v === null) {
      continue;
    }
    const values: HistorySample['v'] = {};
    for (const [model, pair] of Object.entries(v)) {
      if (Array.isArray(pair) && pair.length === 2) {
        const [interval, weekly] = pair;
        values[model] = [
          typeof interval === 'number' && Number.isFinite(interval) ? interval : null,
          typeof weekly === 'number' && Number.isFinite(weekly) ? weekly : null,
        ];
      }
    }
    samples.push({ t, v: values });
  }
  samples.sort((a, b) => a.t - b.t);
  return { version: HISTORY_VERSION, samples };
}

function toSample(t: number, models: ModelQuota[]): HistorySample {
  const v: HistorySample['v'] = {};
  for (const model of models) {
    v[model.modelName] = [
      model.interval?.remainingPercent ?? null,
      model.weekly?.remainingPercent ?? null,
    ];
  }
  return { t, v };
}

/**
 * Appends a sample and drops anything older than `retentionDays` or beyond `maxSamples`.
 * Returns a new history object; the input is not modified.
 */
export function appendSample(
  history: UsageHistory,
  t: number,
  models: ModelQuota[],
  retentionDays: number,
  maxSamples: number = DEFAULT_MAX_SAMPLES,
): UsageHistory {
  const cutoff = t - retentionDays * 24 * 60 * 60 * 1000;
  const samples = history.samples.filter((sample) => sample.t >= cutoff);
  samples.push(toSample(t, models));
  // Samples are appended in time order; guard against clock jumps by sorting.
  samples.sort((a, b) => a.t - b.t);
  return {
    version: HISTORY_VERSION,
    samples: samples.slice(Math.max(0, samples.length - maxSamples)),
  };
}

export interface SeriesPoint {
  t: number;
  /** Remaining percent, or null when the sample has no value for this window. */
  value: number | null;
}

export function seriesFor(
  history: UsageHistory,
  modelName: string,
  kind: WindowKind,
): SeriesPoint[] {
  const index = kind === 'interval' ? 0 : 1;
  return history.samples.map((sample) => ({
    t: sample.t,
    value: sample.v[modelName]?.[index] ?? null,
  }));
}

/**
 * Reduces a series to at most `maxPoints` points for charting, keeping the first and last
 * points and evenly spaced points in between.
 */
export function downsample(series: SeriesPoint[], maxPoints: number): SeriesPoint[] {
  if (maxPoints < 2 || series.length <= maxPoints) {
    return series;
  }
  const result: SeriesPoint[] = [];
  const step = (series.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    result.push(series[Math.min(series.length - 1, Math.round(i * step))]);
  }
  return result;
}
