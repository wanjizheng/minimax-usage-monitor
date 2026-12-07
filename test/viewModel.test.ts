import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { createHistory, appendSample } from '../src/history';
import { BalanceSnapshot, ModelQuota, PlanSnapshot, UsageState } from '../src/types';
import {
  buildDashboardState,
  buildStatusBarModel,
  KeyInfo,
  lowestWindow,
  ViewConfig,
} from '../src/viewModel';

const NOW = 1_796_679_388_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const STRINGS: Record<string, string> = {
  'status.noKey': 'MiniMax: Set API Key',
  'status.loading': 'MiniMax',
  'status.error': 'MiniMax',
  'status.noQuota': 'no quota',
  'label.interval': '5h',
  'label.weekly': '7d',
  'label.intervalLong': '5-hour window',
  'label.weeklyLong': '7-day window',
  'time.justNow': 'just now',
  'time.ago': '{0} ago',
  'tooltip.title': 'MiniMax Usage',
  'tooltip.noKey': 'No API key is configured.',
  'tooltip.loading': 'Fetching usage…',
  'tooltip.noData': 'No usage data.',
  'tooltip.error': 'Could not read usage: {0}',
  'tooltip.planError': 'Quota: {0}',
  'tooltip.unlimited': 'unlimited',
  'tooltip.remainingShare': '{0} remaining',
  'tooltip.usedShare': '{0} used',
  'tooltip.resetsIn': 'resets in {0}',
  'tooltip.counts': '{0} of {1} left',
  'tooltip.balance': 'Balance: {0}',
  'tooltip.runsOutIn': 'runs out in ~{0}',
  'tooltip.lastUpdated': 'Updated {0}',
  'tooltip.autoRefresh': 'auto-refresh every {0} min',
  'tooltip.openDashboard': 'Open Dashboard',
  'tooltip.refresh': 'Refresh',
  'tooltip.setKey': 'Set API Key',
};

const CONFIG: ViewConfig = {
  region: 'global',
  refreshIntervalMinutes: 5,
  countSemantics: 'remaining',
  statusBar: { display: 'remaining', layout: 'detailed', showResetCountdown: false, showBalance: true },
  thresholds: { warning: 25, critical: 10 },
};

const KEY: KeyInfo = { masked: 'sk-cp-••••cdef', source: 'secret', sourceLabel: 'Secret Storage', payAsYouGo: false };

function windowOf(kind: 'interval' | 'weekly', remainingPercent: number | null, overrides = {}) {
  return {
    kind,
    remainingPercent,
    totalCount: 0,
    remainingCount: null,
    usedCount: null,
    startTime: NOW - HOUR,
    endTime: NOW + 4 * HOUR,
    windowMs: 5 * HOUR,
    status: 1,
    unlimited: false,
    ...overrides,
  };
}

function plan(models: ModelQuota[], fetchedAt = NOW - 30_000): PlanSnapshot {
  return { fetchedAt, models, statusCode: 0, statusMsg: 'success' };
}

const GENERAL: ModelQuota = {
  modelName: 'general',
  interval: windowOf('interval', 98),
  weekly: windowOf('weekly', 92, { startTime: NOW - 7 * HOUR, endTime: NOW + 7 * DAY - 7 * HOUR, windowMs: 7 * DAY }),
};

function stateOf(overrides: Partial<UsageState> = {}): UsageState {
  return { plan: null, balance: null, planError: null, balanceError: null, refreshing: false, ...overrides };
}

function balance(available: string): BalanceSnapshot {
  return {
    fetchedAt: NOW,
    availableAmount: available,
    cashBalance: available,
    voucherBalance: '0.00',
    creditBalance: '0.00',
    owedAmount: '0.00',
    alertSwitch: false,
    alertThreshold: '',
  };
}

test('asks for a key when none is configured', () => {
  const model = buildStatusBarModel(stateOf(), CONFIG, null, STRINGS, NOW);
  assert.equal(model.kind, 'no-key');
  assert.equal(model.text, '$(key) MiniMax: Set API Key');
  assert.equal(model.level, 'normal');
  assert.match(model.tooltip, /command:minimaxUsage\.setApiKey/);
});

test('shows a spinner while the first refresh is running', () => {
  const model = buildStatusBarModel(stateOf({ refreshing: true }), CONFIG, KEY, STRINGS, NOW);
  assert.equal(model.kind, 'loading');
  assert.equal(model.text, '$(sync~spin) MiniMax');
});

test('shows an error when nothing could be read', () => {
  const model = buildStatusBarModel(stateOf({ planError: 'boom' }), CONFIG, KEY, STRINGS, NOW);
  assert.equal(model.kind, 'error');
  assert.equal(model.text, '$(warning) MiniMax');
  assert.match(model.tooltip, /Could not read usage: boom/);
});

test('detailed layout lists both windows with their labels', () => {
  const model = buildStatusBarModel(stateOf({ plan: plan([GENERAL]) }), CONFIG, KEY, STRINGS, NOW);
  assert.equal(model.kind, 'ok');
  assert.equal(model.text, '$(pulse) 5h 98% · 7d 92%');
  assert.equal(model.level, 'normal');
  assert.match(model.tooltip, /5-hour window: 98% remaining · resets in 4h/);
  assert.match(model.tooltip, /7-day window: 92% remaining · resets in 6d 17h/);
  assert.match(model.tooltip, /Updated just now · auto-refresh every 5 min/);
  assert.match(model.tooltip, /command:minimaxUsage\.showDashboard/);
});

test('compact and minimal layouts', () => {
  const compact = buildStatusBarModel(
    stateOf({ plan: plan([GENERAL]) }),
    { ...CONFIG, statusBar: { ...CONFIG.statusBar, layout: 'compact' } },
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(compact.text, '$(pulse) 98% · 92%');

  const minimal = buildStatusBarModel(
    stateOf({ plan: plan([GENERAL]) }),
    { ...CONFIG, statusBar: { ...CONFIG.statusBar, layout: 'minimal' } },
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(minimal.text, '$(pulse) 92%', 'minimal shows the lowest window');
});

test('used display flips the percentages', () => {
  const model = buildStatusBarModel(
    stateOf({ plan: plan([GENERAL]) }),
    { ...CONFIG, statusBar: { ...CONFIG.statusBar, display: 'used' } },
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(model.text, '$(pulse) 5h 2% · 7d 8%');
  assert.match(model.tooltip, /5-hour window: 2% used/);
});

test('optional countdown uses the soonest reset', () => {
  const model = buildStatusBarModel(
    stateOf({ plan: plan([GENERAL]) }),
    { ...CONFIG, statusBar: { ...CONFIG.statusBar, showResetCountdown: true } },
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(model.text, '$(pulse) 5h 98% · 7d 92% · $(watch) 4h');
});

test('balance is appended only when it is non-zero', () => {
  const withBalance = buildStatusBarModel(
    stateOf({ plan: plan([GENERAL]), balance: balance('12.3400') }),
    CONFIG,
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(withBalance.text, '$(pulse) 5h 98% · 7d 92% · $(credit-card) 12.34');
  assert.match(withBalance.tooltip, /Balance: 12\.34/);

  const zero = buildStatusBarModel(
    stateOf({ plan: plan([GENERAL]), balance: balance('0.00') }),
    CONFIG,
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(zero.text, '$(pulse) 5h 98% · 7d 92%');

  const hidden = buildStatusBarModel(
    stateOf({ plan: plan([GENERAL]), balance: balance('12.3400') }),
    { ...CONFIG, statusBar: { ...CONFIG.statusBar, showBalance: false } },
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(hidden.text, '$(pulse) 5h 98% · 7d 92%');
});

test('shows the balance when there is no plan quota', () => {
  const model = buildStatusBarModel(
    stateOf({ planError: 'no plan for this key', balance: balance('7.50') }),
    CONFIG,
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(model.kind, 'ok');
  assert.equal(model.text, '$(pulse) no quota · $(credit-card) 7.5');
  assert.match(model.tooltip, /Quota: no plan for this key/);
});

test('levels follow the thresholds and the lowest window', () => {
  const warning = buildStatusBarModel(
    stateOf({ plan: plan([{ ...GENERAL, weekly: windowOf('weekly', 25) }]) }),
    CONFIG,
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(warning.level, 'warning');
  assert.equal(warning.text.startsWith('$(warning)'), true);

  const critical = buildStatusBarModel(
    stateOf({ plan: plan([{ ...GENERAL, interval: windowOf('interval', 10) }]) }),
    CONFIG,
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(critical.level, 'critical');
});

test('unlimited windows and missing windows', () => {
  const unlimited = buildStatusBarModel(
    stateOf({ plan: plan([{ modelName: 'general', interval: windowOf('interval', null, { unlimited: true, status: 3 }), weekly: null }]) }),
    CONFIG,
    KEY,
    STRINGS,
    NOW,
  );
  assert.equal(unlimited.text, '$(pulse) 5h ∞');
  assert.match(unlimited.tooltip, /5-hour window: unlimited/);
});

test('counts and the projected exhaustion appear in the tooltip', () => {
  const model = buildStatusBarModel(
    stateOf({
      plan: plan([
        {
          modelName: 'general',
          // 20% of a 5h window elapsed, 50% consumed: exhausted in 1h, reset in 4h.
          interval: windowOf('interval', 50, { totalCount: 1500, remainingCount: 750, usedCount: 750 }),
          weekly: null,
        },
      ]),
    }),
    CONFIG,
    KEY,
    STRINGS,
    NOW,
  );
  assert.match(model.tooltip, /750 of 1,500 left/);
  assert.match(model.tooltip, /runs out in ~1h/);
});

test('lowestWindow ignores windows without a percentage', () => {
  assert.equal(lowestWindow([windowOf('interval', null), windowOf('weekly', 40)])?.kind, 'weekly');
  assert.equal(lowestWindow([windowOf('interval', null)]), null);
  assert.equal(lowestWindow([]), null);
});

test('dashboard state carries models, pace and history', () => {
  let history = createHistory();
  history = appendSample(history, NOW - 10 * 60_000, [GENERAL], 7);
  history = appendSample(history, NOW, [GENERAL], 7);

  const dashboard = buildDashboardState(
    stateOf({ plan: plan([GENERAL]) }),
    history,
    CONFIG,
    KEY,
    STRINGS,
    NOW,
    'https://console.example/usage',
    'https://console.example/keys',
  );

  assert.equal(dashboard.hasKey, true);
  assert.equal(dashboard.models.length, 1);
  assert.equal(dashboard.models[0].windows.length, 2);
  assert.equal(dashboard.models[0].windows[0].remainingPercent, 98);
  assert.equal(dashboard.models[0].windows[0].pace.status, 'comfortable');
  assert.equal(dashboard.history.length, 1);
  assert.equal(dashboard.history[0].interval.length, 2);
  assert.equal(dashboard.balance, null, 'a zero balance on an M Plan key is hidden');
  assert.equal(dashboard.consoleUrl, 'https://console.example/usage');
  assert.equal(dashboard.strings['tooltip.title'], 'MiniMax Usage');
});

test('dashboard hides history until there are two samples', () => {
  const one = appendSample(createHistory(), NOW, [GENERAL], 7);
  const single = buildDashboardState(
    stateOf({ plan: plan([GENERAL]) }),
    one,
    CONFIG,
    KEY,
    STRINGS,
    NOW,
    'https://console.example/usage',
    'https://console.example/keys',
  );
  assert.equal(single.history.length, 0);
});

test('dashboard hides history for models that were never sampled', () => {
  let history = appendSample(createHistory(), NOW - 60_000, [GENERAL], 7);
  history = appendSample(history, NOW, [GENERAL], 7);
  const dashboard = buildDashboardState(
    stateOf({ plan: plan([GENERAL, { modelName: 'video', interval: null, weekly: windowOf('weekly', 50) }]) }),
    history,
    CONFIG,
    KEY,
    STRINGS,
    NOW,
    'https://console.example/usage',
    'https://console.example/keys',
  );
  assert.equal(dashboard.models.length, 2);
  assert.deepEqual(dashboard.history.map((entry) => entry.modelName), ['general']);
});

test('dashboard shows a zero balance for pay-as-you-go keys', () => {
  const payg: KeyInfo = { ...KEY, payAsYouGo: true };
  const dashboard = buildDashboardState(
    stateOf({ balance: balance('0.00') }),
    createHistory(),
    CONFIG,
    payg,
    STRINGS,
    NOW,
    'https://console.example/usage',
    'https://console.example/keys',
  );
  assert.equal(dashboard.balance?.availableAmount, '0');
  assert.equal(dashboard.fetchedAt, NOW);
  assert.equal(dashboard.planError, null);
});
