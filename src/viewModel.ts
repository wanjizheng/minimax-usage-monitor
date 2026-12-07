/**
 * Builds everything the UI shows from the raw service state. Pure functions: no `vscode`
 * imports, strings are passed in, so the status bar text and the dashboard payload are
 * unit-testable.
 */

import { formatCount, formatDecimal, formatDuration, formatPercent, formatWindowPercent } from './format';
import { downsample, seriesFor, SeriesPoint, UsageHistory } from './history';
import { computePace, PaceInfo } from './pace';
import { CountSemantics, isBalanceZero, primaryModel } from './parse';
import { format, Strings } from './strings';
import { ModelQuota, QuotaWindow, Region, UsageState, WindowKind } from './types';

export type Level = 'normal' | 'warning' | 'critical';

export type KeySource = 'setting' | 'secret' | 'env';

export interface KeyInfo {
  masked: string;
  source: KeySource;
  /** Human-readable origin, e.g. `Secret Storage` or `MINIMAX_API_KEY`. */
  sourceLabel: string;
  /** True when the key looks like a pay-as-you-go key (`sk-api-`). */
  payAsYouGo: boolean;
}

export interface ViewConfig {
  region: Region;
  refreshIntervalMinutes: number;
  countSemantics: CountSemantics;
  statusBar: {
    display: 'remaining' | 'used';
    layout: 'detailed' | 'compact' | 'minimal';
    showResetCountdown: boolean;
    showBalance: boolean;
  };
  thresholds: {
    warning: number;
    critical: number;
  };
}

export interface StatusBarModel {
  kind: 'no-key' | 'loading' | 'error' | 'ok';
  text: string;
  level: Level;
  /** Markdown, rendered as the status bar hover tooltip. */
  tooltip: string;
}

const MAX_CHART_POINTS = 240;

function windowLabel(strings: Strings, kind: WindowKind): string {
  return kind === 'interval' ? strings['label.interval'] : strings['label.weekly'];
}

function windowLongLabel(strings: Strings, kind: WindowKind): string {
  return kind === 'interval' ? strings['label.intervalLong'] : strings['label.weeklyLong'];
}

function windowsOf(model: ModelQuota | null): QuotaWindow[] {
  if (!model) {
    return [];
  }
  return [model.interval, model.weekly].filter((window): window is QuotaWindow => window !== null);
}

/** The window that binds first: the lowest remaining share among the tracked windows. */
export function lowestWindow(windows: QuotaWindow[]): QuotaWindow | null {
  let lowest: QuotaWindow | null = null;
  for (const window of windows) {
    if (window.remainingPercent === null) {
      continue;
    }
    if (lowest === null || window.remainingPercent < (lowest.remainingPercent ?? Infinity)) {
      lowest = window;
    }
  }
  return lowest;
}

export function levelFor(
  remainingPercent: number | null,
  thresholds: ViewConfig['thresholds'],
): Level {
  if (remainingPercent === null) {
    return 'normal';
  }
  if (remainingPercent <= thresholds.critical) {
    return 'critical';
  }
  if (remainingPercent <= thresholds.warning) {
    return 'warning';
  }
  return 'normal';
}

function relativeAge(strings: Strings, from: number, now: number): string {
  const ms = Math.max(0, now - from);
  if (ms < 60_000) {
    return strings['time.justNow'];
  }
  return format(strings['time.ago'], formatDuration(ms));
}

function tooltipFooter(strings: Strings, state: UsageState, config: ViewConfig, now: number): string {
  const lines: string[] = [];
  if (state.plan) {
    lines.push(
      `${format(strings['tooltip.lastUpdated'], relativeAge(strings, state.plan.fetchedAt, now))} · ${format(
        strings['tooltip.autoRefresh'],
        config.refreshIntervalMinutes,
      )}`,
    );
  }
  if (state.planError) {
    lines.push(format(strings['tooltip.planError'], state.planError));
  }
  lines.push('');
  lines.push(
    `[${strings['tooltip.openDashboard']}](command:minimaxUsage.showDashboard) · [${strings['tooltip.refresh']}](command:minimaxUsage.refresh) · [${strings['tooltip.setKey']}](command:minimaxUsage.setApiKey)`,
  );
  return lines.join('\n');
}

export function buildStatusBarModel(
  state: UsageState,
  config: ViewConfig,
  key: KeyInfo | null,
  strings: Strings,
  now: number,
): StatusBarModel {
  if (!key) {
    return {
      kind: 'no-key',
      text: `$(key) ${strings['status.noKey']}`,
      level: 'normal',
      tooltip: `**${strings['tooltip.title']}**\n\n${strings['tooltip.noKey']}\n\n[${strings['tooltip.setKey']}](command:minimaxUsage.setApiKey)`,
    };
  }

  const primary = state.plan ? primaryModel(state.plan) : null;
  const windows = windowsOf(primary);
  const balance = state.balance && !isBalanceZero(state.balance) ? state.balance : null;
  const used = config.statusBar.display === 'used';

  if (windows.length === 0 && !balance) {
    if (state.refreshing) {
      return {
        kind: 'loading',
        text: `$(sync~spin) ${strings['status.loading']}`,
        level: 'normal',
        tooltip: `**${strings['tooltip.title']}**\n\n${strings['tooltip.loading']}`,
      };
    }
    const detail = state.planError ?? state.balanceError ?? strings['tooltip.noData'];
    return {
      kind: 'error',
      text: `$(warning) ${strings['status.error']}`,
      level: 'normal',
      tooltip: `**${strings['tooltip.title']}**\n\n${format(strings['tooltip.error'], detail)}\n\n${tooltipFooter(strings, state, config, now)}`,
    };
  }

  const lowest = lowestWindow(windows);
  const level = levelFor(lowest?.remainingPercent ?? null, config.thresholds);
  const icon = level === 'normal' ? '$(pulse)' : '$(warning)';

  const segments = windows.map((window) => {
    const percent = formatWindowPercent(window, used);
    return config.statusBar.layout === 'detailed'
      ? `${windowLabel(strings, window.kind)} ${percent}`
      : percent;
  });

  let body: string;
  if (config.statusBar.layout === 'minimal') {
    const picked = lowest ?? windows[0];
    body = picked ? formatWindowPercent(picked, used) : '';
  } else {
    body = segments.join(' · ');
  }
  if (body === '') {
    body = strings['status.noQuota'];
  }

  let text = `${icon} ${body}`;

  if (config.statusBar.showResetCountdown) {
    const soonest = windows
      .map((window) => (window.endTime === null ? null : window.endTime - now))
      .filter((ms): ms is number => ms !== null)
      .sort((a, b) => a - b)[0];
    if (soonest !== undefined) {
      text += ` · $(watch) ${formatDuration(soonest)}`;
    }
  }

  if (balance && config.statusBar.showBalance && config.statusBar.layout !== 'minimal') {
    text += ` · $(credit-card) ${formatDecimal(balance.availableAmount)}`;
  }

  const tooltipLines: string[] = [`**${strings['tooltip.title']}**`, ''];
  for (const window of windows) {
    const share = window.unlimited
      ? strings['tooltip.unlimited']
      : format(
          used ? strings['tooltip.usedShare'] : strings['tooltip.remainingShare'],
          formatWindowPercent(window, used),
        );
    const reset =
      window.endTime === null ? '' : ` · ${format(strings['tooltip.resetsIn'], formatDuration(window.endTime - now))}`;
    const pace = computePace(window, now);
    const runsOut =
      pace.status === 'critical' && pace.exhaustAt !== null
        ? ` · ${format(strings['tooltip.runsOutIn'], formatDuration(pace.exhaustAt - now))}`
        : '';
    tooltipLines.push(`- ${windowLongLabel(strings, window.kind)}: ${share}${reset}${runsOut}`);
    if (window.totalCount !== null && window.remainingCount !== null) {
      tooltipLines.push(
        `  - ${format(strings['tooltip.counts'], formatCount(window.remainingCount), formatCount(window.totalCount))}`,
      );
    }
  }
  if (balance) {
    tooltipLines.push(`- ${format(strings['tooltip.balance'], formatDecimal(balance.availableAmount))}`);
  }
  tooltipLines.push('');
  tooltipLines.push(tooltipFooter(strings, state, config, now));

  return {
    kind: 'ok',
    text,
    level,
    tooltip: tooltipLines.join('\n'),
  };
}

export interface DashboardWindow {
  kind: WindowKind;
  label: string;
  longLabel: string;
  remainingPercent: number | null;
  unlimited: boolean;
  totalCount: number | null;
  remainingCount: number | null;
  usedCount: number | null;
  startTime: number | null;
  endTime: number | null;
  windowMs: number | null;
  pace: PaceInfo;
}

export interface DashboardModel {
  modelName: string;
  windows: DashboardWindow[];
}

export interface DashboardBalance {
  availableAmount: string;
  cashBalance: string;
  voucherBalance: string;
  creditBalance: string;
  owedAmount: string;
}

export interface DashboardHistory {
  modelName: string;
  interval: SeriesPoint[];
  weekly: SeriesPoint[];
}

export interface DashboardState {
  now: number;
  hasKey: boolean;
  key: KeyInfo | null;
  refreshing: boolean;
  planError: string | null;
  balanceError: string | null;
  fetchedAt: number | null;
  refreshIntervalMinutes: number;
  region: Region;
  models: DashboardModel[];
  balance: DashboardBalance | null;
  history: DashboardHistory[];
  thresholds: ViewConfig['thresholds'];
  consoleUrl: string;
  keysUrl: string;
  strings: Strings;
}

/** A series is worth charting when it has at least two samples and one real value. */
function hasTrend(series: SeriesPoint[]): boolean {
  return series.length >= 2 && series.some((point) => point.value !== null);
}

function toDashboardWindow(window: QuotaWindow, strings: Strings, now: number): DashboardWindow {
  return {
    kind: window.kind,
    label: windowLabel(strings, window.kind),
    longLabel: windowLongLabel(strings, window.kind),
    remainingPercent: window.remainingPercent,
    unlimited: window.unlimited,
    totalCount: window.totalCount,
    remainingCount: window.remainingCount,
    usedCount: window.usedCount,
    startTime: window.startTime,
    endTime: window.endTime,
    windowMs: window.windowMs,
    pace: computePace(window, now),
  };
}

export function buildDashboardState(
  state: UsageState,
  history: UsageHistory,
  config: ViewConfig,
  key: KeyInfo | null,
  strings: Strings,
  now: number,
  consoleUrl: string,
  keysUrl: string,
): DashboardState {
  const models: DashboardModel[] = (state.plan?.models ?? []).map((model) => ({
    modelName: model.modelName,
    windows: windowsOf(model).map((window) => toDashboardWindow(window, strings, now)),
  }));

  const chartHistory: DashboardHistory[] = (state.plan?.models ?? [])
    .map((model) => ({
      modelName: model.modelName,
      interval: downsample(seriesFor(history, model.modelName, 'interval'), MAX_CHART_POINTS),
      weekly: downsample(seriesFor(history, model.modelName, 'weekly'), MAX_CHART_POINTS),
    }))
    .filter((entry) => hasTrend(entry.interval) || hasTrend(entry.weekly));

  // A zero balance is all an M Plan key ever reports; only show it when it carries meaning.
  const showBalance =
    state.balance !== null && (!isBalanceZero(state.balance) || key?.payAsYouGo === true);

  return {
    now,
    hasKey: key !== null,
    key,
    refreshing: state.refreshing,
    planError: state.planError,
    balanceError: state.balanceError,
    fetchedAt: state.plan?.fetchedAt ?? state.balance?.fetchedAt ?? null,
    refreshIntervalMinutes: config.refreshIntervalMinutes,
    region: config.region,
    models,
    balance: showBalance
      ? {
          availableAmount: formatDecimal(state.balance!.availableAmount),
          cashBalance: formatDecimal(state.balance!.cashBalance),
          voucherBalance: formatDecimal(state.balance!.voucherBalance),
          creditBalance: formatDecimal(state.balance!.creditBalance),
          owedAmount: formatDecimal(state.balance!.owedAmount),
        }
      : null,
    history: chartHistory,
    thresholds: config.thresholds,
    consoleUrl,
    keysUrl,
    strings,
  };
}

/** `98%` / `∞` / `—` for a dashboard window, matching the status bar formatting. */
export function describeWindowShare(window: Pick<DashboardWindow, 'remainingPercent' | 'unlimited'>): string {
  if (window.unlimited) {
    return '∞';
  }
  return formatPercent(window.remainingPercent);
}
