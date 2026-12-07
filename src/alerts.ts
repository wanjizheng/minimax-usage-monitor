import * as vscode from 'vscode';

import { ExtensionConfig } from './config';
import { formatDuration } from './format';
import { t } from './i18n';
import { primaryModel } from './parse';
import { QuotaWindow, UsageState, WindowKind } from './types';

export const ALERT_KEY = 'minimaxUsage.alerts.v1';

type AlertLevel = 'warning' | 'critical';

interface AlertRecord {
  level: AlertLevel;
  endTime: number | null;
}

type AlertRecords = Partial<Record<WindowKind, AlertRecord>>;

function levelFor(window: QuotaWindow, config: ExtensionConfig): AlertLevel | null {
  if (window.remainingPercent === null) {
    return null;
  }
  if (window.remainingPercent <= config.thresholds.critical) {
    return 'critical';
  }
  if (window.remainingPercent <= config.thresholds.warning) {
    return 'warning';
  }
  return null;
}

/**
 * Warns once when a quota window crosses the warning or critical threshold, and again
 * only when the level gets worse or a new window starts. The last alert per window is
 * kept in workspace state so a reload does not repeat it.
 */
export class Alerts implements vscode.Disposable {
  private records: AlertRecords;

  constructor(private readonly state: vscode.Memento) {
    const stored = state.get<AlertRecords>(ALERT_KEY, {});
    this.records = typeof stored === 'object' && stored !== null ? { ...stored } : {};
  }

  evaluate(state: UsageState, config: ExtensionConfig, now: number): void {
    if (!config.alertsEnabled || !state.plan) {
      return;
    }
    const model = primaryModel(state.plan);
    if (!model) {
      return;
    }

    let changed = false;
    for (const window of [model.interval, model.weekly]) {
      if (!window) {
        continue;
      }
      const level = levelFor(window, config);
      const previous = this.records[window.kind];

      if (level === null) {
        if (previous) {
          delete this.records[window.kind];
          changed = true;
        }
        continue;
      }

      const isNewWindow =
        !previous ||
        (window.endTime !== null && previous.endTime !== null && window.endTime > previous.endTime);
      const isWorse = !previous || (level === 'critical' && previous.level === 'warning');
      if (!isNewWindow && !isWorse) {
        continue;
      }

      this.records[window.kind] = { level, endTime: window.endTime };
      changed = true;
      this.notify(window, now);
    }

    if (changed) {
      void this.state.update(ALERT_KEY, this.records);
    }
  }

  private notify(window: QuotaWindow, now: number): void {
    const label = window.kind === 'interval' ? t('label.intervalLong') : t('label.weeklyLong');
    const percent = Math.round(window.remainingPercent ?? 0);
    const message =
      window.endTime === null
        ? t('alert.messageUnknownReset', label, percent)
        : t('alert.message', label, percent, formatDuration(window.endTime - now));

    void vscode.window
      .showWarningMessage(message, t('alert.openDashboard'), t('alert.dismiss'))
      .then((choice) => {
        if (choice === t('alert.openDashboard')) {
          void vscode.commands.executeCommand('minimaxUsage.showDashboard');
        }
      });
  }

  dispose(): void {
    // Nothing to release; records stay in workspace state.
  }
}
