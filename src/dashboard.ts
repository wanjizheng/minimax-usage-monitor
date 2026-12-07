import * as vscode from 'vscode';

import { CONSOLE_URLS } from './api';
import { readConfig } from './config';
import { allStrings } from './i18n';
import { UsageService } from './usageService';
import { buildDashboardState } from './viewModel';

const VIEW_TYPE = 'minimaxUsage.dashboard';

function nonce(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let value = '';
  for (let i = 0; i < 32; i++) {
    value += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return value;
}

/**
 * The usage dashboard shown when the status bar entry is clicked. The webview is a thin
 * renderer: it receives a `DashboardState` snapshot and posts back intents only.
 */
export class DashboardManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly service: UsageService,
  ) {}

  show(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Active);
      return;
    }

    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'MiniMax Usage', vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    });
    this.panel = panel;
    panel.webview.html = this.getHtml(panel.webview);
    panel.webview.onDidReceiveMessage((message: unknown) => {
      void this.handleMessage(message);
    });
    panel.onDidDispose(() => {
      this.panel = undefined;
    });
  }

  /** Pushes the current snapshot to the webview, if it is open. */
  update(): void {
    if (!this.panel) {
      return;
    }
    const config = readConfig();
    const urls = CONSOLE_URLS[config.region];
    const state = buildDashboardState(
      this.service.getState(),
      this.service.getHistory(),
      config,
      this.service.getKeyInfo(),
      allStrings(),
      Date.now(),
      urls.usage,
      urls.keys,
    );
    void this.panel.webview.postMessage({ type: 'state', state });
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (typeof message !== 'object' || message === null) {
      return;
    }
    const type = (message as { type?: unknown }).type;
    switch (type) {
      case 'ready':
        this.update();
        return;
      case 'refresh':
        await this.service.refresh('manual');
        return;
      case 'setKey':
        await vscode.commands.executeCommand('minimaxUsage.setApiKey');
        return;
      case 'detectKey':
        await vscode.commands.executeCommand('minimaxUsage.detectApiKey');
        return;
      case 'openConsole':
        await this.openExternal('usage');
        return;
      case 'openKeys':
        await this.openExternal('keys');
        return;
      case 'openSettings':
        await vscode.commands.executeCommand('workbench.action.openSettings', 'minimaxUsage');
        return;
      case 'exportHistory':
        await vscode.commands.executeCommand('minimaxUsage.exportHistory');
        return;
      default:
        return;
    }
  }

  private async openExternal(target: 'usage' | 'keys'): Promise<void> {
    const region = readConfig().region;
    await vscode.env.openExternal(vscode.Uri.parse(CONSOLE_URLS[region][target]));
  }

  private getHtml(webview: vscode.Webview): string {
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'dashboard.css'));
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'dashboard.js'));
    const csp = nonce();

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${csp}'; img-src ${webview.cspSource} data:; font-src ${webview.cspSource};">
  <link rel="stylesheet" href="${styleUri}">
  <title>MiniMax Usage</title>
</head>
<body>
  <div id="app" class="app"></div>
  <script nonce="${csp}" src="${scriptUri}"></script>
</body>
</html>`;
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = undefined;
  }
}
