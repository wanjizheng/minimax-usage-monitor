import * as vscode from 'vscode';

import { fetchBalance, fetchPlan, MiniMaxApiError } from './api';
import { ExtensionConfig, readConfig } from './config';
import { appendSample, sanitizeHistory, UsageHistory } from './history';
import { t } from './i18n';
import { KeyStore, ResolvedKey } from './keyStore';
import { Logger } from './logger';
import { BalanceSnapshot, PlanSnapshot, UsageState } from './types';
import { KeyInfo } from './viewModel';

export const HISTORY_KEY = 'minimaxUsage.history.v1';

export type RefreshReason = 'startup' | 'timer' | 'manual' | 'key' | 'config';

function describeError(error: unknown): string {
  if (error instanceof MiniMaxApiError) {
    return error.kind === 'auth' ? `${error.message} ${t('error.authHint')}` : error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

const EMPTY_STATE: UsageState = {
  plan: null,
  balance: null,
  planError: null,
  balanceError: null,
  refreshing: false,
};

/**
 * Owns the usage state: resolves the API key, polls MiniMax, keeps the local history,
 * and notifies the UI. Everything else (status bar, dashboard, alerts) is a view of
 * this service.
 */
export class UsageService implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<void>();
  /** Fires after every state change, including the start and end of a refresh. */
  readonly onDidChange = this.emitter.event;

  private state: UsageState = EMPTY_STATE;
  private key: ResolvedKey | null = null;
  private history: UsageHistory;
  private timer: NodeJS.Timeout | undefined;
  private inFlight: Promise<void> | undefined;
  private disposed = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly keyStore: KeyStore,
    private readonly logger: Logger,
  ) {
    this.history = sanitizeHistory(context.globalState.get(HISTORY_KEY));
  }

  getState(): UsageState {
    return this.state;
  }

  /** The key in use, without the secret itself. */
  getKeyInfo(): KeyInfo | null {
    return this.key;
  }

  getHistory(): UsageHistory {
    return this.history;
  }

  async start(): Promise<void> {
    this.restartTimer();
    await this.refresh('startup');
  }

  /** Re-reads settings and restarts the polling timer; call after a configuration change. */
  onConfigChanged(): void {
    this.restartTimer();
    void this.refresh('config');
  }

  async refresh(reason: RefreshReason): Promise<void> {
    if (this.inFlight) {
      // A key or settings change must not be answered with data fetched for the old ones.
      if (reason === 'key' || reason === 'config') {
        this.inFlight = this.inFlight
          .catch(() => undefined)
          .then(() => this.doRefresh(reason))
          .finally(() => {
            this.inFlight = undefined;
          });
      }
      return this.inFlight;
    }
    this.inFlight = this.doRefresh(reason).finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  async clearHistory(): Promise<void> {
    this.history = { version: 1, samples: [] };
    await this.context.globalState.update(HISTORY_KEY, this.history);
    this.emitter.fire();
  }

  private restartTimer(): void {
    this.stopTimer();
    const minutes = readConfig().refreshIntervalMinutes;
    this.timer = setInterval(() => {
      void this.refresh('timer');
    }, minutes * 60 * 1000);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private setState(next: UsageState): void {
    this.state = next;
    void vscode.commands.executeCommand('setContext', 'minimaxUsage.hasKey', this.key !== null);
    this.emitter.fire();
  }

  private async doRefresh(reason: RefreshReason): Promise<void> {
    const config: ExtensionConfig = readConfig();
    let resolved: ResolvedKey | null = null;
    try {
      resolved = await this.keyStore.resolve(config);
    } catch (error) {
      this.logger.error('Could not read the API key', error);
    }
    if (this.disposed) {
      return;
    }
    this.key = resolved;

    if (!resolved) {
      this.logger.info(`Refresh (${reason}): no API key configured`);
      this.setState(EMPTY_STATE);
      return;
    }

    this.logger.info(`Refresh (${reason}) using key ${resolved.masked} from ${resolved.sourceLabel}`);
    this.setState({ ...this.state, refreshing: true });

    const options = {
      region: config.region,
      countSemantics: config.countSemantics,
      proxyUrl: config.proxy,
    };
    const [planResult, balanceResult] = await Promise.allSettled([
      fetchPlan(resolved.key, options),
      fetchBalance(resolved.key, options),
    ]);
    if (this.disposed) {
      return;
    }

    const plan: PlanSnapshot | null = planResult.status === 'fulfilled' ? planResult.value : null;
    const balance: BalanceSnapshot | null =
      balanceResult.status === 'fulfilled' ? balanceResult.value : null;
    const planError = planResult.status === 'rejected' ? describeError(planResult.reason) : null;
    const balanceError = balanceResult.status === 'rejected' ? describeError(balanceResult.reason) : null;

    if (planError) {
      this.logger.warn(`Quota request failed: ${planError}`);
    }
    if (balanceError) {
      // Balance is supplementary; a failure here is not worth surfacing as an error.
      this.logger.info(`Balance request failed: ${balanceError}`);
    }

    if (plan) {
      this.history = appendSample(this.history, plan.fetchedAt, plan.models, config.historyRetentionDays);
      await this.context.globalState.update(HISTORY_KEY, this.history);
      if (this.disposed) {
        return;
      }
    }

    this.setState({ plan, balance, planError, balanceError, refreshing: false });
  }

  dispose(): void {
    this.disposed = true;
    this.stopTimer();
    this.emitter.dispose();
  }
}
