import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import {
  appendSample,
  createHistory,
  downsample,
  sanitizeHistory,
  seriesFor,
} from '../src/history';
import { ModelQuota } from '../src/types';

const DAY = 24 * 60 * 60 * 1000;

function model(name: string, interval: number | null, weekly: number | null): ModelQuota {
  return {
    modelName: name,
    interval: interval === null ? null : {
      kind: 'interval', remainingPercent: interval, totalCount: null, remainingCount: null,
      usedCount: null, startTime: null, endTime: null, windowMs: null, status: 1, unlimited: false,
    },
    weekly: weekly === null ? null : {
      kind: 'weekly', remainingPercent: weekly, totalCount: null, remainingCount: null,
      usedCount: null, startTime: null, endTime: null, windowMs: null, status: 1, unlimited: false,
    },
  };
}

test('appends samples per model', () => {
  let history = createHistory();
  history = appendSample(history, 1000, [model('general', 90, 80), model('video', null, 50)], 7);
  history = appendSample(history, 2000, [model('general', 85, 79)], 7);

  assert.equal(history.samples.length, 2);
  assert.deepEqual(history.samples[0].v, { general: [90, 80], video: [null, 50] });
  assert.deepEqual(seriesFor(history, 'general', 'interval'), [
    { t: 1000, value: 90 },
    { t: 2000, value: 85 },
  ]);
  assert.deepEqual(seriesFor(history, 'video', 'interval'), [
    { t: 1000, value: null },
    { t: 2000, value: null },
  ]);
  assert.deepEqual(seriesFor(history, 'video', 'weekly'), [
    { t: 1000, value: 50 },
    { t: 2000, value: null },
  ]);
});

test('does not mutate the input history', () => {
  const history = createHistory();
  const next = appendSample(history, 1000, [model('general', 90, 80)], 7);
  assert.equal(history.samples.length, 0);
  assert.equal(next.samples.length, 1);
});

test('drops samples older than the retention period', () => {
  let history = createHistory();
  history = appendSample(history, 0, [model('general', 100, 100)], 7);
  history = appendSample(history, 6 * DAY, [model('general', 90, 90)], 7);
  history = appendSample(history, 8 * DAY, [model('general', 80, 80)], 7);

  assert.deepEqual(history.samples.map((sample) => sample.t), [6 * DAY, 8 * DAY]);
});

test('caps the number of samples and keeps the newest', () => {
  let history = createHistory();
  for (let i = 0; i < 10; i++) {
    history = appendSample(history, i * 1000, [model('general', 100 - i, 100)], 7, 4);
  }
  assert.deepEqual(history.samples.map((sample) => sample.t), [6000, 7000, 8000, 9000]);
});

test('keeps samples ordered after a clock jump', () => {
  let history = createHistory();
  history = appendSample(history, 5000, [model('general', 50, 50)], 7);
  history = appendSample(history, 4000, [model('general', 60, 60)], 7);
  assert.deepEqual(history.samples.map((sample) => sample.t), [4000, 5000]);
});

test('sanitizes persisted data', () => {
  assert.deepEqual(sanitizeHistory(undefined), createHistory());
  assert.deepEqual(sanitizeHistory({ version: 99, samples: [] }), createHistory());
  assert.deepEqual(sanitizeHistory({ version: 1, samples: 'x' }), createHistory());

  const cleaned = sanitizeHistory({
    version: 1,
    samples: [
      { t: 2, v: { general: [1, 2], bad: 'x', partial: [3] } },
      { t: 1, v: { general: ['a', null] } },
      { t: 'nope', v: {} },
      null,
    ],
  });
  assert.deepEqual(cleaned.samples, [
    { t: 1, v: { general: [null, null] } },
    { t: 2, v: { general: [1, 2] } },
  ]);
});

test('downsamples while keeping both ends', () => {
  const series = Array.from({ length: 11 }, (_, i) => ({ t: i, value: i }));
  const reduced = downsample(series, 3);
  assert.deepEqual(reduced, [
    { t: 0, value: 0 },
    { t: 5, value: 5 },
    { t: 10, value: 10 },
  ]);
  assert.equal(downsample(series, 20), series);
});
