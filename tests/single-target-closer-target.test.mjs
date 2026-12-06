import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canTranspilePineScript } from '@opus-aether-ai/pine-transpiler';
import { runChartRuntimeHarness } from '@opus-aether-ai/pine-transpiler/test-harness';
import { expect, it } from 'vitest';
import { compareSingleTargetCloserTarget, compareSingleTargetCrtModule } from '../scripts/analyze-single-target-quality.mjs';
import { decodePineCapture } from '../scripts/analyze-signal-diagnostics.mjs';

const experiments = new URL('../pine/experiments/', import.meta.url);
const generatorPath = fileURLToPath(new URL('../scripts/generate_single_target.py', import.meta.url));
const read = (name) => readFileSync(new URL(name, experiments), 'utf8');
const source = read('strategy_single_target_closer_target.pine');
const generate = (...args) => execFileSync('python3', [generatorPath, ...args], { encoding: 'utf8' });
const hash = (text) => createHash('sha256').update(text).digest('hex');

it('adds an opt-in exit adjustment after structural qualification and records both prices', () => {
  expect(source).toContain("useCloserTarget = input.bool(false, 'Use closer TP at minimum modeled net R'");
  const originalRiskCheck = source.indexOf('singleTargetFillBlock(direction, riskEntry, proposedStop, takeProfit,');
  const selectBest = source.indexOf('else if not na(best)');
  const adjustedTarget = source.indexOf('target := useCloserTarget ? closestNetTarget(dir, bestRiskEntry, stop, bestTarget');
  expect(originalRiskCheck).toBeGreaterThan(-1);
  expect(selectBest).toBeGreaterThan(originalRiskCheck);
  expect(adjustedTarget).toBeGreaterThan(selectBest);
  expect(source).toContain('singleTargetFillBlock(dir, filledEntry, stop, target, signalStopCap, minRR');
  expect(source).toContain(`',"structuralTarget":' + str.tostring(signalStructuralTarget, format.mintick)`);
  expect(source).toContain(`',"structuralNetR":' + str.tostring(signalStructuralNetR)`);
  expect(source).toContain(`',"useCloserTarget":' + (useCloserTarget ? 'true' : 'false')`);
});

it('independently parses the experiment and binds its coverage while preserving earlier builds', () => {
  expect(canTranspilePineScript(source).valid).toBe(true);
  expect(generate('--audit-closer-target-runtime')).toBe(source);
  const parent = generate('--audit-closer-target-runtime', '--parent-only');
  expect(source.startsWith(parent)).toBe(true);
  expect(source).toContain(hash(parent));
  expect(hash(generate('--audit-crt-runtime'))).toBe('b6ec19102f32a2e26d1ac2edda502b267024157dc0d89e7e0e2e7f6db2615609');
  expect(hash(generate('--audit-m15-runtime'))).toBe('9c68ed61e9e8be92a6d340596b901df0536684597bb5da8ea575a787edb98b48');
});

it('shortens only settled post-window engine work and keeps the independent digest and summary', () => {
  const engine = 'bool studyEngineNeeded = not useResearchWindow or time < researchEnd or active or pending or brokerBusy or strategy.closedtrades > nz(strategy.closedtrades[1])';
  expect(source).toContain(`${engine}\nif barstate.isconfirmed and marketAllowed and studyEngineNeeded\n    validationReason :=`);
  expect(source).toContain('if auditLog and useResearchWindow and barstate.isconfirmed\n    forwardDigest :=');
  expect(source).toContain("if auditLog and barstate.islastconfirmedhistory\n    string event =");
});

it('chooses the first qualifying favorable tick on both sides after costs and respects the original boundary', () => {
  const source = `//@version=6
indicator('Optional nearer take profit')
${read('single_target_rules.pine.inc')}
${read('single_target_closer_target.pine.inc')}
if barstate.isfirst
    float buy = closestNetTarget(1, 100, 98, 110, 1.2, 0.01, 2, 0.1, 5)
    float sell = closestNetTarget(-1, 100, 102, 90, 1.2, 0.01, 2, 0.1, 5)
    if math.abs(buy - 102.98) > 0.000000001 or math.abs(sell - 97.02) > 0.000000001
        runtime.error('Target was rounded in the wrong direction or costs were omitted')
    if netTargetRewardRisk(1, 100, 98, buy, 0.01, 2, 0.1, 5) < 1.2 or netTargetRewardRisk(-1, 100, 102, sell, 0.01, 2, 0.1, 5) < 1.2
        runtime.error('Selected target fails the net reward floor')
    if netTargetRewardRisk(1, 100, 98, buy - 0.01, 0.01, 2, 0.1, 5) >= 1.2 or netTargetRewardRisk(-1, 100, 102, sell + 0.01, 0.01, 2, 0.1, 5) >= 1.2
        runtime.error('An earlier favorable tick still qualifies')
    float exactTick = closestNetTarget(1, 100, 98, 110, 1.2, 0.01, 0, 0, 0)
    if math.abs(exactTick - 102.40) > 0.000000001
        runtime.error('An exact tick should remain available')
    if closestNetTarget(1, 100, 98, 102.50, 1.2, 0.01, 2, 0.1, 5) != 102.50 or closestNetTarget(-1, 100, 102, 97.50, 1.2, 0.01, 2, 0.1, 5) != 97.50
        runtime.error('Optional target reached beyond the structural target')
plot(close)`;
  const result = runChartRuntimeHarness({ fixtureName: 'single-target-closer-target', source, bars: 1, barIndexStart: 0 });
  expect(result.runtimeErrors).toEqual([]);
  expect(result.unimplementedStdCalls).toEqual([]);
  expect(result.pass).toBe(true);
});

it('reconciles both matched native windows and rejects an altered net-R record', () => {
  const evidence = new URL('../reports/native-v090/', import.meta.url);
  const readLog = (path) => readFileSync(new URL(path, evidence), 'utf8');
  const comparison = {
    source: generate('--audit-closer-target-runtime', '--parent-only'),
    calibration: readLog('single-target-paired-2026-11-29/strategy-close-forexcom-3r-target-reach-native.csv'),
  };
  for (const [range, count, wins, targetExits, netDelta] of [
    ['nov16-23', 4, 2, 0, 0],
    ['nov23-30', 11, 6, 1, 9.29907],
  ]) {
    const prefix = `single-target-closer-target-2026-12-04/${range}`;
    const off = readLog(`${prefix}-off-native.csv`);
    const on = readLog(`${prefix}-on-native.csv`);
    const result = compareSingleTargetCloserTarget(off, on, comparison);
    expect(result.control.performance).toMatchObject({ wins, targetExits: 0 });
    expect(result.candidate.performance).toMatchObject({ wins, targetExits });
    expect(result.candidate.changedTargetPlans).toBe(count);
    expect(result.matchingPlans).toMatchObject({ exactStructuralPlans: count, completedInBoth: count, pairedNetPnlDelta: netDelta });
    expect(result.matchingPlans.outcomes.every((outcome) => outcome.sameEntry && outcome.sameSize)).toBe(true);
    const altered = decodePineCapture(on).replace(/"structuralNetR":\d+(?:\.\d+)?/, '"structuralNetR":9');
    expect(() => compareSingleTargetCloserTarget(off, altered, comparison)).toThrow(/structural target does not match/i);
  }
});

it('separates CRT disablement from stricter confirmation and verifies matched candle coverage', () => {
  const evidence = new URL('../reports/native-v090/single-target-crt-module-2026-12-04/', import.meta.url);
  const source = generate('--audit-closer-target-runtime', '--parent-only');
  const captures = (window) => ['on', 'off', 'filtered'].map((mode) =>
    readFileSync(new URL(`${window}-${mode}-native.csv`, evidence), 'utf8'));
  const [on, off, filtered] = captures('nov23-30');
  const result = compareSingleTargetCrtModule(on, off, filtered, { source });
  expect(result.control.performance).toMatchObject({ wins: 6, netPnl: -28.1658933 });
  expect(result.disabled.performance).toMatchObject({ wins: 2, netPnl: -12.4302157 });
  expect(result.disabled.byModuleAndSide.some((group) => group.module === 'B_CRT')).toBe(false);
  expect(result.filtered.performance).toMatchObject({ wins: 4, netPnl: 5.2762755 });
  expect(result.status).toBe('COMPLETED_WINDOW');
  const differentCandles = decodePineCapture(filtered).replace('"digest":1134343111', '"digest":1134343112');
  expect(() => compareSingleTargetCrtModule(on, off, differentCandles, { source })).toThrow(/candle coverage mismatch: digest/i);
  expect(() => compareSingleTargetCrtModule(on, on, filtered, { source })).toThrow(/unexpected enabledModules/);

  const december = captures('dec01-22-checkpoint');
  expect(() => compareSingleTargetCrtModule(...december, { source })).toThrow(/completed window/);
  const checkpoint = compareSingleTargetCrtModule(...december, { source, checkpoint: true });
  expect(checkpoint.status).toBe('CHECKPOINT');
  expect(checkpoint.filtered.counts).toMatchObject({ closedPositions: 2, openPositions: 0, pendingOrders: 0 });
  expect(checkpoint.filtered.performance).toMatchObject({ wins: 2, netPnl: 20.1016992 });
});
