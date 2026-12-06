import { expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { readDiagnosticInput } from '../scripts/analyze-signal-diagnostics.mjs';
import { analyzeAHForwardRun } from '../scripts/compare-ah-forward.mjs';

const historicCapture = fileURLToPath(new URL(
  '../reports/native-v090/ah-holding-comparison-2026-11-21/ksnr-strategy-15-native.csv.gz', import.meta.url,
));
const options = {
  start: Date.parse('2026-11-06T00:00:00Z'),
  split: Date.parse('2026-11-13T00:00:00Z'),
  end: Date.parse('2026-11-20T00:00:00Z'),
  through: Date.parse('2026-11-20T01:00:00Z'),
  holdMinutes: 15,
};

it('reconciles native partial exits, commission and the plan-time weekly split', () => {
  const result = analyzeAHForwardRun(readDiagnosticInput(historicCapture), options);
  expect(result.status).toBe('OBSERVED_POSITIONS_RECONCILED');
  expect(result.overall).toMatchObject({
    completed: 36, wins: 18, losses: 18, winRate: 0.5, exitRows: 57,
    finalExits: { stop: 5, target: 1, timeClose: 30, unclassified: 0 },
    acceptedWithoutCompletePosition: [],
  });
  expect(result.overall.net).toBeCloseTo(-49.1296527, 8);
  expect(result.overall.commission).toBeCloseTo(63.6706527, 8);
  expect(result.overall.grossBeforeCommission - result.overall.commission).toBeCloseTo(result.overall.net, 8);
  expect(result.weeks.week1.completed).toBe(17);
  expect(result.weeks.week2.completed).toBe(19);
  expect(result.weeks.week1.net + result.weeks.week2.net).toBeCloseTo(result.overall.net, 8);
});

it('keeps the first accepted plan unsettled when its eventual closure follows the common cutoff', () => {
  const result = analyzeAHForwardRun(readDiagnosticInput(historicCapture),
    { ...options, through: Date.parse('2026-11-06T11:20:00Z') });
  expect(result.status).toBe('UNSETTLED_OR_INCOMPLETE_AUDIT');
  expect(result.laterAuditRecords).toBeGreaterThan(0);
  expect(result.overall).toMatchObject({
    completed: 0, winRate: null, accepted: 1,
    acceptedWithoutCompletePosition: [{ timestamp: 1793964000000, module: 'C_TURTLE_SOUP' }],
  });
});

it('reconciles the two native M15 checkpoint exports by completed position', () => {
  const directory = new URL('../reports/native-v090/ah-forward-2026-12-03/', import.meta.url);
  const checkpoint = {
    start: Date.parse('2026-11-23T00:00:00Z'),
    split: Date.parse('2026-11-30T00:00:00Z'),
    end: Date.parse('2026-12-07T00:00:00Z'),
    through: Date.parse('2026-12-03T14:00:00Z'),
    holdMinutes: 15,
  };
  const readRun = (variant) => analyzeAHForwardRun(
    readDiagnosticInput(fileURLToPath(new URL(`m15-${variant}-native.csv`, directory))), checkpoint,
  );
  const off = readRun('off');
  const on = readRun('on');
  expect(off.overall).toMatchObject({ completed: 40, wins: 15, exitRows: 51, acceptedWithoutCompletePosition: [] });
  expect(on.overall).toMatchObject({ completed: 28, wins: 11, exitRows: 34, acceptedWithoutCompletePosition: [] });
  expect(on.overall.net - off.overall.net).toBeCloseTo(108.3894967, 8);
  expect(on.weeks.week2.net).toBeCloseTo(-0.053532, 8);
});
