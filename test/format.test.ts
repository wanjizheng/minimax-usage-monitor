import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import {
  formatCount,
  formatDecimal,
  formatDuration,
  formatPercent,
  formatWindowPercent,
} from '../src/format';
import { maskApiKey, normalizeApiKey } from '../src/api';

test('formats durations', () => {
  assert.equal(formatDuration(-5), '0s');
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(45_000), '45s');
  assert.equal(formatDuration(12 * 60_000), '12m');
  assert.equal(formatDuration(2 * 3_600_000 + 59 * 60_000), '2h 59m');
  assert.equal(formatDuration(3 * 3_600_000), '3h');
  assert.equal(formatDuration(6 * 86_400_000 + 21 * 3_600_000), '6d 21h');
  assert.equal(formatDuration(2 * 86_400_000), '2d');
  assert.equal(formatDuration(Number.NaN), '0s');
});

test('formats percentages and counts', () => {
  assert.equal(formatPercent(98.4), '98%');
  assert.equal(formatPercent(0), '0%');
  assert.equal(formatPercent(null), '—');
  assert.equal(formatCount(1437), '1,437');
  assert.equal(formatCount(null), '—');
});

test('formats balance decimals without losing precision', () => {
  assert.equal(formatDecimal('12.3400'), '12.34');
  assert.equal(formatDecimal('0.00'), '0');
  assert.equal(formatDecimal('1234.5'), '1,234.5');
  assert.equal(formatDecimal(''), '');
});

test('formats a window for the status bar', () => {
  assert.equal(formatWindowPercent({ remainingPercent: 98, unlimited: false }, false), '98%');
  assert.equal(formatWindowPercent({ remainingPercent: 98, unlimited: false }, true), '2%');
  assert.equal(formatWindowPercent({ remainingPercent: null, unlimited: true }, false), '∞');
  assert.equal(formatWindowPercent({ remainingPercent: null, unlimited: false }, false), '—');
});

test('normalizes and masks keys', () => {
  assert.equal(normalizeApiKey('  Bearer sk-cp-abc  '), 'sk-cp-abc');
  assert.equal(normalizeApiKey('sk-api-xyz\n'), 'sk-api-xyz');
  assert.equal(maskApiKey('sk-cp-1234567890abcdef'), 'sk-cp-••••cdef');
  assert.equal(maskApiKey('short'), '••••');
});
