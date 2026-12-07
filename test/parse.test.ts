import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import {
  ParseError,
  isBalanceZero,
  parseBalanceResponse,
  parsePlanResponse,
  primaryModel,
  readEnvelope,
} from '../src/parse';
import { PlanSnapshot } from '../src/types';

const FETCHED_AT = 1_796_679_388_000;

// Verbatim payload observed from the live international endpoint for an M Plan key.
const M_PLAN_BODY = {
  model_remains: [
    {
      start_time: 1796662490727,
      end_time: 1796680490727,
      remains_time: 11112297,
      current_interval_total_count: 0,
      current_interval_usage_count: 0,
      model_name: 'general',
      current_weekly_total_count: 0,
      current_weekly_usage_count: 0,
      weekly_start_time: 1796662203440,
      weekly_end_time: 1797267003440,
      weekly_remains_time: 597625010,
      current_interval_status: 1,
      current_interval_remaining_percent: 98,
      current_weekly_status: 1,
      current_weekly_remaining_percent: 93,
    },
  ],
  base_resp: { status_code: 0, status_msg: 'success' },
};

// Legacy Token Plan shape: counts only, `usage_count` is the amount left.
const LEGACY_BODY = {
  model_remains: [
    {
      model_name: 'general',
      start_time: 1771588800000,
      end_time: 1771606800000,
      remains_time: 5925660,
      current_interval_total_count: 1500,
      current_interval_usage_count: 1437,
      current_weekly_total_count: 15000,
      current_weekly_usage_count: 12000,
      current_interval_status: 1,
      current_weekly_status: 1,
    },
    {
      model_name: 'video',
      weekly_start_time: 1771588800000,
      weekly_end_time: 1772193600000,
      weekly_remains_time: 600000000,
      current_weekly_total_count: 30,
      current_weekly_usage_count: 30,
      current_weekly_status: 1,
    },
  ],
  base_resp: { status_code: 0, status_msg: 'success' },
};

test('parses the live M Plan payload', () => {
  const plan = parsePlanResponse(M_PLAN_BODY, FETCHED_AT, { countSemantics: 'remaining' });
  assert.equal(plan.statusCode, 0);
  assert.equal(plan.models.length, 1);

  const general = primaryModel(plan)!;
  assert.equal(general.modelName, 'general');

  const interval = general.interval!;
  assert.equal(interval.remainingPercent, 98);
  assert.equal(interval.totalCount, 0);
  assert.equal(interval.remainingCount, null, 'zero totals must not produce counts');
  assert.equal(interval.usedCount, null);
  assert.equal(interval.startTime, 1796662490727);
  assert.equal(interval.endTime, 1796680490727);
  assert.equal(interval.windowMs, 18_000_000);
  assert.equal(interval.status, 1);
  assert.equal(interval.unlimited, false);

  const weekly = general.weekly!;
  assert.equal(weekly.remainingPercent, 93);
  assert.equal(weekly.windowMs, 604_800_000);
});

test('reads legacy counts as remaining by default', () => {
  const plan = parsePlanResponse(LEGACY_BODY, FETCHED_AT, { countSemantics: 'remaining' });
  const general = plan.models[0];
  assert.equal(general.interval!.remainingCount, 1437);
  assert.equal(general.interval!.usedCount, 63);
  assert.equal(general.interval!.remainingPercent, (1437 / 1500) * 100);
  assert.equal(general.weekly!.remainingCount, 12000);
  assert.equal(general.weekly!.remainingPercent, 80);
});

test('reads legacy counts as used when configured', () => {
  const plan = parsePlanResponse(LEGACY_BODY, FETCHED_AT, { countSemantics: 'used' });
  const general = plan.models[0];
  assert.equal(general.interval!.usedCount, 1437);
  assert.equal(general.interval!.remainingCount, 63);
  assert.equal(general.interval!.remainingPercent, (63 / 1500) * 100);
});

test('prefers explicit remaining aliases and used counts', () => {
  const plan = parsePlanResponse(
    {
      model_remains: [
        {
          model_name: 'general',
          current_interval_total_count: 100,
          current_interval_usage_count: 10,
          current_interval_remains_count: 70,
          current_weekly_total_count: 1000,
          current_weekly_usage_count: 999,
          current_weekly_used_count: 250,
        },
      ],
      base_resp: { status_code: 0, status_msg: 'success' },
    },
    FETCHED_AT,
    { countSemantics: 'remaining' },
  );
  const general = plan.models[0];
  assert.equal(general.interval!.remainingCount, 70);
  assert.equal(general.interval!.usedCount, 30);
  assert.equal(general.weekly!.usedCount, 250);
  assert.equal(general.weekly!.remainingCount, 750);
});

test('omits windows the entry does not report', () => {
  const plan = parsePlanResponse(LEGACY_BODY, FETCHED_AT, { countSemantics: 'remaining' });
  const video = plan.models[1];
  assert.equal(video.modelName, 'video');
  assert.equal(video.interval, null);
  assert.equal(video.weekly!.totalCount, 30);
});

test('marks status 3 as unlimited', () => {
  const plan = parsePlanResponse(
    {
      model_remains: [
        {
          model_name: 'general',
          current_interval_total_count: 0,
          current_interval_usage_count: 0,
          current_interval_status: 3,
          current_weekly_total_count: 0,
          current_weekly_usage_count: 0,
          current_weekly_status: 3,
        },
      ],
      base_resp: { status_code: 0, status_msg: 'success' },
    },
    FETCHED_AT,
    { countSemantics: 'remaining' },
  );
  assert.equal(plan.models[0].interval!.unlimited, true);
  assert.equal(plan.models[0].interval!.remainingPercent, null);
});

test('derives the end time from remains_time when end_time is missing', () => {
  const plan = parsePlanResponse(
    {
      model_remains: [
        {
          model_name: 'general',
          start_time: FETCHED_AT - 60_000,
          remains_time: 3_600_000,
          current_interval_remaining_percent: 50,
        },
      ],
      base_resp: { status_code: 0, status_msg: 'success' },
    },
    FETCHED_AT,
    { countSemantics: 'remaining' },
  );
  const interval = plan.models[0].interval!;
  assert.equal(interval.endTime, FETCHED_AT + 3_600_000);
  assert.equal(interval.windowMs, 3_660_000);
});

test('accepts epoch seconds and the legacy data wrapper', () => {
  const plan = parsePlanResponse(
    {
      code: 0,
      data: {
        model_remains: [
          {
            model_name: 'general',
            start_time: 1796662490,
            end_time: 1796680490,
            current_interval_remaining_percent: 40,
          },
        ],
      },
    },
    FETCHED_AT,
    { countSemantics: 'remaining' },
  );
  assert.equal(plan.models[0].interval!.startTime, 1796662490000);
  assert.equal(plan.models[0].interval!.endTime, 1796680490000);
});

test('clamps out-of-range percentages', () => {
  const plan = parsePlanResponse(
    {
      model_remains: [{ model_name: 'general', current_interval_remaining_percent: 140 }],
      base_resp: { status_code: 0, status_msg: 'success' },
    },
    FETCHED_AT,
    { countSemantics: 'remaining' },
  );
  assert.equal(plan.models[0].interval!.remainingPercent, 100);
});

test('rejects payloads without quota data', () => {
  assert.throws(() => parsePlanResponse({ base_resp: { status_code: 0 } }, FETCHED_AT, { countSemantics: 'remaining' }), ParseError);
  assert.throws(() => parsePlanResponse('nope', FETCHED_AT, { countSemantics: 'remaining' }), ParseError);
  assert.throws(() => parsePlanResponse({ model_remains: [null, 3] }, FETCHED_AT, { countSemantics: 'remaining' }), ParseError);
});

test('reads the auth failure envelope', () => {
  const body = { base_resp: { status_code: 1004, status_msg: "login fail: Please carry the API secret key in the 'Authorization' field of the request header" } };
  assert.deepEqual(readEnvelope(body), { statusCode: 1004, statusMsg: body.base_resp.status_msg });
});

test('parses balances as exact decimal strings', () => {
  const balance = parseBalanceResponse(
    {
      available_amount: '12.3400',
      cash_balance: '10.0000',
      voucher_balance: '2.3400',
      credit_balance: '0.00',
      owed_amount: '0.00',
      balance_alert_switch: false,
      balance_alert_threshold: '',
      base_resp: { status_code: 0, status_msg: 'success' },
    },
    FETCHED_AT,
  );
  assert.equal(balance.availableAmount, '12.3400');
  assert.equal(balance.voucherBalance, '2.3400');
  assert.equal(isBalanceZero(balance), false);

  const zero = parseBalanceResponse(
    { available_amount: '0.00', cash_balance: '0.00', voucher_balance: '0.00', credit_balance: '0.00', owed_amount: '0.00' },
    FETCHED_AT,
  );
  assert.equal(isBalanceZero(zero), true);
});

test('rejects balance payloads without available_amount', () => {
  assert.throws(() => parseBalanceResponse({ cash_balance: '1.00' }, FETCHED_AT), ParseError);
});

test('primaryModel falls back to the first entry', () => {
  const plan: PlanSnapshot = {
    fetchedAt: FETCHED_AT,
    statusCode: 0,
    statusMsg: '',
    models: [
      { modelName: 'video', interval: null, weekly: null },
      { modelName: 'general', interval: null, weekly: null },
    ],
  };
  assert.equal(primaryModel(plan)!.modelName, 'general');
});
