import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePlanAudit, comparePlanAudits } from './compare-plan-audit.mjs';
import { analyzePlanOutcomes } from './analyze-plan-outcomes.mjs';
import { parseStrategyExitLogs } from './analyze-strategy-exits.mjs';
import { decodePineCapture, readDiagnosticInput } from './analyze-signal-diagnostics.mjs';

const m5 = 5 * 60_000;
const auditMarkers = /^(PLAN_AUDIT|TRADE_EXIT_AUDIT|TRADE_GROUP_AUDIT) /;
const datedLine = /^\[([^\]]+)\]: (.*)$/;
const sourceIdentity = (p) => `${p.timestamp}:${p.strategy}`;
const sum = (values) => values.reduce((total, number) => total + number, 0);

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function readAuditThrough(text, through, name) {
  const records = [];
  let laterAuditRecords = 0;
  for (const line of decodePineCapture(text, { includeTimestamps: true }).split(/\r?\n/)) {
    const match = datedLine.exec(line);
    const record = match?.[2] ?? line;
    if (!auditMarkers.test(record)) continue;
    const barOpen = Date.parse(match?.[1]);
    check(Number.isFinite(barOpen) && barOpen % m5 === 0,
      `${name}: expected historical five-minute Pine Logs audit timestamps`);
    if (barOpen + m5 > through) laterAuditRecords += 1;
    else records.push(record);
  }
  return { text: records.join('\n'), laterAuditRecords };
}

function counted(positions, plans) {
  const winCount = positions.filter((position) => position.net > 0).length;
  const lossCount = positions.filter((position) => position.net < 0).length;
  const net = sum(positions.map((position) => position.net));
  const completed = new Set(positions.map((position) => position.identity));
  return {
    plans: plans.length,
    accepted: plans.filter((plan) => plan.executionAccepted).length,
    completed: positions.length,
    wins: winCount,
    losses: lossCount,
    breakevens: positions.length - winCount - lossCount,
    winRate: positions.length ? winCount / positions.length : null,
    exitRows: sum(positions.map((position) => position.actualExitRows)),
    grossBeforeCommission: sum(positions.map((position) => position.grossBeforeCommission)),
    commission: sum(positions.map((position) => position.commission)),
    net,
    netPerPosition: positions.length ? net / positions.length : null,
    averageNetR: positions.length ? sum(positions.map((position) => position.netRToPlannedInitialCashRisk)) / positions.length : null,
    finalExits: {
      stop: positions.filter((position) => position.finalExit === 'STOP_LOSS_HIT').length,
      target: positions.filter((position) => /^TP[123]_HIT$/.test(position.finalExit)).length,
      timeClose: positions.filter((position) => position.finalExit === 'TIME_EXIT').length,
      unclassified: positions.filter((position) => position.finalExit === 'UNCLASSIFIED').length,
    },
    acceptedWithoutCompletePosition: plans.filter((plan) => plan.executionAccepted && !completed.has(sourceIdentity(plan)))
      .map((plan) => ({ timestamp: plan.timestamp, module: plan.strategy })),
  };
}

export function analyzeAHForwardRun(text, { start, split, end, through, holdMinutes, name = 'Pine Logs' }) {
  check([start, split, end, through].every((time) => Number.isSafeInteger(time) && time > 0 && time % m5 === 0) &&
    start < split && split < end && through > start && [15, 30, 45].includes(holdMinutes),
  'Invalid admission window, weekly split, cutoff or holding time');
  const cutoff = readAuditThrough(text, through, name);
  const plans = parsePlanAudit(cutoff.text.split('\n').filter((line) => line.startsWith('PLAN_AUDIT ')).join('\n'), name);
  const planned = new Map();
  for (const plan of plans) {
    const id = sourceIdentity(plan);
    check(!planned.has(id), `${name}: duplicate plan ${id}`);
    check(plan.timestamp > start && plan.timestamp < end && plan.timestamp <= through &&
      plan.symbol === 'FOREXCOM:XAUUSD' && plan.timeframe === '5' && plan.entryMode === 'Close' &&
      plan.executionModel === 'STRATEGY_EMULATOR' && typeof plan.executionAccepted === 'boolean',
    `${name}: plan does not match the frozen chart, dates, or execution model (${id})`);
    planned.set(id, plan);
  }
  check(new Set(plans.map((plan) => plan.scriptVersion)).size <= 1, `${name}: mixed Pine versions`);

  const hasExitAudit = /^(TRADE_EXIT_AUDIT|TRADE_GROUP_AUDIT) /m.test(cutoff.text);
  const { rows, groups } = hasExitAudit ? parseStrategyExitLogs(cutoff.text, name) : { rows: [], groups: [] };
  const datedRows = new Map();
  for (const row of rows) {
    const id = `${row.planTimestamp}:${row.module}`;
    const plan = planned.get(id);
    check(row.symbol === 'FOREXCOM:XAUUSD' && row.timeframe === '5' && row.accountCurrency === 'USD' &&
      row.exitTime <= through && plan?.executionAccepted && row.scriptVersion === plan.scriptVersion &&
      row.direction === plan.direction && row.setupTimestamp === plan.setupTimestamp,
    `${name}: exit row does not match an accepted plan at the cutoff (${id})`);
    const prior = datedRows.get(id);
    if (!prior || prior.exitTime < row.exitTime ||
      (prior.exitTime === row.exitTime && (prior.closedTradeIndex ?? -1) < (row.closedTradeIndex ?? -1))) {
      datedRows.set(id, row);
    }
  }
  const outcomes = groups.length ? analyzePlanOutcomes(cutoff.text, name) : null;
  check(!outcomes || outcomes.context.accountCurrency === 'USD', `${name}: expected USD account P&L`);
  const positions = (outcomes?.positions ?? []).map((position) => {
    const identity = `${position.planTimestamp}:${position.module}`;
    const last = datedRows.get(identity);
    check(last, `${name}: missing final exit details (${identity})`);
    let finalExit = 'UNCLASSIFIED';
    if (last.exitComment === 'STOP_LOSS_HIT' || /^TP[123]_HIT$/.test(last.exitComment)) finalExit = last.exitComment;
    if (last.exitComment === 'TRADE_CLOSED' && last.exitId.startsWith('Close entry(s) order') &&
        last.exitTime - last.entryTime >= holdMinutes * 60_000) finalExit = 'TIME_EXIT';
    return { ...position, identity, finalExit };
  });

  const splitWeek = (timestamp) => timestamp < split ? 'week1' : 'week2';
  const overall = counted(positions, plans);
  const incomplete = overall.acceptedWithoutCompletePosition.length;
  return {
    name, status: !plans.length ? 'NO_PLAN_EVIDENCE' : incomplete ? 'UNSETTLED_OR_INCOMPLETE_AUDIT' : 'OBSERVED_POSITIONS_RECONCILED',
    through: new Date(through).toISOString(),
    laterAuditRecords: cutoff.laterAuditRecords,
    observedPartialPositionCount: [...datedRows.keys()].filter((id) => overall.acceptedWithoutCompletePosition.some(
      (plan) => `${plan.timestamp}:${plan.module}` === id)).length,
    overall,
    weeks: Object.fromEntries(['week1', 'week2'].map((week) => [week, counted(
      positions.filter((position) => splitWeek(position.planTimestamp) === week),
      plans.filter((plan) => splitWeek(plan.timestamp) === week))])),
    moduleD: counted(positions.filter((position) => position.module.startsWith('D_')), plans.filter((plan) => plan.strategy.startsWith('D_'))),
    plans,
  };
}

const root = new URL('../', import.meta.url);
const readManifest = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const holdingManifest = 'reports/native-v090/ah-holding-comparison-2026-11-21/forward-validation.json';
const m15Manifest = 'reports/native-v090/m15-validation-2026-11-22/validation-settings.json';

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const [group, ...args] = process.argv.slice(2);
    const hold = group === '--holding';
    const labels = hold ? ['K-SNR 15m', 'K-SNR 30m', 'K-SNR 45m', 'MSNR 15m'] : ['M15 off', 'M15 on'];
    check((hold || group === '--m15') && args.length === labels.length + 2 && args.at(-2) === '--through',
      'Usage: node scripts/compare-ah-forward.mjs (--holding <ksnr15> <ksnr30> <ksnr45> <msnr15> | --m15 <off> <on>) --through <ISO candle close>');
    const manifest = readManifest(hold ? holdingManifest : m15Manifest);
    const admission = hold ? manifest.commonSettings.admissionUtc : manifest.forward.admissionUtc;
    const [start, end] = admission.map(Date.parse);
    const split = Date.parse(hold ? manifest.weeklyBoundaryUtc : manifest.forward.splitUtc);
    const through = Date.parse(args.at(-1));
    const source = hold ? manifest.experimentSource : manifest.earlierWeek.cases['strategy-off'].source;
    const expected = hold ? manifest.sourceSha256 : manifest.earlierWeek.cases['strategy-off'].sourceSha256;
    const localSourceHash = createHash('sha256').update(readFileSync(new URL(source, root))).digest('hex');
    check(localSourceHash === expected, 'Local frozen Pine source hash differs from the manifest');
    const runs = labels.map((label, i) => ({
      label,
      ...analyzeAHForwardRun(readDiagnosticInput(args[i]), {
        start, split, end, through, holdMinutes: hold ? manifest.fixedVariants[i].maximumHoldingMinutes : manifest.sharedSettings.maximumHoldingMinutes,
        name: args[i],
      }),
    }));
    const { plans: control } = runs[0];
    const result = {
      status: through < end ? 'IN_PROGRESS' : 'AFTER_ADMISSION_WINDOW',
      window: { start: admission[0], split: new Date(split).toISOString(), endExclusive: admission[1], through: new Date(through).toISOString() },
      localFrozenSource: { source, sha256: localSourceHash },
      runs: runs.map(({ plans, ...run }, index) => {
        if (index === 0 || run.status === 'NO_PLAN_EVIDENCE' || runs[0].status === 'NO_PLAN_EVIDENCE') return run;
        const comparison = comparePlanAudits(control, plans, 0);
        return { ...run, sharedExactPlans: control.length - new Set([...comparison.mismatches, ...comparison.executionDifferences]
          .filter((mismatch) => mismatch.missingFrom !== 'indicator').map((mismatch) => mismatch.key)).size };
      }),
      limits: [
        'Use identical first loaded history and independent TradingView candle coverage through the cutoff.',
        'Local source hash does not authenticate the native Pine Editor, Inputs, Properties or reported drawdown.',
        'Net P&L includes commission. Unsettled or missing positions are excluded from win rate and net P&L.',
      ],
    };
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
