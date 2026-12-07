/**
 * Minimal HTTP client for the two MiniMax endpoints the extension needs.
 * No `vscode` imports, so it can be exercised from plain Node in tests and smoke checks.
 *
 *   GET {apiRoot}/v1/token_plan/remains    M Plan / Token Plan quota windows
 *   GET {apiRoot}/account/query_balance    pay-as-you-go balance
 *
 * Both take `Authorization: Bearer <key>` and no body.
 */

import * as https from 'https';
import { URL } from 'url';
import type { Agent } from 'http';
import { HttpsProxyAgent } from 'https-proxy-agent';

import {
  CountSemantics,
  ParseError,
  parseBalanceResponse,
  parsePlanResponse,
  readEnvelope,
} from './parse';
import { BalanceSnapshot, PlanSnapshot, Region } from './types';

export const USER_AGENT = 'vscode-minimax-usage';

export const ENDPOINTS: Record<Region, { plan: string[]; balance: string }> = {
  global: {
    plan: [
      'https://api.minimax.io/v1/token_plan/remains',
      // The form used in the official FAQ; kept as a fallback host.
      'https://www.minimax.io/v1/token_plan/remains',
    ],
    balance: 'https://api.minimax.io/account/query_balance',
  },
  cn: {
    plan: [
      'https://api.minimaxi.com/v1/token_plan/remains',
      'https://www.minimaxi.com/v1/token_plan/remains',
    ],
    balance: 'https://api.minimaxi.com/account/query_balance',
  },
};

export const CONSOLE_URLS: Record<Region, { usage: string; keys: string }> = {
  global: {
    usage: 'https://platform.minimax.io/console/usage',
    keys: 'https://platform.minimax.io/user-center/basic-information/interface-key',
  },
  cn: {
    usage: 'https://platform.minimaxi.com/console/usage',
    keys: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
  },
};

export type ApiErrorKind = 'auth' | 'rate-limit' | 'api' | 'http' | 'network' | 'timeout' | 'parse';

export class MiniMaxApiError extends Error {
  readonly kind: ApiErrorKind;
  /** Business status code from `base_resp.status_code`, when present. */
  readonly statusCode?: number;

  constructor(kind: ApiErrorKind, message: string, statusCode?: number) {
    super(message);
    this.name = 'MiniMaxApiError';
    this.kind = kind;
    this.statusCode = statusCode;
  }
}

export interface ApiClientOptions {
  region: Region;
  countSemantics: CountSemantics;
  timeoutMs?: number;
  /** `http://user:pass@host:port`. When empty, the connection is direct. */
  proxyUrl?: string;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 256 * 1024;

const STATUS_CODE_MESSAGES: Record<number, string> = {
  1001: 'MiniMax request timed out',
  1002: 'MiniMax rate limit reached; try again in about a minute',
  1004: 'MiniMax rejected the API key',
  1008: 'Insufficient MiniMax account balance',
  1013: 'MiniMax internal service error',
  1039: 'MiniMax token rate limit reached',
};

interface RawResponse {
  status: number;
  contentType: string;
  body: string;
}

function createAgent(proxyUrl: string | undefined): Agent | undefined {
  if (!proxyUrl) {
    return undefined;
  }
  try {
    return new HttpsProxyAgent(proxyUrl);
  } catch {
    throw new MiniMaxApiError('network', `Invalid proxy URL: ${proxyUrl}`);
  }
}

function requestJson(url: string, key: string, timeoutMs: number, agent?: Agent): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      reject(new MiniMaxApiError('network', `Invalid endpoint URL: ${url}`));
      return;
    }

    const request = https.request(
      {
        method: 'GET',
        hostname: target.hostname,
        port: target.port || 443,
        path: `${target.pathname}${target.search}`,
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': USER_AGENT,
        },
        agent,
        timeout: timeoutMs,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size <= MAX_RESPONSE_BYTES) {
            chunks.push(chunk);
          }
        });
        response.on('end', () => {
          resolve({
            status: response.statusCode ?? 0,
            contentType: String(response.headers['content-type'] ?? ''),
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        response.on('error', (error) => {
          reject(new MiniMaxApiError('network', error.message));
        });
      },
    );

    request.on('timeout', () => {
      request.destroy(new MiniMaxApiError('timeout', `Request timed out after ${timeoutMs} ms`));
    });
    request.on('error', (error: Error) => {
      reject(
        error instanceof MiniMaxApiError
          ? error
          : new MiniMaxApiError('network', error.message),
      );
    });
    request.end();
  });
}

function parseJsonBody(response: RawResponse, url: string): unknown {
  const looksLikeJson = response.contentType.includes('json') || response.body.trimStart().startsWith('{');
  if (!looksLikeJson) {
    // Typically an HTML challenge page from a CDN or a captive portal.
    throw new MiniMaxApiError(
      'parse',
      `Unexpected non-JSON response from ${new URL(url).hostname} (HTTP ${response.status})`,
    );
  }
  try {
    return JSON.parse(response.body);
  } catch {
    throw new MiniMaxApiError('parse', 'Could not parse the MiniMax response as JSON');
  }
}

function assertHttpOk(response: RawResponse): void {
  if (response.status === 401 || response.status === 403) {
    throw new MiniMaxApiError('auth', `MiniMax rejected the API key (HTTP ${response.status})`);
  }
  if (response.status === 429) {
    throw new MiniMaxApiError('rate-limit', 'MiniMax rate limit reached; try again later');
  }
  if (response.status < 200 || response.status >= 300) {
    throw new MiniMaxApiError('http', `MiniMax request failed (HTTP ${response.status})`);
  }
}

function assertBusinessOk(body: unknown): void {
  const envelope = readEnvelope(body);
  if (envelope.statusCode === 0) {
    return;
  }
  const known = STATUS_CODE_MESSAGES[envelope.statusCode];
  const detail = envelope.statusMsg ? `: ${envelope.statusMsg}` : '';
  if (envelope.statusCode === 1004) {
    throw new MiniMaxApiError('auth', `${known ?? 'Authentication failed'}${detail}`, envelope.statusCode);
  }
  if (envelope.statusCode === 1002 || envelope.statusCode === 1039) {
    throw new MiniMaxApiError('rate-limit', `${known ?? 'Rate limited'}${detail}`, envelope.statusCode);
  }
  throw new MiniMaxApiError(
    'api',
    `${known ?? 'MiniMax API error'} (${envelope.statusCode})${detail}`,
    envelope.statusCode,
  );
}

/** Trims whitespace and a pasted `Bearer ` prefix. */
export function normalizeApiKey(raw: string): string {
  return raw.trim().replace(/^Bearer\s+/i, '').trim();
}

export function maskApiKey(key: string): string {
  if (key.length <= 10) {
    return '••••';
  }
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

export async function fetchPlan(key: string, options: ApiClientOptions): Promise<PlanSnapshot> {
  const agent = createAgent(options.proxyUrl);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let lastError: unknown;

  for (const url of ENDPOINTS[options.region].plan) {
    try {
      const response = await requestJson(url, key, timeoutMs, agent);
      assertHttpOk(response);
      const body = parseJsonBody(response, url);
      assertBusinessOk(body);
      return parsePlanResponse(body, Date.now(), { countSemantics: options.countSemantics });
    } catch (error) {
      lastError = error;
      // A rejected key or a throttled request fails the same way on every host.
      if (
        error instanceof MiniMaxApiError &&
        (error.kind === 'auth' || error.kind === 'rate-limit' || error.kind === 'api')
      ) {
        throw error;
      }
      if (error instanceof ParseError) {
        throw new MiniMaxApiError('parse', error.message);
      }
    }
  }

  if (lastError instanceof MiniMaxApiError) {
    throw lastError;
  }
  throw new MiniMaxApiError('network', lastError instanceof Error ? lastError.message : 'Request failed');
}

export async function fetchBalance(key: string, options: ApiClientOptions): Promise<BalanceSnapshot> {
  const agent = createAgent(options.proxyUrl);
  const url = ENDPOINTS[options.region].balance;
  const response = await requestJson(url, key, options.timeoutMs ?? DEFAULT_TIMEOUT_MS, agent);
  assertHttpOk(response);
  const body = parseJsonBody(response, url);
  assertBusinessOk(body);
  try {
    return parseBalanceResponse(body, Date.now());
  } catch (error) {
    if (error instanceof ParseError) {
      throw new MiniMaxApiError('parse', error.message);
    }
    throw error;
  }
}
