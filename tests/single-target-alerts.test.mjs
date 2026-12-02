import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import webhook from '../api/webhook.ts';
import { decodePineCapture } from '../scripts/analyze-signal-diagnostics.mjs';

function readExperiment(name) {
  return readFileSync(new URL(`../pine/experiments/${name}`, import.meta.url), 'utf8');
}

const alertSource = () => readExperiment('indicator_single_target_forexcom_alerts.pine');
const frozenSource = () => readExperiment('indicator_single_target_crt_displacement.pine');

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
  const captures = new URL('../reports/native-v090/single-target-paired-2026-11-29/', import.meta.url);
  const readLog = (name) => decodePineCapture(readFileSync(new URL(name, captures), 'utf8')).split(/\r?\n/);
  const decodeRecords = (lines, prefix) => lines
    .filter(line => line.includes(prefix))
    .map(line => JSON.parse(line.split(prefix, 2)[1]));
  const lines = readLog('indicator-close-forexcom-3r-crt-alert-payloads-native.csv');
  const original = readLog('indicator-close-forexcom-3r-crt-displacement-on-native.csv');
  const plans = decodeRecords(lines, 'SINGLE_TARGET_PLAN ');
  const withoutVersion = ({ scriptVersion, ...plan }) => plan;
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
});
