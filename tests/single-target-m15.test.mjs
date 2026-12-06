import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';
import { expect, it } from 'vitest';

const experiments = new URL('../pine/experiments/', import.meta.url);
const generator = fileURLToPath(new URL('../scripts/generate_single_target.py', import.meta.url));
const read = (name) => readFileSync(new URL(name, experiments), 'utf8');
const strategy = read('strategy_single_target_m15_alignment.pine');
const indicator = read('indicator_single_target_forexcom_ohlc_m15_alignment.pine');
const gate = /^                if blocked == '' and requireM15Structure and nz\(mTrend, 0\) != direction\n                    blocked := 'Confirmed M15 structure does not align'\n/m;

it('adds the same opt-in M15 check and audit records to both single-target models', () => {
  for (const source of [strategy, indicator]) {
    expect(source).toContain("requireM15Structure = input.bool(false, 'Require M15 confirmed structure alignment'");
    expect(source).toContain("mTrend = request.security(syminfo.tickerid, '15', structureContext()[1], lookahead=barmerge.lookahead_on)");
    expect(source).toMatch(gate);
    const block = source.indexOf("                if blocked == '' and requireM15Structure");
    expect(source.indexOf("                if blocked == 'Too little reward before opposing level'")).toBeLessThan(block);
    expect(source.indexOf("                bool safe = blocked == ''")).toBeGreaterThan(block);
    expect(source.indexOf('                if safe and score >=')).toBeGreaterThan(block);
    expect(source).toContain(`',"requireM15Structure":' + (requireM15Structure ? 'true' : 'false')`);
    expect(source).toContain(`',"confirmedM15Structure":' + str.tostring(nz(mTrend, 0))`);
  }
  expect(indicator).not.toMatch(/strategy\.(?:entry|exit|close|cancel)\(/);
  expect(indicator).toContain("singlePlanRow(row, 'Last close check', singlePanelWrap(decisionReason)");
});

it('preserves the original Strategy runtime and binds coverage to the M15 experiment', () => {
  const generate = (...args) => execFileSync('python3', [generator, ...args], { encoding: 'utf8' });
  expect(createHash('sha256').update(generate('--audit-crt-runtime')).digest('hex'))
    .toBe('b6ec19102f32a2e26d1ac2edda502b267024157dc0d89e7e0e2e7f6db2615609');
  expect(generate('--audit-m15-runtime')).toBe(strategy);
  const parent = generate('--audit-m15-runtime', '--parent-only');
  const parentHash = createHash('sha256').update(parent).digest('hex');
  expect(strategy.startsWith(parent)).toBe(true);
  expect(strategy).toContain(parentHash);
});

it('keeps earlier blockers and blocks neutral, unavailable and opposite M15 structure when enabled', () => {
  const source = `//@version=6
indicator('Optional single-target M15 alignment')
blockedReason(string reason, bool requireM15Structure, int mTrend, int direction) =>
    string blocked = reason
${strategy.match(gate)[0].replace(/^ {12}/gm, '')}
    blocked
if barstate.isfirst
    if blockedReason('Stop invalid', true, -1, 1) != 'Stop invalid'
        runtime.error('Earlier rejection was overwritten')
    if blockedReason('', false, 0, 1) != '' or blockedReason('', false, -1, 1) != ''
        runtime.error('Opt-out changed qualification')
    if blockedReason('', true, 1, 1) != '' or blockedReason('', true, -1, -1) != ''
        runtime.error('Aligned direction was blocked')
    if blockedReason('', true, 0, 1) == '' or blockedReason('', true, int(na), -1) == ''
        runtime.error('Neutral or missing structure passed')
    if blockedReason('', true, 1, -1) == '' or blockedReason('', true, -1, 1) == ''
        runtime.error('Opposite structure passed')
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: 'single-target-m15-alignment', source, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
});
