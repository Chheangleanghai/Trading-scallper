import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';

function readExperiment(name) {
  return readFileSync(new URL(`../pine/experiments/${name}`, import.meta.url), 'utf8');
}

function checkConfirmation(fixtureName, assertions) {
  const parent = readExperiment('indicator_signal_quality_review.pine');
  const predicates = ['breakConfirmed', 'fairValueGap', 'mssFvgConfirmed'].map((name) => {
    const definition = parent.match(new RegExp(`^${name}\\([^\\n]+\\n(?: {4}[^\\n]+\\n)+`, 'm'))?.[0];
    expect(definition, `${name} definition in source`).toBeDefined();
    return definition;
  });
  const source = `//@version=6
indicator('Single-target fresh confirmation fixture')
${predicates.join('')}
${readExperiment('single_target_fresh_confirmation.pine.inc')}
${assertions}
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName, source, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
}

it('uses the configured minimum body ATR only for the optional CRT confirmation', () => {
  const source = readExperiment('strategy_single_target_crt_displacement.pine');
  const predicate = source.match(/^breakConfirmed\([^\n]+\n {4}[^\n]+/m)?.[0];
  const displacement = source.match(/^bodyDisplacement = .*$/m)?.[0];
  const guard = source.match(/^ {8}if (.+)\n {12}candB\.confirmBreak/m)?.[1];
  expect(guard).toBe('not requireCrtDisplacement or bodyDisplacement');
  expect(displacement).toBe('bodyDisplacement = math.abs(close - open) >= atr * minDisp');
  expect(predicate).toBeDefined();
  for (const kind of ['indicator', 'strategy']) {
    const build = readExperiment(`${kind}_single_target_crt_displacement.pine`);
    expect(build).toContain("requireCrtDisplacement = input.bool(false, 'CRT: require a displaced confirmation close'");
    expect(build).toContain(`        if ${guard}\n            candB.confirmBreak`);
    expect(build).toContain("ticker.standard(syminfo.tickerid) == 'FOREXCOM:XAUUSD'");
    for (const other of ['candC', 'candD', 'candF', 'candG']) {
      expect(build).toContain(`${other}.confirmBreak(bar_index, time_close, open, close)`);
    }
  }
  const result = runChartRuntimeHarness({ fixtureName: 'single-target-crt-displacement', bars: 1, barIndexStart: 0, source: `//@version=6
indicator('CRT displacement fixture')
${predicate}
confirm(bool requireCrtDisplacement, int dir, float o, float c, float atr) =>
    float minDisp = 0.7
    ${displacement.replace('close - open', 'c - o')}
    (${guard}) and breakConfirmed(dir, 100.0, o, c)
if barstate.isfirst
    if not confirm(false, 1, 96.0, 102.0, 10.0) or not confirm(false, -1, 104.0, 98.0, 10.0)
        runtime.error('With the option off, the directional close is sufficient')
    if confirm(true, 1, 96.0, 102.0, 10.0) or confirm(true, -1, 104.0, 98.0, 10.0)
        runtime.error('A small candle cannot confirm CRT with the option on')
    if not confirm(true, 1, 95.0, 102.0, 10.0) or not confirm(true, -1, 105.0, 98.0, 10.0)
        runtime.error('The ATR threshold is inclusive in both directions')
    if confirm(true, 1, 115.0, 105.0, 10.0) or confirm(true, -1, 85.0, 95.0, 10.0)
        runtime.error('A large body cannot replace the directional close')
    if not confirm(true, 1, 102.0, 109.0, 10.0)
        runtime.error('A stronger continuation can confirm a still-valid setup')
plot(close)` });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
});

it('does not reuse a blocked break on a continuation candle and accepts a fresh recross', () => {
  checkConfirmation('single-target-break-recross', `if barstate.isfirst
    float trigger = 100.0
    if not freshDirectionalBreak(1, trigger, 99.50, 99.70, 100.30) or not freshDirectionalBreak(-1, trigger, 100.50, 100.30, 99.70)
        runtime.error('The initial crossing is fresh even if an independent filter subsequently blocks the plan')
    if freshDirectionalBreak(1, trigger, 100.30, 100.35, 100.70) or freshDirectionalBreak(-1, trigger, 99.70, 99.65, 99.30)
        runtime.error('A consecutive directional close cannot reuse an earlier blocked crossing')
    if not freshDirectionalBreak(1, trigger, 99.90, 99.95, 100.15) or not freshDirectionalBreak(-1, trigger, 100.10, 100.05, 99.85)
        runtime.error('A return across the trigger can produce a later genuine crossing')`);
});

it('requires a directional candle strictly beyond the trigger and accepts equality on the previous close', () => {
  checkConfirmation('single-target-break-boundaries', `if barstate.isfirst
    float trigger = 100.0
    if not freshDirectionalBreak(1, trigger, 100.0, 100.0, 100.01) or not freshDirectionalBreak(-1, trigger, 100.0, 100.0, 99.99)
        runtime.error('The previous close can be exactly at the trigger')
    if freshDirectionalBreak(1, trigger, 99.99, 99.99, 100.0) or freshDirectionalBreak(-1, trigger, 100.01, 100.01, 100.0)
        runtime.error('The confirming close must finish strictly beyond the trigger')
    if freshDirectionalBreak(1, trigger, 99.99, 100.02, 100.01) or freshDirectionalBreak(-1, trigger, 100.01, 99.98, 99.99)
        runtime.error('A close beyond the trigger must have a directional body')
    if freshDirectionalBreak(0, trigger, 100.0, 100.01, 99.99) or freshDirectionalBreak(2, trigger, 100.0, 100.01, 99.99)
        runtime.error('Only BUY and SELL directions can confirm')`);
});

it('requires the default A setup to cross with displacement and a gap on the same candle', () => {
  checkConfirmation('single-target-fresh-mss-fvg', `if barstate.isfirst
    float trigger = 100.0
    float atrValue = 2.0
    float minimumDisplacement = 0.7
    bool firstCross = freshDirectionalBreak(1, trigger, 99.40, 99.50, 100.50)
    bool firstMss = mssFvgConfirmed(1, trigger, 100.80, 99.30, 99.20, 98.50, 99.50, 100.50, atrValue, minimumDisplacement)
    if not firstCross or firstMss
        runtime.error('The first close crosses with insufficient displacement')
    bool laterCross = freshDirectionalBreak(1, trigger, 100.80, 101.00, 102.60)
    bool laterMss = mssFvgConfirmed(1, trigger, 103.00, 100.90, 100.80, 99.30, 101.00, 102.60, atrValue, minimumDisplacement)
    if laterCross or not laterMss
        runtime.error('A later displaced gap alone cannot attach itself to the previous break')
    bool freshBuyMss = freshDirectionalBreak(1, trigger, 99.90, 101.00, 102.60) and laterMss
    bool freshSellMss = freshDirectionalBreak(-1, trigger, 100.10, 99.00, 97.40) and mssFvgConfirmed(-1, trigger, 99.10, 97.00, 100.70, 99.20, 99.00, 97.40, atrValue, minimumDisplacement)
    if not freshBuyMss or not freshSellMss
        runtime.error('Both directions pass when a fresh break, displacement and gap occur together')`);
});

it('uses the fresh break in the Indicator and the Strategy review candidates', () => {
  for (const kind of ['indicator', 'strategy']) {
    const source = readExperiment(`${kind}_single_target_fresh_confirmation.pine`);
    expect(source).toContain(readExperiment('single_target_fresh_confirmation.pine.inc').trim());
    expect(source).toContain('bool confirmed = freshDirectionalBreak(c.direction, c.trigger, previousClose, currentOpen, currentClose)');
    expect(source).toContain('freshDirectionalBreak(dir, breakLevel, close[1], open, close) and mssFvgConfirmed(');

    const breakModules = Array.from(source.matchAll(/\b(cand\w+)\.confirmBreak\(bar_index, time_close, close\[1\], open, close\)/g), ([, module]) => module);
    expect(breakModules).toEqual(['candB', 'candC', 'candD', 'candF', 'candG']);
  }
});

it('clears resting order levels when the final eligible candle closes', () => {
  const display = readExperiment('single_target_fresh_confirmation_display.pine.inc');
  const orderState = display.slice(display.indexOf('bool singlePlanActive'), display.indexOf('float singleDisplayEntry'));
  const drawEntry = display.match(/^    bool drawEntry = .*$/m)?.[0];
  expect(drawEntry).toBeDefined();
  const logic = orderState.trimEnd().split('\n').map((line) => `    ${line}`).join('\n');
  checkConfirmation('single-target-expired-order-display', `checkOrderDisplay(string entryMode, int singleObservedBar, bool pending, bool active, bool expectedEnded, bool expectedOpen, bool expectedEntryLine) =>
    int signalBar = 10
    int pendingBars = 3
    bool brokerBusy = false
${logic}
    bool drawPlan = singlePlanOpen
${drawEntry}
    if singleEntryWindowEnded != expectedEnded or singlePlanOpen != expectedOpen or drawEntry != expectedEntryLine
        runtime.error('Incorrect order state for ' + entryMode + ' at bar ' + str.tostring(singleObservedBar))
if barstate.isfirst
    checkOrderDisplay('Limit', 12, true, false, false, true, true)
    checkOrderDisplay('Limit', 13, true, false, true, false, false)
    checkOrderDisplay('Breakout', 13, true, false, true, false, false)
    checkOrderDisplay('Breakout', 13, false, true, false, true, true)
    checkOrderDisplay('Close', 10, true, false, false, true, false)
    checkOrderDisplay('Close', 11, false, true, false, true, true)`);
});

it('limits both FOREX.com builds to the exact normalized gold symbol', () => {
  const expected = "bool marketAllowed = ticker.standard(syminfo.tickerid) == 'FOREXCOM:XAUUSD'";
  for (const kind of ['indicator', 'strategy']) {
    const source = readExperiment(`${kind}_single_target_forexcom.pine`);
    expect(source).toContain(expected);
    expect(source).toContain('if barstate.isconfirmed and marketAllowed');
    expect(source).toContain("'Use FOREXCOM:XAUUSD for entry plans'");
    expect(source).not.toContain('restrictToGold');
    expect(source).toContain("minRR = input.float(3.0, 'Minimum net reward/risk'");
  }
  const allow = expected.replace('bool marketAllowed = ticker.standard(syminfo.tickerid)', '    symbol');
  checkConfirmation('single-target-forexcom-symbol', `allowed(string symbol) =>
${allow}
if barstate.isfirst
    if not allowed('FOREXCOM:XAUUSD') or allowed('OANDA:XAUUSD') or allowed('FOREXCOM:EURUSD') or allowed('XAUUSD')
        runtime.error('Only FOREXCOM:XAUUSD may qualify for entry plans')`);
});
