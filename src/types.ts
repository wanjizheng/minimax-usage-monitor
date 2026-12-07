/** Shared data model. Pure types only — no `vscode` imports, so this file is safe to use in tests. */

export type Region = 'global' | 'cn';

export type WindowKind = 'interval' | 'weekly';

/** One quota window (the rolling 5-hour window or the 7-day window) of one model group. */
export interface QuotaWindow {
  kind: WindowKind;
  /** Remaining share of the allowance, 0..100. `null` when the API reports no usable figure. */
  remainingPercent: number | null;
  /** Total allowance in requests/prompts, when the plan reports counts. */
  totalCount: number | null;
  remainingCount: number | null;
  usedCount: number | null;
  /** Epoch ms. */
  startTime: number | null;
  /** Epoch ms. */
  endTime: number | null;
  /** Length of the window in ms, when both ends are known. */
  windowMs: number | null;
  /** Raw `*_status` value. `3` is reported for unlimited / untracked windows. */
  status: number | null;
  unlimited: boolean;
}

export interface ModelQuota {
  /** e.g. `general`, `video`. */
  modelName: string;
  interval: QuotaWindow | null;
  weekly: QuotaWindow | null;
}

export interface PlanSnapshot {
  fetchedAt: number;
  models: ModelQuota[];
  statusCode: number;
  statusMsg: string;
}

export interface BalanceSnapshot {
  fetchedAt: number;
  /** Kept as the exact decimal strings the API returns (currency is not confirmed). */
  availableAmount: string;
  cashBalance: string;
  voucherBalance: string;
  creditBalance: string;
  owedAmount: string;
  alertSwitch: boolean;
  alertThreshold: string;
}

/** What the extension knows about the account at a point in time. */
export interface UsageState {
  plan: PlanSnapshot | null;
  balance: BalanceSnapshot | null;
  /** Error from the plan request, if the last refresh failed. */
  planError: string | null;
  /** Error from the balance request, if any. Balance is optional, so this is informational. */
  balanceError: string | null;
  refreshing: boolean;
}
