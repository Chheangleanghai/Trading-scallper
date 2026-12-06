import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { compareSingleTargetLive } from '../scripts/compare-single-target-live.mjs';

const span = 300_000;
const barOpen = Date.parse('2026-12-03T13:45:00Z');
const barClose = barOpen + span;
const parentSha256 = 'a'.repeat(64);
const inputs = { enableA: true, minRR: 3, sendSingleTargetAlerts: false };
const options = { parentSha256, inputNames: Object.keys(inputs) };
const plan = {
  module: 'A_SWEEP_MSS_FVG', setupMode: '', setupTime: barOpen - span, planTime: barClose,
  direction: 1, entry: 3651, stop: 3649, target: 3660, netR: 3.2,
};
const feed = { open: 3650, high: 3653, low: 3649, close: 3651, volume: 0 };
const context = {
  atr: 1.44, h1Close: 3650, h1EMA: 3632, h1Trend: 1, m15Trend: 1, inSession: true,
  structure: 1, swingHigh: 3660.01, swingLow: 3649, crtHigh: 3652, crtLow: 3648, crtTime: barOpen - span,
};
const state = {
  stage: 0, direction: 1, status: 'ENTRY_PENDING', decision: 'Qualified plan',
  pending: true, active: false, entryTriggered: false, cancelled: false, timeExitQueued: false,
  lastPlanTime: barClose, filledEntry: null, managedStop: 3649, executionNote: '',
  previousOutcome: '', estimatedExit: null,
};
const idleState = {
  ...state, direction: 0, status: 'IDLE', decision: 'Waiting for a setup',
  pending: false, lastPlanTime: null, managedStop: null,
};

function header(reloaded, overrides) {
  return {
    schema: 'single-target-live/v1', parentSha256, run: reloaded ? 'reload' : 'live',
    bootAt: reloaded ? barClose + 10_000 : barOpen - 10_000,
    symbol: 'FOREXCOM:XAUUSD', timeframe: '5', firstDataTime: barOpen - 64 * span,
    windowStart: barOpen - span, windowEnd: barClose + span,
    ...overrides,
  };
}

function capture(reloaded, { candle = {}, session = {}, settings = inputs, duplicates = [] } = {}) {
  const identity = header(reloaded, session);
  const updates = reloaded ? 1 : 26;
  const record = {
    ...identity, barOpen, barClose, observedAt: Math.max(identity.bootAt, barClose) + 2000,
    realtime: !reloaded, history: reloaded, confirmed: true, openingUpdateObserved: !reloaded,
    updates, firstPlanUpdate: updates, feed, context, state, plan, ...candle,
  };
  return [
    `SINGLE_TARGET_LIVE_SETTINGS ${JSON.stringify({ ...identity, inputs: settings })}`,
    ...[record, ...duplicates.map((difference) => ({ ...record, ...difference }))]
      .map((row) => `SINGLE_TARGET_LIVE_BAR ${JSON.stringify(row)}`),
  ].join('\n');
}

function nativeCsv(logs) {
  const rows = logs.split('\n').map((line) => `2026-12-03T20:45:00.000+07:00,"${line.replaceAll('"', '""')}"`);
  return ['\uFEFFDate,Message', ...rows, ''].join('\r\n');
}

it('pairs a plan first seen on the live closing tick with an independent historical candle', () => {
  const result = compareSingleTargetLive(nativeCsv(capture(false)), capture(true), options);
  expect(result).toMatchObject({
    status: 'CAPTURED_LIVE_QUALIFIED_PLANS_MATCH',
    confirmedRealtimeBars: 1, matchedHistoricalBars: 1,
    qualifiedRealtimePlans: [{ barClose, ...plan }],
    differences: { feed: [], context: [], state: [], plan: [] },
  });
});

it('requires a real-time sample and distinguishes an idle match from a qualified plan match', () => {
  const historical = { realtime: false, history: true, updates: 1, firstPlanUpdate: 1, openingUpdateObserved: false };
  const idle = { plan: null, firstPlanUpdate: null, state: idleState };
  expect(compareSingleTargetLive(capture(false, { candle: historical }), capture(true), options).status)
    .toBe('NO_CONFIRMED_REALTIME');
  expect(compareSingleTargetLive(capture(false, { candle: idle }), capture(true, { candle: idle }), options))
    .toMatchObject({ status: 'CONFIRMED_BARS_MATCH_NO_QUALIFIED_PLAN', confirmedRealtimeBars: 1, qualifiedRealtimePlans: [] });
});

it('rejects absent historical counterparts and requires the opening tick for a qualified signal', () => {
  const laterCandle = { barOpen: barClose, barClose: barClose + span, plan: null, firstPlanUpdate: null, state: idleState };
  expect(compareSingleTargetLive(capture(false), capture(true, { candle: laterCandle }), options))
    .toMatchObject({ status: 'MISSING_HISTORICAL_CANDLES', missingHistoricalBars: [barClose] });
  const live = capture(false, { candle: { openingUpdateObserved: false } });
  expect(compareSingleTargetLive(live, capture(true), options))
    .toMatchObject({ status: 'QUALIFIED_OPENING_UPDATE_MISSING', qualifiedMissingOpening: [barClose] });
});

it('reports intrabar plan appearances, including one absent at the closing update', () => {
  const early = { firstPlanUpdate: 2, plan: null, state: idleState };
  const historical = { plan: null, firstPlanUpdate: null, state: idleState };
  expect(compareSingleTargetLive(capture(false, { candle: early }), capture(true, { candle: historical }), options))
    .toMatchObject({ status: 'PLAN_APPEARED_BEFORE_CLOSE', earlyPlanBars: [barClose], qualifiedRealtimePlans: [] });
});

it('reports feed revisions, including zero becoming unavailable on reload, and a changed history start', () => {
  const reloaded = capture(true, {
    candle: { feed: { ...feed, volume: null } },
    session: { firstDataTime: barOpen - 63 * span },
  });
  expect(compareSingleTargetLive(capture(false), reloaded, options)).toMatchObject({
    status: 'FEED_OR_HISTORY_CHANGED',
    historyBoundaryChanged: true,
    differences: { feed: [{ barClose, changes: [{ field: 'feed.volume', live: 0, reload: null }] }] },
  });
});

it('reports changed context, position state and plan despite identical feed candles', () => {
  const reloaded = capture(true, { candle: {
    context: { ...context, m15Trend: -1 },
    state: { ...state, managedStop: 3648 },
    plan: { ...plan, target: 3661 },
  } });
  expect(compareSingleTargetLive(capture(false), reloaded, options)).toMatchObject({
    status: 'RELOAD_STATE_CHANGED',
    differences: {
      feed: [],
      context: [{ barClose, changes: [{ field: 'context.m15Trend', live: 1, reload: -1 }] }],
      state: [{ barClose, changes: [{ field: 'state.managedStop', live: 3649, reload: 3648 }] }],
      plan: [{ barClose, changes: [{ field: 'plan.target', live: 3660, reload: 3661 }] }],
    },
  });
});

it('requires a later run with a matching full manifest and the expected parent', () => {
  const live = capture(false);
  expect(() => compareSingleTargetLive(live, live, options)).toThrow('later, independent reload');
  expect(() => compareSingleTargetLive(live, capture(true, { settings: { ...inputs, minRR: 1.2 } }), options))
    .toThrow('Different source, chart, capture window or Pine inputs');
  expect(() => compareSingleTargetLive(live, capture(true, { settings: { enableA: true } }), options))
    .toThrow('incomplete Pine input manifest');
  expect(() => compareSingleTargetLive(live, capture(true, { session: { parentSha256: 'b'.repeat(64) } }), options))
    .toThrow('wrong OHLC parent source');
});

it('rejects malformed, unconfirmed or contradictory records and counts exact duplicates once', () => {
  const reload = capture(true);
  expect(() => compareSingleTargetLive(capture(false) + '\nSINGLE_TARGET_LIVE_BAR {', reload, options))
    .toThrow('malformed live probe JSON');
  expect(() => compareSingleTargetLive(capture(false, { candle: { confirmed: false } }), reload, options))
    .toThrow('invalid confirmed candle');
  expect(() => compareSingleTargetLive(capture(false, { duplicates: [{ feed: { ...feed, volume: 5 } }] }), reload, options))
    .toThrow('contradictory duplicate candle');
  expect(compareSingleTargetLive(capture(false, { duplicates: [{}] }), reload, options))
    .toMatchObject({ confirmedRealtimeBars: 1, identicalDuplicateBars: { live: 1, reload: 0 } });
});

it('deduplicates equivalent confirmed updates and identical settings from the same run', () => {
  const reload = capture(true);
  const live = capture(false, { duplicates: [{ updates: 27, firstPlanUpdate: 27, observedAt: barClose + 2030 }] });
  const settings = live.split('\n')[0];
  expect(compareSingleTargetLive(nativeCsv(live + '\n' + settings), reload, options)).toMatchObject({
    status: 'CAPTURED_LIVE_QUALIFIED_PLANS_MATCH', confirmedRealtimeBars: 1,
    repeatedSettings: { live: 1, reload: 0 }, repeatedConfirmations: { live: 1, reload: 0 },
  });
  expect(compareSingleTargetLive(capture(false, { duplicates: [{ updates: 27 }] }), reload, options).status)
    .toBe('CAPTURED_LIVE_QUALIFIED_PLANS_MATCH');
  expect(() => compareSingleTargetLive(capture(false, { duplicates: [{ updates: 27, firstPlanUpdate: 25 }] }), reload, options))
    .toThrow('contradictory duplicate candle');
  const wrongSettings = capture(false, { settings: { ...inputs, minRR: 5 } }).split('\n')[0];
  expect(() => compareSingleTargetLive(live + '\n' + wrongSettings, reload, options))
    .toThrow('contradictory settings records');
});

it('preserves the volume discrepancy in the archived native live and reload pair', () => {
  const captures = new URL('../reports/native-v090/single-target-paired-2026-11-29/', import.meta.url);
  const evidence = (phase) => readFileSync(new URL(`ohlc-review-dec03-2050-${phase}-native.csv`, captures), 'utf8');
  const result = compareSingleTargetLive(evidence('live'), evidence('reload'));
  expect(result).toMatchObject({
    status: 'FEED_OR_HISTORY_CHANGED', confirmedRealtimeBars: 2, matchedHistoricalBars: 2,
    historyBoundaryChanged: false, qualifiedRealtimePlans: [],
    repeatedSettings: { live: 1, reload: 0 }, repeatedConfirmations: { live: 2, reload: 0 },
    differences: { context: [], state: [], plan: [] },
  });
  expect(result.differences.feed).toEqual([barClose - span, barClose].map((close) => ({
    barClose: close, changes: [{ field: 'feed.volume', live: 0, reload: null }],
  })));
});
