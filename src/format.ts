/** Small formatting helpers shared by the status bar, tooltips and the dashboard. Pure. */

/** `45s`, `12m`, `2h 59m`, `6d 21h`. Negative input is treated as zero. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '0s';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${seconds}s`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${Math.round(value)}%`;
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return Math.round(value).toLocaleString('en-US');
}

/** `12.3400` -> `12.34`, `0.00` -> `0`, `1e-7` -> `0`. Input is kept as a string. */
export function formatDecimal(raw: string): string {
  if (raw.trim() === '') {
    return raw;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return raw;
  }
  if (value === 0) {
    return '0';
  }
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** Status bar percentage, e.g. `98%`, or `∞` for unlimited windows. */
export function formatWindowPercent(window: { remainingPercent: number | null; unlimited: boolean }, used: boolean): string {
  if (window.unlimited) {
    return '∞';
  }
  if (window.remainingPercent === null) {
    return '—';
  }
  return formatPercent(used ? 100 - window.remainingPercent : window.remainingPercent);
}
