import * as vscode from 'vscode';

import { CONSOLE_URLS, maskApiKey, normalizeApiKey } from './api';
import { Alerts } from './alerts';
import { affectsExtension, readConfig } from './config';
import { DashboardManager } from './dashboard';
import { initI18n, t } from './i18n';
import { KeyStore, SECRET_KEY } from './keyStore';
import { Logger } from './logger';
import { StatusBar } from './statusBar';
import { UsageService } from './usageService';

/** How often the status bar re-renders from cached data so countdowns stay current. */
const RENDER_INTERVAL_MS = 30_000;

function historyToCsv(history: ReturnType<UsageService['getHistory']>): string {
  const rows = ['timestamp_iso,timestamp_ms,model,interval_remaining_percent,weekly_remaining_percent'];
  for (const sample of history.samples) {
    for (const [model, [interval, weekly]] of Object.entries(sample.v)) {
      rows.push(
        [
          new Date(sample.t).toISOString(),
          sample.t,
          `"${model.replace(/"/g, '""')}"`,
          interval ?? '',
          weekly ?? '',
        ].join(','),
      );
    }
  }
  return `${rows.join('\n')}\n`;
}

export function activate(context: vscode.ExtensionContext): void {
  initI18n();

  const logger = new Logger();
  const keyStore = new KeyStore(context.secrets);
  const service = new UsageService(context, keyStore, logger);
  const statusBar = new StatusBar(service);
  const alerts = new Alerts(context.workspaceState);
  const dashboard = new DashboardManager(context, service);

  const render = (): void => {
    statusBar.render();
    dashboard.update();
  };

  context.subscriptions.push(
    logger,
    service,
    statusBar,
    alerts,
    dashboard,
    service.onDidChange(() => {
      alerts.evaluate(service.getState(), readConfig(), Date.now());
      render();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (affectsExtension(event)) {
        logger.info('Configuration changed');
        service.onConfigChanged();
      }
    }),
    context.secrets.onDidChange((event) => {
      if (event.key === SECRET_KEY) {
        void service.refresh('key');
      }
    }),
  );

  const ticker = setInterval(() => {
    statusBar.render();
  }, RENDER_INTERVAL_MS);
  context.subscriptions.push({ dispose: () => clearInterval(ticker) });

  context.subscriptions.push(
    vscode.commands.registerCommand('minimaxUsage.showDashboard', () => {
      dashboard.show();
      dashboard.update();
    }),

    vscode.commands.registerCommand('minimaxUsage.refresh', async () => {
      await service.refresh('manual');
      const state = service.getState();
      if (!service.getKeyInfo()) {
        const choice = await vscode.window.showWarningMessage(t('refresh.noKey'), t('tooltip.setKey'));
        if (choice === t('tooltip.setKey')) {
          await vscode.commands.executeCommand('minimaxUsage.setApiKey');
        }
        return;
      }
      if (state.planError) {
        void vscode.window.showErrorMessage(t('refresh.failed', state.planError));
        return;
      }
      void vscode.window.showInformationMessage(t('refresh.updated'));
    }),

    vscode.commands.registerCommand('minimaxUsage.setApiKey', async () => {
      const input = await vscode.window.showInputBox({
        title: t('key.prompt'),
        prompt: t('key.prompt'),
        placeHolder: t('key.placeholder'),
        password: true,
        ignoreFocusOut: true,
        validateInput: (value) => {
          const key = normalizeApiKey(value);
          if (key === '') {
            return t('key.empty');
          }
          if (!key.startsWith('sk-')) {
            return {
              message: t('key.formatWarning'),
              severity: vscode.InputBoxValidationSeverity.Warning,
            };
          }
          return undefined;
        },
      });
      if (input === undefined) {
        return;
      }
      await keyStore.set(input);
      // The secret change event triggers the refresh; report the outcome here.
      await service.refresh('key');
      const choice = await vscode.window.showInformationMessage(t('key.saved'), t('tooltip.openDashboard'));
      if (choice === t('tooltip.openDashboard')) {
        await vscode.commands.executeCommand('minimaxUsage.showDashboard');
      }
    }),

    vscode.commands.registerCommand('minimaxUsage.clearApiKey', async () => {
      if (!(await keyStore.hasStored())) {
        void vscode.window.showInformationMessage(t('key.notStored'));
        return;
      }
      const choice = await vscode.window.showWarningMessage(
        t('key.confirmClear'),
        { modal: true, detail: t('key.confirmClearDetail') },
        t('common.remove'),
      );
      if (choice !== t('common.remove')) {
        return;
      }
      await keyStore.clear();
      void vscode.window.showInformationMessage(t('key.cleared'));
    }),

    vscode.commands.registerCommand('minimaxUsage.detectApiKey', async () => {
      const candidates = keyStore.detectFromEnvironment();
      if (candidates.length === 0) {
        void vscode.window.showInformationMessage(t('key.detect.none'));
        return;
      }
      const picked = await vscode.window.showQuickPick(
        candidates.map((candidate) => ({
          label: candidate.name,
          description: maskApiKey(candidate.key),
          detail: candidate.kind === 'payg' ? t('key.detect.payg') : t('key.detect.subscription'),
          candidate,
        })),
        {
          title: t('key.detect.title'),
          placeHolder: t('key.detect.placeholder'),
          ignoreFocusOut: true,
        },
      );
      if (!picked) {
        return;
      }
      await keyStore.set(picked.candidate.key);
      await service.refresh('key');
      void vscode.window.showInformationMessage(t('key.detect.saved', picked.candidate.name));
    }),

    vscode.commands.registerCommand('minimaxUsage.openConsole', async () => {
      const region = readConfig().region;
      await vscode.env.openExternal(vscode.Uri.parse(CONSOLE_URLS[region].usage));
    }),

    vscode.commands.registerCommand('minimaxUsage.exportHistory', async () => {
      const history = service.getHistory();
      if (history.samples.length === 0) {
        void vscode.window.showInformationMessage(t('history.nothing'));
        return;
      }
      const uri = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file('minimax-usage-history.csv'),
        filters: {
          CSV: ['csv'],
          JSON: ['json'],
        },
      });
      if (!uri) {
        return;
      }
      const asJson = uri.fsPath.toLowerCase().endsWith('.json');
      const content = asJson ? JSON.stringify(history, null, 2) : historyToCsv(history);
      await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf8'));
      void vscode.window.showInformationMessage(t('history.exported', uri.fsPath));
    }),

    vscode.commands.registerCommand('minimaxUsage.clearHistory', async () => {
      const choice = await vscode.window.showWarningMessage(
        t('history.confirmClear'),
        { modal: true },
        t('common.clear'),
      );
      if (choice !== t('common.clear')) {
        return;
      }
      await service.clearHistory();
      void vscode.window.showInformationMessage(t('history.cleared'));
    }),

    vscode.commands.registerCommand('minimaxUsage.showLogs', () => {
      logger.show();
    }),
  );

  statusBar.render();
  void service.start();
}

export function deactivate(): void {
  // Everything is registered through context.subscriptions.
}
