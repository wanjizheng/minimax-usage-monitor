import * as vscode from 'vscode';

import { maskApiKey, normalizeApiKey } from './api';
import { ExtensionConfig } from './config';
import { t } from './i18n';
import { KeyInfo } from './viewModel';

export const SECRET_KEY = 'minimaxUsage.apiKey';

/** Environment variables scanned by the "detect from environment" command. */
const ENV_CANDIDATES = ['MINIMAX_API_KEY', 'MINIMAX_API_TOKEN', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY'];

export interface ResolvedKey extends KeyInfo {
  key: string;
}

function describe(key: string, source: KeyInfo['source'], sourceLabel: string): ResolvedKey {
  return {
    key,
    masked: maskApiKey(key),
    source,
    sourceLabel,
    payAsYouGo: key.startsWith('sk-api-'),
  };
}

/**
 * Resolves the API key in priority order:
 *   1. `minimaxUsage.apiKey` setting (supports `${env:VAR}` interpolation)
 *   2. VS Code Secret Storage (what the "Set API Key" command writes)
 *   3. the environment variable named by `minimaxUsage.apiKeyEnvVar`
 */
export class KeyStore {
  constructor(private readonly secrets: vscode.SecretStorage) {}

  async resolve(config: ExtensionConfig): Promise<ResolvedKey | null> {
    const fromSetting = normalizeApiKey(config.apiKey);
    if (fromSetting !== '') {
      return describe(fromSetting, 'setting', t('key.source.setting'));
    }

    const stored = normalizeApiKey((await this.secrets.get(SECRET_KEY)) ?? '');
    if (stored !== '') {
      return describe(stored, 'secret', t('key.source.secret'));
    }

    const envName = config.apiKeyEnvVar.trim();
    if (envName !== '') {
      const fromEnv = normalizeApiKey(process.env[envName] ?? '');
      if (fromEnv !== '') {
        return describe(fromEnv, 'env', envName);
      }
    }

    return null;
  }

  async hasStored(): Promise<boolean> {
    return normalizeApiKey((await this.secrets.get(SECRET_KEY)) ?? '') !== '';
  }

  async set(key: string): Promise<void> {
    await this.secrets.store(SECRET_KEY, normalizeApiKey(key));
  }

  async clear(): Promise<void> {
    await this.secrets.delete(SECRET_KEY);
  }

  /** Environment variables that hold something that looks like a MiniMax key. */
  detectFromEnvironment(): Array<{ name: string; key: string; kind: 'subscription' | 'payg' }> {
    const found: Array<{ name: string; key: string; kind: 'subscription' | 'payg' }> = [];
    for (const name of ENV_CANDIDATES) {
      const value = normalizeApiKey(process.env[name] ?? '');
      if (!value.startsWith('sk-') || value.startsWith('sk-ant-')) {
        continue;
      }
      found.push({
        name,
        key: value,
        kind: value.startsWith('sk-api-') ? 'payg' : 'subscription',
      });
    }
    return found;
  }
}
