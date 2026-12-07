/**
 * Runtime localization. `package.nls*.json` covers the manifest (commands, settings);
 * this file covers everything shown at runtime. English is the fallback for any language
 * other than Chinese.
 */

import * as vscode from 'vscode';

import { format, Strings } from './strings';

const en = {
  // Status bar
  'status.noKey': 'MiniMax: Set API Key',
  'status.loading': 'MiniMax',
  'status.error': 'MiniMax',
  'status.noQuota': 'no quota',

  // Window labels
  'label.interval': '5h',
  'label.weekly': '7d',
  'label.intervalLong': '5-hour window',
  'label.weeklyLong': '7-day window',

  // Time
  'time.justNow': 'just now',
  'time.ago': '{0} ago',

  // Tooltip
  'tooltip.title': 'MiniMax Usage',
  'tooltip.noKey':
    'No API key is configured. Use an M Plan subscription key or a pay-as-you-go API key.',
  'tooltip.loading': 'Fetching usage from MiniMax…',
  'tooltip.noData': 'MiniMax returned no usage data for this key.',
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

  // API key
  'key.prompt': 'Enter your MiniMax API key',
  'key.placeholder': 'sk-cp-… (M Plan) or sk-api-… (pay-as-you-go)',
  'key.empty': 'The API key cannot be empty.',
  'key.formatWarning': 'MiniMax keys usually start with "sk-".',
  'key.saved': 'MiniMax API key saved.',
  'key.cleared': 'MiniMax API key removed.',
  'key.notStored': 'No MiniMax API key is stored in Secret Storage.',
  'key.confirmClear': 'Remove the stored MiniMax API key?',
  'key.confirmClearDetail':
    'The extension will stop showing usage until you set a key again. The key itself is not affected.',
  'key.source.setting': 'settings.json',
  'key.source.secret': 'Secret Storage',
  'key.detect.title': 'Use a MiniMax API key from the environment',
  'key.detect.placeholder': 'Choose an environment variable',
  'key.detect.none':
    'No MiniMax API key found in the environment (looked for MINIMAX_API_KEY, MINIMAX_API_TOKEN, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_API_KEY).',
  'key.detect.saved': 'Now using {0} as the MiniMax API key.',
  'key.detect.subscription': 'M Plan subscription key',
  'key.detect.payg': 'Pay-as-you-go API key',

  // Refresh
  'refresh.noKey': 'Set a MiniMax API key first.',
  'refresh.updated': 'MiniMax usage updated.',
  'refresh.failed': 'Could not refresh MiniMax usage: {0}',
  'error.authHint':
    'M Plan subscription keys and pay-as-you-go API keys are not interchangeable — check which kind you pasted.',

  // Alerts
  'alert.message': 'MiniMax {0} quota is at {1}% — resets in {2}.',
  'alert.messageUnknownReset': 'MiniMax {0} quota is at {1}%.',
  'alert.openDashboard': 'Open Dashboard',
  'alert.dismiss': 'Dismiss',

  // History
  'history.confirmClear': 'Clear the locally stored MiniMax usage history?',
  'history.cleared': 'MiniMax usage history cleared.',
  'history.nothing': 'There is no usage history to export yet.',
  'history.exported': 'MiniMax usage history exported to {0}.',

  // Dashboard (webview)
  'dash.title': 'MiniMax Usage',
  'dash.refresh': 'Refresh',
  'dash.refreshing': 'Refreshing…',
  'dash.retry': 'Retry',
  'dash.console': 'Usage console',
  'dash.keys': 'API keys',
  'dash.settings': 'Settings',
  'dash.export': 'Export history',
  'dash.stale': 'Stale',
  'dash.staleTitle': 'The last refresh failed, or is older than two refresh intervals.',
  'dash.region.global': 'International',
  'dash.region.cn': 'China mainland',
  'dash.remaining': 'remaining',
  'dash.unlimited': 'no limit',
  'dash.used': '{0} used',
  'dash.ofWindow': '{0}% of the window elapsed',
  'dash.counts': '{0} of {1} left',
  'dash.resetsIn': 'Resets in',
  'dash.resetsAt': 'Resets at {0}',
  'dash.pace.idle': 'No usage yet',
  'dash.pace.comfortable': 'Comfortable',
  'dash.pace.on-track': 'On track',
  'dash.pace.fast': 'Close to the limit',
  'dash.pace.critical': 'Runs out in ~{0}',
  'dash.pace.criticalDetail': 'Before the reset in {0}',
  'dash.pace.fastDetail': 'Runs out {0} before the reset',
  'dash.pace.unknown': 'Not enough data yet',
  'dash.model.general': 'General',
  'dash.model.video': 'Video',
  'dash.trend.title': 'Remaining quota over time',
  'dash.trend.subtitle': 'Sampled locally every {0} min · last {1}',
  'dash.trend.empty':
    'History builds up as the extension refreshes. The first points appear after a few minutes.',
  'dash.trend.table': 'Table',
  'dash.trend.chart': 'Chart',
  'dash.trend.colTime': 'Time',
  'dash.trend.series.interval': '5-hour window',
  'dash.trend.series.weekly': '7-day window',
  'dash.trend.aria': 'Line chart of remaining quota from {0} to {1}: {2}.',
  'dash.balance.title': 'Pay-as-you-go balance',
  'dash.balance.currencyNote': 'The API does not report a currency.',
  'dash.balance.cash': 'Cash',
  'dash.balance.voucher': 'Voucher',
  'dash.balance.credit': 'Credit',
  'dash.balance.owed': 'Owed',
  'dash.account.title': 'Account',
  'dash.account.key': 'API key',
  'dash.account.region': 'Region',
  'dash.account.autoRefresh': 'Auto-refresh',
  'dash.account.everyMin': 'Every {0} min',
  'dash.account.balanceError': 'Balance request',
  'dash.noKey.title': 'Set your MiniMax API key',
  'dash.noKey.body':
    'Use an M Plan subscription key (sk-cp-…) or a pay-as-you-go API key (sk-api-…). The key is stored in VS Code Secret Storage and is only ever sent to MiniMax.',
  'dash.noKey.cta': 'Set API Key',
  'dash.noKey.detect': 'Use environment variable',
  'dash.noKey.where': 'Where do I get a key?',
  'dash.loading': 'Loading usage…',
  'dash.noData': 'MiniMax returned no usage data for this key.',
  'dash.error.title': 'Could not refresh usage',
  'dash.footnote':
    'Quota from MiniMax GET /v1/token_plan/remains; balance from /account/query_balance. History is stored locally in VS Code and never leaves this machine.',

  // Generic
  'common.cancel': 'Cancel',
  'common.clear': 'Clear',
  'common.remove': 'Remove',
  'common.save': 'Save',
} as const;

export type MessageKey = keyof typeof en;

const zhCn: Record<MessageKey, string> = {
  // Status bar
  'status.noKey': 'MiniMax：设置 API Key',
  'status.loading': 'MiniMax',
  'status.error': 'MiniMax',
  'status.noQuota': '无额度',

  // Window labels
  'label.interval': '5h',
  'label.weekly': '7d',
  'label.intervalLong': '5 小时窗口',
  'label.weeklyLong': '7 天窗口',

  // Time
  'time.justNow': '刚刚',
  'time.ago': '{0}前',

  // Tooltip
  'tooltip.title': 'MiniMax 用量',
  'tooltip.noKey': '尚未配置 API Key。请使用 M Plan 订阅 Key 或按量付费 API Key。',
  'tooltip.loading': '正在从 MiniMax 获取用量…',
  'tooltip.noData': 'MiniMax 未返回该 Key 的用量数据。',
  'tooltip.error': '无法获取用量：{0}',
  'tooltip.planError': '额度：{0}',
  'tooltip.unlimited': '不限',
  'tooltip.remainingShare': '剩余 {0}',
  'tooltip.usedShare': '已用 {0}',
  'tooltip.resetsIn': '{0}后重置',
  'tooltip.counts': '剩余 {0} / {1}',
  'tooltip.balance': '余额：{0}',
  'tooltip.runsOutIn': '约 {0}后用完',
  'tooltip.lastUpdated': '更新于 {0}',
  'tooltip.autoRefresh': '每 {0} 分钟自动刷新',
  'tooltip.openDashboard': '打开面板',
  'tooltip.refresh': '刷新',
  'tooltip.setKey': '设置 API Key',

  // API key
  'key.prompt': '请输入你的 MiniMax API Key',
  'key.placeholder': 'sk-cp-…（M Plan）或 sk-api-…（按量付费）',
  'key.empty': 'API Key 不能为空。',
  'key.formatWarning': 'MiniMax 的 Key 通常以 "sk-" 开头。',
  'key.saved': 'MiniMax API Key 已保存。',
  'key.cleared': 'MiniMax API Key 已移除。',
  'key.notStored': 'Secret Storage 中没有保存 MiniMax API Key。',
  'key.confirmClear': '确定移除已保存的 MiniMax API Key？',
  'key.confirmClearDetail': '移除后在重新设置之前，扩展将不再显示用量。Key 本身不受影响。',
  'key.source.setting': 'settings.json',
  'key.source.secret': 'Secret Storage',
  'key.detect.title': '使用环境变量中的 MiniMax API Key',
  'key.detect.placeholder': '选择一个环境变量',
  'key.detect.none':
    '未在环境变量中找到 MiniMax API Key（已查找 MINIMAX_API_KEY、MINIMAX_API_TOKEN、ANTHROPIC_AUTH_TOKEN、ANTHROPIC_API_KEY）。',
  'key.detect.saved': '已改用 {0} 作为 MiniMax API Key。',
  'key.detect.subscription': 'M Plan 订阅 Key',
  'key.detect.payg': '按量付费 API Key',

  // Refresh
  'refresh.noKey': '请先设置 MiniMax API Key。',
  'refresh.updated': 'MiniMax 用量已更新。',
  'refresh.failed': '刷新 MiniMax 用量失败：{0}',
  'error.authHint': 'M Plan 订阅 Key 与按量付费 API Key 不能混用，请确认粘贴的是哪一种。',

  // Alerts
  'alert.message': 'MiniMax {0}额度仅剩 {1}% — {2}后重置。',
  'alert.messageUnknownReset': 'MiniMax {0}额度仅剩 {1}%。',
  'alert.openDashboard': '打开面板',
  'alert.dismiss': '忽略',

  // History
  'history.confirmClear': '确定清除本地保存的 MiniMax 用量历史？',
  'history.cleared': 'MiniMax 用量历史已清除。',
  'history.nothing': '暂时没有可导出的用量历史。',
  'history.exported': 'MiniMax 用量历史已导出到 {0}。',

  // Dashboard (webview)
  'dash.title': 'MiniMax 用量',
  'dash.refresh': '刷新',
  'dash.refreshing': '刷新中…',
  'dash.retry': '重试',
  'dash.console': '用量控制台',
  'dash.keys': 'API Key',
  'dash.settings': '设置',
  'dash.export': '导出历史',
  'dash.stale': '数据已过期',
  'dash.staleTitle': '上次刷新失败，或已超过两个刷新周期。',
  'dash.region.global': '国际站',
  'dash.region.cn': '国内站',
  'dash.remaining': '剩余',
  'dash.unlimited': '不限',
  'dash.used': '已用 {0}',
  'dash.ofWindow': '窗口已过 {0}%',
  'dash.counts': '剩余 {0} / {1}',
  'dash.resetsIn': '重置倒计时',
  'dash.resetsAt': '重置时间：{0}',
  'dash.pace.idle': '暂无消耗',
  'dash.pace.comfortable': '余量充足',
  'dash.pace.on-track': '节奏正常',
  'dash.pace.fast': '接近上限',
  'dash.pace.critical': '约 {0}后用完',
  'dash.pace.criticalDetail': '早于重置（{0}后）',
  'dash.pace.fastDetail': '比重置早 {0} 用完',
  'dash.pace.unknown': '数据不足',
  'dash.model.general': '通用',
  'dash.model.video': '视频',
  'dash.trend.title': '剩余额度趋势',
  'dash.trend.subtitle': '每 {0} 分钟本地采样一次 · 最近 {1}',
  'dash.trend.empty': '历史会在扩展刷新时逐步累积，几分钟后就会出现第一个数据点。',
  'dash.trend.table': '表格',
  'dash.trend.chart': '图表',
  'dash.trend.colTime': '时间',
  'dash.trend.series.interval': '5 小时窗口',
  'dash.trend.series.weekly': '7 天窗口',
  'dash.trend.aria': '剩余额度折线图，{0} 至 {1}：{2}。',
  'dash.balance.title': '按量付费余额',
  'dash.balance.currencyNote': '接口未返回币种。',
  'dash.balance.cash': '现金',
  'dash.balance.voucher': '代金券',
  'dash.balance.credit': '额度',
  'dash.balance.owed': '欠款',
  'dash.account.title': '账户',
  'dash.account.key': 'API Key',
  'dash.account.region': '区域',
  'dash.account.autoRefresh': '自动刷新',
  'dash.account.everyMin': '每 {0} 分钟',
  'dash.account.balanceError': '余额请求',
  'dash.noKey.title': '设置 MiniMax API Key',
  'dash.noKey.body':
    '可使用 M Plan 订阅 Key（sk-cp-…）或按量付费 API Key（sk-api-…）。Key 保存在 VS Code Secret Storage 中，只会被发送给 MiniMax。',
  'dash.noKey.cta': '设置 API Key',
  'dash.noKey.detect': '使用环境变量',
  'dash.noKey.where': '在哪里获取 Key？',
  'dash.loading': '正在加载用量…',
  'dash.noData': 'MiniMax 未返回该 Key 的用量数据。',
  'dash.error.title': '无法刷新用量',
  'dash.footnote':
    '额度来自 MiniMax GET /v1/token_plan/remains，余额来自 /account/query_balance。历史数据仅保存在本地 VS Code 中，不会上传。',

  // Generic
  'common.cancel': '取消',
  'common.clear': '清除',
  'common.remove': '移除',
  'common.save': '保存',
};

let active: Record<MessageKey, string> = en;

/** Call once during activation, after `vscode.env.language` is available. */
export function initI18n(): void {
  active = vscode.env.language.toLowerCase().startsWith('zh') ? zhCn : en;
}

export function t(key: MessageKey, ...args: Array<string | number>): string {
  return format(active[key], ...args);
}

/** The active dictionary, for passing to the webview. */
export function allStrings(): Strings {
  return { ...active };
}
