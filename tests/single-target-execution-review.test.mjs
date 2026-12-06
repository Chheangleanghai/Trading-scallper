import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';

function readExperiment(name) {
  return readFileSync(new URL(`../pine/experiments/${name}`, import.meta.url), 'utf8');
}

function checkExecution(name, assertions) {
  const source = `//@version=6
indicator('Single-target execution review fixture')
${readExperiment('single_target_estimation.pine.inc')}
${assertions}
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: name, source, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
}

it('recognizes a Limit crossing to the protective stop in either direction', () => {
  checkExecution('single-target-execution-limit-crossing', `if barstate.isfirst
    if not limitCrossesStop(1, 101.0, 98.0, 102.0, 100.0, 98.0)
        runtime.error('A buy crossing reaches the limit before the stop')
    if not limitCrossesStop(-1, 99.0, 97.0, 102.0, 100.0, 102.0)
        runtime.error('A sell crossing reaches the limit before the stop')
    if limitCrossesStop(1, 97.0, 96.0, 103.0, 100.0, 98.0) or limitCrossesStop(-1, 103.0, 96.0, 104.0, 100.0, 102.0)
        runtime.error('An opening gap beyond protection does not prove an orderly crossing')
    if limitCrossesStop(1, 101.0, 98.01, 103.0, 100.0, 98.0) or limitCrossesStop(-1, 99.0, 97.0, 101.99, 100.0, 102.0)
        runtime.error('Touching the entry alone does not prove a stop')`);
});

it('starts the time-exit clock at the filling candle open and honors a disabled hold', () => {
  checkExecution('single-target-execution-hold-boundary', `if barstate.isfirst
    int fillBarOpen = 1794824100000
    int exactDeadline = fillBarOpen + 15 * 60000
    if estimateTimeDue(fillBarOpen, exactDeadline - 1, 15)
        runtime.error('A time exit cannot be queued before the deadline')
    if not estimateTimeDue(fillBarOpen, exactDeadline, 15) or not estimateTimeDue(fillBarOpen, exactDeadline + 300000, 15)
        runtime.error('The fill candle open must anchor the holding period')
    if estimateTimeDue(fillBarOpen, exactDeadline + 300000, 0)
        runtime.error('Zero disables the holding period')`);
});

it('credits a Limit target on the fill candle only when the modeled path reaches it after entry', () => {
  checkExecution('single-target-execution-limit-target-order', `if barstate.isfirst
    if not limitTargetAfterFill(1, 101.0, 105.0, 99.0, 100.0, 104.0, 0.01) or not limitTargetAfterFill(-1, 99.0, 101.0, 95.0, 100.0, 96.0, 0.01)
        runtime.error('The nearer entry wick puts the target wick after the fill')
    if limitTargetAfterFill(1, 102.0, 104.0, 99.0, 103.0, 104.0, 0.01) or limitTargetAfterFill(-1, 98.0, 101.0, 96.0, 97.0, 96.0, 0.01)
        runtime.error('A target wick before the fill cannot close the trade')
    if not limitTargetAfterFill(1, 102.0, 104.0, 99.0, 104.0, 104.0, 0.01) or not limitTargetAfterFill(-1, 98.0, 101.0, 96.0, 96.0, 96.0, 0.01)
        runtime.error('A close at the target reaches it after either wick order')
    if limitTargetAfterFill(1, 101.0, 103.0, 99.0, 101.0, 103.0, 0.01) or limitTargetAfterFill(-1, 99.0, 101.0, 97.0, 99.0, 97.0, 0.01)
        runtime.error('Equal distance alone does not establish wick order')
    if limitTargetAfterFill(1, 101.0, 103.99, 99.0, 101.0, 104.0, 0.01)
        runtime.error('The modeled path must reach the target price')`);
});

it('applies the estimator to execution while retaining the frozen planning rules', () => {
  const baseline = readExperiment('indicator_single_target.pine');
  const review = readExperiment('indicator_single_target_execution_review.pine');
  const pending = review.indexOf('    if pending and bar_index > signalBar');
  const planning = review.indexOf('    // Safety is applied per candidate');
  expect(pending).toBeGreaterThan(0);
  expect(planning).toBeGreaterThan(pending);
  const execution = review.slice(pending, planning);
  for (const name of ['limitCrossesStop', 'limitTargetAfterFill', 'estimateTimeDue']) {
    expect(execution).toContain(`${name}(`);
  }
  expect(execution.indexOf('else if estimatedLimitStop')).toBeLessThan(execution.indexOf('and limitTargetAfterFill('));
  const start = '    // Safety is applied per candidate';
  const end = '// Read-only explanation of the most recent confirmed-bar decision';
  const decision = (source) => source.slice(source.indexOf(start), source.indexOf(end));
  expect(decision(review)).toBe(decision(baseline));
  expect(review).not.toMatch(/strategy\.(?:entry|exit|close|cancel)\(/);
});

it('quantizes a market open before adding integer slippage ticks', () => {
  checkExecution('single-target-execution-market-fill-ticks', `if barstate.isfirst
    if math.abs(estimateMarketFill(1, 100.004, 2, 0.01) - 100.02) > 0.000001
        runtime.error('Long slippage adds to the nearest opening tick')
    if math.abs(estimateMarketFill(-1, 100.006, 2, 0.01) - 99.99) > 0.000001
        runtime.error('Short slippage subtracts from the nearest opening tick')
    if math.abs(estimateMarketFill(-1, 3937.615, 2, 0.01) - 3937.59) > 0.000001 or math.abs(estimateMarketFill(1, 3558.865, 2, 0.01) - 3558.88) > 0.000001
        runtime.error('Quantization preserves the observed opening tick boundary')`);
});

it('keeps conditional fills and frozen comparators on the baseline rounding path', () => {
  const fillEstimate = 'float estimate = roundPrice(adverseEntryPrice(dir, touchedPrice, entrySlippageTicks, syminfo.mintick))';
  expect(readExperiment('indicator_single_target.pine')).toContain(fillEstimate);
  expect(readExperiment('strategy_single_target.pine')).toContain(fillEstimate);
  expect(readExperiment('indicator_single_target_execution_review.pine')).toContain(
    "float estimate = marketOrder ? estimateMarketFill(dir, open, entrySlippageTicks, syminfo.mintick) : roundPrice(adverseEntryPrice(dir, touchedPrice, entrySlippageTicks, syminfo.mintick))",
  );
});

it('uses the verified execution logic in the separate FOREX.com alert panel', () => {
  const candidate = readExperiment('indicator_single_target_forexcom_execution_panel.pine');
  const reference = readExperiment('indicator_single_target_execution_review.pine');
  const panel = readExperiment('indicator_single_target_forexcom_panel.pine');
  const execution = (source) => source.slice(
    source.indexOf('    bool estimatedFillAtOpen = false'),
    source.indexOf('    if stage > 0 and'),
  );
  expect(execution(candidate)).not.toBe('');
  expect(execution(candidate)).toBe(execution(reference));

  const alertBlocks = /^([ ]*)\/\/ SINGLE_TARGET_ALERTS_BEGIN\n[\s\S]*?^\1\/\/ SINGLE_TARGET_ALERTS_END\n/gm;
  expect(candidate.match(alertBlocks)).toEqual(panel.match(alertBlocks));
  const panelStart = '// Display the current plan and the latest confirmed decision.';
  const table = (source) => source.slice(source.indexOf(panelStart), source.indexOf('if auditLog and newSignal'));
  expect(table(candidate)).toBe(table(panel));
  expect(candidate).toContain("const string SCRIPT_VERSION = '0.9.0-forexcom-alerts.2'");
  expect(candidate).toContain("ticker.standard(syminfo.tickerid) == 'FOREXCOM:XAUUSD'");
  expect(candidate).toContain(',"executionReview":3');
});
