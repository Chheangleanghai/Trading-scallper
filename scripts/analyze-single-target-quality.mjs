import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePineCapture, readDiagnosticInput } from "./analyze-signal-diagnostics.mjs";
import { wilson95 } from "./analyze-plan-outcomes.mjs";
import { indexSingleTargetCapture } from "./compare-single-target.mjs";

const marker = /\bSINGLE_TARGET_(PLAN|POSITION|SUMMARY) /;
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

function readCapture(text, verifyEntryEvents = false) {
  const plans = new Map();
  const positions = new Map();
  let summary;
  for (const [index, line] of decodePineCapture(text).split(/\r?\n/).entries()) {
    const match = marker.exec(line);
    if (!match) continue;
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
      const afterCapture = kind === "PLAN"
        ? positiveInteger(record.planTimestamp) && record.planTimestamp > summary.endObserved
        : positiveInteger(record.exitTime) && record.exitTime >= summary.endObserved;
      assert(afterCapture, `${location}: historical ${kind} after the capture summary`);
      continue;
    }
    const records = kind === "PLAN" ? plans : positions;
    assert(positiveInteger(record.planTimestamp), `${location}: invalid ${kind} plan timestamp`);
    assert(!records.has(record.planTimestamp), `${location}: duplicate ${kind} for plan ${record.planTimestamp}`);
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
  if (verifyEntryEvents) {
    const { fills } = indexSingleTargetCapture(text, "strategy");
    for (const position of positions.values()) {
      const fill = fills.get(position.planTimestamp);
      assert(fill?.fill === position.actualEntry && fill.observedAt >= position.entryTime,
        `Entry event does not match completed position ${position.planTimestamp}`);
    }
  }
  return { plans: [...plans.values()], positions: [...positions.values()], summary };
}

function summarizePositions(positions) {
  return {
    closedPositions: positions.length,
    wins: positions.filter((position) => position.net > 0).length,
    losses: positions.filter((position) => position.net < 0).length,
    targetExits: positions.filter((position) => position.finalExit === "TARGET_HIT").length,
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
  const { closedPositions, wins, losses, targetExits, netPnl } = summarizePositions(positions);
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
  const capture = readCapture(text, true);
  const { settings, counts, performance } = summarizeCapture(capture);
  assert(settings.symbol === "FOREXCOM:XAUUSD" && settings.accountCurrency === "USD",
    "Native spread accounting requires FOREXCOM:XAUUSD in a USD account");
  assert(!counts.openPositions && !counts.pendingOrders && capture.positions.every((position) => position.exitRows === 1),
    "Native spread accounting requires a flat, single-exit capture");
  const roundTripSpreadPerUnit = settings.modeledSpreadTicks * forexcomGoldTickSize;
  // The allowance changes qualification and sizing. The emulator's P&L already includes configured fees and slippage.
  const trades = capture.positions.map(({ planTimestamp, module, finalExit, initialQty, net }) => {
    const spreadCost = initialQty * roundTripSpreadPerUnit;
    return { planTimestamp, module, finalExit, initialQty, emulatorNet: net, spreadCost, netAfterSpread: net - spreadCost };
  });
  const wins = trades.filter((trade) => trade.netAfterSpread > 1e-9).length;
  const losses = trades.filter((trade) => trade.netAfterSpread < -1e-9).length;
  return {
    settings,
    crtDisplacement: capture.summary.crtDisplacement ?? null,
    counts,
    emulatorPerformance: performance,
    spreadAdjustment: {
      roundTripSpreadPerUnit,
      totalCost: total(trades, "spreadCost"),
      netPnl: total(trades, "netAfterSpread"),
      wins,
      losses,
      breakevens: trades.length - wins - losses,
      winRate: trades.length ? wins / trades.length : null,
    },
    trades,
  };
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
    const gap = direction * (target - grossBestPrice);
    const reachedClosestTarget = gap > tickSize * 1e-6 ? false : bestPriceIsUpperBound ? null : true;
    return { planTimestamp, module: position.module, direction, structuralTarget: plan.tp, closestModeledTarget: target,
      grossBestPrice, grossBestR, bestPriceIsUpperBound, gapToClosestTarget: gap, reachedClosestTarget, actualExit: position.finalExit };
  });
  return {
    ...base,
    reachedClosestTarget: outcomes.filter((row) => row.reachedClosestTarget === true).length,
    indeterminateTargetReach: outcomes.filter((row) => row.reachedClosestTarget === null).length,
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

export function compareSingleTargetThresholds(controlText, candidateText, { verifyEntryEvents = false, requireCrtDisabled = false } = {}) {
  const controlCapture = readCapture(controlText, verifyEntryEvents);
  const candidateCapture = readCapture(candidateText, verifyEntryEvents);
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

export function compareSingleTargetCrtDisplacement(controlText, candidateText) {
  const controlCapture = readCapture(controlText, true);
  const candidateCapture = readCapture(candidateText, true);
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

function compareMatchedPlans(shortCapture, longCapture) {
  const longPlansByTime = new Map(longCapture.plans.map((plan) => [plan.planTimestamp, plan]));
  const shortPositionsByTime = new Map(shortCapture.positions.map((position) => [position.planTimestamp, position]));
  const longPositionsByTime = new Map(longCapture.positions.map((position) => [position.planTimestamp, position]));
  const commonPlans = shortCapture.plans.filter((plan) => longPlansByTime.has(plan.planTimestamp));
  const matchedPlans = commonPlans.filter((plan) => {
    const other = longPlansByTime.get(plan.planTimestamp);
    return samePlanFields.every((field) => plan[field] === other[field]);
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
  const shortCapture = readCapture(shortText, verifyEntryEvents);
  const longCapture = readCapture(longText, verifyEntryEvents);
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

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const compareHolds = args[0] === "--compare-holds";
  const targetReach = args[0] === "--target-reach";
  const spreadStress = args[0] === "--spread-stress";
  const nativeSpread = args[0] === "--native-spread";
  const singleCapture = targetReach || spreadStress || nativeSpread;
  const [capture, candidate, ...extra] = compareHolds || singleCapture ? args.slice(1) : args;
  if (!capture || extra.length || (compareHolds && !candidate) || (singleCapture && candidate)) {
    console.error("Usage: node scripts/analyze-single-target-quality.mjs <control-log-or-csv> [candidate-log-or-csv]");
    console.error("       node scripts/analyze-single-target-quality.mjs --compare-holds <15-minute-log-or-csv> <30-or-45-minute-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --target-reach <audit-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --spread-stress <forexcom-log-or-csv>");
    console.error("       node scripts/analyze-single-target-quality.mjs --native-spread <forexcom-log-or-csv>");
    process.exitCode = 2;
  } else {
    try {
      const control = readDiagnosticInput(capture);
      const compare = compareHolds ? compareSingleTargetHoldingLimits : compareSingleTargetThresholds;
      const analyze = targetReach ? analyzeSingleTargetReach : spreadStress ? analyzeForexcomSpreadStress : nativeSpread ? analyzeForexcomNativeSpread : analyzeSingleTargetQuality;
      const report = candidate ? compare(control, readDiagnosticInput(candidate)) : analyze(control);
      console.log(JSON.stringify(report, null, 2));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }
}
