import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { decodePineCapture, readDiagnosticInput } from './analyze-signal-diagnostics.mjs';

const marker = /^(?:\[[^\r\n\]]+\]: )?SINGLE_TARGET_LIVE_(SETTINGS|BAR) /;
const captureFields = ['schema', 'parentSha256', 'run', 'bootAt', 'symbol', 'timeframe', 'firstDataTime', 'windowStart', 'windowEnd'];
const comparisonFields = ['parentSha256', 'symbol', 'timeframe', 'windowStart', 'windowEnd'];
const snapshotFields = ['feed', 'context', 'state', 'plan'];
const feedPrices = ['open', 'high', 'low', 'close'];
const contextNumbers = ['atr', 'h1Close', 'h1EMA', 'swingHigh', 'swingLow', 'crtHigh', 'crtLow', 'crtTime'];
const contextDirections = ['h1Trend', 'm15Trend', 'structure'];
const stateFlags = ['pending', 'active', 'entryTriggered', 'cancelled', 'timeExitQueued'];
const stateNumbers = ['lastPlanTime', 'filledEntry', 'managedStop', 'estimatedExit'];
const stateStrings = ['status', 'decision', 'executionNote', 'previousOutcome'];
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTimestamp = (v) => Number.isSafeInteger(v) && v > 0;
const isDirection = (v) => [-1, 0, 1].includes(v);
const numericOrNull = (v) => v === null || Number.isFinite(v);

function requireRecord(value, message) {
  if (!value) throw new Error(message);
}

function validHeader(row) {
  return row.schema === 'single-target-live/v1' && /^[a-f\d]{64}$/.test(row.parentSha256) &&
    typeof row.run === 'string' && row.symbol === 'FOREXCOM:XAUUSD' && ['1', '3', '5', '15'].includes(row.timeframe) &&
    [row.bootAt, row.firstDataTime, row.windowStart, row.windowEnd].every(isTimestamp) && row.windowStart < row.windowEnd;
}

function validPlan(row) {
  const plan = row.plan;
  if (plan === null) return row.firstPlanUpdate === null || row.firstPlanUpdate < row.updates;
  return isObject(plan) && row.firstPlanUpdate !== null && /^[A-H]_[A-Z_]+$/.test(plan.module) && typeof plan.setupMode === 'string' &&
    isTimestamp(plan.setupTime) && plan.setupTime <= row.barClose && plan.planTime === row.barClose && [-1, 1].includes(plan.direction) &&
    [plan.entry, plan.stop, plan.target, plan.netR].every((v) => Number.isFinite(v) && v > 0) &&
    plan.direction * (plan.entry - plan.stop) > 0 && plan.direction * (plan.target - plan.entry) > 0;
}

function validBar(row) {
  const { context, feed, state } = row;
  return isTimestamp(row.barOpen) && row.barOpen >= row.firstDataTime && row.barOpen >= row.windowStart && row.barOpen < row.windowEnd &&
    isTimestamp(row.barClose) && row.barClose - row.barOpen === Number(row.timeframe) * 60_000 &&
    isTimestamp(row.observedAt) && row.observedAt >= row.bootAt &&
    row.confirmed === true && typeof row.realtime === 'boolean' && row.history === !row.realtime &&
    Number.isSafeInteger(row.updates) && row.updates >= 1 && (row.realtime || row.updates === 1) &&
    typeof row.openingUpdateObserved === 'boolean' && (!row.openingUpdateObserved || (row.realtime && row.updates > 1)) &&
    (row.firstPlanUpdate === null || (Number.isSafeInteger(row.firstPlanUpdate) && row.firstPlanUpdate >= 1 && row.firstPlanUpdate <= row.updates)) &&
    isObject(feed) && feedPrices.every((key) => Number.isFinite(feed[key]) && feed[key] > 0) && numericOrNull(feed.volume) &&
    feed.low <= Math.min(feed.open, feed.close) && feed.high >= Math.max(feed.open, feed.close) &&
    isObject(context) && contextNumbers.every((key) => numericOrNull(context[key])) && contextDirections.every((key) => isDirection(context[key])) && typeof context.inSession === 'boolean' &&
    isObject(state) && Number.isSafeInteger(state.stage) && isDirection(state.direction) && stateFlags.every((key) => typeof state[key] === 'boolean') &&
    stateNumbers.every((key) => numericOrNull(state[key])) && stateStrings.every((key) => typeof state[key] === 'string') && validPlan(row);
}

function confirmedObservation(row) {
  const { observedAt, updates, firstPlanUpdate, ...snapshot } = row;
  const firstPlanTiming = firstPlanUpdate === null ? 'absent' : firstPlanUpdate < updates ? 'early' : 'at-close';
  return { ...snapshot, firstPlanTiming };
}

function matchesConfirmedObservation(first, second) {
  const initial = confirmedObservation(first);
  const repeated = confirmedObservation(second);
  // A subsequent confirmed update may retain the index of a signal first
  // witnessed on the prior confirmed update of this candle.
  if (initial.firstPlanTiming === 'at-close' && first.firstPlanUpdate === second.firstPlanUpdate) {
    repeated.firstPlanTiming = 'at-close';
  }
  return isDeepStrictEqual(initial, repeated);
}

function indexCapture(text, label, { parentSha256, inputNames }) {
  let settings;
  let repeatedSettings = 0;
  let identicalDuplicateBars = 0;
  let repeatedConfirmations = 0;
  const bars = new Map();
  for (const [line, row] of decodePineCapture(text).split(/\r?\n/).entries()) {
    const match = marker.exec(row);
    if (!match) continue;
    const location = `${label}:${line + 1}`;
    let value;
    try {
      value = JSON.parse(row.slice(match[0].length));
    } catch {
      throw new Error(`${location}: malformed live probe JSON`);
    }
    requireRecord(isObject(value) && validHeader(value), `${location}: invalid live probe header`);
    requireRecord(!parentSha256 || value.parentSha256 === parentSha256, `${location}: wrong OHLC parent source`);
    if (match[1] === 'SETTINGS') {
      const inputs = value.inputs;
      requireRecord(isObject(inputs) && Object.keys(inputs).length > 0 && Object.values(inputs).every((v) =>
        ['boolean', 'string'].includes(typeof v) || Number.isFinite(v)), `${location}: invalid Pine input manifest`);
      requireRecord(!inputNames || isDeepStrictEqual([...inputNames].sort(), Object.keys(inputs).sort()), `${location}: incomplete Pine input manifest`);
      if (settings) {
        requireRecord(isDeepStrictEqual(settings, value), `${location}: contradictory settings records`);
        repeatedSettings += 1;
        continue;
      }
      settings = value;
      continue;
    }
    requireRecord(settings && captureFields.every((key) => value[key] === settings[key]), `${location}: candle does not belong to the recorded capture`);
    requireRecord(validBar(value), `${location}: invalid confirmed candle`);
    const previous = bars.get(value.barOpen);
    if (previous) {
      if (isDeepStrictEqual(previous, value)) {
        identicalDuplicateBars += 1;
      } else {
        // Pine can log multiple confirmed updates on a live close. Skip only
        // timing metadata when each update agrees about the signal and candle.
        const [first, second] = value.updates < previous.updates ? [value, previous] : [previous, value];
        requireRecord(value.realtime && matchesConfirmedObservation(first, second),
          `${location}: contradictory duplicate candle`);
        bars.set(value.barOpen, first);
        repeatedConfirmations += 1;
      }
    } else {
      bars.set(value.barOpen, value);
    }
  }
  requireRecord(settings && bars.size > 0, `${label}: missing settings or confirmed candle records`);
  return { settings, bars, repeatedSettings, identicalDuplicateBars, repeatedConfirmations };
}

function fieldDifferences(before, after, category) {
  const left = before[category];
  const right = after[category];
  if (isDeepStrictEqual(left, right)) return [];
  if (left === null || right === null) return [{ field: category, live: left, reload: right }];
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter((key) => !isDeepStrictEqual(left[key], right[key]))
    .map((key) => ({ field: `${category}.${key}`, live: left[key], reload: right[key] }));
}

export function compareSingleTargetLive(liveText, reloadText, options = {}) {
  const live = indexCapture(liveText, 'live', options);
  const reload = indexCapture(reloadText, 'reload', options);
  const settings = live.settings;
  requireRecord(settings.bootAt < reload.settings.bootAt, 'A comparison needs a later, independent reload capture');
  requireRecord(comparisonFields.every((key) => settings[key] === reload.settings[key]) &&
    isDeepStrictEqual(settings.inputs, reload.settings.inputs), 'Different source, chart, capture window or Pine inputs');

  const liveBars = [...live.bars.values()].filter((bar) => bar.realtime).sort((a, b) => a.barOpen - b.barOpen);
  const qualified = liveBars.filter((bar) => bar.plan !== null);
  const earlyPlanBars = liveBars.filter((bar) => bar.firstPlanUpdate !== null && bar.firstPlanUpdate < bar.updates).map((bar) => bar.barClose);
  const qualifiedMissingOpening = qualified.filter((bar) => !bar.openingUpdateObserved).map((bar) => bar.barClose);
  const missingHistoricalBars = [];
  const differences = Object.fromEntries(snapshotFields.map((key) => [key, []]));
  let matchedHistoricalBars = 0;
  for (const bar of liveBars) {
    const historical = reload.bars.get(bar.barOpen);
    if (!historical?.history) {
      missingHistoricalBars.push(bar.barClose);
      continue;
    }
    for (const category of snapshotFields) {
      const changes = fieldDifferences(bar, historical, category);
      if (changes.length) differences[category].push({ barClose: bar.barClose, changes });
    }
    matchedHistoricalBars += 1;
  }
  const historyBoundaryChanged = settings.firstDataTime !== reload.settings.firstDataTime;
  const evidence = [
    [!liveBars.length, 'NO_CONFIRMED_REALTIME'],
    [missingHistoricalBars.length, 'MISSING_HISTORICAL_CANDLES'],
    [historyBoundaryChanged || differences.feed.length, 'FEED_OR_HISTORY_CHANGED'],
    [earlyPlanBars.length, 'PLAN_APPEARED_BEFORE_CLOSE'],
    [differences.plan.length || differences.context.length || differences.state.length, 'RELOAD_STATE_CHANGED'],
    [qualifiedMissingOpening.length, 'QUALIFIED_OPENING_UPDATE_MISSING'],
    [!qualified.length, 'CONFIRMED_BARS_MATCH_NO_QUALIFIED_PLAN'],
  ];
  return {
    status: evidence.find(([condition]) => condition)?.[1] ?? 'CAPTURED_LIVE_QUALIFIED_PLANS_MATCH',
    parentSha256: settings.parentSha256,
    symbol: settings.symbol,
    timeframe: settings.timeframe,
    liveRun: { label: settings.run, bootAt: settings.bootAt },
    reloadRun: { label: reload.settings.run, bootAt: reload.settings.bootAt },
    confirmedRealtimeBars: liveBars.length,
    matchedHistoricalBars,
    historicalOnlyBarsInLiveExport: live.bars.size - liveBars.length,
    qualifiedRealtimePlans: qualified.map((bar) => ({ barClose: bar.barClose, ...bar.plan })),
    earlyPlanBars,
    qualifiedMissingOpening,
    missingHistoricalBars,
    historyBoundaryChanged,
    firstDataTime: { live: settings.firstDataTime, reload: reload.settings.firstDataTime },
    repeatedSettings: { live: live.repeatedSettings, reload: reload.repeatedSettings },
    identicalDuplicateBars: { live: live.identicalDuplicateBars, reload: reload.identicalDuplicateBars },
    repeatedConfirmations: { live: live.repeatedConfirmations, reload: reload.repeatedConfirmations },
    differences,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const files = process.argv.slice(2);
    requireRecord(files.length === 2, 'Usage: node scripts/compare-single-target-live.mjs <live-log-or-csv> <reload-log-or-csv>');
    const parent = readFileSync(new URL('../pine/experiments/indicator_single_target_forexcom_ohlc_review.pine', import.meta.url));
    const result = compareSingleTargetLive(...files.map(readDiagnosticInput), {
      parentSha256: createHash('sha256').update(parent).digest('hex'),
      inputNames: [...parent.toString('utf8').matchAll(/^(\w+) = input\.\w+\(/gm)].map((match) => match[1]),
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== 'CAPTURED_LIVE_QUALIFIED_PLANS_MATCH') process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
