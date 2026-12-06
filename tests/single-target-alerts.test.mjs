import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import webhook from '../api/webhook.ts';
import { decodePineCapture, readDiagnosticInput } from '../scripts/analyze-signal-diagnostics.mjs';

function readExperiment(name) {
  return readFileSync(new URL(`../pine/experiments/${name}`, import.meta.url), 'utf8');
}

const alertSource = () => readExperiment('indicator_single_target_forexcom_alerts.pine');
const frozenSource = () => readExperiment('indicator_single_target_crt_displacement.pine');
const captures = new URL('../reports/native-v090/single-target-paired-2026-11-29/', import.meta.url);
const readLog = (name) => decodePineCapture(readDiagnosticInput(fileURLToPath(new URL(name, captures)))).split(/\r?\n/);
const decodeRecords = (lines, prefix) => lines
  .filter(line => line.includes(prefix))
  .map(line => JSON.parse(line.split(prefix, 2)[1]));
const withoutVersion = ({ scriptVersion, ...plan }) => plan;

it('generates a separate alert indicator with the exact frozen trading rules', () => {
  const generator = fileURLToPath(new URL('../scripts/generate_single_target.py', import.meta.url));
  const generated = execFileSync('python3', [generator, '--alert-indicator'], { encoding: 'utf8' });
  expect(generated).toBe(alertSource());

  const alertBlocks = /^([ ]*)\/\/ SINGLE_TARGET_ALERTS_BEGIN\n[\s\S]*?^\1\/\/ SINGLE_TARGET_ALERTS_END\n/gm;
  expect([...generated.matchAll(alertBlocks)].length).toBeGreaterThan(0);
  const withoutAlerts = generated.replace(alertBlocks, '')
    .replace('· FOREX.com Single Target Alerts', '· FOREX.com CRT Displacement Research')
    .replace('0.9.0-forexcom-alerts.1', '0.9.0-crt-displacement.1');
  expect(withoutAlerts).toBe(frozenSource());
});

it('changes only the chart title, position input and panel when generating the redesigned Indicator', () => {
  const generator = fileURLToPath(new URL('../scripts/generate_single_target.py', import.meta.url));
  const panel = execFileSync('python3', [generator, '--panel-indicator'], { encoding: 'utf8' });
  expect(panel).toBe(readExperiment('indicator_single_target_forexcom_panel.pine'));
  const panelStart = '// Display the current plan and the latest confirmed decision.';
  const auditStart = 'if auditLog and newSignal';
  const original = alertSource();
  const originalPanel = original.slice(original.indexOf('color singlePanelBackground ='), original.indexOf(auditStart));
  const withoutRedesign = panel
    .replace('· FOREX.com Single Target Panel', '· FOREX.com Single Target Alerts')
    .replace(/^singlePanelCorner = .*\n/m, '')
    .replace(panel.slice(panel.indexOf(panelStart), panel.indexOf(auditStart)), originalPanel);
  expect(withoutRedesign).toBe(original);
});

it('shows a developing setup only if its direction is enabled', () => {
  const panel = readExperiment('indicator_single_target_forexcom_panel.pine');
  const watchStart = panel.indexOf('singleWatchSetup(int confirmedBar) =>');
  const watch = panel.slice(watchStart, panel.indexOf("    string module = ''", watchStart));
  expect(watch).toMatch(/bool stagedSweep = enableA and stage > 0 and directionAllowed\(tradeSide, dir\)/);
  expect(watch).toMatch(/if candidate\.id != candA\.id and candidate\.enabled and candidate\.stage > 0 and directionAllowed\(tradeSide, candidate\.direction\)\s+watching := candidate/);
});

it('keeps outbound alerts opt-in and sends only at confirmed realtime bar closes', () => {
  const source = alertSource();
  expect(source).toMatch(/^sendSingleTargetAlerts = input\.bool\(false,/m);
  expect(source.match(/\balert\(/g)).toHaveLength(1);
  expect(source).toMatch(/^    bool send = sendSingleTargetAlerts and barstate\.isrealtime and barstate\.isconfirmed$/m);
  expect(source).toMatch(/^        if send\n(?: {12}\/\/[^\n]*\n)? {12}alert\(message, alert\.freq_all\)/m);
  expect(source).toMatch(/\blog\.info\('SINGLE_TARGET_ALERT ' \+ message\)/);
  expect(frozenSource()).not.toMatch(/\b(?:alert|alertcondition)\(/);
});

it('queues plan confirmation on the plan bar before any later modeled fill can be reported', () => {
  const source = alertSource();
  const fillCheck = source.indexOf('    if pending and bar_index > signalBar');
  const fill = source.indexOf("            logTransition('ENTRY_TRIGGERED')");
  const plan = source.indexOf("emitSingleTargetAlert(dir == 1 ? 'BUY_SIGNAL' : 'SELL_SIGNAL', 'CONFIRMED', signalReason)");
  expect(fillCheck).toBeGreaterThan(0);
  expect(fill).toBeGreaterThan(fillCheck);
  expect(plan).toBeGreaterThan(fill);
  expect(source.slice(fill, plan)).toContain("            status := 'ENTRY_PENDING'");
  expect(source.match(/emitSingleTargetAlert\(dir == 1 \?/g)).toHaveLength(1);
});

it('delivers every native historical alert payload to the Telegram transport', async () => {
  const lines = readLog('indicator-close-forexcom-3r-crt-alert-payloads-native.csv');
  const original = readLog('indicator-close-forexcom-3r-crt-displacement-on-native.csv');
  const plans = decodeRecords(lines, 'SINGLE_TARGET_PLAN ');
  expect(plans.map(withoutVersion)).toEqual(decodeRecords(original, 'SINGLE_TARGET_PLAN ').map(withoutVersion));
  expect(decodeRecords(lines, 'SINGLE_TARGET_EVENT ')).toEqual(decodeRecords(original, 'SINGLE_TARGET_EVENT '));

  const events = decodeRecords(lines, 'SINGLE_TARGET_ALERT ');
  expect(events).toHaveLength(18);
  expect(new Set(events.map(event => event.eventId)).size).toBe(events.length);
  for (const plan of plans) {
    const lifecycle = events.filter(event => event.timestamp === plan.planTimestamp);
    expect(lifecycle.map(event => event.eventType)).toEqual([
      plan.direction === 1 ? 'BUY_SIGNAL' : 'SELL_SIGNAL', 'ENTRY_TRIGGERED', 'TRADE_CLOSED',
    ]);
    expect(lifecycle[0].filledEntry).toBeNull();
    expect(lifecycle[2].filledEntry).toBe(lifecycle[1].filledEntry);
    expect(lifecycle[2].closeReason).toBe('TIME_EXIT');
    for (const alert of lifecycle) {
      expect(alert).toMatchObject({ targetMode: 'SINGLE', entry: plan.entry, sl: plan.sl, tp: plan.tp, strategy: plan.module });
      expect(alert.quality).toBe(lifecycle[0].quality);
      expect(alert.h1Trend).toBe(lifecycle[0].h1Trend);
    }
  }

  await verifyTelegramTransport(events);
});

it('maps every native Limit plan, cancellation, stop and target to its matching Telegram alert', async () => {
  const lines = readLog('indicator-dec02-limit-native-alerts.csv.gz');
  const original = readLog('indicator-limit-native.csv');
  const plans = decodeRecords(lines, 'SINGLE_TARGET_PLAN ');
  const transitions = decodeRecords(lines, 'SINGLE_TARGET_EVENT ');
  const alerts = decodeRecords(lines, 'SINGLE_TARGET_ALERT ');
  expect(plans.map(withoutVersion)).toEqual(decodeRecords(original, 'SINGLE_TARGET_PLAN ').map(withoutVersion));
  expect(transitions).toEqual(decodeRecords(original, 'SINGLE_TARGET_EVENT '));
  expect(alerts).toHaveLength(159);
  expect(new Set(alerts.map(event => event.eventId)).size).toBe(alerts.length);
  expect(alerts.filter(event => event.eventType === 'SIGNAL_INVALIDATED')).toHaveLength(42);
  expect(alerts.filter(event => event.closeReason === 'STOP')).toHaveLength(9);
  expect(alerts.filter(event => event.closeReason === 'TARGET')).toHaveLength(1);
  verifyNativeLifecycle(plans, transitions, alerts);
  await verifyTelegramTransport(alerts);
});

it.each([
  ['limit', 'execution-review-v3-limit-native.csv', 67, 27, 161],
  ['breakout', 'execution-review-v3-breakout-native.csv', 29, 25, 83],
  ['close', 'indicator-close-forexcom-3r-crt-alert-payloads-native.csv', 6, 6, 18],
])('matches the archived execution records and relays the %s execution panel alerts', async (mode, reference, planCount, fillCount, alertCount) => {
  const lines = readLog(`execution-panel-dec02-${mode}-native-alerts.csv.gz`);
  const archived = readLog(reference);
  const plans = decodeRecords(lines, 'SINGLE_TARGET_PLAN ');
  const transitions = decodeRecords(lines, 'SINGLE_TARGET_EVENT ');
  const alerts = decodeRecords(lines, 'SINGLE_TARGET_ALERT ');
  expect(plans.map(withoutVersion)).toEqual(decodeRecords(archived, 'SINGLE_TARGET_PLAN ').map(withoutVersion));
  expect(transitions).toEqual(decodeRecords(archived, 'SINGLE_TARGET_EVENT '));
  expect(decodeRecords(lines, 'SINGLE_TARGET_SUMMARY ')).toMatchObject([{
    scriptVersion: '0.9.0-forexcom-alerts.2', symbol: 'FOREXCOM:XAUUSD', timeframe: '5',
    entryMode: mode[0].toUpperCase() + mode.slice(1), executionReview: 3, crtDisplacement: mode === 'close',
    plans: planCount, filledPlans: fillCount, openPosition: false, pendingOrder: false,
  }]);
  expect(alerts).toHaveLength(alertCount);
  expect(alerts.every(alert => alert.scriptVersion === '0.9.0-forexcom-alerts.2' &&
    alert.eventId.endsWith(`:0.9.0-forexcom-alerts.2:${alert.eventType}`))).toBe(true);
  verifyNativeLifecycle(plans, transitions, alerts);
  await verifyTelegramTransport(alerts);
});

it('keeps same-candle exit alerts distinct from fills and never reports a fill for the expired Limit', () => {
  const alerts = decodeRecords(readLog('execution-panel-dec02-limit-native-alerts.csv.gz'), 'SINGLE_TARGET_ALERT ');
  for (const [timestamp, observedAt, fill, reason] of [
    [1794488700000, 1794489000000, 3947.34, 'TARGET'],
    [1794824100000, 1794824400000, 3861.70, 'STOP'],
    [1795517700000, 1795518000000, 3625.54, 'STOP'],
  ]) {
    const [plan, ...afterPlan] = alerts.filter(alert => alert.timestamp === timestamp);
    expect(afterPlan.map(alert => alert.eventType)).toEqual(['ENTRY_TRIGGERED', 'TRADE_CLOSED']);
    for (const alert of afterPlan) {
      expect(alert).toMatchObject({ eventTimestamp: observedAt, filledEntry: fill, entry: plan.entry, sl: plan.sl, tp: plan.tp });
    }
    expect(afterPlan[0].eventId).not.toBe(afterPlan[1].eventId);
    expect(afterPlan[1]).toMatchObject({ closeReason: reason, closedAt: observedAt });
  }
  const [, ...afterPlan] = alerts.filter(alert => alert.timestamp === 1794494100000);
  expect(afterPlan).toMatchObject([{
    eventType: 'SIGNAL_INVALIDATED', status: 'EXPIRED', filledEntry: null, eventTimestamp: 1794495300000,
  }]);
});

it.each([
  ['close', 6, 18], ['limit', 27, 161], ['breakout', 25, 83],
])('reconciles native OHLC review %s outcomes and sends all captured alerts through the local relay', async (mode, fillCount, alertCount) => {
  const lines = readLog(`ohlc-review-dec02-${mode}-native.csv`);
  const archived = readLog(`execution-panel-dec02-${mode}-native-alerts.csv.gz`);
  const plans = decodeRecords(lines, 'SINGLE_TARGET_PLAN ');
  const transitions = decodeRecords(lines, 'SINGLE_TARGET_EVENT ');
  const alerts = decodeRecords(lines, 'SINGLE_TARGET_ALERT ');
  const observations = decodeRecords(lines, 'SINGLE_TARGET_EXECUTION ');
  const priorFields = ({ setupMode, ...plan }) => withoutVersion(plan);
  expect(plans.map(priorFields)).toEqual(decodeRecords(archived, 'SINGLE_TARGET_PLAN ').map(withoutVersion));
  expect(transitions).toEqual(decodeRecords(archived, 'SINGLE_TARGET_EVENT '));
  expect(decodeRecords(lines, 'SINGLE_TARGET_SUMMARY ')).toMatchObject([{
    scriptVersion: '0.9.0-forexcom-ohlc.1', executionReview: 4, plans: plans.length, filledPlans: fillCount,
  }]);
  expect(alerts).toHaveLength(alertCount);
  expect(alerts.every(alert => alert.eventId.endsWith(`:0.9.0-forexcom-ohlc.1:${alert.eventType}`))).toBe(true);
  expect(observations).toHaveLength(fillCount);
  const exitKinds = ['STOP_LOSS_HIT', 'TARGET_HIT', 'TIME_EXIT'];
  expect(observations.map(({ estimatedExit, rejectedFill, note, ...event }) => {
    expect(estimatedExit).toBeGreaterThan(0);
    expect(rejectedFill).toBeNull();
    expect(note).toBe('');
    return event;
  })).toEqual(transitions.filter(event => exitKinds.includes(event.kind)).map(({ fill, ...event }) => event));
  if (mode === 'close') {
    const emulator = decodeRecords(readLog('strategy-dec02-crt-candle-coverage-native.csv.gz'), 'SINGLE_TARGET_POSITION ');
    expect(observations.map(event => [event.planTimestamp, event.estimatedExit]))
      .toEqual(emulator.map(position => [position.planTimestamp, position.exitPrice]));
  }
  if (mode === 'limit') {
    expect(plans.filter(plan => plan.module === 'D_SNR').map(plan => plan.setupMode).sort())
      .toEqual(['Breakout retest', 'Failed breakout', 'Failed breakout', 'Failed breakout', 'Failed breakout']);
  }
  verifyNativeLifecycle(plans, transitions, alerts);
  await verifyTelegramTransport(alerts);
});

function verifyNativeLifecycle(plans, transitions, alerts) {
  expect(new Set(alerts.map(event => event.eventId)).size).toBe(alerts.length);
  const closeReasons = { STOP_LOSS_HIT: 'STOP', TARGET_HIT: 'TARGET', TIME_EXIT: 'TIME_EXIT' };
  for (const plan of plans) {
    const lifecycle = alerts.filter(event => event.timestamp === plan.planTimestamp);
    const events = transitions.filter(event => event.planTimestamp === plan.planTimestamp);
    expect(lifecycle).toHaveLength(events.length + 1);
    expect(lifecycle[0]).toMatchObject({
      eventType: plan.direction === 1 ? 'BUY_SIGNAL' : 'SELL_SIGNAL',
      status: 'CONFIRMED', filledEntry: null, eventTimestamp: plan.planTimestamp,
    });
    for (const [index, event] of events.entries()) {
      const alert = lifecycle[index + 1];
      expect(alert).toMatchObject({ eventTimestamp: event.observedAt, filledEntry: event.fill });
      if (event.kind in closeReasons) {
        expect(alert).toMatchObject({ eventType: 'TRADE_CLOSED', closeReason: closeReasons[event.kind], closedAt: event.observedAt });
      } else if (event.kind === 'ENTRY_CANCELLED') {
        expect(alert.eventType).toBe('SIGNAL_INVALIDATED');
        expect(['INVALIDATED', 'EXPIRED']).toContain(alert.status);
      } else {
        expect(alert.eventType).toBe('ENTRY_TRIGGERED');
      }
    }
    for (const alert of lifecycle) {
      expect(alert).toMatchObject({ targetMode: 'SINGLE', entry: plan.entry, sl: plan.sl, tp: plan.tp, strategy: plan.module });
    }
  }
}

async function verifyTelegramTransport(events) {
  const secret = 'test-secret'.repeat(4);
  const send = vi.fn(async () => new Response('{"ok":true,"result":{"message_id":123}}'));
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
  vi.stubEnv('TELEGRAM_CHAT_ID', 'test-chat');
  vi.stubEnv('TRADINGVIEW_WEBHOOK_SECRET', secret);
  vi.stubGlobal('fetch', send);
  try {
    for (const [index, event] of events.entries()) {
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn(), setHeader: vi.fn() };
      await webhook({
        method: 'POST',
        query: { secret },
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(event),
      }, res);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ ok: true, eventId: event.eventId });
      const message = JSON.parse(send.mock.calls[index][1].body);
      expect(message.chat_id).toBe('test-chat');
      expect(message.text).toContain(`TP: ${event.tp} (`);
      expect(message.text).not.toMatch(/^TP[123]:/m);
    }
    expect(send).toHaveBeenCalledTimes(events.length);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
}
