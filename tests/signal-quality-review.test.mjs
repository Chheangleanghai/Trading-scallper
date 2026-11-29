import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';

const source = readFileSync('pine/experiments/indicator_signal_quality_review.pine', 'utf8');
const companion = readFileSync('pine/experiments/strategy_signal_quality_review.pine', 'utf8');

it('backs the review with identical plan rules and audits fills before selecting another plan', () => {
  const start = '    updateCandidates()\n';
  const end = '    if enableA and stage == 1 and bar_index > setupBar\n';
  const planRules = code => code.slice(code.indexOf(start), code.indexOf(end));
  expect(planRules(source)).toContain('outsideStructureStop(direction, baseStop, proposedStop');
  expect(planRules(companion)).toBe(planRules(source));
  expect(companion).toContain(createHash('sha256').update(source).digest('hex'));
  expect(companion).toContain('commission_value=0.01, slippage=2, margin_long=100, margin_short=100');
  expect(companion).toContain('process_orders_on_close=false, calc_on_every_tick=false, calc_on_order_fills=false');
  const sync = companion.slice(companion.indexOf('    int newlyClosed = '), companion.indexOf('    if newSession\n        sessionTrades := 0'));
  expect(sync).toContain("entryMode == 'Close' ? '' : pendingFillBlock(dir, filledEntry");
  expect(sync).toContain("log.info('REVIEW_FILL_RISK '");
  expect(sync).toContain('reviewPositionFees += strategy.closedtrades.commission(trade)');
  expect(sync).toContain('float positionNet = strategy.netprofit - reviewClosedNet');
  expect(sync).toContain("log.info('REVIEW_POSITION '");
  expect(sync).not.toMatch(/strategy\.(?:entry|exit|close|cancel)\(/);
  expect(companion).toContain('[q1, q2, q3] = exitQuantityUnits(initialQty, syminfo.mincontract, partial)');
});

it('cancels an unfilled price order at the end of its last eligible bar', () => {
  const guard = companion.match(/^bool pendingWindowEnds = (.+)$/m)?.[1];
  expect(guard).toBeDefined();
  expect(companion).toMatch(/^if cancelOrder or pendingWindowEnds\n    strategy\.cancel\(selectedStrategy\)\n    strategy\.cancel\('TP1'\)\n    strategy\.cancel\('TP2'\)\n    strategy\.cancel\('TP3'\)$/m);
  expect(source).toContain('bool expired = bar_index - signalBar > pendingBars');

  const fixture = `//@version=6
indicator('Review pending expiry fixture')
check(bool pending, string entryMode, int elapsed, int pendingBars, bool expected) =>
    int signalBar = bar_index - elapsed
    bool pendingWindowEnds = ${guard}
    if pendingWindowEnds != expected
        runtime.error(entryMode + ' age ' + str.tostring(elapsed))
if barstate.isfirst
    check(true, 'Breakout', 0, 3, false)
    check(true, 'Breakout', 2, 3, false)
    check(true, 'Breakout', 3, 3, true)
    check(true, 'Breakout', 4, 3, false)
    check(true, 'Limit', 2, 2, true)
    check(false, 'Breakout', 3, 3, false)
    check(true, 'Close', 3, 3, false)
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: 'review-pending-expiry', source: fixture, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
});

it('keeps the A-only baseline enabled by default and gates estimate alerts', () => {
  expect(source).toMatch(/enableA = input\.bool\(true,/);
  for (const module of 'BCDEFGH')
    expect(source).toMatch(new RegExp(`enable${module} = input\\.bool\\(false,`));
  expect(source).toMatch(/allowResearchAlerts = input\.bool\(false,/);
  expect(source.match(/if allowResearchAlerts\n\s+alert\(/g)).toHaveLength(2);
  expect(source).toContain("SCRIPT_VERSION = '0.9.0-research-review.3'");
  expect(source).toContain('Setup score · not win %');
});

it('limits entries to gold by default and makes candle markers optional', () => {
  expect(source).toMatch(/restrictToGold = input\.bool\(true,/);
  expect(source).toContain("syminfo.ticker == 'XAUUSD' or (syminfo.basecurrency == 'XAU' and syminfo.currency == 'USD')");
  expect(source).toMatch(/if barstate\.isconfirmed and marketAllowed\n\s+validationReason :=/);
  expect(source).toMatch(/showEntryMarkers = input\.bool\(false,/);
  expect(source.match(/^plotshape\(showTrade and showEntryMarkers and entryTriggered and dir == /gm)).toHaveLength(2);
});

it('rejects pending fills outside the original risk plan and keeps structural stops beyond their reference', () => {
  const helpers = ['orderedPrices', 'rrFeasible', 'adverseEntryPrice', 'outsideStructureStop', 'pendingFillBlock'].map(name => {
    const helper = source.match(new RegExp(`^${name}\\([^\\n]+\\n(?: +[^\\n]+\\n)+`, 'm'))?.[0];
    expect(helper).toBeDefined();
    return helper;
  });
  expect(source).toMatch(/else if fillBlock != ''\n\s+pending := false\n\s+cancelOrder := true\n\s+status := 'REJECTED: ' \+ fillBlock\n\s+notifyLifecycle\('SIGNAL_INVALIDATED'\)\n\s+else if touched/);
  expect(source).toContain("if stopMode != 'ATR'");
  expect(source).toContain('signalStopCap := atr * maxStop');
  expect(source).toContain("int entrySlippageTicks = entryMode == 'Breakout' ? breakoutSlippageTicks : 0");
  expect(source).toContain('getTargets(direction, planned, riskEntry, risk)');
  expect(source).toContain('rrFeasible(direction, riskEntry, proposedStop, t2, minRR, syminfo.mintick)');
  expect(companion).toContain('strategy.convert_to_account(math.abs(signalRiskEntry - stop) * syminfo.pointvalue)');
  const fixture = `//@version=6
indicator('Review fill and stop fixture')
${helpers.join('\n')}
if barstate.isfirst
    if math.abs(outsideStructureStop(1, 100.00, 100.00, 0.01) - 99.99) > 0.000001 or math.abs(outsideStructureStop(-1, 100.00, 100.00, 0.01) - 100.01) > 0.000001
        runtime.error('Protect both sides at an exact tick boundary')
    if outsideStructureStop(1, 100.004, 100, 0.01) != 100 or outsideStructureStop(-1, 99.996, 100, 0.01) != 100
        runtime.error('Keep an already outward rounded stop')
    if math.abs(outsideStructureStop(1, 99.996, 100, 0.01) - 99.99) > 0.000001 or math.abs(outsideStructureStop(-1, 100.004, 100, 0.01) - 100.01) > 0.000001
        runtime.error('Correct rounding that moved inside the boundary')
    if pendingFillBlock(1, 100, 99, 101, 102, 103, 1, 2, 0.01) != '' or pendingFillBlock(-1, 100, 101, 99, 98, 97, 1, 2, 0.01) != ''
        runtime.error('Accept valid fills at the exact risk and reward limits')
    if pendingFillBlock(1, 101, 99, 101, 102, 103, 3, 2, 0.01) != 'Fill reached or passed SL or TP1' or pendingFillBlock(-1, 98.99, 101, 99, 98, 97, 3, 2, 0.01) != 'Fill reached or passed SL or TP1'
        runtime.error('Reject breakout opens at and beyond TP1')
    if pendingFillBlock(1, 99, 99, 101, 102, 103, 3, 2, 0.01) != 'Fill reached or passed SL or TP1' or pendingFillBlock(-1, 100.99, 101, 99, 98, 97, 3, 2, 0.01) != 'Fill outside stop distance limits'
        runtime.error('Reject entries at the stop or just one tick away')
    if pendingFillBlock(1, 100.01, 99, 101, 102, 103, 1, 2, 0.01) != 'Fill outside stop distance limits' or pendingFillBlock(-1, 99.99, 101, 99, 98, 97, 3, 2, 0.01) != 'Fill leaves too little reward to TP2'
        runtime.error('Recheck risk cap and minimum reward after the open moves')
    if pendingFillBlock(1, 99.95, 99, 101, 102, 103, 1, 2, 0.01) != ''
        runtime.error('Keep a favorable limit fill that passes all checks')
    float longFill = adverseEntryPrice(1, 4193.19, 2, 0.01)
    float shortFill = adverseEntryPrice(-1, 4359.30, 2, 0.01)
    if math.abs(longFill - 4193.21) > 0.000001 or math.abs(shortFill - 4359.28) > 0.000001
        runtime.error('Reserve adverse ticks in the correct direction')
    if rrFeasible(1, longFill, 4171.60, 4236.37, 2, 0.01) or rrFeasible(-1, shortFill, 4378.02, 4321.86, 2, 0.01)
        runtime.error('The original 2R targets fall below 2R after slippage')
    if pendingFillBlock(1, longFill, 4171.60, 4214.82, 4236.43, 4258.04, 22, 2, 0.01) != '' or pendingFillBlock(-1, shortFill, 4378.02, 4340.54, 4321.80, 4303.06, 19, 2, 0.01) != ''
        runtime.error('Risk-adjusted fixed targets preserve 2R at the budgeted fill')
    if pendingFillBlock(1, longFill + 0.01, 4171.60, 4214.82, 4236.43, 4258.04, 22, 2, 0.01) != 'Fill leaves too little reward to TP2'
        runtime.error('Keep reporting fills beyond the budget')
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: 'review-fill-and-stop', source: fixture, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
});

it('defaults to Strategy-aligned next-open time exits and honors stop/TP3 priority', () => {
  expect(source).toMatch(/estimateTimeExitNextOpen = input\.bool\(true,/);
  expect(source).toContain("bool timeExitAtNextOpen = estimateTimeExitNextOpen and entryMode == 'Close'");
  expect(source).toContain('var bool timeExitQueued = false');
  expect(source).toMatch(/else if not timeExitQueued\n\s+if not hit1[\s\S]*?notifyLifecycle\('TP1_HIT'\)[\s\S]*?notifyLifecycle\('TP2_HIT'\)/);
  expect(source).toMatch(/active := false\n\s+timeExitQueued := false\n\s+notifyLifecycle\('TRADE_CLOSED'\)\n\s+else if queueExit\n\s+timeExitQueued := true/);
  expect(source).toMatch(/hit2 := false\n\s+timeExitQueued := false\n\s+pending :=/);
  expect(source).toContain('if active and not timeExitQueued');

  const predicate = source.match(/^estimateExit\([^\n]+\n(?: +[^\n]+\n)+/m)?.[0];
  expect(predicate).toBeDefined();
  const fixture = `//@version=6
indicator('Review time-exit fixture')
${predicate}
checkExit(bool nextOpen, bool queued, bool due, bool stopTouched, bool finalTouched, bool expectedStop, bool expectedTarget, bool expectedTime, bool expectedQueue, string reason) =>
    [stopHit, targetHit, timed, queueExit] = estimateExit(nextOpen, queued, due, stopTouched, finalTouched)
    if stopHit != expectedStop or targetHit != expectedTarget or timed != expectedTime or queueExit != expectedQueue
        runtime.error(reason)
if barstate.isfirst
    checkExit(false, false, true, false, false, false, false, true, false, 'Legacy close timing remains available')
    checkExit(true, false, false, false, false, false, false, false, false, 'No exit before deadline')
    checkExit(true, false, true, false, false, false, false, false, true, 'Queue a time-only exit')
    checkExit(true, false, true, true, false, true, false, false, false, 'Stop takes priority on deadline bar')
    checkExit(true, false, true, false, true, false, true, false, false, 'TP3 takes priority on deadline bar')
    checkExit(true, true, true, true, true, false, false, true, false, 'Queued market exit precedes next-bar touches')
plot(close)`;
  const report = runChartRuntimeHarness({ fixtureName: 'signal-review-time-exit', source: fixture, bars: 1, barIndexStart: 0 });
  expect(report.runtimeErrors).toEqual([]);
  expect(report.unimplementedStdCalls).toEqual([]);
  expect(report.pass).toBe(true);
});
