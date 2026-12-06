import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { canTranspilePineScript } from '@opus-aether-ai/pine-transpiler';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';

function readExperiment(filename) {
  return readFileSync(new URL(`../pine/experiments/${filename}`, import.meta.url), 'utf8');
}

function checkPineRules(name, checks) {
  const rules = readExperiment('single_target_rules.pine.inc');
  const source = `//@version=6
indicator('Single-target rule fixture')
${rules}
${checks}
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: name, source, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
}

it('chooses the nearest confirmed level in either direction, even when farther levels offer more room', () => {
  checkPineRules('single-target-nearest-level', `if barstate.isfirst
    array<float> levels = array.from(104.0, 98.0, 100.01, float(na), 96.0, 100.0, 99.99, 101.0)
    float buy = nearestOpposingLevel(levels, 1, 100.0, 0.01)
    float sell = nearestOpposingLevel(levels, -1, 100.0, 0.01)
    if na(buy) or math.abs(buy - 100.01) > 0.000001 or na(sell) or math.abs(sell - 99.99) > 0.000001
        runtime.error('A nearby barrier must take priority over farther levels')
    if singleTargetFillBlock(1, 100.0, 99.0, buy, 2.0, 1.0, 0.01, 0, 0, 0) == '' or singleTargetFillBlock(-1, 100.0, 101.0, sell, 2.0, 1.0, 0.01, 0, 0, 0) == ''
        runtime.error('Do not substitute a farther level for a real nearby obstruction')
    if not na(nearestOpposingLevel(array.from(99.0, 100.0, float(na)), 1, 100.0, 0.01)) or not na(nearestOpposingLevel(array.from(101.0, 100.0, float(na)), -1, 100.0, 0.01))
        runtime.error('No level qualifies when all known levels are at or behind the entry')
    if not na(nearestOpposingLevel(array.new<float>(), 1, 100.0, 0.01))
        runtime.error('No confirmed levels means no structural target')`);
});

it('charges commission, extra spread and adverse stop slippage against reward to risk', () => {
  checkPineRules('single-target-costs', `if barstate.isfirst
    float grossBuy = netTargetRewardRisk(1, 100.0, 98.0, 104.0, 0.01, 0, 0, 0)
    float grossSell = netTargetRewardRisk(-1, 100.0, 102.0, 96.0, 0.01, 0, 0, 0)
    if na(grossBuy) or math.abs(grossBuy - 2.0) > 0.000001 or na(grossSell) or math.abs(grossSell - 2.0) > 0.000001
        runtime.error('The zero-cost ratio must equal the directional gross ratio')
    float buyFees = netTargetRewardRisk(1, 100.0, 98.0, 104.0, 0.01, 0, 0.1, 0)
    float buySpread = netTargetRewardRisk(1, 100.0, 98.0, 104.0, 0.01, 0, 0, 5)
    float buyStopSlip = netTargetRewardRisk(1, 100.0, 98.0, 104.0, 0.01, 2, 0, 0)
    if not (buyFees > 0 and buyFees < grossBuy and buySpread > 0 and buySpread < grossBuy and buyStopSlip > 0 and buyStopSlip < grossBuy)
        runtime.error('Each modeled cost must lower the ratio')
    float expectedFees = (4.0 - 0.204) / (2.0 + 0.198)
    if math.abs(buyFees - expectedFees) > 0.000001
        runtime.error('Charge commission once on each modeled fill')
    if math.abs(buyStopSlip - 4.0 / 2.02) > 0.000001
        runtime.error('Stop slippage affects the losing leg')
    float netSell = netTargetRewardRisk(-1, 100.0, 102.0, 96.0, 0.01, 2, 0.1, 5)
    if not (netSell > 0 and netSell < grossSell)
        runtime.error('Costs must also lower the sell ratio')
    if singleTargetFillBlock(1, 100.0, 98.0, 104.0, 3.0, 2.0, 0.01, 0, 0, 0) != '' or singleTargetFillBlock(1, 100.0, 98.0, 104.0, 3.0, 2.0, 0.01, 2, 0.1, 5) == ''
        runtime.error('The fill gate must use net reward and accept the exact zero-cost boundary')
    if singleTargetFillBlock(1, 100.0, 99.0, 100.10, 2.0, 0.05, 0.01, 0, 0, 15) == ''
        runtime.error('Reject a gross profit fully consumed by execution costs')`);
});

it('rechecks stop distance and the frozen target after an adverse gap or a favorable fill', () => {
  checkPineRules('single-target-fill-risk', `if barstate.isfirst
    if singleTargetFillBlock(1, 100.0, 99.0, 102.0, 1.0, 2.0, 0.01, 0, 0, 0) != '' or singleTargetFillBlock(-1, 100.0, 101.0, 98.0, 1.0, 2.0, 0.01, 0, 0, 0) != ''
        runtime.error('Valid fills at the exact stop and reward limits must qualify')
    if singleTargetFillBlock(1, 102.0, 99.0, 102.0, 4.0, 1.0, 0.01, 0, 0, 0) == '' or singleTargetFillBlock(-1, 97.99, 101.0, 98.0, 4.0, 1.0, 0.01, 0, 0, 0) == ''
        runtime.error('Reject a gap at or through the original target')
    if singleTargetFillBlock(1, 99.0, 99.0, 102.0, 4.0, 1.0, 0.01, 0, 0, 0) == '' or singleTargetFillBlock(-1, 101.01, 101.0, 98.0, 4.0, 1.0, 0.01, 0, 0, 0) == ''
        runtime.error('Reject a gap at or through the original stop')
    if singleTargetFillBlock(1, 99.01, 99.0, 102.0, 4.0, 1.0, 0.01, 0, 0, 0) == '' or singleTargetFillBlock(-1, 100.99, 101.0, 98.0, 4.0, 1.0, 0.01, 0, 0, 0) == ''
        runtime.error('Reject a stop only one tick from the fill')
    if singleTargetFillBlock(1, 100.01, 99.0, 102.0, 1.0, 1.0, 0.01, 0, 0, 0) == '' or singleTargetFillBlock(-1, 99.99, 101.0, 98.0, 2.0, 2.0, 0.01, 0, 0, 0) == ''
        runtime.error('A modest gap may fail the stop cap or consume too much reward')
    if singleTargetFillBlock(1, 99.95, 99.0, 102.0, 1.0, 2.0, 0.01, 0, 0, 0) != '' or singleTargetFillBlock(-1, 100.05, 101.0, 98.0, 1.0, 2.0, 0.01, 0, 0, 0) != ''
        runtime.error('Preserve a favorable fill that retains sufficient stop distance')
    if singleTargetFillBlock(1, 100.0, 99.0, na, 2.0, 1.0, 0.01, 0, 0, 0) == ''
        runtime.error('A missing target never qualifies')`);
});

it('keeps a known opening fill when the same candle later touches its stop', () => {
  const execution = readExperiment('single_target_execution.pine.inc');
  const openFillChecks = execution.match(/^\s+bool marketOrder = .*\n +bool fillAtOpen = .*\n +bool invalid = .*/m)?.[0];
  expect(openFillChecks).toBeDefined();
  expect(execution).toContain('fillTime := fillAtOpen ? time : time_close');
  expect(execution).toContain('not useBroker and entryTriggered and fillTime == time');
  const checks = openFillChecks.trim().replace(/\b(open|high|low)\b/g, '$1Price').split('\n').map(line => `    ${line.trim()}`).join('\n');
  checkPineRules('single-target-known-open', `checkOpeningFill(string entryMode, int dir, float openPrice, float highPrice, float lowPrice, bool expectedFillAtOpen, bool expectedCancellation) =>
    float entry = 100.0
    float stop = entry - dir * 2.0
    bool useBroker = false
${checks}
    if fillAtOpen != expectedFillAtOpen or invalid != expectedCancellation
        runtime.error(entryMode + ' open at ' + str.tostring(openPrice))
if barstate.isfirst
    checkOpeningFill('Limit', 1, 99.0, 103.0, 97.0, true, false)
    checkOpeningFill('Limit', -1, 101.0, 103.0, 97.0, true, false)
    checkOpeningFill('Breakout', 1, 101.0, 103.0, 97.0, true, false)
    checkOpeningFill('Breakout', -1, 99.0, 103.0, 97.0, true, false)
    checkOpeningFill('Limit', 1, 101.0, 103.0, 97.0, false, true)
    checkOpeningFill('Breakout', -1, 101.0, 103.0, 97.0, false, true)
    checkOpeningFill('Close', 1, 101.0, 103.0, 97.0, true, false)`);
});

it('generates a shared single-target plan and a full-position broker exit without legacy partials', () => {
  const rules = readExperiment('single_target_rules.pine.inc').trim();
  const indicator = readExperiment('indicator_single_target.pine');
  const strategy = readExperiment('strategy_single_target.pine');
  for (const source of [indicator, strategy]) {
    expect(source).toContain(rules);
    expect(source).toContain("log.info('SINGLE_TARGET_PLAN '");
    expect(source.match(/\bnearestOpposingLevel\(/g).length).toBeGreaterThan(1);
    expect(source).not.toMatch(/\btp[123]\b|\bTP[123]_HIT\b|\bexitQuantityUnits\(/i);
  }

  expect(indicator).not.toMatch(/strategy\.(?:entry|exit|close|cancel)\(/);
  const exits = strategy.match(/^\s*strategy\.exit\(.*$/gm);
  expect(exits).toHaveLength(1);
  expect(exits[0]).toMatch(/strategy\.exit\('FULL_EXIT',.*stop=managedStop,\s*limit=\w+,\s*qty=initialQty,\s*comment_profit='TARGET_HIT',\s*comment_loss='STOP_LOSS_HIT'/);
  expect(strategy).toContain("strategy.cancel('FULL_EXIT')");
  expect(strategy).toMatch(/strategy\.close\(.*comment='TIME_EXIT'/);
  expect(strategy).toContain("log.info('SINGLE_TARGET_POSITION '");
  expect(strategy).toContain("log.info('SINGLE_TARGET_SUMMARY '");

  const target = exits[0].match(/\blimit=(\w+)/)?.[1];
  for (const source of [indicator, strategy]) {
    expect(source.match(new RegExp(`^\\s*${target}\\s*:=`, 'gm'))).toHaveLength(1);
    expect(source).toMatch(new RegExp(`singleTargetFillBlock\\(dir,\\s*\\w+,\\s*stop,\\s*${target},`));
  }
});

it('generates a target reach probe that adds only read-only position audit fields', () => {
  const generator = fileURLToPath(new URL('../scripts/generate_single_target.py', import.meta.url));
  const audit = execFileSync('python3', [generator, '--audit-target-reach'], { encoding: 'utf8' });
  expect(audit).toContain('strategy.closedtrades.max_runup(trade)');
  expect(audit.replace(/^ +\/\/ TARGET_REACH_AUDIT_BEGIN\n[\s\S]*?^ +\/\/ TARGET_REACH_AUDIT_END\n/m, ''))
    .toBe(readExperiment('strategy_single_target.pine'));
});

it('generates a CRT pair capture without changing the Indicator signals', () => {
  const generator = fileURLToPath(new URL('../scripts/generate_single_target.py', import.meta.url));
  const audit = execFileSync('python3', [generator, '--audit-crt-indicator'], { encoding: 'utf8' });
  const baseline = readExperiment('indicator_single_target_crt_displacement.pine');
  expect(audit.slice(0, baseline.length)).toBe(baseline);
  const report = audit.slice(baseline.length);
  expect(report).toContain("',\"crtDisplacement\":' + (requireCrtDisplacement ? 'true' : 'false')");
  expect(report).toContain("log.info('SINGLE_TARGET_SUMMARY ' + event)");
  expect(report).not.toContain('strategy.');
  expect(canTranspilePineScript(audit)).toMatchObject({ valid: true });
});
