import { readFileSync } from 'node:fs';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';
import { expect, it } from 'vitest';

function experiment(file) {
  return readFileSync(new URL(`../pine/experiments/${file}`, import.meta.url), 'utf8');
}

function checkExecution(name, assertions) {
  const source = `//@version=6
indicator('Single-target OHLC review fixture')
${experiment('single_target_rules.pine.inc')}
${experiment('single_target_estimation.pine.inc')}
${experiment('single_target_ohlc_estimation.pine.inc')}
${assertions}
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: name, source, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
}

it('uses the nearer wick to order both exit levels for buy and sell positions', () => {
  checkExecution('single-target-ohlc-bracket-order', `if barstate.isfirst
    [longProfit, longProfitUncertain] = estimateBracketExit(1, 100.5, 103, 96, 100, 100, 98, 102, true, false, false, 0.01)
    [shortProfit, shortProfitUncertain] = estimateBracketExit(-1, 99.5, 104, 97, 100, 100, 102, 98, true, false, false, 0.01)
    if longProfit != OHLC_TARGET or shortProfit != OHLC_TARGET or longProfitUncertain or shortProfitUncertain
        runtime.error('Favorable wick nearest the open exits first')
    [longStop, longStopUncertain] = estimateBracketExit(1, 99, 103, 97, 100, 100, 98, 102, true, false, false, 0.01)
    [shortStop, shortStopUncertain] = estimateBracketExit(-1, 101, 103, 97, 100, 100, 102, 98, true, false, false, 0.01)
    if longStop != OHLC_STOP or shortStop != OHLC_STOP or longStopUncertain or shortStopUncertain
        runtime.error('Adverse wick nearest the open stops first')
    [longTie, longTieUncertain] = estimateBracketExit(1, 100, 103, 97, 100, 100, 98, 102, true, false, false, 0.01)
    [shortTie, shortTieUncertain] = estimateBracketExit(-1, 100, 103, 97, 100, 100, 102, 98, true, false, false, 0.01)
    if longTie != OHLC_STOP or shortTie != OHLC_STOP or not longTieUncertain or not shortTieUncertain
        runtime.error('A tied wick with differing paths uses a flagged stop')
    [tiedTarget, tiedTargetUncertain] = estimateBracketExit(1, 100, 103, 97, 100, 100, 96, 102, true, false, false, 0.01)
    if tiedTarget != OHLC_TARGET or tiedTargetUncertain
        runtime.error('Tied distances are resolved when both paths reach the same exit')`);
});

it('checks protective stops and targets after the intrabar Limit or Breakout entry', () => {
  checkExecution('single-target-ohlc-conditional-sequence', `if barstate.isfirst
    [limitTarget, limitTargetUncertain] = estimateBracketExit(1, 101, 105, 99, 100, 100, 98, 104, false, true, false, 0.01)
    [priorTarget, priorTargetUncertain] = estimateBracketExit(1, 103.5, 104, 99, 103, 100, 98, 104, false, true, false, 0.01)
    if limitTarget != OHLC_TARGET or limitTargetUncertain or priorTarget != OHLC_NO_EXIT or priorTargetUncertain
        runtime.error('A target wick reached before a later Limit entry is ignored')
    [tiedLimit, tieUncertain] = estimateBracketExit(1, 101, 103, 99, 101, 100, 98, 102, false, true, false, 0.01)
    if tiedLimit != OHLC_NO_EXIT or not tieUncertain
        runtime.error('A target reached by only one tied path remains unconfirmed')
    [breakoutTarget, breakoutTargetUncertain] = estimateBracketExit(1, 100, 105, 97, 103, 102, 98, 104, false, false, false, 0.01)
    [shortBreakoutTarget, shortBreakoutTargetUncertain] = estimateBracketExit(-1, 100, 103, 95, 97, 98, 102, 96, false, false, false, 0.01)
    if breakoutTarget != OHLC_TARGET or shortBreakoutTarget != OHLC_TARGET or breakoutTargetUncertain or shortBreakoutTargetUncertain
        runtime.error('An adverse wick before the Breakout entry does not hit attached protection')
    [laterStop, laterStopUncertain] = estimateBracketExit(1, 100, 103, 96, 101, 102, 98, 104, false, false, false, 0.01)
    [closeStop, closeStopUncertain] = estimateBracketExit(1, 100, 103.5, 97.5, 97.8, 102, 98, 104, false, false, false, 0.01)
    if laterStop != OHLC_STOP or closeStop != OHLC_STOP or laterStopUncertain or closeStopUncertain
        runtime.error('Stops reached after a Breakout entry close the position on either later path segment')`);
});

it('prices gaps and queued time exits at the open and rejects out-of-risk opening fills', () => {
  checkExecution('single-target-ohlc-open-gaps', `if barstate.isfirst
    [gapStop, stopUncertain] = estimateBracketExit(1, 97.4, 103, 97, 100, 100, 98, 102, true, false, true, 0.01)
    [gapTarget, targetUncertain] = estimateBracketExit(-1, 96, 103, 95, 100, 100, 102, 98, true, false, true, 0.01)
    [timed, timeUncertain] = estimateBracketExit(1, 100, 104, 97, 99, 100, 98, 102, true, false, true, 0.01)
    if gapStop != OHLC_STOP or gapTarget != OHLC_TARGET or timed != OHLC_TIME_EXIT or stopUncertain or targetUncertain or timeUncertain
        runtime.error('Opening bracket gap comes first; a queued time exit precedes later touches')
    if math.abs(estimateBracketPrice(1, gapStop, 97.4, 98, 102, true, 0.01, 2) - 97.38) > 0.000001
        runtime.error('Gapped stop uses adverse slippage on the opening price')
    if estimateBracketPrice(-1, gapTarget, 96, 102, 98, true, 0.01, 2) != 96
        runtime.error('Gapped target uses the favorable opening price')
    if math.abs(estimateBracketPrice(1, timed, 100, 98, 102, true, 0.01, 2) - 99.98) > 0.000001
        runtime.error('A timed market exit also uses adverse opening slippage')
    int start = 1794824100000
    if estimateTimeDue(start, start + 899999, 15) or not estimateTimeDue(start, start + 900000, 15)
        runtime.error('Time exit queues at the exact confirmed deadline')
    if singleTargetFillBlock(1, estimateMarketFill(1, 97.4, 2, 0.01), 98, 115, 5, 3, 0.01, 2, 0.01, 0) == ''
        runtime.error('An opening gap through the stop must not create an accepted estimated fill')
    if singleTargetFillBlock(-1, estimateMarketFill(-1, 97, 2, 0.01), 101, 90, 5, 3, 0.01, 2, 0.01, 0) == ''
        runtime.error('An opening price can leave insufficient net reward before the target')`);
});

it('preserves planning rules and emits bounded execution observations in the isolated Indicator', () => {
  const candidate = experiment('indicator_single_target_forexcom_ohlc_review.pine');
  const prior = experiment('indicator_single_target_forexcom_execution_panel.pine');
  const qualification = (source) => source.slice(source.indexOf('    // Safety is applied per candidate'), source.indexOf('        if conflict'));
  expect(qualification(candidate)).toBe(qualification(prior));
  expect(candidate).toContain("const string SCRIPT_VERSION = '0.9.0-forexcom-ohlc.1'");
  expect(candidate).toContain('singleSetupMode := best.id == candD.id ? best.mode');
  expect(candidate).toContain('"setupMode"');
  expect(candidate).toContain("log.info('SINGLE_TARGET_EXECUTION ' + observation)");
  expect(candidate).toContain("logExecutionObservation('FILL_RISK')");
  expect(candidate).toContain("logExecutionObservation('AMBIGUOUS_PATH')");
  expect(candidate).toContain("singlePlanRow(row, 'Estimated exit'");
  expect(candidate).not.toMatch(/strategy\.(?:entry|exit|close|cancel)\(/);
});
