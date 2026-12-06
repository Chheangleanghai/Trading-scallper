import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePineCapture, readDiagnosticInput } from "./analyze-signal-diagnostics.mjs";
import { wilson95 } from "./analyze-plan-outcomes.mjs";
import { indexSingleTargetCapture, readSingleTargetCandleCoverage } from "./compare-single-target.mjs";

const marker = /\bSINGLE_TARGET_(PLAN|POSITION|SUMMARY|EVENT) /;
const positionExitKinds = new Set(["TARGET_HIT", "STOP_LOSS_HIT", "TIME_EXIT"]);
const terminalEventKinds = new Set([...positionExitKinds, "TRADE_CLOSED", "ENTRY_CANCELLED"]);
const planContext = ["scriptVersion", "symbol", "timeframe", "entryMode"];
const settingFields = [
  ...planContext, "accountCurrency", "firstLoadedBar", "endObserved", "loadedBars",
  "enabledModules", "session", "sessionFilter", "stopMode", "minNetR",
  "modeledCommissionPct", "modeledSlippageTicks", "modeledSpreadTicks", "entryExpiryBars",
  "timeExitMinutes", "researchStart", "researchEnd",
];
const amountTolerance = 1e-6;
// Verified in the native FOREXCOM:XAUUSD target-reach audit (USD, point value 1).
const forexcomGoldTickSize = 0.01;
const decemberStartUtc = "2026-12-01T00:00:00.000Z";
const decemberContinuationStartUtc = "2026-12-07T00:00:00.000Z";
const decemberEndUtc = "2026-12-22T00:00:00.000Z";
const decemberStart = Date.parse(decemberStartUtc);
const decemberContinuationStart = Date.parse(decemberContinuationStartUtc);
const decemberEnd = Date.parse(decemberEndUtc);
const decemberContinuationParent = "73d1a7941437c9e02eb41c7bb337ebf44ae8d518aacbf9e22c2856e3d4158803";
const fiveMinutes = 300_000;
const named = (value) => typeof value === "string" && value.trim().length > 0;
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const positiveInteger = (value) => count(value) && value > 0;
const nonnegative = (value) => Number.isFinite(value) && value >= 0;
const positive = (value) => nonnegative(value) && value > 0;
const total = (rows, field) => rows.reduce((acc, row) => acc + row[field], 0);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function validSummary(summary) {
  const countFields = ["plans", "rejectedSizes", "completedPositions", "winningPositions", "exitRows", "fillsOutsideRisk"];
  const validWindow = summary.researchStart === null && summary.researchEnd === null ||
    positiveInteger(summary.researchStart) && positiveInteger(summary.researchEnd) && summary.researchStart < summary.researchEnd;
  return [...planContext, "accountCurrency", "session", "stopMode"].every((field) => named(summary[field])) &&
    ["Close", "Limit", "Breakout"].includes(summary.entryMode) &&
    positiveInteger(summary.firstLoadedBar) && positiveInteger(summary.endObserved) && summary.endObserved > summary.firstLoadedBar &&
    positiveInteger(summary.loadedBars) && countFields.every((field) => count(summary[field])) &&
    summary.plans <= summary.loadedBars && summary.completedPositions <= summary.exitRows &&
    summary.winningPositions <= summary.completedPositions &&
    typeof summary.openPosition === "boolean" && typeof summary.pendingOrder === "boolean" &&
    !(summary.openPosition && summary.pendingOrder) &&
    summary.completedPositions + summary.rejectedSizes + Number(summary.openPosition) + Number(summary.pendingOrder) <= summary.plans &&
    summary.fillsOutsideRisk <= summary.completedPositions + Number(summary.openPosition) &&
    Number.isFinite(summary.netPnl) && nonnegative(summary.commissionsInExitRows) && nonnegative(summary.maxDrawdown) &&
    Array.isArray(summary.enabledModules) && summary.enabledModules.length === 8 &&
    summary.enabledModules.every((enabled) => typeof enabled === "boolean") && typeof summary.sessionFilter === "boolean" &&
    positive(summary.minNetR) && nonnegative(summary.modeledCommissionPct) &&
    count(summary.modeledSlippageTicks) && nonnegative(summary.modeledSpreadTicks) &&
    positiveInteger(summary.entryExpiryBars) && count(summary.timeExitMinutes) && validWindow;
}

function validPlan(plan, summary) {
  const levels = (entry) => plan.direction * (entry - plan.sl) > 0 && plan.direction * (plan.tp - entry) > 0;
  const moduleIndex = typeof plan.module === "string" && /^[A-H]_/.test(plan.module)
    ? plan.module.charCodeAt(0) - "A".charCodeAt(0) : -1;
  return planContext.every((field) => plan[field] === summary[field]) &&
    summary.enabledModules[moduleIndex] === true && [1, -1].includes(plan.direction) &&
    positiveInteger(plan.planTimestamp) && plan.planTimestamp > summary.firstLoadedBar && plan.planTimestamp <= summary.endObserved &&
    positiveInteger(plan.setupTimestamp) && plan.setupTimestamp >= summary.firstLoadedBar && plan.setupTimestamp <= plan.planTimestamp &&
    ["entry", "estimatedEntry", "sl", "tp", "netR"].every((field) => positive(plan[field])) &&
    levels(plan.entry) && levels(plan.estimatedEntry) && plan.netR + 1e-8 >= summary.minNetR &&
    typeof plan.executionAccepted === "boolean" && named(plan.targetSource) &&
    (summary.researchStart === null || (plan.planTimestamp > summary.researchStart && plan.planTimestamp < summary.researchEnd));
}

function validPosition(position, plan, summary) {
  return plan?.executionAccepted && ["module", "setupTimestamp", "direction", "sl"].every((field) => position[field] === plan[field]) &&
    position.plannedEntry === plan.entry && position.target === plan.tp && position.accountCurrency === summary.accountCurrency &&
    positiveInteger(position.entryTime) && position.entryTime >= plan.planTimestamp &&
    positiveInteger(position.exitTime) && position.exitTime >= position.entryTime && position.exitTime <= summary.endObserved &&
    typeof position.finalExit === "string" && positive(position.actualEntry) && positive(position.exitPrice) &&
    positive(position.initialQty) && positiveInteger(position.exitRows) &&
    nonnegative(position.commission) && Number.isFinite(position.net);
}

function validateTerminalEvents(terminals, plans, positions, fills, summary) {
  for (const [planTimestamp, terminal] of terminals) {
    const plan = plans.get(planTimestamp);
    assert(plan?.executionAccepted && terminal.module === plan.module &&
      positiveInteger(terminal.observedAt) && terminal.observedAt >= planTimestamp &&
      terminal.observedAt <= summary.endObserved,
      `Invalid terminal event for plan ${planTimestamp}`);
    assert(terminal.kind === "ENTRY_CANCELLED" ? !fills.has(planTimestamp) : positions.has(planTimestamp),
      `Terminal event contradicts captured position state for plan ${planTimestamp}`);
  }
  for (const position of positions.values()) {
    const terminal = terminals.get(position.planTimestamp);
    const fill = fills.get(position.planTimestamp);
    const expectedKind = positionExitKinds.has(position.finalExit) ? position.finalExit : "TRADE_CLOSED";
    assert(terminal?.kind === expectedKind && terminal.observedAt >= position.exitTime &&
      terminal.observedAt >= fill.observedAt && terminal.fill === position.actualEntry,
      `Terminal event does not match completed position ${position.planTimestamp} (${expectedKind})`);
  }
}

function readCapture(text, { verifyEntryEvents = false, verifyTerminalEvents = false } = {}) {
  const plans = new Map();
  const positions = new Map();
  const terminals = new Map();
  let summary;
  for (const [index, line] of decodePineCapture(text).split(/\r?\n/).entries()) {
    const match = marker.exec(line);
    if (!match || (match[1] === "EVENT" && !verifyTerminalEvents)) continue;
    const kind = match[1];
    const location = `Line ${index + 1}`;
    let record;
    try {
      record = JSON.parse(line.slice(match.index + match[0].length));
    } catch {
      throw new Error(`${location}: malformed ${kind} record`);
    }
    assert(record && typeof record === "object" && !Array.isArray(record), `${location}: expected a JSON object`);
    if (kind === "SUMMARY") {
      assert(!summary, `${location}: multiple summaries. Export one Strategy run per capture.`);
      assert(validSummary(record), `${location}: invalid Strategy summary or settings`);
      summary = record;
      continue;
    }
    if (summary) {
      // A future position can close at the opening instant of the first live bar.
      const timestamp = kind === "PLAN" ? record.planTimestamp : kind === "EVENT" ? record.observedAt : record.exitTime;
      const afterCapture = positiveInteger(timestamp) &&
        (kind === "POSITION" ? timestamp >= summary.endObserved : timestamp > summary.endObserved);
      assert(afterCapture, `${location}: historical ${kind} after the capture summary`);
      continue;
    }
    if (kind === "EVENT" && !terminalEventKinds.has(record.kind)) continue;
    const records = kind === "PLAN" ? plans : kind === "POSITION" ? positions : terminals;
    const recordName = kind === "EVENT" ? "terminal event" : kind;
    assert(positiveInteger(record.planTimestamp), `${location}: invalid ${recordName} plan timestamp`);
    assert(!records.has(record.planTimestamp), `${location}: duplicate ${recordName} for plan ${record.planTimestamp}`);
    records.set(record.planTimestamp, record);
  }
  assert(summary, "Missing historical Strategy summary");
  assert(plans.size === summary.plans, "Plan count does not match the Strategy summary");
  assert(positions.size === summary.completedPositions, "Completed position count does not match the Strategy summary");
  for (const plan of plans.values()) {
    assert(validPlan(plan, summary), `Invalid or out-of-context plan ${plan.planTimestamp}`);
  }
  for (const position of positions.values()) {
    assert(validPosition(position, plans.get(position.planTimestamp), summary),
      `Position does not match an accepted plan ${position.planTimestamp}`);
  }
  if (verifyEntryEvents || verifyTerminalEvents) {
    const { fills } = indexSingleTargetCapture(text, "strategy");
    for (const position of positions.values()) {
      const fill = fills.get(position.planTimestamp);
      assert(fill?.fill === position.actualEntry && fill.observedAt >= position.entryTime,
        `Entry event does not match completed position ${position.planTimestamp}`);
    }
    if (verifyTerminalEvents) validateTerminalEvents(terminals, plans, positions, fills, summary);
  }
  return { plans: [...plans.values()], positions: [...positions.values()], summary };
}

function summarizePositions(positions) {
  return {
    closedPositions: positions.length,
    wins: positions.filter((position) => position.net > 0).length,
    losses: positions.filter((position) => position.net < 0).length,
    targetExits: positions.filter((position) => position.finalExit === "TARGET_HIT").length,
    timeExits: positions.filter((position) => position.finalExit === "TIME_EXIT").length,
    stopExits: positions.filter((position) => position.finalExit === "STOP_LOSS_HIT").length,
    netPnl: total(positions, "net"),
  };
}

function summarizeWeeks(positions) {
  const weeks = new Map();
  for (const position of positions) {
    const monday = new Date(position.planTimestamp);
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const week = monday.toISOString().slice(0, 10);
    if (!weeks.has(week)) weeks.set(week, []);
    weeks.get(week).push(position);
  }
  return [...weeks.keys()].sort().map((weekStartUtc) => ({
    weekStartUtc,
    ...summarizePositions(weeks.get(weekStartUtc)),
  }));
}

function summarizeCapture({ plans, positions, summary }) {
  const acceptedPlans = plans.filter((plan) => plan.executionAccepted).length;
  const openPositions = Number(summary.openPosition);
  const pendingOrders = Number(summary.pendingOrder);
  const { closedPositions, wins, losses, targetExits, timeExits, stopExits, netPnl } = summarizePositions(positions);
  const closedExitRows = total(positions, "exitRows");
  const closedCommission = total(positions, "commission");
  const openExitRows = summary.exitRows - closedExitRows;
  const openCommission = summary.commissionsInExitRows - closedCommission;

  assert(acceptedPlans === summary.plans - summary.rejectedSizes, "Rejected plan count does not match the Strategy summary");
  assert(wins === summary.winningPositions, "Winner count does not match the Strategy summary");
  assert(Math.abs(netPnl - summary.netPnl) <= amountTolerance, "Closed net P&L does not match the Strategy summary");
  assert(openExitRows >= 0 && (openPositions || openExitRows === 0), "Exit row count does not match the Strategy summary");
  assert(openCommission >= -amountTolerance && (openExitRows || Math.abs(openCommission) <= amountTolerance),
    "Exit row commission does not match the Strategy summary");

  return {
    settings: Object.fromEntries(settingFields.map((field) => [field, summary[field]])),
    counts: {
      plans: plans.length,
      acceptedPlans,
      rejectedPlans: summary.rejectedSizes,
      closedPositions,
      openPositions,
      pendingOrders,
      unfilledPlans: acceptedPlans - closedPositions - openPositions - pendingOrders,
      closedExitRows,
      openExitRows,
      fillsOutsideRisk: summary.fillsOutsideRisk,
    },
    performance: {
      wins,
      losses,
      breakevens: closedPositions - wins - losses,
      targetExits,
      timeExits,
      stopExits,
      winRate: closedPositions ? wins / closedPositions : null,
      winRateWilson95IID: wilson95(wins, closedPositions),
      netPnl: summary.netPnl,
      netExpectancy: closedPositions ? summary.netPnl / closedPositions : null,
      closedCommission,
      commissionsInExitRows: summary.commissionsInExitRows,
      maxDrawdown: summary.maxDrawdown,
    },
    weeksByPlanUtc: summarizeWeeks(positions),
  };
}

export function analyzeSingleTargetQuality(text) {
  return summarizeCapture(readCapture(text));
}

export function analyzeForexcomSpreadStress(text) {
  const capture = readCapture(text);
  const { settings, performance } = summarizeCapture(capture);
  assert(settings.symbol === "FOREXCOM:XAUUSD" && settings.accountCurrency === "USD",
    "Spread stress requires FOREXCOM:XAUUSD in a USD account");
  assert(settings.modeledSpreadTicks === 0 && !capture.summary.openPosition && !capture.summary.pendingOrder &&
    capture.positions.every((position) => position.exitRows === 1),
    "Spread stress requires a flat, single-exit capture with zero modeled spread");

  const tickSize = forexcomGoldTickSize;
  const feeRate = settings.modeledCommissionPct / 100;
  const priorPlans = capture.plans.map(({ direction, estimatedEntry, sl, tp }) => {
    const stopFill = sl - direction * settings.modeledSlippageTicks * tickSize;
    return {
      risk: direction * (estimatedEntry - stopFill) + feeRate * (estimatedEntry + stopFill),
      reward: direction * (tp - estimatedEntry) - feeRate * (estimatedEntry + tp),
    };
  });
  const totalQuantity = total(capture.positions, "initialQty");
  const netBreakEvenSpread = totalQuantity > 0 && performance.netPnl > 0 ? performance.netPnl / totalQuantity : null;
  const scenarios = [0, 0.20, 0.50, 1.00].map((roundTripSpread) => {
    const extraCost = roundTripSpread * totalQuantity;
    const netPnl = performance.netPnl - extraCost;
    const wins = capture.positions.filter((position) => position.net - roundTripSpread * position.initialQty > 1e-9).length;
    const priorPlansMeetingFloor = priorPlans.filter(({ risk, reward }) =>
      (reward - roundTripSpread) / (risk + roundTripSpread) + 1e-9 >= settings.minNetR).length;
    return { roundTripSpread, extraCost, netPnl, wins, winRate: capture.positions.length ? wins / capture.positions.length : null,
      priorPlansMeetingFloor };
  });
  return { settings, positions: capture.positions.length, recordedNet: performance.netPnl, totalQuantity, netBreakEvenSpread, scenarios };
}

export function analyzeForexcomNativeSpread(text) {
  return summarizeForexcomNativeSpread(readCapture(text, { verifyEntryEvents: true }));
}

function summarizeForexcomNativeSpread(capture, { allowUnsettled = false } = {}) {
  const { settings, counts, performance } = summarizeCapture(capture);
  assert(settings.symbol === "FOREXCOM:XAUUSD" && settings.accountCurrency === "USD",
    "Native spread accounting requires FOREXCOM:XAUUSD in a USD account");
  assert((allowUnsettled || (!counts.openPositions && !counts.pendingOrders)) &&
    counts.openExitRows === 0 && capture.positions.every((position) => position.exitRows === 1),
    "Native spread accounting requires a single-exit capture without partially closed positions");
  const roundTripSpreadPerUnit = settings.modeledSpreadTicks * forexcomGoldTickSize;
  // The allowance changes qualification and sizing. The emulator's P&L already includes configured fees and slippage.
  const trades = capture.positions.map(({ planTimestamp, module, finalExit, initialQty, net }) => {
    const spreadCost = initialQty * roundTripSpreadPerUnit;
    return { planTimestamp, module, finalExit, initialQty, emulatorNet: net, spreadCost, netAfterSpread: net - spreadCost };
  });
  return {
    settings,
    crtDisplacement: capture.summary.crtDisplacement ?? null,
    counts,
    emulatorPerformance: performance,
    spreadAdjustment: summarizeSpreadAdjustment(trades, roundTripSpreadPerUnit),
    trades,
  };
}

function summarizeSpreadAdjustment(trades, roundTripSpreadPerUnit) {
  const wins = trades.filter((trade) => trade.netAfterSpread > 1e-9).length;
  const losses = trades.filter((trade) => trade.netAfterSpread < -1e-9).length;
  return {
    roundTripSpreadPerUnit,
    totalCost: total(trades, "spreadCost"),
    netPnl: total(trades, "netAfterSpread"),
    wins,
    losses,
    breakevens: trades.length - wins - losses,
    winRate: trades.length ? wins / trades.length : null,
  };
}

function readDecemberRun(text, source) {
  const messages = decodePineCapture(text);
  const capture = readCapture(messages, { verifyTerminalEvents: true });
  const { summary, plans } = capture;
  assert(summary.symbol === "FOREXCOM:XAUUSD" && summary.timeframe === "5" && summary.accountCurrency === "USD",
    "December scorecard requires FOREXCOM:XAUUSD M5 in a USD account");
  assert(summary.researchStart === decemberStart && summary.researchEnd === decemberEnd,
    "December scorecard requires admission from December 1 to December 22 exclusive, UTC");
  assert(summary.endObserved > decemberStart && summary.endObserved % fiveMinutes === 0 &&
    plans.every(({ planTimestamp }) => planTimestamp % fiveMinutes === 0),
  "December scorecard requires confirmed five-minute closes inside the admission window");

  const hasCoverage = /^(?:\[[^\r\n\]]+\]: )?SINGLE_TARGET_COVERAGE\b/m.test(messages);
  assert(!hasCoverage || named(source), "December candle coverage requires the exact pre-coverage Pine source");
  const recordedCoverage = hasCoverage || source !== undefined
    ? readSingleTargetCandleCoverage(messages, summary, source, "December") : null;
  if (recordedCoverage !== null) {
    const { firstOpen, lastClose, warmupBars, windowBars, afterBars } = recordedCoverage;
    assert(firstOpen % fiveMinutes === 0 && firstOpen < decemberStart &&
      warmupBars <= (decemberStart - firstOpen) / fiveMinutes &&
      windowBars <= (Math.min(lastClose, decemberEnd) - decemberStart) / fiveMinutes &&
      afterBars <= Math.max(0, (lastClose - decemberEnd) / fiveMinutes),
    "December candle coverage does not fit the historical cutoff and admission window");
  }

  const result = {
    performanceModel: "TRADINGVIEW_BROKER_EMULATOR",
    admissionWindowUtc: { startInclusive: decemberStartUtc, endExclusive: decemberEndUtc },
    historicalCutoffUtc: new Date(summary.endObserved).toISOString(),
    status: summary.endObserved <= decemberEnd ? "CHECKPOINT" : "ADMISSION_WINDOW_ELAPSED",
    recordedCoverage,
    useCloserTarget: summary.useCloserTarget ?? null,
    ...summarizeForexcomNativeSpread(capture, { allowUnsettled: true }),
  };
  return { capture, result, coverage: recordedCoverage };
}

export function scorecardSingleTargetDecember(text, { source } = {}) {
  return readDecemberRun(text, source).result;
}

function nearestNetTarget(plan, summary, tick) {
  const { direction, estimatedEntry: fill, sl } = plan;
  const commissionRate = summary.modeledCommissionPct / 100;
  const spread = summary.modeledSpreadTicks * tick;
  const stopFill = sl - direction * summary.modeledSlippageTicks * tick;
  const loss = direction * (fill - stopFill) + commissionRate * (fill + stopFill) + spread;
  const distance = (summary.minNetR * loss + 2 * commissionRate * fill + spread) / (1 - direction * commissionRate);
  const directionalTicks = (direction * fill + distance) / tick;
  const target = direction * Math.ceil(directionalTicks - 1e-8) * tick;
  assert(stopFill > 0 && loss > 0 && positive(target) && direction * (target - fill) > 0 &&
    direction * (target - plan.tp) <= tick * 1e-6, `Invalid modeled target for plan ${plan.planTimestamp}`);
  return target;
}

export function analyzeSingleTargetReach(text) {
  const capture = readCapture(text);
  const base = summarizeCapture(capture);
  assert(base.settings.entryMode === "Close" && base.settings.modeledCommissionPct < 100,
    "Target reach analysis requires Close entries and a modeled commission below 100% per side");
  const plans = new Map(capture.plans.map((p) => [p.planTimestamp, p]));
  const outcomes = capture.positions.map((position) => {
    const { planTimestamp, direction, actualEntry, exitPrice, commission, tickSize, pointValue,
      grossRunup: nativeRunup, closedQty } = position;
    assert(position.exitRows === 1 && position.quoteCurrency === position.accountCurrency &&
      positive(tickSize) && positive(pointValue) && nonnegative(nativeRunup) && closedQty === position.initialQty,
      `Favorable-excursion audit fields required for a complete single-exit position ${planTimestamp}`);
    const plan = plans.get(planTimestamp);
    const target = nearestNetTarget(plan, capture.summary, tickSize);
    // In the percentage-commission captures, max_runup() is after the entry fee.
    // Recover that fee from both fills at the same commission rate.
    const entryCommission = commission * actualEntry / (actualEntry + exitPrice);
    const bestPrice = actualEntry + direction * (nativeRunup + entryCommission) / (closedQty * pointValue);
    const bestTick = Math.round(bestPrice / tickSize);
    const bestPriceIsUpperBound = nativeRunup === 0;
    assert(bestPriceIsUpperBound || Math.abs(bestTick - bestPrice / tickSize) <= 0.00001,
      `Favorable excursion does not reconcile to a price tick for plan ${planTimestamp}`);
    const grossBestPrice = bestPriceIsUpperBound ? bestPrice : bestTick * tickSize;
    const initialPriceRisk = Math.abs(actualEntry - position.sl);
    const grossBestR = initialPriceRisk > 0 ? direction * (grossBestPrice - actualEntry) / initialPriceRisk : null;
    const unitValue = closedQty * pointValue;
    const commissionRate = commission / (unitValue * (actualEntry + exitPrice));
    const spread = capture.summary.modeledSpreadTicks * tickSize;
    const stopFill = position.sl - direction * capture.summary.modeledSlippageTicks * tickSize;
    const modeledStopLoss = direction * (actualEntry - stopFill) + commissionRate * (actualEntry + stopFill) + spread;
    const netBestPriceMove = direction * (grossBestPrice - actualEntry) - commissionRate * (grossBestPrice + actualEntry) - spread;
    const usableRisk = initialPriceRisk > 0 && direction * (actualEntry - position.sl) > 0 && stopFill > 0 && modeledStopLoss > 0;
    const bestModeledNetR = usableRisk ? netBestPriceMove / modeledStopLoss : null;
    const gap = direction * (target - grossBestPrice);
    const reachedClosestTarget = gap > tickSize * 1e-6 ? false : bestPriceIsUpperBound ? null : true;
    const structuralGap = direction * (plan.tp - grossBestPrice);
    const touchedStructuralPrice = structuralGap > tickSize * 1e-6 ? false : bestPriceIsUpperBound ? null : true;
    return { planTimestamp, module: position.module, direction, structuralTarget: plan.tp, closestModeledTarget: target,
      grossBestPrice, grossBestR, bestPriceIsUpperBound, bestModeledNetR,
      gapToClosestTarget: gap, reachedClosestTarget, gapToStructuralPrice: structuralGap, touchedStructuralPrice,
      holdMinutes: (position.exitTime - position.entryTime) / 60_000, actualExit: position.finalExit };
  });
  return {
    ...base,
    reachedClosestTarget: outcomes.filter((row) => row.reachedClosestTarget === true).length,
    indeterminateTargetReach: outcomes.filter((row) => row.reachedClosestTarget === null).length,
    touchedStructuralPrice: outcomes.filter((row) => row.touchedStructuralPrice === true).length,
    indeterminateStructuralReach: outcomes.filter((row) => row.touchedStructuralPrice === null).length,
    outcomes,
  };
}

function requireMatchingSettings(control, candidate, changedField) {
  for (const field of settingFields) {
    if (field !== changedField) {
      assert(JSON.stringify(control.settings[field]) === JSON.stringify(candidate.settings[field]),
        `Capture setting mismatch: ${field}`);
    }
  }
}

export function compareSingleTargetThresholds(controlText, candidateText, {
  verifyEntryEvents = false, verifyTerminalEvents = false, requireCrtDisabled = false,
} = {}) {
  const captureOptions = { verifyEntryEvents, verifyTerminalEvents };
  const controlCapture = readCapture(controlText, captureOptions);
  const candidateCapture = readCapture(candidateText, captureOptions);
  const control = summarizeCapture(controlCapture);
  const candidate = summarizeCapture(candidateCapture);
  requireMatchingSettings(control, candidate, "minNetR");
  if (requireCrtDisabled) {
    assert(controlCapture.summary.crtDisplacement === false && candidateCapture.summary.crtDisplacement === false,
      "Threshold runtime audit requires CRT displacement off in both runs");
  }
  assert(control.settings.minNetR < candidate.settings.minNetR,
    "The candidate must have a higher minimum modeled net reward/risk than the control");
  return { control, candidate };
}

export function compareSingleTargetCrtDisplacement(controlText, candidateText, { verifyTerminalEvents = false } = {}) {
  const captureOptions = { verifyEntryEvents: true, verifyTerminalEvents };
  const controlCapture = readCapture(controlText, captureOptions);
  const candidateCapture = readCapture(candidateText, captureOptions);
  assert(controlCapture.summary.crtDisplacement === false && candidateCapture.summary.crtDisplacement === true,
    "Expected CRT displacement off in the control and on in the candidate");
  const control = summarizeCapture(controlCapture);
  const candidate = summarizeCapture(candidateCapture);
  requireMatchingSettings(control, candidate);
  return { control, candidate };
}

const samePlanFields = [
  "module", "setupTimestamp", "direction", "entry", "estimatedEntry", "sl", "tp",
  "targetSource", "netR", "executionAccepted",
];

function compareMatchedPlans(shortCapture, longCapture, fields = samePlanFields) {
  const longPlansByTime = new Map(longCapture.plans.map((plan) => [plan.planTimestamp, plan]));
  const shortPositionsByTime = new Map(shortCapture.positions.map((position) => [position.planTimestamp, position]));
  const longPositionsByTime = new Map(longCapture.positions.map((position) => [position.planTimestamp, position]));
  const commonPlans = shortCapture.plans.filter((plan) => longPlansByTime.has(plan.planTimestamp));
  const matchedPlans = commonPlans.filter((plan) => {
    const other = longPlansByTime.get(plan.planTimestamp);
    return fields.every((field) => plan[field] === other[field]);
  });
  let shortClosures = 0;
  let longClosures = 0;
  const outcomes = [];
  for (const { planTimestamp, module, direction } of matchedPlans) {
    const short = shortPositionsByTime.get(planTimestamp);
    const long = longPositionsByTime.get(planTimestamp);
    if (short) shortClosures += 1;
    if (long) longClosures += 1;
    if (!short || !long) continue;
    outcomes.push({
      planTimestamp,
      module,
      direction,
      shortNetPnl: short.net,
      longNetPnl: long.net,
      netPnlDelta: long.net - short.net,
      holdMinutesDelta: ((long.exitTime - long.entryTime) - (short.exitTime - short.entryTime)) / 60_000,
      shortExit: short.finalExit,
      longExit: long.finalExit,
      sameEntry: short.entryTime === long.entryTime && short.actualEntry === long.actualEntry,
      sameSize: short.initialQty === long.initialQty,
    });
  }
  return {
    exactPlans: matchedPlans.length,
    changedAtSameTimestamp: commonPlans.length - matchedPlans.length,
    shortOnlyPlans: shortCapture.plans.length - commonPlans.length,
    longOnlyPlans: longCapture.plans.length - commonPlans.length,
    closedInBoth: outcomes.length,
    closedOnlyInShort: shortClosures - outcomes.length,
    closedOnlyInLong: longClosures - outcomes.length,
    pairedNetPnlDelta: outcomes.length ? total(outcomes, "netPnlDelta") : null,
    outcomes: outcomes.sort((a, b) => a.planTimestamp - b.planTimestamp),
  };
}

export function compareSingleTargetHoldingLimits(shortText, longText, { verifyEntryEvents = false } = {}) {
  const shortCapture = readCapture(shortText, { verifyEntryEvents });
  const longCapture = readCapture(longText, { verifyEntryEvents });
  const short = summarizeCapture(shortCapture);
  const long = summarizeCapture(longCapture);
  requireMatchingSettings(short, long, "timeExitMinutes");
  const shortCrt = shortCapture.summary.crtDisplacement;
  const longCrt = longCapture.summary.crtDisplacement;
  assert(shortCrt === longCrt && (shortCrt === undefined || typeof shortCrt === "boolean"),
    "Capture setting mismatch: crtDisplacement");
  assert(short.settings.timeExitMinutes === 15 && [30, 45].includes(long.settings.timeExitMinutes),
    "Provide the 15-minute control first and the 30-minute or 45-minute holding limit second");
  return { short, long, matchingPlans: compareMatchedPlans(shortCapture, longCapture) };
}

function readFrozenCloseRun(text, source, name, scriptVersion, overrides, { checkpoint = false } = {}) {
  const capture = readCapture(text, { verifyTerminalEvents: true });
  const { summary } = capture;
  const result = summarizeCapture(capture);
  const expected = {
    scriptVersion,
    symbol: "FOREXCOM:XAUUSD",
    timeframe: "5",
    accountCurrency: "USD",
    entryMode: "Close",
    entryExpiryBars: 3,
    enabledModules: Array(8).fill(true),
    session: "London",
    sessionFilter: true,
    stopMode: "Structure",
    minNetR: 1.2,
    timeExitMinutes: 15,
    modeledCommissionPct: 0.01,
    modeledSlippageTicks: 2,
    modeledSpreadTicks: 0,
    crtDisplacement: false,
    ...overrides,
  };
  for (const [field, value] of Object.entries(expected)) {
    assert(JSON.stringify(summary[field]) === JSON.stringify(value), `${name}: unexpected ${field}`);
  }
  const coverage = readSingleTargetCandleCoverage(text, summary, source, name);
  const { firstOpen, lastClose, researchStart, researchEnd, warmupBars, warmupH1Bars, windowBars, afterBars } = coverage;
  assert([firstOpen, lastClose, researchStart, researchEnd].every((timestamp) => timestamp % 300_000 === 0) &&
    warmupBars <= (researchStart - firstOpen) / 300_000 &&
    warmupH1Bars <= Math.ceil((researchStart - firstOpen) / 3_600_000) &&
    windowBars <= (Math.min(lastClose, researchEnd) - researchStart) / 300_000 &&
    afterBars <= Math.max(0, (lastClose - researchEnd) / 300_000),
  `${name}: coverage does not fit the five-minute grid or the available time slots`);
  assert(warmupBars >= 1_000 && warmupH1Bars >= 50 && coverage.confirmationBodyAtr === 0.7,
    `${name}: insufficient warm-up or unexpected displacement input`);
  assert(checkpoint ? lastClose < researchEnd : lastClose > researchEnd && afterBars > 0,
    `${name}: unexpected candle coverage for a ${checkpoint ? "checkpoint" : "completed window"}`);
  assert(!result.counts.openPositions && !result.counts.pendingOrders && !result.counts.unfilledPlans,
    `${name}: accepted Close plans have not all settled`);
  return { capture, result: { ...result, ...overrides }, coverage };
}

function requireMatchingCoverage(control, candidate, label, changedField) {
  requireMatchingSettings(control.result, candidate.result, changedField);
  for (const field of new Set([...Object.keys(control.coverage), ...Object.keys(candidate.coverage)])) {
    assert(control.coverage[field] === candidate.coverage[field], `${label} candle coverage mismatch: ${field}`);
  }
}

function readM15Run(text, source, enabled) {
  const name = enabled ? "M15 on" : "M15 off";
  const run = readFrozenCloseRun(text, source, name, "0.9.0-single-target-m15.1", { requireM15Structure: enabled });
  for (const plan of run.capture.plans) {
    assert([-1, 0, 1].includes(plan.confirmedM15Structure), `${name}: missing M15 observation at ${plan.planTimestamp}`);
    assert(!enabled || plan.confirmedM15Structure === plan.direction, `${name}: plan opposes M15 at ${plan.planTimestamp}`);
  }
  return run;
}

export function compareSingleTargetM15Alignment(controlText, candidateText, { source } = {}) {
  assert(named(source), "M15 comparison requires the pre-coverage Pine source");
  const control = readM15Run(controlText, source, false);
  const candidate = readM15Run(candidateText, source, true);
  requireMatchingCoverage(control, candidate, "M15");
  const controlObservations = new Map(control.capture.plans.map((plan) => [plan.planTimestamp, plan.confirmedM15Structure]));
  for (const { planTimestamp, confirmedM15Structure } of candidate.capture.plans) {
    assert(!controlObservations.has(planTimestamp) || controlObservations.get(planTimestamp) === confirmedM15Structure,
      `Paired M15 structure observation changed at ${planTimestamp}`);
  }
  const matching = compareMatchedPlans(control.capture, candidate.capture);
  return {
    recordedCoverage: control.coverage,
    control: control.result,
    candidate: candidate.result,
    matchingPlans: {
      exactPlans: matching.exactPlans,
      changedAtSameTimestamp: matching.changedAtSameTimestamp,
      controlOnlyPlans: matching.shortOnlyPlans,
      candidateOnlyPlans: matching.longOnlyPlans,
      completedInBoth: matching.closedInBoth,
      pairedNetPnlDelta: matching.pairedNetPnlDelta,
      controlNonsharedNetPnl: control.result.performance.netPnl - total(matching.outcomes, "shortNetPnl"),
      candidateNonsharedNetPnl: candidate.result.performance.netPnl - total(matching.outcomes, "longNetPnl"),
    },
  };
}

function readTargetCalibration(text) {
  const capture = readCapture(text);
  summarizeCapture(capture);
  const { summary, positions } = capture;
  assert(summary.symbol === "FOREXCOM:XAUUSD" && summary.timeframe === "5" && summary.accountCurrency === "USD" &&
    positions.length > 0 && positions.every(({ quoteCurrency, pointValue, tickSize }) =>
      quoteCurrency === "USD" && pointValue === 1 && tickSize === forexcomGoldTickSize),
  "Calibration must provide native M5 FOREXCOM:XAUUSD positions with USD quote, point value 1 and tick size 0.01");
  return { symbol: summary.symbol, timeframe: summary.timeframe, quoteCurrency: "USD", pointValue: 1,
    tickSize: positions[0].tickSize, verifiedPositions: positions.length };
}

function modeledTargetNetR({ direction, estimatedEntry: fill, sl }, target, summary, tick) {
  const fee = summary.modeledCommissionPct / 100;
  const spread = summary.modeledSpreadTicks * tick;
  const stopFill = sl - direction * summary.modeledSlippageTicks * tick;
  const loss = direction * (fill - stopFill) + (fill + stopFill) * fee + spread;
  const gain = direction * (target - fill) - (target + fill) * fee - spread;
  return loss > 0 && stopFill > 0 ? gain / loss : NaN;
}

function verifyCloserTargetPlans(run, { tickSize, pointValue }) {
  const { summary, plans, positions } = run.capture;
  const sameTick = (a, b) => Math.abs(a - b) <= tickSize * 1e-6;
  const onTick = (price) => positive(price) && sameTick(price, Math.round(price / tickSize) * tickSize);
  const nearerSource = "Minimum net R within confirmed structure";
  for (const plan of plans) {
    const { direction, planTimestamp, entry, estimatedEntry, sl, tp, structuralTarget, netR, structuralNetR, targetSource } = plan;
    const context = `Plan ${planTimestamp}`;
    assert([entry, estimatedEntry, sl, tp, structuralTarget].every(onTick) &&
      sameTick(estimatedEntry, entry + direction * summary.modeledSlippageTicks * tickSize),
    `${context}: prices or modeled entry do not match the calibrated tick`);
    const originalNetR = modeledTargetNetR(plan, structuralTarget, summary, tickSize);
    const chosenNetR = modeledTargetNetR(plan, tp, summary, tickSize);
    assert(numberMatches(originalNetR, structuralNetR) && originalNetR + 1e-9 >= summary.minNetR,
      `${context}: structural target does not match its modeled net R or clear the minimum`);
    assert(numberMatches(chosenNetR, netR) && chosenNetR + 1e-9 >= summary.minNetR,
      `${context}: submitted target does not match its modeled net R or clear the minimum`);
    const nearest = nearestNetTarget({ ...plan, tp: structuralTarget }, summary, tickSize);
    const nearer = summary.useCloserTarget && !sameTick(nearest, structuralTarget);
    assert(sameTick(tp, nearer ? nearest : structuralTarget) && (targetSource === nearerSource) === nearer,
      `${context}: submitted target or source does not match the expected ${nearer ? "nearest qualifying tick" : "structural target"}`);
  }
  for (const position of positions) {
    const { planTimestamp, actualEntry, exitPrice, initialQty, direction, exitRows, finalExit, commission, net } = position;
    assert(exitRows === 1 && positionExitKinds.has(finalExit) && [actualEntry, exitPrice].every(onTick),
      `Position ${planTimestamp}: expected one classified exit and tick-aligned fills`);
    assert(finalExit !== "TARGET_HIT" || direction * (exitPrice - position.target) >= -tickSize * 1e-6,
      `Position ${planTimestamp}: target fill did not reach the submitted target`);
    const gross = direction * (exitPrice - actualEntry) * initialQty * pointValue;
    assert(Math.abs(gross - commission - net) <= amountTolerance,
      `Position ${planTimestamp}: realized net does not match fills and recorded commission`);
  }
  return plans.filter((plan) => !sameTick(plan.tp, plan.structuralTarget)).length;
}

function numberMatches(expected, logged) {
  return Number.isFinite(expected) && Number.isFinite(logged) && Math.abs(expected - logged) <= 1e-8;
}

const structuralPlanFields = ["module", "setupTimestamp", "direction", "entry", "estimatedEntry", "sl",
  "structuralTarget", "structuralNetR", "executionAccepted"];

export function compareSingleTargetCloserTarget(controlText, candidateText, { source, calibration } = {}) {
  assert(named(source) && named(calibration), "Closer target comparison requires pre-coverage Pine source and native price calibration");
  const prices = readTargetCalibration(calibration);
  const read = (text, enabled) => readFrozenCloseRun(text, source, enabled ? "Closer target on" : "Closer target off",
    "0.9.0-closer-target.1", { useCloserTarget: enabled });
  const control = read(controlText, false);
  const candidate = read(candidateText, true);
  requireMatchingCoverage(control, candidate, "Closer target");
  const controlNearer = verifyCloserTargetPlans(control, prices);
  const candidateNearer = verifyCloserTargetPlans(candidate, prices);
  const matching = compareMatchedPlans(control.capture, candidate.capture, structuralPlanFields);
  const controlPlans = new Map(control.capture.plans.map((plan) => [plan.planTimestamp, plan]));
  const candidatePlans = new Map(candidate.capture.plans.map((plan) => [plan.planTimestamp, plan]));
  return {
    recordedCoverage: control.coverage,
    calibration: prices,
    control: { ...control.result, changedTargetPlans: controlNearer },
    candidate: { ...candidate.result, changedTargetPlans: candidateNearer },
    matchingPlans: {
      exactStructuralPlans: matching.exactPlans,
      changedAtSameTimestamp: matching.changedAtSameTimestamp,
      controlOnlyPlans: matching.shortOnlyPlans,
      candidateOnlyPlans: matching.longOnlyPlans,
      completedInBoth: matching.closedInBoth,
      completedOnlyInControl: matching.closedOnlyInShort,
      completedOnlyInCandidate: matching.closedOnlyInLong,
      pairedNetPnlDelta: matching.pairedNetPnlDelta,
      controlNonsharedNetPnl: control.result.performance.netPnl - total(matching.outcomes, "shortNetPnl"),
      candidateNonsharedNetPnl: candidate.result.performance.netPnl - total(matching.outcomes, "longNetPnl"),
      outcomes: matching.outcomes.map(({ shortNetPnl, longNetPnl, shortExit, longExit, ...outcome }) => ({
        ...outcome,
        controlTarget: controlPlans.get(outcome.planTimestamp).tp,
        candidateTarget: candidatePlans.get(outcome.planTimestamp).tp,
        controlNetPnl: shortNetPnl,
        candidateNetPnl: longNetPnl,
        controlExit: shortExit,
        candidateExit: longExit,
      })),
    },
  };
}

export function compareSingleTargetCrtModule(onText, offText, filteredText, { source, checkpoint = false } = {}) {
  assert(named(source), "CRT module comparison requires the pre-coverage Pine source");
  const read = (input, name, enableCrt, crtDisplacement) => {
    const enabledModules = Array(8).fill(true);
    enabledModules[1] = enableCrt;
    const run = readFrozenCloseRun(input, source, name, "0.9.0-closer-target.1", {
      enabledModules, crtDisplacement, useCloserTarget: false,
    }, { checkpoint });
    assert(run.capture.plans.every((plan) => plan.tp === plan.structuralTarget && plan.netR === plan.structuralNetR),
      `${name}: submitted take profit differs from the structural target`);
    return run;
  };
  const control = read(onText, "CRT on", true, false);
  const disabled = read(offText, "CRT disabled", false, false);
  const filtered = read(filteredText, "CRT filtered", true, true);
  requireMatchingCoverage(control, disabled, "CRT module", "enabledModules");
  requireMatchingCoverage(control, filtered, "CRT confirmation");

  const performance = ({ capture, result }) => {
    const groups = new Map();
    for (const position of capture.positions) {
      const key = `${position.module}:${position.direction}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(position);
    }
    return {
      ...result,
      byModuleAndSide: Array.from(groups.values(), (positions) => ({
        module: positions[0].module,
        direction: positions[0].direction === 1 ? "BUY" : "SELL",
        ...summarizePositions(positions),
      })),
    };
  };
  return {
    status: checkpoint ? "CHECKPOINT" : "COMPLETED_WINDOW",
    recordedCoverage: control.coverage,
    control: performance(control),
    disabled: performance(disabled),
    filtered: performance(filtered),
    matchingPlans: {
      disabled: compareMatchedPlans(control.capture, disabled.capture),
      filtered: compareMatchedPlans(control.capture, filtered.capture),
    },
  };
}

export function scorecardSingleTargetDecemberContinuation(shortText, longText, { source } = {}) {
  assert(named(source), "December continuation requires the exact pre-coverage Pine source");
  const read = (text, timeExitMinutes) => {
    const name = `${timeExitMinutes}-minute continuation`;
    const run = readDecemberRun(text, source);
    const { capture, coverage } = run;
    assert(coverage.parentSha256 === decemberContinuationParent, `${name}: unexpected pinned Pine source`);
    assert(coverage.warmupBars >= 1000 && coverage.warmupH1Bars >= 50 && coverage.confirmationBodyAtr === 0.7,
      `${name}: insufficient warm-up or unexpected confirmation body ATR`);
    const expected = {
      scriptVersion: "0.9.0-closer-target.1", entryMode: "Close", entryExpiryBars: 3,
      enabledModules: Array(8).fill(true), session: "London", sessionFilter: true, stopMode: "Structure",
      minNetR: 1.2, timeExitMinutes, modeledCommissionPct: 0.01, modeledSlippageTicks: 2, modeledSpreadTicks: 20,
      crtDisplacement: true, useCloserTarget: false,
    };
    for (const [field, value] of Object.entries(expected)) {
      assert(JSON.stringify(capture.summary[field]) === JSON.stringify(value), `${name}: unexpected ${field}`);
    }
    assert(capture.plans.every(({ tp, structuralTarget, netR, structuralNetR }) =>
      tp === structuralTarget && netR === structuralNetR), `${name}: submitted take profit differs from the structural target`);

    const indexed = indexSingleTargetCapture(text, "strategy", { includeOutcomes: true });
    assert(indexed.outcomeCoverageComplete, `${name}: incomplete plan lifecycle evidence`);
    return { ...run, fills: indexed.fills, outcomes: indexed.outcomes };
  };
  const short = read(shortText, 15);
  const long = read(longText, 30);
  requireMatchingCoverage(short, long, "December continuation", "timeExitMinutes");

  const score = ({ capture, result, fills, outcomes }) => {
    const plans = capture.plans.filter(({ planTimestamp }) => planTimestamp >= decemberContinuationStart);
    const trades = result.trades.filter(({ planTimestamp }) => planTimestamp >= decemberContinuationStart);
    const unsettled = plans.filter(({ executionAccepted, planTimestamp }) => executionAccepted && !outcomes.has(planTimestamp));
    const openPositions = unsettled.filter(({ planTimestamp }) => fills.has(planTimestamp)).map(({ planTimestamp }) => planTimestamp);
    const pendingOrders = unsettled.filter(({ planTimestamp }) => !fills.has(planTimestamp)).map(({ planTimestamp }) => planTimestamp);
    return {
      timeExitMinutes: capture.summary.timeExitMinutes,
      plans: plans.length,
      excludedEarlierPlans: capture.plans.length - plans.length,
      closedPositions: trades.length,
      canceledEntries: plans.filter(({ planTimestamp }) => outcomes.get(planTimestamp)?.kind === "ENTRY_CANCELLED").length,
      openPositionPlanTimestamps: openPositions,
      pendingOrderPlanTimestamps: pendingOrders,
      emulatorNetPnl: total(trades, "emulatorNet"),
      spreadAdjustment: summarizeSpreadAdjustment(trades, result.spreadAdjustment.roundTripSpreadPerUnit),
      trades,
    };
  };
  const { lastClose, afterBars } = short.coverage;
  const allOrdersSettled = [short, long].every(({ capture: { summary } }) => !summary.openPosition && !summary.pendingOrder);
  const status = lastClose < decemberContinuationStart ? "WAITING_FOR_WINDOW"
    : lastClose > decemberEnd && afterBars > 0 && allOrdersSettled ? "SETTLED" : "IN_PROGRESS";
  return {
    performanceModel: "TRADINGVIEW_BROKER_EMULATOR",
    admissionWindowUtc: short.result.admissionWindowUtc,
    scoredPlanWindowUtc: { startInclusive: decemberContinuationStartUtc, endExclusive: decemberEndUtc },
    historicalCutoffUtc: short.result.historicalCutoffUtc,
    status,
    allOrdersSettled,
    recordedCoverage: short.coverage,
    hold15: score(short),
    hold30: score(long),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const compareHolds = args[0] === "--compare-holds";
  const compareM15 = args[0] === "--compare-m15";
  const compareCloser = args[0] === "--compare-closer-target";
  const compareCrtModule = args[0] === "--compare-crt-module";
  const decemberScorecard = args[0] === "--december-scorecard";
  const decemberContinuation = args[0] === "--december-continuation";
  const checkpoint = compareCrtModule && args[1] === "--checkpoint";
  const sourceFlagIndex = checkpoint ? 2 : 1;
  const targetReach = args[0] === "--target-reach";
  const spreadStress = args[0] === "--spread-stress";
  const nativeSpread = args[0] === "--native-spread";
  const singleCapture = targetReach || spreadStress || nativeSpread || decemberScorecard;
  const sourceFlag = args[sourceFlagIndex] === "--source";
  const pairedSource = compareM15 || compareCloser || compareCrtModule || decemberContinuation;
  const sourcePath = (pairedSource || decemberScorecard) && sourceFlag
    ? args[sourceFlagIndex + 1] : undefined;
  const calibrationPath = compareCloser && args[3] === "--calibration" ? args[4] : undefined;
  const captures = compareCloser ? args.slice(5) : pairedSource || (decemberScorecard && sourceFlag) ? args.slice(sourceFlagIndex + 2)
    : compareHolds || singleCapture ? args.slice(1) : args;
  const [capture, candidate, filtered] = captures;
  if (!capture || (compareCrtModule ? captures.length !== 3 : captures.length > 2) ||
      (compareHolds && !candidate) || (singleCapture && candidate) ||
      (pairedSource && (!sourcePath || !candidate)) || (compareCloser && !calibrationPath)) {
    console.error("Usage: node scripts/analyze-single-target-quality.mjs <control-log-or-csv> [candidate-log-or-csv]");
    console.error("       node scripts/analyze-single-target-quality.mjs --compare-holds <15-minute-log-or-csv> <30-or-45-minute-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --compare-m15 --source <pre-coverage-pine> <off-log-or-csv> <on-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --compare-closer-target --source <pre-coverage-pine> --calibration <native-target-reach.csv> <off-log-or-csv> <on-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --compare-crt-module [--checkpoint] --source <pre-coverage-pine> <on-log-or-csv> <off-log-or-csv> <filtered-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --target-reach <audit-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --spread-stress <forexcom-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --native-spread <forexcom-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --december-scorecard [--source <pre-coverage-pine>] <forexcom-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --december-continuation --source <pre-coverage-pine> <15-minute-log-or-csv> <30-minute-log-or-csv>");
    process.exitCode = 2;
  } else {
    try {
      const control = readDiagnosticInput(capture);
      const compare = compareHolds ? compareSingleTargetHoldingLimits : compareSingleTargetThresholds;
      const analyze = targetReach ? analyzeSingleTargetReach : spreadStress ? analyzeForexcomSpreadStress : nativeSpread ? analyzeForexcomNativeSpread : analyzeSingleTargetQuality;
      const sourceCompare = compareCloser ? compareSingleTargetCloserTarget : compareSingleTargetM15Alignment;
      let report;
      if (decemberScorecard) {
        report = scorecardSingleTargetDecember(control, { source: sourcePath === undefined ? undefined : readFileSync(sourcePath, "utf8") });
      } else if (decemberContinuation) {
        report = scorecardSingleTargetDecemberContinuation(control, readDiagnosticInput(candidate), {
          source: readFileSync(sourcePath, "utf8"),
        });
      } else if (compareCrtModule) {
        report = compareSingleTargetCrtModule(control, readDiagnosticInput(candidate), readDiagnosticInput(filtered), {
          source: readFileSync(sourcePath, "utf8"), checkpoint,
        });
      } else if (compareM15 || compareCloser) {
        report = sourceCompare(control, readDiagnosticInput(candidate), {
          source: readFileSync(sourcePath, "utf8"), calibration: calibrationPath && readDiagnosticInput(calibrationPath),
        });
      } else {
        report = candidate ? compare(control, readDiagnosticInput(candidate)) : analyze(control);
      }
      console.log(JSON.stringify(report, null, 2));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }
}
