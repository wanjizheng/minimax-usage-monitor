/**
 * Turns the raw `/v1/token_plan/remains` and `/account/query_balance` payloads into the
 * normalized model used by the UI. Pure functions — no `vscode` or network imports.
 *
 * Observed shape of `/v1/token_plan/remains` (M Plan, international):
 *
 * ```json
 * {
 *   "model_remains": [{
 *     "model_name": "general",
 *     "start_time": 1796662490727, "end_time": 1796680490727, "remains_time": 11112297,
 *     "current_interval_total_count": 0, "current_interval_usage_count": 0,
 *     "current_interval_status": 1, "current_interval_remaining_percent": 98,
 *     "weekly_start_time": 1796662203440, "weekly_end_time": 1797267003440,
 *     "weekly_remains_time": 597625010,
 *     "current_weekly_total_count": 0, "current_weekly_usage_count": 0,
 *     "current_weekly_status": 1, "current_weekly_remaining_percent": 93
 *   }],
 *   "base_resp": { "status_code": 0, "status_msg": "success" }
 * }
 * ```
 *
 * Modern M Plan answers with `*_remaining_percent` and zeroed counts. Legacy Token Plan /
 * Coding Plan keys answer with counts only, where `*_usage_count` is — despite its name —
 * the amount *left* in the window (see `countSemantics`).
 */

import { BalanceSnapshot, ModelQuota, PlanSnapshot, QuotaWindow, WindowKind } from './types';

export type CountSemantics = 'remaining' | 'used';

export interface ParseOptions {
  /** How to read `*_usage_count` when the response carries no `*_remaining_percent`. */
  countSemantics: CountSemantics;
}

/** Raised when the payload is not the JSON we expect. */
export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

function num(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Epoch ms. Values below 1e12 are treated as epoch seconds. */
function toEpochMs(value: unknown): number | null {
  const parsed = num(value);
  if (parsed === null || parsed <= 0) {
    return null;
  }
  return parsed < 1e12 ? Math.round(parsed * 1000) : Math.round(parsed);
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function pick(record: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null) {
      return value;
    }
  }
  return undefined;
}

interface TimeKeys {
  start: string;
  end: string;
  remains: string;
}

const TIME_KEYS: Record<WindowKind, TimeKeys> = {
  interval: { start: 'start_time', end: 'end_time', remains: 'remains_time' },
  weekly: { start: 'weekly_start_time', end: 'weekly_end_time', remains: 'weekly_remains_time' },
};

const PREFIX: Record<WindowKind, string> = {
  interval: 'current_interval_',
  weekly: 'current_weekly_',
};

function hasAnyKey(record: Record<string, unknown>, keys: string[]): boolean {
  return keys.some((key) => record[key] !== undefined && record[key] !== null);
}

function buildWindow(
  kind: WindowKind,
  entry: Record<string, unknown>,
  fetchedAt: number,
  options: ParseOptions,
): QuotaWindow {
  const prefix = PREFIX[kind];
  const times = TIME_KEYS[kind];

  const total = num(entry[`${prefix}total_count`]);
  const rawUsage = num(entry[`${prefix}usage_count`]);
  const explicitUsed = num(entry[`${prefix}used_count`]);
  const aliasRemaining = num(pick(entry, `${prefix}remaining_count`, `${prefix}remains_count`));
  const status = num(entry[`${prefix}status`]);
  let remainingPercent = num(entry[`${prefix}remaining_percent`]);

  let remainingCount: number | null = null;
  let usedCount: number | null = null;
  // A total of zero means the plan reports percentages only; its counts carry no information.
  if (total === null || total > 0) {
    if (explicitUsed !== null) {
      usedCount = explicitUsed;
      remainingCount = total !== null ? total - explicitUsed : null;
    } else if (aliasRemaining !== null) {
      remainingCount = aliasRemaining;
      usedCount = total !== null ? total - aliasRemaining : null;
    } else if (rawUsage !== null) {
      if (options.countSemantics === 'remaining') {
        remainingCount = rawUsage;
        usedCount = total !== null ? total - rawUsage : null;
      } else {
        usedCount = rawUsage;
        remainingCount = total !== null ? total - rawUsage : null;
      }
    }
  }

  if (remainingPercent === null && total !== null && total > 0) {
    if (remainingCount !== null) {
      remainingPercent = (remainingCount / total) * 100;
    } else if (usedCount !== null) {
      remainingPercent = ((total - usedCount) / total) * 100;
    }
  }
  if (remainingPercent !== null) {
    remainingPercent = clampPercent(remainingPercent);
  }

  const startTime = toEpochMs(pick(entry, times.start));
  const remainsMs = num(pick(entry, times.remains));
  let endTime = toEpochMs(pick(entry, times.end));
  if (endTime === null && remainsMs !== null && remainsMs > 0) {
    endTime = fetchedAt + remainsMs;
  }
  const windowMs =
    startTime !== null && endTime !== null && endTime > startTime ? endTime - startTime : null;

  return {
    kind,
    remainingPercent,
    totalCount: total,
    remainingCount,
    usedCount,
    startTime,
    endTime,
    windowMs,
    status,
    unlimited: status === 3,
  };
}

function parseModelEntry(
  entry: Record<string, unknown>,
  fetchedAt: number,
  options: ParseOptions,
): ModelQuota {
  const name = pick(entry, 'model_name', 'model', 'name');
  const modelName = typeof name === 'string' && name.trim() !== '' ? name.trim() : 'general';

  const intervalKeys = [
    `${PREFIX.interval}total_count`,
    `${PREFIX.interval}usage_count`,
    `${PREFIX.interval}remaining_percent`,
    `${PREFIX.interval}status`,
    TIME_KEYS.interval.start,
    TIME_KEYS.interval.end,
    TIME_KEYS.interval.remains,
  ];
  const weeklyKeys = [
    `${PREFIX.weekly}total_count`,
    `${PREFIX.weekly}usage_count`,
    `${PREFIX.weekly}remaining_percent`,
    `${PREFIX.weekly}status`,
    TIME_KEYS.weekly.start,
    TIME_KEYS.weekly.end,
    TIME_KEYS.weekly.remains,
  ];

  return {
    modelName,
    interval: hasAnyKey(entry, intervalKeys)
      ? buildWindow('interval', entry, fetchedAt, options)
      : null,
    weekly: hasAnyKey(entry, weeklyKeys) ? buildWindow('weekly', entry, fetchedAt, options) : null,
  };
}

/** Reads `base_resp` (current) or the legacy top-level `code` envelope. */
export function readEnvelope(body: unknown): { statusCode: number; statusMsg: string } {
  const root = asRecord(body);
  if (!root) {
    throw new ParseError('Response is not a JSON object');
  }
  const baseResp = asRecord(root.base_resp);
  if (baseResp) {
    return {
      statusCode: num(baseResp.status_code) ?? 0,
      statusMsg: typeof baseResp.status_msg === 'string' ? baseResp.status_msg : '',
    };
  }
  return {
    statusCode: num(root.code) ?? 0,
    statusMsg: typeof root.msg === 'string' ? root.msg : typeof root.message === 'string' ? root.message : '',
  };
}

/**
 * Normalizes a `/v1/token_plan/remains` payload.
 * @throws {ParseError} when the payload has no recognizable quota data.
 */
export function parsePlanResponse(
  body: unknown,
  fetchedAt: number,
  options: ParseOptions,
): PlanSnapshot {
  const envelope = readEnvelope(body);
  const root = asRecord(body)!;
  const data = asRecord(root.data) ?? root;

  let entries: unknown[] | null = null;
  if (Array.isArray(data.model_remains)) {
    entries = data.model_remains;
  } else if (Array.isArray(root.model_remains)) {
    entries = root.model_remains;
  } else if (hasAnyKey(data, ['current_interval_total_count', 'current_weekly_total_count'])) {
    // Legacy single-model payload without the array wrapper.
    entries = [data];
  }

  const models: ModelQuota[] = [];
  for (const entry of entries ?? []) {
    const record = asRecord(entry);
    if (record) {
      models.push(parseModelEntry(record, fetchedAt, options));
    }
  }

  if (models.length === 0) {
    throw new ParseError('Response contains no model_remains entries');
  }

  return {
    fetchedAt,
    models,
    statusCode: envelope.statusCode,
    statusMsg: envelope.statusMsg,
  };
}

function decimalString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() !== '') {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

/**
 * Normalizes an `/account/query_balance` payload.
 * @throws {ParseError} when the payload has no balance fields.
 */
export function parseBalanceResponse(body: unknown, fetchedAt: number): BalanceSnapshot {
  const root = asRecord(body);
  if (!root) {
    throw new ParseError('Response is not a JSON object');
  }
  const data = asRecord(root.data) ?? root;
  const availableAmount = decimalString(data.available_amount);
  if (availableAmount === null) {
    throw new ParseError('Response contains no available_amount');
  }
  return {
    fetchedAt,
    availableAmount,
    cashBalance: decimalString(data.cash_balance) ?? '',
    voucherBalance: decimalString(data.voucher_balance) ?? '',
    creditBalance: decimalString(data.credit_balance) ?? '',
    owedAmount: decimalString(data.owed_amount) ?? '',
    alertSwitch: data.balance_alert_switch === true,
    alertThreshold: decimalString(data.balance_alert_threshold) ?? '',
  };
}

/** True when every balance component is exactly zero (what an M Plan key reports). */
export function isBalanceZero(balance: BalanceSnapshot): boolean {
  const values = [
    balance.availableAmount,
    balance.cashBalance,
    balance.voucherBalance,
    balance.creditBalance,
    balance.owedAmount,
  ];
  return values.every((value) => value === '' || Number(value) === 0);
}

/** The model group the status bar shows first: `general` if present, otherwise the first entry. */
export function primaryModel(plan: PlanSnapshot): ModelQuota | null {
  return plan.models.find((model) => model.modelName === 'general') ?? plan.models[0] ?? null;
}
