import * as vscode from 'vscode';

import { CountSemantics } from './parse';
import { Region } from './types';
import { ViewConfig } from './viewModel';

export const CONFIG_SECTION = 'minimaxUsage';

export interface ExtensionConfig extends ViewConfig {
  /** Plain-text key from settings; normally empty in favour of Secret Storage. */
  apiKey: string;
  /** Name of an environment variable to fall back to; empty disables the fallback. */
  apiKeyEnvVar: string;
  alertsEnabled: boolean;
  historyRetentionDays: number;
  /** Explicit proxy URL; empty falls back to VS Code's `http.proxy`. */
  proxy: string;
}

/**
 * Resolves a whole-value `${env:VAR}` reference. VS Code only substitutes variables in
 * its own configuration files, not in values an extension reads through the API.
 */
export function resolveEnvReference(value: string): string {
  const match = /^\$\{env:([^}]+)\}$/.exec(value.trim());
  if (!match) {
    return value;
  }
  return process.env[match[1].trim()] ?? '';
}

function readProxy(): string {
  const explicit = vscode.workspace.getConfiguration(CONFIG_SECTION).get<string>('proxy', '').trim();
  if (explicit !== '') {
    return explicit;
  }
  const http = vscode.workspace.getConfiguration('http');
  if (http.get<string>('proxySupport', 'override') === 'off') {
    return '';
  }
  return http.get<string>('proxy', '').trim();
}

export function readConfig(): ExtensionConfig {
  const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
  return {
    region: config.get<Region>('region', 'global'),
    refreshIntervalMinutes: config.get<number>('refreshIntervalMinutes', 5),
    apiKey: resolveEnvReference(config.get<string>('apiKey', '')),
    apiKeyEnvVar: config.get<string>('apiKeyEnvVar', 'MINIMAX_API_KEY'),
    countSemantics: config.get<CountSemantics>('countSemantics', 'remaining'),
    statusBar: {
      display: config.get<'remaining' | 'used'>('statusBar.display', 'remaining'),
      layout: config.get<'detailed' | 'compact' | 'minimal'>('statusBar.layout', 'detailed'),
      showResetCountdown: config.get<boolean>('statusBar.showResetCountdown', false),
      showBalance: config.get<boolean>('statusBar.showBalance', true),
    },
    thresholds: {
      warning: config.get<number>('thresholds.warning', 25),
      critical: config.get<number>('thresholds.critical', 10),
    },
    alertsEnabled: config.get<boolean>('alerts.enabled', true),
    historyRetentionDays: config.get<number>('history.retentionDays', 7),
    proxy: readProxy(),
  };
}

/** True when a configuration change event touches this extension's settings. */
export function affectsExtension(event: vscode.ConfigurationChangeEvent): boolean {
  return event.affectsConfiguration(CONFIG_SECTION);
}
