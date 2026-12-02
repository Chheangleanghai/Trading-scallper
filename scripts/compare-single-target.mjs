import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePineCapture, readDiagnosticInput } from "./analyze-signal-diagnostics.mjs";

const markers = /\bSINGLE_TARGET_(SUMMARY|PLAN|EVENT) /;
const contextFields = ["scriptVersion", "symbol", "timeframe", "entryMode"];
const settingsFields = [
  ...contextFields, "firstLoadedBar", "endObserved", "loadedBars", "enabledModules",
  "session", "sessionFilter", "stopMode", "minNetR", "modeledCommissionPct",
  "modeledSlippageTicks", "modeledSpreadTicks", "entryExpiryBars", "timeExitMinutes",
  "researchStart", "researchEnd",
];
const planFields = ["module", "setupTimestamp", "direction", "entry", "estimatedEntry", "sl", "tp", "targetSource", "netR", "executionAccepted"];
const fillFields = ["fill", "observedAt"];
const named = (v) => typeof v === "string" && v.trim().length > 0;
const integer = (v, min = 0) => Number.isSafeInteger(v) && v >= min;
const number = (v) => Number.isFinite(v) && v >= 0;
const equal = (a, b) => Array.isArray(a) ? JSON.stringify(a) === JSON.stringify(b) : a === b;

function requireRecord(value, message) {
  if (!value) throw new Error(message);
}

function validSummary(summary) {
  const validWindow = summary.researchStart === null && summary.researchEnd === null ||
    integer(summary.researchStart, 1) && integer(summary.researchEnd, summary.researchStart + 1);
  return [...contextFields, "session", "stopMode"].every((field) => named(summary[field])) &&
    ["Close", "Limit", "Breakout"].includes(summary.entryMode) &&
    integer(summary.firstLoadedBar, 1) && integer(summary.endObserved, summary.firstLoadedBar + 1) &&
    integer(summary.loadedBars, 1) && integer(summary.plans) && summary.plans <= summary.loadedBars &&
    Array.isArray(summary.enabledModules) && summary.enabledModules.length === 8 &&
    summary.enabledModules.every((enabled) => typeof enabled === "boolean") && typeof summary.sessionFilter === "boolean" &&
    summary.minNetR > 0 && number(summary.minNetR) && number(summary.modeledCommissionPct) &&
    integer(summary.modeledSlippageTicks) && number(summary.modeledSpreadTicks) &&
    integer(summary.entryExpiryBars, 1) && integer(summary.timeExitMinutes) && validWindow;
}

function validPlan(plan, summary) {
  const ordered = (entry) => plan.direction * (entry - plan.sl) > 0 && plan.direction * (plan.tp - entry) > 0;
  return contextFields.every((field) => plan[field] === summary[field]) &&
    named(plan.module) && named(plan.targetSource) && [1, -1].includes(plan.direction) &&
    integer(plan.planTimestamp, summary.firstLoadedBar + 1) && plan.planTimestamp <= summary.endObserved &&
    integer(plan.setupTimestamp, summary.firstLoadedBar + 1) && plan.setupTimestamp <= plan.planTimestamp &&
    ["entry", "estimatedEntry", "sl", "tp", "netR"].every((field) => number(plan[field]) && plan[field] > 0) &&
    ordered(plan.entry) && ordered(plan.estimatedEntry) && typeof plan.executionAccepted === "boolean";
}

export function indexSingleTargetCapture(text, side) {
  const plans = new Map();
  const fills = new Map();
  let summary;
  for (const [index, line] of decodePineCapture(text).split(/\r?\n/).entries()) {
    const match = markers.exec(line);
    if (!match) continue;
    const location = `${side}:${index + 1}`;
    let record;
    try {
      record = JSON.parse(line.slice(match.index + match[0].length));
    } catch {
      throw new Error(`${location}: malformed ${match[1]} record`);
    }
    requireRecord(record && typeof record === "object" && !Array.isArray(record), `${location}: expected a JSON object`);
    if (match[1] === "SUMMARY") {
      requireRecord(!summary, `${location}: multiple summaries. Export one run per capture.`);
      requireRecord(validSummary(record), `${location}: invalid coverage or settings`);
      summary = record;
      continue;
    }
    // Pine reports the historical boundary once. Subsequent live bars are outside that run.
    if (summary) {
      const timestamp = match[1] === "PLAN" ? record.planTimestamp : record.observedAt;
      requireRecord(integer(timestamp, summary.endObserved + 1), `${location}: historical record after capture summary`);
      continue;
    }
    if (match[1] === "EVENT" && record.kind !== "ENTRY_TRIGGERED") continue;
    const rows = match[1] === "PLAN" ? plans : fills;
    requireRecord(!rows.has(record.planTimestamp), `${location}: duplicate ${match[1]} for plan ${record.planTimestamp}`);
    rows.set(record.planTimestamp, record);
  }
  requireRecord(summary, `${side}: missing historical coverage summary`);
  requireRecord(summary.plans === plans.size, `${side}: captured plan count differs from summary`);
  for (const plan of plans.values()) {
    requireRecord(validPlan(plan, summary), `${side}: invalid or out-of-context plan ${plan.planTimestamp}`);
  }
  for (const fill of fills.values()) {
    const plan = plans.get(fill.planTimestamp);
    requireRecord(plan?.executionAccepted && plan.module === fill.module, `${side}: fill has no accepted plan ${fill.planTimestamp}`);
    requireRecord(number(fill.fill) && fill.fill > 0 && integer(fill.observedAt, plan.planTimestamp) && fill.observedAt <= summary.endObserved,
      `${side}: invalid fill observation for plan ${fill.planTimestamp}`);
  }
  const expectedFills = side === "strategy" && integer(summary.completedPositions) && typeof summary.openPosition === "boolean"
    ? summary.completedPositions + Number(summary.openPosition) : summary.filledPlans;
  if (expectedFills !== undefined) {
    requireRecord(integer(expectedFills) && expectedFills === fills.size, `${side}: captured fill count differs from summary`);
  }
  return { summary, plans, fills };
}

function fieldsDiff(left, right, fields, context = {}) {
  return fields.filter((field) => !equal(left[field], right[field])).map((field) => ({
    ...context, field, indicator: left[field], strategy: right[field],
  }));
}

export function compareSingleTargetCaptures(indicatorText, strategyText) {
  const indicator = indexSingleTargetCapture(indicatorText, "indicator");
  const strategy = indexSingleTargetCapture(strategyText, "strategy");
  const coverageDifferences = fieldsDiff(indicator.summary, strategy.summary, settingsFields);
  const coverageMatched = coverageDifferences.length === 0;
  const planDifferences = [];
  const fillDifferences = [];
  let matchedPlans = 0;
  let observedFillPairs = 0;
  if (coverageMatched) {
    for (const planTimestamp of new Set([...indicator.plans.keys(), ...strategy.plans.keys()])) {
      const left = indicator.plans.get(planTimestamp);
      const right = strategy.plans.get(planTimestamp);
      if (!left || !right) {
        planDifferences.push({ planTimestamp, field: "missing-plan", missingFrom: left ? "strategy" : "indicator" });
        continue;
      }
      const changes = fieldsDiff(left, right, planFields, { planTimestamp });
      planDifferences.push(...changes);
      if (changes.length) continue;
      matchedPlans += 1;
      const estimate = indicator.fills.get(planTimestamp);
      const emulator = strategy.fills.get(planTimestamp);
      if (!estimate && !emulator) continue;
      observedFillPairs += 1;
      if (!estimate || !emulator) {
        fillDifferences.push({ planTimestamp, field: "missing-fill", missingFrom: estimate ? "strategy" : "indicator" });
        continue;
      }
      fillDifferences.push(...fieldsDiff(estimate, emulator, fillFields, { planTimestamp }));
    }
  }
  return {
    coverageMatched,
    coverageDifferences,
    planParity: coverageMatched && indicator.plans.size + strategy.plans.size > 0 ? planDifferences.length === 0 : null,
    fillParity: coverageMatched && observedFillPairs > 0 ? fillDifferences.length === 0 : null,
    indicatorPlans: indicator.plans.size,
    strategyPlans: strategy.plans.size,
    matchedPlans,
    observedFillPairs,
    planDifferences,
    fillDifferences,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [indicator, strategy, ...extra] = process.argv.slice(2);
  if (!indicator || !strategy || extra.length) {
    console.error("Usage: node scripts/compare-single-target.mjs <indicator-log-or-csv> <strategy-log-or-csv>");
    process.exitCode = 2;
  } else {
    try {
      const result = compareSingleTargetCaptures(readDiagnosticInput(indicator), readDiagnosticInput(strategy));
      console.log(JSON.stringify(result, null, 2));
      if (result.planParity !== true || result.fillParity !== true) process.exitCode = 1;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }
}
