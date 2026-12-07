import * as vscode from 'vscode';

/** Output-channel logger. Never logs API keys. */
export class Logger implements vscode.Disposable {
  private readonly channel: vscode.OutputChannel;

  constructor() {
    this.channel = vscode.window.createOutputChannel('MiniMax Usage');
  }

  info(message: string): void {
    this.channel.appendLine(`[${new Date().toISOString()}] INFO  ${message}`);
  }

  warn(message: string): void {
    this.channel.appendLine(`[${new Date().toISOString()}] WARN  ${message}`);
  }

  error(message: string, error?: unknown): void {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : error === undefined ? '' : String(error);
    this.channel.appendLine(`[${new Date().toISOString()}] ERROR ${message}${detail ? ` — ${detail}` : ''}`);
  }

  show(): void {
    this.channel.show(true);
  }

  dispose(): void {
    this.channel.dispose();
  }
}
