import * as vscode from 'vscode';

import { readConfig } from './config';
import { allStrings } from './i18n';
import { UsageService } from './usageService';
import { buildStatusBarModel } from './viewModel';

/** The right-hand status bar entry. Renders from the service state on every change. */
export class StatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor(private readonly service: UsageService) {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.name = 'MiniMax Usage';
    this.item.show();
  }

  render(): void {
    const model = buildStatusBarModel(
      this.service.getState(),
      readConfig(),
      this.service.getKeyInfo(),
      allStrings(),
      Date.now(),
    );

    this.item.text = model.text;

    const tooltip = new vscode.MarkdownString(model.tooltip, true);
    // Required for the `command:` links in the tooltip; they can only invoke commands.
    tooltip.isTrusted = true;
    this.item.tooltip = tooltip;

    this.item.command =
      model.kind === 'no-key' ? 'minimaxUsage.setApiKey' : 'minimaxUsage.showDashboard';

    if (model.level === 'critical') {
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
      this.item.color = new vscode.ThemeColor('statusBarItem.errorForeground');
    } else if (model.level === 'warning') {
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      this.item.color = new vscode.ThemeColor('statusBarItem.warningForeground');
    } else {
      this.item.backgroundColor = undefined;
      this.item.color = undefined;
    }
  }

  dispose(): void {
    this.item.dispose();
  }
}
