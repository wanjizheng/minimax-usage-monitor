/*
 * MiniMax Usage dashboard renderer.
 *
 * The webview owns no data: it receives a `DashboardState` snapshot from the extension
 * host, renders it, and posts back intents (refresh, set key, open console). All strings
 * that originate from the API are inserted with textContent, never as HTML.
 */
(function () {
  'use strict';

  const vscode =
    typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : { postMessage() {} };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const root = document.getElementById('app');

  const CHART_HEIGHT = 240;
  const TABLE_ROW_LIMIT = 200;
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  let state = null;
  let clockOffset = 0;
  let showTable = false;
  let charts = [];

  // ------------------------------------------------------------------ helpers

  function now() {
    return Date.now() + clockOffset;
  }

  function tr(key, ...args) {
    const template = state && state.strings ? state.strings[key] : undefined;
    if (typeof template !== 'string') {
      return key;
    }
    return template.replace(/\{(\d+)\}/g, (_match, index) => {
      const value = args[Number(index)];
      return value === undefined ? '' : String(value);
    });
  }

  function append(node, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) {
        continue;
      }
      node.appendChild(
        typeof child === 'string' || typeof child === 'number'
          ? document.createTextNode(String(child))
          : child,
      );
    }
  }

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === false) {
          continue;
        }
        if (key === 'class') {
          node.className = value;
        } else if (key === 'text') {
          node.textContent = value;
        } else if (key === 'dataset') {
          Object.assign(node.dataset, value);
        } else if (key === 'style') {
          // setAttribute('style', …) is an inline style and is blocked by the webview CSP.
          node.style.cssText = value;
        } else if (key.startsWith('on') && typeof value === 'function') {
          node.addEventListener(key.slice(2), value);
        } else {
          node.setAttribute(key, value === true ? '' : String(value));
        }
      }
    }
    append(node, children);
    return node;
  }

  function svgEl(tag, attrs, ...children) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value !== null && value !== undefined) {
          node.setAttribute(key, String(value));
        }
      }
    }
    append(node, children);
    return node;
  }

  const ICONS = {
    refresh: [
      ['path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }],
      ['path', { d: 'M21 3v6h-6' }],
    ],
    key: [
      ['circle', { cx: 7.5, cy: 15.5, r: 5.5 }],
      ['path', { d: 'm21 2-9.6 9.6' }],
      ['path', { d: 'm15.5 7.5 3 3L22 7l-3-3' }],
    ],
    external: [
      ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
      ['path', { d: 'M15 3h6v6' }],
      ['path', { d: 'M10 14 21 3' }],
    ],
    clock: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 7v5l3 2' }],
    ],
    check: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5' }],
    ],
    alert: [
      ['path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
      ['path', { d: 'M12 9v4' }],
      ['path', { d: 'M12 17h.01' }],
    ],
    octagon: [
      ['polygon', { points: '7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2' }],
      ['path', { d: 'M12 8v4' }],
      ['path', { d: 'M12 16h.01' }],
    ],
    minus: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M8 12h8' }],
    ],
    activity: [['path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }]],
    download: [
      ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
      ['path', { d: 'm7 10 5 5 5-5' }],
      ['path', { d: 'M12 15V3' }],
    ],
    settings: [
      ['path', { d: 'M4 21v-7' }],
      ['path', { d: 'M4 10V3' }],
      ['path', { d: 'M12 21v-9' }],
      ['path', { d: 'M12 8V3' }],
      ['path', { d: 'M20 21v-5' }],
      ['path', { d: 'M20 12V3' }],
      ['path', { d: 'M1 14h6' }],
      ['path', { d: 'M9 8h6' }],
      ['path', { d: 'M17 16h6' }],
    ],
    table: [
      ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }],
      ['path', { d: 'M3 9h18' }],
      ['path', { d: 'M3 15h18' }],
      ['path', { d: 'M9 3v18' }],
    ],
    line: [
      ['path', { d: 'M3 3v18h18' }],
      ['path', { d: 'm7 14 4-4 4 3 5-6' }],
    ],
  };

  function icon(name, size) {
    const px = size || 16;
    const node = svgEl('svg', {
      class: 'icon',
      width: px,
      height: px,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.75,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      focusable: 'false',
    });
    for (const [tag, attrs] of ICONS[name] || []) {
      node.appendChild(svgEl(tag, attrs));
    }
    return node;
  }

  function logo() {
    return svgEl(
      'svg',
      { class: 'brand__logo', viewBox: '0 0 32 32', 'aria-hidden': 'true', focusable: 'false' },
      svgEl(
        'defs',
        null,
        svgEl(
          'linearGradient',
          { id: 'mm-logo-gradient', x1: '0', y1: '0', x2: '1', y2: '1' },
          svgEl('stop', { offset: '0', 'stop-color': '#ff4d6d' }),
          svgEl('stop', { offset: '1', 'stop-color': '#ff9f1c' }),
        ),
      ),
      svgEl('rect', { width: 32, height: 32, rx: 8, fill: 'url(#mm-logo-gradient)' }),
      svgEl('rect', { x: 8, y: 16, width: 4, height: 8, rx: 2, fill: '#ffffff' }),
      svgEl('rect', { x: 14, y: 8, width: 4, height: 16, rx: 2, fill: '#ffffff' }),
      svgEl('rect', { x: 20, y: 12, width: 4, height: 12, rx: 2, fill: '#ffffff', opacity: '0.85' }),
    );
  }

  function post(type) {
    vscode.postMessage({ type });
  }

  /** `45s`, `12m`, `2h 59m`, `6d 21h` — mirrors src/format.ts. */
  function formatDuration(ms) {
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

  function formatPercent(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return '—';
    }
    return `${Math.round(value)}%`;
  }

  function formatCount(value) {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);
  }

  function dateTimeFormatter(options) {
    return new Intl.DateTimeFormat(navigator.language || undefined, options);
  }

  function formatDateTime(timestamp) {
    return dateTimeFormatter({
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  }

  function sinceText(timestamp) {
    const age = now() - timestamp;
    return age < MINUTE ? tr('time.justNow') : tr('time.ago', formatDuration(age));
  }

  function levelFor(remainingPercent) {
    if (remainingPercent === null || remainingPercent === undefined) {
      return 'normal';
    }
    if (remainingPercent <= state.thresholds.critical) {
      return 'critical';
    }
    if (remainingPercent <= state.thresholds.warning) {
      return 'warning';
    }
    return 'normal';
  }

  function modelLabel(name) {
    const known = state.strings[`dash.model.${name}`];
    return typeof known === 'string' ? known : name;
  }

  function isStale() {
    if (!state.fetchedAt) {
      return false;
    }
    const limit = Math.max(2 * state.refreshIntervalMinutes * MINUTE, 15 * MINUTE);
    return now() - state.fetchedAt > limit;
  }

  // ------------------------------------------------------------------ top bar

  function topbar() {
    const meta = el('div', { class: 'meta' });
    const sep = () => el('span', { class: 'meta__sep', text: '·', 'aria-hidden': 'true' });

    const items = [];
    if (state.key) {
      items.push(el('span', { class: 'meta__key', text: state.key.masked }));
      items.push(el('span', { text: state.key.sourceLabel }));
    }
    items.push(el('span', { text: tr(`dash.region.${state.region}`) }));
    if (state.fetchedAt) {
      items.push(
        el('span', { dataset: { since: String(state.fetchedAt) }, text: sinceText(state.fetchedAt) }),
      );
    }
    items.forEach((item, index) => {
      if (index > 0) {
        meta.appendChild(sep());
      }
      meta.appendChild(item);
    });
    if (isStale()) {
      meta.append(
        el(
          'span',
          { class: 'chip chip--warning', title: tr('dash.staleTitle') },
          el('span', { class: 'chip__icon' }, icon('alert', 12)),
          tr('dash.stale'),
        ),
      );
    }

    return el(
      'header',
      { class: 'topbar' },
      el(
        'div',
        { class: 'brand' },
        logo(),
        el('div', null, el('h1', { class: 'brand__title', text: tr('dash.title') }), meta),
      ),
      el(
        'div',
        { class: 'actions' },
        // Without a key there is nothing to refresh; the empty state offers the actions.
        state.hasKey &&
          el(
            'button',
            {
              class: 'btn btn--ghost',
              type: 'button',
              onclick: () => post('refresh'),
              disabled: state.refreshing,
              'aria-label': tr('dash.refresh'),
              title: tr('dash.refresh'),
            },
            icon('refresh'),
            el('span', { class: 'btn__text', text: state.refreshing ? tr('dash.refreshing') : tr('dash.refresh') }),
          ),
        el(
          'button',
          {
            class: 'btn btn--ghost',
            type: 'button',
            onclick: () => post('openConsole'),
          },
          icon('external'),
          el('span', { class: 'btn__text', text: tr('dash.console') }),
        ),
      ),
    );
  }

  function banner() {
    return el(
      'div',
      { class: 'banner', role: 'alert' },
      el('span', { class: 'banner__icon' }, icon('alert', 18)),
      el(
        'div',
        { class: 'banner__body' },
        el('p', { class: 'banner__title', text: tr('dash.error.title') }),
        el('p', { class: 'banner__text', text: state.planError }),
      ),
      el(
        'button',
        { class: 'btn btn--sm', type: 'button', onclick: () => post('refresh'), disabled: state.refreshing },
        tr('dash.retry'),
      ),
    );
  }

  // ------------------------------------------------------------------ window cards

  const PACE_ICON = {
    idle: 'minus',
    comfortable: 'check',
    'on-track': 'check',
    fast: 'alert',
    critical: 'octagon',
    unknown: 'activity',
  };

  const PACE_TONE = {
    idle: 'neutral',
    comfortable: 'good',
    'on-track': 'good',
    fast: 'warning',
    critical: 'critical',
    unknown: 'neutral',
  };

  function paceChip(window) {
    const pace = window.pace;
    const status = pace.status;
    let label = tr(`dash.pace.${status}`);
    let title = '';
    if (status === 'critical' && pace.exhaustAt !== null) {
      label = tr('dash.pace.critical', formatDuration(pace.exhaustAt - now()));
      title =
        pace.timeToResetMs !== null
          ? tr('dash.pace.criticalDetail', formatDuration(pace.timeToResetMs))
          : '';
    } else if (status === 'fast' && pace.exhaustAt !== null && pace.timeToResetMs !== null) {
      title = tr('dash.pace.fastDetail', formatDuration(pace.timeToResetMs - (pace.exhaustAt - now())));
    }
    return el(
      'span',
      { class: `chip chip--${PACE_TONE[status] || 'neutral'}`, title },
      el('span', { class: 'chip__icon' }, icon(PACE_ICON[status] || 'activity', 13)),
      label,
    );
  }

  function windowCard(window) {
    const hasPercent = window.remainingPercent !== null && window.remainingPercent !== undefined;
    const number = window.unlimited ? '∞' : formatPercent(window.remainingPercent);
    const unit = window.unlimited ? tr('dash.unlimited') : tr('dash.remaining');

    const meter = el(
      'div',
      {
        class: 'meter',
        role: 'meter',
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': hasPercent ? Math.round(window.remainingPercent) : null,
        'aria-label': `${window.longLabel}: ${number} ${unit}`,
      },
      el('div', {
        class: 'meter__fill',
        style: `width: ${window.unlimited ? 100 : hasPercent ? window.remainingPercent : 0}%`,
      }),
    );

    const details = [];
    if (window.totalCount !== null && window.remainingCount !== null) {
      details.push(tr('dash.counts', formatCount(window.remainingCount), formatCount(window.totalCount)));
    } else if (hasPercent) {
      details.push(tr('dash.used', formatPercent(100 - window.remainingPercent)));
    }
    if (window.pace.elapsedPercent !== null && window.pace.elapsedPercent !== undefined) {
      details.push(tr('dash.ofWindow', Math.round(window.pace.elapsedPercent)));
    }

    const reset = el(
      'p',
      {
        class: 'window__reset',
        title: window.endTime !== null ? tr('dash.resetsAt', formatDateTime(window.endTime)) : '',
      },
      icon('clock', 14),
      tr('dash.resetsIn'),
      window.endTime === null
        ? el('span', { class: 'window__countdown', text: '—' })
        : el('span', {
            class: 'window__countdown',
            dataset: { countdown: String(window.endTime) },
            text: formatDuration(window.endTime - now()),
          }),
    );

    return el(
      'section',
      { class: 'card window', 'data-level': levelFor(window.remainingPercent) },
      el(
        'header',
        { class: 'window__head' },
        el('span', { class: 'window__label' }, icon(window.kind === 'interval' ? 'clock' : 'activity', 14), window.longLabel),
        paceChip(window),
      ),
      el('div', { class: 'window__value' }, el('span', { class: 'window__number', text: number }), el('span', { class: 'window__unit', text: unit })),
      meter,
      el('p', { class: 'window__detail', text: details.length > 0 ? details.join(' · ') : '—' }),
      reset,
    );
  }

  function modelSection(model) {
    if (model.windows.length === 0) {
      return null;
    }
    const cards = el('div', { class: 'grid' }, model.windows.map(windowCard));
    if (state.models.length > 1) {
      return el('section', null, el('h2', { class: 'section-label', text: modelLabel(model.modelName) }), cards);
    }
    return cards;
  }

  // ------------------------------------------------------------------ trend chart

  class TrendChart {
    constructor(container, history) {
      this.container = container;
      this.history = history;
      this.hoverIndex = null;
      this.frame = 0;
      this.resizeObserver = new ResizeObserver(() => this.schedule());
      this.resizeObserver.observe(container);
    }

    dispose() {
      this.resizeObserver.disconnect();
      if (this.frame) {
        cancelAnimationFrame(this.frame);
      }
    }

    schedule() {
      if (this.frame) {
        return;
      }
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.render();
      });
    }

    series() {
      const candidates = [
        {
          key: 'interval',
          slot: 1,
          label: tr('dash.trend.series.interval'),
          points: this.history.interval,
        },
        {
          key: 'weekly',
          slot: 2,
          label: tr('dash.trend.series.weekly'),
          points: this.history.weekly,
        },
      ];
      return candidates.filter((entry) => entry.points.some((point) => point.value !== null));
    }

    render() {
      const series = this.series();
      const previous = this.hoverIndex;
      this.container.replaceChildren();

      if (series.length === 0) {
        this.container.appendChild(el('div', { class: 'chart__empty', text: tr('dash.trend.empty') }));
        return;
      }

      const timestamps = Array.from(
        new Set(series.flatMap((entry) => entry.points.map((point) => point.t))),
      ).sort((a, b) => a - b);
      const lookups = new Map(
        series.map((entry) => [entry.key, new Map(entry.points.map((point) => [point.t, point.value]))]),
      );
      const lastPoints = series.map((entry) => {
        const valid = entry.points.filter((point) => point.value !== null);
        return valid[valid.length - 1];
      });

      const width = Math.max(240, this.container.clientWidth);
      const height = CHART_HEIGHT;
      const showEndLabels =
        series.length === 1 ||
        Math.abs(lastPoints[0].value - lastPoints[1].value) >= 9;
      const margin = { top: 12, right: showEndLabels ? 52 : 18, bottom: 26, left: 40 };
      const plotW = width - margin.left - margin.right;
      const plotH = height - margin.top - margin.bottom;

      let tMin = timestamps[0];
      let tMax = timestamps[timestamps.length - 1];
      if (tMax === tMin) {
        tMin -= 30 * MINUTE;
        tMax += 30 * MINUTE;
      }
      const x = (t) => margin.left + ((t - tMin) / (tMax - tMin)) * plotW;
      const y = (value) => margin.top + (1 - value / 100) * plotH;

      const svg = svgEl('svg', {
        class: 'chart__svg',
        viewBox: `0 0 ${width} ${height}`,
        role: 'img',
        tabindex: 0,
        'aria-label': tr(
          'dash.trend.aria',
          formatDateTime(tMin),
          formatDateTime(tMax),
          series.map((entry) => entry.label).join(', '),
        ),
      });

      // Grid and axes: solid hairlines, recessive.
      for (const value of [0, 25, 50, 75, 100]) {
        const lineY = Math.round(y(value)) + 0.5;
        svg.appendChild(
          svgEl('line', {
            class: value === 0 ? 'chart__baseline' : 'chart__grid',
            x1: margin.left,
            x2: margin.left + plotW,
            y1: lineY,
            y2: lineY,
          }),
        );
        svg.appendChild(
          svgEl('text', {
            class: 'chart__tick',
            x: margin.left - 8,
            y: lineY + 4,
            'text-anchor': 'end',
          }, `${value}%`),
        );
      }

      for (const tick of this.xTicks(tMin, tMax, plotW)) {
        const tickX = x(tick.t);
        const label = tick.label;
        const half = label.length * 3.4;
        let anchor = 'middle';
        if (tickX - half < 0) {
          anchor = 'start';
        } else if (tickX + half > width) {
          anchor = 'end';
        }
        svg.appendChild(
          svgEl(
            'text',
            { class: 'chart__tick', x: tickX, y: height - 8, 'text-anchor': anchor },
            label,
          ),
        );
      }

      // Series lines.
      for (const entry of series) {
        let d = '';
        let pen = false;
        for (const point of entry.points) {
          if (point.value === null) {
            pen = false;
            continue;
          }
          d += `${pen ? 'L' : 'M'}${x(point.t).toFixed(1)} ${y(point.value).toFixed(1)}`;
          pen = true;
        }
        svg.appendChild(svgEl('path', { class: `chart__line chart__line--${entry.slot}`, d }));
      }

      // End markers with a surface ring, plus selective direct labels.
      const endLabels = [];
      series.forEach((entry, index) => {
        const point = lastPoints[index];
        svg.appendChild(
          svgEl('circle', {
            class: `chart__dot chart__dot--${entry.slot}`,
            cx: x(point.t),
            cy: y(point.value),
            r: 4,
          }),
        );
        if (showEndLabels) {
          endLabels.push(
            svgEl(
              'text',
              {
                class: 'chart__endlabel',
                x: x(point.t) + 9,
                y: y(point.value) + 4,
              },
              formatPercent(point.value),
            ),
          );
        }
      });
      endLabels.forEach((label) => svg.appendChild(label));

      // Hover layer: crosshair, per-series dots and one tooltip.
      const crosshair = svgEl('line', {
        class: 'chart__crosshair',
        y1: margin.top,
        y2: margin.top + plotH,
        visibility: 'hidden',
      });
      const hoverDots = series.map((entry) =>
        svgEl('circle', {
          class: `chart__dot chart__dot--${entry.slot}`,
          r: 4.5,
          visibility: 'hidden',
        }),
      );
      svg.appendChild(crosshair);
      hoverDots.forEach((dot) => svg.appendChild(dot));

      const tooltip = el('div', { class: 'tooltip', hidden: true });
      const showAt = (index) => {
        const clamped = Math.max(0, Math.min(timestamps.length - 1, index));
        this.hoverIndex = clamped;
        const t = timestamps[clamped];
        const crossX = Math.round(x(t)) + 0.5;
        crosshair.setAttribute('x1', crossX);
        crosshair.setAttribute('x2', crossX);
        crosshair.setAttribute('visibility', 'visible');

        tooltip.replaceChildren(el('div', { class: 'tooltip__time', text: formatDateTime(t) }));
        append(
          tooltip,
          series.map((entry) => {
            const value = lookups.get(entry.key).get(t);
            const row = el(
              'div',
              { class: 'tooltip__row' },
              el('span', { class: `tooltip__key tooltip__key--${entry.slot}` }),
              el('span', { class: 'tooltip__value', text: formatPercent(value === undefined ? null : value) }),
              el('span', { class: 'tooltip__label', text: entry.label }),
            );
            const dot = hoverDots[series.indexOf(entry)];
            if (value === null || value === undefined) {
              dot.setAttribute('visibility', 'hidden');
            } else {
              dot.setAttribute('cx', x(t));
              dot.setAttribute('cy', y(value));
              dot.setAttribute('visibility', 'visible');
            }
            return row;
          }),
        );
        tooltip.hidden = false;
        const tooltipWidth = tooltip.offsetWidth;
        let left = crossX + 12;
        if (left + tooltipWidth > width) {
          left = crossX - 12 - tooltipWidth;
        }
        tooltip.style.left = `${Math.max(0, left)}px`;
      };

      const hide = () => {
        this.hoverIndex = null;
        crosshair.setAttribute('visibility', 'hidden');
        hoverDots.forEach((dot) => dot.setAttribute('visibility', 'hidden'));
        tooltip.hidden = true;
      };

      const nearestIndex = (clientX) => {
        const rect = svg.getBoundingClientRect();
        const px = ((clientX - rect.left) / rect.width) * width;
        const t = tMin + ((px - margin.left) / plotW) * (tMax - tMin);
        let low = 0;
        let high = timestamps.length - 1;
        while (low < high) {
          const mid = (low + high) >> 1;
          if (timestamps[mid] < t) {
            low = mid + 1;
          } else {
            high = mid;
          }
        }
        if (low > 0 && Math.abs(timestamps[low - 1] - t) <= Math.abs(timestamps[low] - t)) {
          return low - 1;
        }
        return low;
      };

      const overlay = svgEl('rect', {
        x: margin.left,
        y: margin.top,
        width: plotW,
        height: plotH,
        fill: 'transparent',
      });
      svg.appendChild(overlay);

      svg.addEventListener('pointermove', (event) => showAt(nearestIndex(event.clientX)));
      svg.addEventListener('pointerleave', hide);
      svg.addEventListener('focus', () => {
        if (this.hoverIndex === null) {
          showAt(timestamps.length - 1);
        }
      });
      svg.addEventListener('blur', hide);
      svg.addEventListener('keydown', (event) => {
        const current = this.hoverIndex === null ? timestamps.length - 1 : this.hoverIndex;
        if (event.key === 'ArrowLeft') {
          showAt(current - 1);
        } else if (event.key === 'ArrowRight') {
          showAt(current + 1);
        } else if (event.key === 'Home') {
          showAt(0);
        } else if (event.key === 'End') {
          showAt(timestamps.length - 1);
        } else if (event.key === 'Escape') {
          hide();
          return;
        } else {
          return;
        }
        event.preventDefault();
      });

      this.container.appendChild(svg);
      this.container.appendChild(tooltip);

      if (previous !== null) {
        showAt(previous);
      }
    }

    /** Clean, evenly spaced time ticks with labels that fit the span. */
    xTicks(tMin, tMax, plotW) {
      const steps = [
        5 * MINUTE,
        15 * MINUTE,
        30 * MINUTE,
        HOUR,
        2 * HOUR,
        3 * HOUR,
        6 * HOUR,
        12 * HOUR,
        DAY,
        2 * DAY,
        7 * DAY,
      ];
      const span = tMax - tMin;
      const target = span / Math.max(2, Math.floor(plotW / 120));
      const step = steps.find((candidate) => candidate >= target) || steps[steps.length - 1];

      const times = [];
      if (step >= DAY) {
        const cursor = new Date(tMin);
        cursor.setHours(0, 0, 0, 0);
        cursor.setDate(cursor.getDate() + 1);
        const dayStep = Math.round(step / DAY);
        while (cursor.getTime() <= tMax) {
          times.push(cursor.getTime());
          cursor.setDate(cursor.getDate() + dayStep);
        }
      } else {
        for (let t = Math.ceil(tMin / step) * step; t <= tMax; t += step) {
          times.push(t);
        }
      }

      // Sub-daily steps over a multi-day span need the time, or every label repeats the day.
      const options =
        step >= DAY
          ? { month: 'short', day: 'numeric' }
          : span > 2 * DAY
            ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
            : { hour: '2-digit', minute: '2-digit' };
      const formatter = dateTimeFormatter(options);

      const ticks = [];
      let lastX = -Infinity;
      const xOf = (t) => ((t - tMin) / (tMax - tMin)) * plotW;
      for (const t of times) {
        const position = xOf(t);
        if (position - lastX < 96) {
          continue;
        }
        lastX = position;
        ticks.push({ t, label: formatter.format(new Date(t)) });
      }
      return ticks;
    }
  }

  function chartCard(history) {
    const body = el('div', { class: 'chart__body' });
    const tableWrap = el('div', { class: 'table-wrap', hidden: !showTable });
    const hasData = history.interval.length > 0 || history.weekly.length > 0;

    const series = [
      { slot: 1, label: tr('dash.trend.series.interval'), points: history.interval },
      { slot: 2, label: tr('dash.trend.series.weekly'), points: history.weekly },
    ].filter((entry) => entry.points.some((point) => point.value !== null));

    const timestamps = Array.from(
      new Set(series.flatMap((entry) => entry.points.map((point) => point.t))),
    ).sort((a, b) => b - a);
    const lookups = series.map(
      (entry) => new Map(entry.points.map((point) => [point.t, point.value])),
    );

    const table = el(
      'table',
      { class: 'table' },
      el(
        'thead',
        null,
        el('tr', null, el('th', { scope: 'col', text: tr('dash.trend.colTime') }), series.map((entry) => el('th', { scope: 'col', text: entry.label }))),
      ),
      el(
        'tbody',
        null,
        timestamps.slice(0, TABLE_ROW_LIMIT).map((t) =>
          el(
            'tr',
            null,
            el('td', { text: formatDateTime(t) }),
            lookups.map((lookup) => {
              const value = lookup.get(t);
              return el('td', { text: formatPercent(value === undefined ? null : value) });
            }),
          ),
        ),
      ),
    );
    tableWrap.appendChild(table);

    const span =
      timestamps.length >= 2 ? formatDuration(timestamps[0] - timestamps[timestamps.length - 1]) : '—';

    const toggle = el(
      'button',
      {
        class: 'btn btn--ghost btn--sm',
        type: 'button',
        'aria-pressed': String(showTable),
        onclick: () => {
          showTable = !showTable;
          body.hidden = showTable;
          tableWrap.hidden = !showTable;
          toggle.setAttribute('aria-pressed', String(showTable));
          toggle.replaceChildren(icon(showTable ? 'line' : 'table', 14), showTable ? tr('dash.trend.chart') : tr('dash.trend.table'));
        },
      },
      icon(showTable ? 'line' : 'table', 14),
      showTable ? tr('dash.trend.chart') : tr('dash.trend.table'),
    );
    body.hidden = showTable && hasData;
    tableWrap.hidden = !showTable || !hasData;

    const card = el(
      'figure',
      { class: 'card chart' },
      el(
        'header',
        { class: 'chart__head' },
        el(
          'div',
          null,
          el('h2', {
            class: 'card__title',
            text:
              state.history.length > 1
                ? `${modelLabel(history.modelName)} · ${tr('dash.trend.title')}`
                : tr('dash.trend.title'),
          }),
          el('p', { class: 'card__sub', text: tr('dash.trend.subtitle', state.refreshIntervalMinutes, span) }),
        ),
        hasData &&
          el(
            'div',
            { class: 'chart__tools' },
            el(
              'ul',
              { class: 'legend' },
            series.map((entry) =>
              el(
                'li',
                { class: 'legend__item' },
                el('span', { class: `legend__key legend__key--${entry.slot}` }),
                entry.label,
              ),
            ),
          ),
          toggle,
        ),
      ),
      body,
      tableWrap,
    );

    charts.push(new TrendChart(body, history));
    return card;
  }

  // ------------------------------------------------------------------ balance + account

  function balanceCard(balance) {
    const rows = el('dl', { class: 'rows' });
    const components = [
      ['dash.balance.cash', balance.cashBalance],
      ['dash.balance.voucher', balance.voucherBalance],
      ['dash.balance.credit', balance.creditBalance],
      ['dash.balance.owed', balance.owedAmount],
    ];
    for (const [key, value] of components) {
      if (value !== '') {
        rows.append(el('dt', { text: tr(key) }), el('dd', { text: value }));
      }
    }
    return el(
      'section',
      { class: 'card stat' },
      el('h2', { class: 'card__title', text: tr('dash.balance.title') }),
      el('div', { class: 'stat__value', text: balance.availableAmount }),
      el('p', { class: 'stat__note', text: tr('dash.balance.currencyNote') }),
      rows,
    );
  }

  function accountCard() {
    const rows = el('dl', { class: 'rows' });
    const add = (label, value, strong) => {
      rows.append(el('dt', { text: label }), el('dd', { class: strong ? 'rows__strong' : null, text: value }));
    };
    if (state.key) {
      add(tr('dash.account.key'), `${state.key.masked} · ${state.key.sourceLabel}`);
    }
    add(tr('dash.account.region'), tr(`dash.region.${state.region}`));
    add(tr('dash.account.autoRefresh'), tr('dash.account.everyMin', state.refreshIntervalMinutes));
    if (state.balanceError) {
      add(tr('dash.account.balanceError'), state.balanceError);
    }

    const link = (label, iconName, type) =>
      el('button', { class: 'link', type: 'button', onclick: () => post(type) }, icon(iconName, 13), label);

    return el(
      'section',
      { class: 'card account' },
      el('h2', { class: 'card__title', text: tr('dash.account.title') }),
      rows,
      el(
        'div',
        { class: 'account__links' },
        link(tr('dash.console'), 'external', 'openConsole'),
        link(tr('dash.keys'), 'key', 'openKeys'),
        link(tr('dash.settings'), 'settings', 'openSettings'),
        link(tr('dash.export'), 'download', 'exportHistory'),
      ),
    );
  }

  // ------------------------------------------------------------------ states

  function footnote() {
    return el('p', { class: 'footnote', text: tr('dash.footnote') });
  }

  function loadingState() {
    return el(
      'div',
      { class: 'card state', role: 'status' },
      el('div', { class: 'state__icon' }, icon('refresh', 22)),
      el('p', { class: 'state__text', text: tr('dash.loading') }),
    );
  }

  function noKeyState() {
    return el(
      'div',
      { class: 'card state' },
      el('div', { class: 'state__icon' }, icon('key', 22)),
      el('h2', { class: 'state__title', text: tr('dash.noKey.title') }),
      el('p', { class: 'state__text', text: tr('dash.noKey.body') }),
      el(
        'div',
        { class: 'state__actions' },
        el('button', { class: 'btn btn--primary', type: 'button', onclick: () => post('setKey') }, icon('key'), tr('dash.noKey.cta')),
        el('button', { class: 'btn', type: 'button', onclick: () => post('detectKey') }, tr('dash.noKey.detect')),
        el('button', { class: 'link', type: 'button', onclick: () => post('openKeys') }, icon('external', 13), tr('dash.noKey.where')),
      ),
    );
  }

  function noDataState() {
    return el(
      'div',
      { class: 'card state' },
      el('div', { class: 'state__icon' }, icon('minus', 22)),
      el('p', { class: 'state__text', text: tr('dash.noData') }),
      el(
        'div',
        { class: 'state__actions' },
        el('button', { class: 'link', type: 'button', onclick: () => post('openConsole') }, icon('external', 13), tr('dash.console')),
      ),
    );
  }

  // ------------------------------------------------------------------ render

  function render() {
    charts.forEach((chart) => chart.dispose());
    charts = [];
    root.replaceChildren();

    if (!state) {
      root.appendChild(loadingState());
      return;
    }

    root.appendChild(topbar());
    if (state.planError) {
      root.appendChild(banner());
    }

    if (!state.hasKey) {
      root.appendChild(noKeyState());
      root.appendChild(footnote());
      return;
    }

    const content = el('div', { class: state.refreshing ? 'content content--busy' : 'content' });
    if (state.models.length === 0) {
      // The first refresh with a key that has no quota: show progress, then the outcome.
      if (state.refreshing && !state.planError) {
        content.appendChild(loadingState());
      } else if (!state.refreshing) {
        content.appendChild(noDataState());
      }
    } else {
      for (const model of state.models) {
        content.appendChild(modelSection(model));
      }
      // With no samples yet, still show the chart card so the empty state explains itself.
      const histories =
        state.history.length > 0
          ? state.history
          : [{ modelName: state.models[0].modelName, interval: [], weekly: [] }];
      for (const history of histories) {
        content.appendChild(chartCard(history));
      }
      if (state.balance) {
        content.appendChild(balanceCard(state.balance));
      }
      content.appendChild(accountCard());
    }
    root.appendChild(content);
    root.appendChild(footnote());

    charts.forEach((chart) => chart.render());
    tick();
  }

  /** Keeps countdowns and "updated … ago" current without re-rendering the page. */
  function tick() {
    if (!state) {
      return;
    }
    const current = now();
    for (const node of root.querySelectorAll('[data-countdown]')) {
      node.textContent = formatDuration(Number(node.dataset.countdown) - current);
    }
    for (const node of root.querySelectorAll('[data-since]')) {
      node.textContent = sinceText(Number(node.dataset.since));
    }
  }

  window.addEventListener('message', (event) => {
    const message = event.data;
    if (!message || message.type !== 'state') {
      return;
    }
    state = message.state;
    clockOffset = state.now - Date.now();
    render();
  });

  render();
  setInterval(tick, 1000);
  post('ready');
})();
