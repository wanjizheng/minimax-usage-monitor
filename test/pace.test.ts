import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { computePace } from '../src/pace';
import { QuotaWindow } from '../src/types';

const NOW = 1_000_000_000_000;
const HOUR = 3_600_000;

function window(overrides: Partial<QuotaWindow> = {}): QuotaWindow {
  return {
    kind: 'interval',
    remainingPercent: 100,
    totalCount: null,
    remainingCount: null,
    usedCount: null,
    startTime: NOW - HOUR,
    endTime: NOW + 4 * HOUR,
    windowMs: 5 * HOUR,
    status: 1,
    unlimited: false,
    ...overrides,
  };
}

test('idle when nothing is consumed', () => {
  const pace = computePace(window(), NOW);
  assert.equal(pace.status, 'idle');
  assert.equal(pace.usedPercent, 0);
  assert.equal(pace.elapsedPercent, 20);
  assert.equal(pace.exhaustAt, null);
  assert.equal(pace.timeToResetMs, 4 * HOUR);
});

test('comfortable when consuming slower than time passes', () => {
  // 20% of the time elapsed, 5% consumed.
  const pace = computePace(window({ remainingPercent: 95 }), NOW);
  assert.equal(pace.status, 'comfortable');
  assert.equal(pace.ratio, 0.25);
});

test('on-track when consumption tracks elapsed time', () => {
  // 20% elapsed, 19% consumed.
  const pace = computePace(window({ remainingPercent: 81 }), NOW);
  assert.equal(pace.status, 'on-track');
  assert.ok(Math.abs(pace.ratio! - 0.95) < 1e-9);
  assert.equal(pace.exhaustAt, null);
});

test('fast when the allowance runs out shortly before the reset', () => {
  // 20% elapsed, 21% consumed -> 79% left at 21%/h -> 3.762h to exhaustion, reset in 4h.
  const pace = computePace(window({ remainingPercent: 79 }), NOW);
  assert.equal(pace.status, 'fast');
  assert.ok(pace.exhaustAt! > NOW && pace.exhaustAt! < NOW + 4 * HOUR);
  assert.ok(NOW + 4 * HOUR - pace.exhaustAt! < 0.15 * 5 * HOUR);
});

test('critical with a projected exhaustion time well before the reset', () => {
  // 20% elapsed, 50% consumed -> 50% left at 50%/h -> 1h to exhaustion, reset in 4h.
  const pace = computePace(window({ remainingPercent: 50 }), NOW);
  assert.equal(pace.status, 'critical');
  assert.equal(pace.exhaustAt, NOW + HOUR);
});

test('unknown without a percentage or window bounds', () => {
  assert.equal(computePace(window({ remainingPercent: null }), NOW).status, 'unknown');
  assert.equal(computePace(window({ startTime: null, windowMs: null }), NOW).status, 'unknown');
});

test('unknown during the first minutes of a window', () => {
  const pace = computePace(
    window({ startTime: NOW - 30_000, endTime: NOW + 5 * HOUR - 30_000, remainingPercent: 90 }),
    NOW,
  );
  assert.equal(pace.status, 'unknown');
  assert.equal(pace.exhaustAt, null);
});

test('unknown until a minimum share of a long window has elapsed', () => {
  const week = 7 * 24 * HOUR;
  // 0.2% of a week elapsed (34 min) with 8% consumed: too early to project.
  const early = computePace(
    window({
      kind: 'weekly',
      startTime: NOW - week * 0.002,
      endTime: NOW + week * 0.998,
      windowMs: week,
      remainingPercent: 92,
    }),
    NOW,
  );
  assert.equal(early.status, 'unknown');
  assert.equal(early.exhaustAt, null);

  // 1% elapsed with the same consumption projects exhaustion.
  const later = computePace(
    window({
      kind: 'weekly',
      startTime: NOW - week * 0.01,
      endTime: NOW + week * 0.99,
      windowMs: week,
      remainingPercent: 92,
    }),
    NOW,
  );
  assert.equal(later.status, 'critical');
  assert.ok(later.exhaustAt! > NOW && later.exhaustAt! < NOW + week * 0.99);
});

test('clamps elapsed time for a window that has not started', () => {
  const pace = computePace(
    window({ startTime: NOW + HOUR, endTime: NOW + 6 * HOUR, remainingPercent: 50 }),
    NOW,
  );
  assert.equal(pace.elapsedMs, 0);
  assert.equal(pace.elapsedPercent, 0);
  assert.equal(pace.status, 'unknown');
});

test('unknown and no projection without a reset time', () => {
  const pace = computePace(window({ endTime: null, windowMs: null, remainingPercent: 50 }), NOW);
  assert.equal(pace.exhaustAt, null);
  assert.equal(pace.status, 'unknown');
  assert.equal(pace.timeToResetMs, null);
});
