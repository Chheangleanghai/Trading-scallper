import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { decodePineCapture, readCaptureRecord, readDiagnosticInput } from "./analyze-signal-diagnostics.mjs";

const markers = /\bSINGLE_TARGET_(SUMMARY|PLAN|EVENT) /;
const coverageMarker = /^(?:\[[^\r\n\]]+\]: )?SINGLE_TARGET_COVERAGE /;
const candleFields = ["firstOpen", "lastClose", "warmupBars", "warmupH1Bars", "windowBars", "afterBars", "digest", "confirmationBodyAtr"];
const contextFields = ["scriptVersion", "symbol", "timeframe", "entryMode"];
const settingsFields = [
  ...contextFields, "firstLoadedBar", "endObserved", "loadedBars", "enabledModules",
  "session", "sessionFilter", "stopMode", "minNetR", "modeledCommissionPct",
  "modeledSlippageTicks", "modeledSpreadTicks", "entryExpiryBars", "timeExitMinutes",
  "researchStart", "researchEnd", "crtDisplacement", "requireM15Structure",
];
const planFields = ["module", "setupTimestamp", "direction", "entry", "estimatedEntry", "sl", "tp", "targetSource", "netR", "executionAccepted", "confirmedM15Structure"];
const fillFields = ["fill", "observedAt"];
const outcomeFields = ["kind", "observedAt"];
const outcomeKinds = new Set(["TARGET_HIT", "STOP_LOSS_HIT", "TIME_EXIT", "TRADE_CLOSED", "ENTRY_CANCELLED"]);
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
    integer(summary.entryExpiryBars, 1) && integer(summary.timeExitMinutes) && validWindow &&
    (summary.crtDisplacement === undefined || typeof summary.crtDisplacement === "boolean") &&
    (summary.requireM15Structure === undefined || typeof summary.requireM15Structure === "boolean");
}

function validPlan(plan, summary) {
  const ordered = (entry) => plan.direction * (entry - plan.sl) > 0 && plan.direction * (plan.tp - entry) > 0;
  const m15Valid = summary.requireM15Structure === undefined
    ? plan.confirmedM15Structure === undefined
    : [-1, 0, 1].includes(plan.confirmedM15Structure) &&
      (!summary.requireM15Structure || plan.confirmedM15Structure === plan.direction);
  return contextFields.every((field) => plan[field] === summary[field]) &&
    named(plan.module) && named(plan.targetSource) && [1, -1].includes(plan.direction) &&
    integer(plan.planTimestamp, summary.firstLoadedBar + 1) && plan.planTimestamp <= summary.endObserved &&
    integer(plan.setupTimestamp, summary.firstLoadedBar + 1) && plan.setupTimestamp <= plan.planTimestamp &&
    ["entry", "estimatedEntry", "sl", "tp", "netR"].every((field) => number(plan[field]) && plan[field] > 0) &&
    ordered(plan.entry) && ordered(plan.estimatedEntry) && typeof plan.executionAccepted === "boolean" && m15Valid;
}

export function indexSingleTargetCapture(text, side, { includeOutcomes = false } = {}) {
  const plans = new Map();
  const fills = new Map();
  const outcomes = new Map();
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
    const isPlan = match[1] === "PLAN";
    const isFill = record.kind === "ENTRY_TRIGGERED";
    if (!isPlan && !isFill && !(includeOutcomes && outcomeKinds.has(record.kind))) continue;
    const rows = isPlan ? plans : isFill ? fills : outcomes;
    const recordType = isPlan || isFill ? match[1] : "outcome";
    requireRecord(!rows.has(record.planTimestamp), `${location}: duplicate ${recordType} for plan ${record.planTimestamp}`);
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
  let recordedExits = 0;
  for (const outcome of outcomes.values()) {
    const plan = plans.get(outcome.planTimestamp);
    requireRecord(plan?.executionAccepted && plan.module === outcome.module &&
      integer(outcome.observedAt, plan.planTimestamp) && outcome.observedAt <= summary.endObserved,
      `${side}: invalid outcome for plan ${outcome.planTimestamp}`);
    const fill = fills.get(outcome.planTimestamp);
    if (outcome.kind === "ENTRY_CANCELLED") {
      requireRecord(!fill && outcome.fill === null, `${side}: cancellation conflicts with fill for plan ${outcome.planTimestamp}`);
    } else {
      requireRecord(fill && outcome.fill === fill.fill && outcome.observedAt >= fill.observedAt,
        `${side}: exit conflicts with fill for plan ${outcome.planTimestamp}`);
      recordedExits += 1;
    }
  }
  const outcomeCoverageComplete = includeOutcomes &&
    typeof summary.openPosition === "boolean" && typeof summary.pendingOrder === "boolean" &&
    recordedExits + Number(summary.openPosition) === fills.size &&
    outcomes.size + Number(summary.openPosition) + Number(summary.pendingOrder) ===
      [...plans.values()].filter((plan) => plan.executionAccepted).length;
  return { summary, plans, fills, outcomes, outcomeCoverageComplete };
}

function fieldsDiff(left, right, fields, context = {}) {
  return fields.filter((field) => !equal(left[field], right[field])).map((field) => ({
    ...context, field, indicator: left[field], strategy: right[field],
  }));
}

export function readSingleTargetCandleCoverage(text, summary, source, side) {
  const scriptVersion = /^const string SCRIPT_VERSION = '([^']+)'\r?$/m.exec(source)?.[1];
  requireRecord(scriptVersion === summary.scriptVersion, `${side}: capture does not match the supplied script version`);
  const sha256 = createHash("sha256").update(source).digest("hex");
  const coverage = readCaptureRecord(text, `${side} candle coverage`, coverageMarker);
  requireRecord(coverage.schema === "single-target-forward/v1" && coverage.parentSha256 === sha256,
    `${side}: coverage parent does not match the supplied Pine source`);
  requireRecord(summary.researchStart !== null &&
    ["symbol", "timeframe", "researchStart", "researchEnd"].every((field) => coverage[field] === summary[field]) &&
    coverage.firstOpen === summary.firstLoadedBar && coverage.lastClose === summary.endObserved,
    `${side}: candle coverage bounds or chart do not match the summary`);
  const { warmupBars, warmupH1Bars, windowBars, afterBars, digest, confirmationBodyAtr } = coverage;
  requireRecord([warmupBars, warmupH1Bars, windowBars, afterBars, digest].every((value) => integer(value)) &&
    windowBars > 0 && warmupH1Bars <= warmupBars && warmupBars + windowBars + afterBars === summary.loadedBars &&
    digest < 2147483647 && number(confirmationBodyAtr) && confirmationBodyAtr > 0,
    `${side}: invalid candle counts, fingerprint or confirmation body ATR`);
  return coverage;
}

export function compareSingleTargetCaptures(indicatorText, strategyText, { indicatorSource, strategySource } = {}) {
  const compareCandles = indicatorSource !== undefined || strategySource !== undefined;
  requireRecord(!compareCandles || (named(indicatorSource) && named(strategySource)),
    "Candle verification requires both Pine sources");
  const indicator = indexSingleTargetCapture(indicatorText, "indicator", { includeOutcomes: true });
  const strategy = indexSingleTargetCapture(strategyText, "strategy", { includeOutcomes: true });
  const comparedSettings = compareCandles ? settingsFields.filter((field) => field !== "scriptVersion") : settingsFields;
  const coverageDifferences = fieldsDiff(indicator.summary, strategy.summary, comparedSettings);
  let candleCoverage;
  if (compareCandles) {
    const left = readSingleTargetCandleCoverage(indicatorText, indicator.summary, indicatorSource, "indicator");
    const right = readSingleTargetCandleCoverage(strategyText, strategy.summary, strategySource, "strategy");
    const mismatches = fieldsDiff(left, right, candleFields, { scope: "candles" });
    coverageDifferences.push(...mismatches);
    candleCoverage = { matched: mismatches.length === 0, indicator: left, strategy: right };
  }
  const coverageMatched = coverageDifferences.length === 0;
  const planDifferences = [];
  const fillDifferences = [];
  const outcomeDifferences = [];
  let matchedPlans = 0;
  let observedFillPairs = 0;
  let observedOutcomePairs = 0;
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
      const estimateOutcome = indicator.outcomes.get(planTimestamp);
      const emulatorOutcome = strategy.outcomes.get(planTimestamp);
      if (estimateOutcome || emulatorOutcome) {
        observedOutcomePairs += 1;
        if (estimateOutcome && emulatorOutcome) {
          outcomeDifferences.push(...fieldsDiff(estimateOutcome, emulatorOutcome, outcomeFields, { planTimestamp }));
        } else {
          outcomeDifferences.push({ planTimestamp, field: "missing-outcome", missingFrom: estimateOutcome ? "strategy" : "indicator" });
        }
      }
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
  const outcomeCoverageComplete = coverageMatched && indicator.outcomeCoverageComplete && strategy.outcomeCoverageComplete;
  return {
    coverageMatched,
    coverageDifferences,
    ...(candleCoverage && { candleCoverage, scriptVersions: {
      indicator: indicator.summary.scriptVersion, strategy: strategy.summary.scriptVersion,
    } }),
    planParity: coverageMatched && indicator.plans.size + strategy.plans.size > 0 ? planDifferences.length === 0 : null,
    fillParity: coverageMatched && observedFillPairs > 0 ? fillDifferences.length === 0 : null,
    outcomeCoverageComplete,
    outcomeParity: coverageMatched && observedOutcomePairs > 0 ? outcomeDifferences.length === 0 : null,
    indicatorPlans: indicator.plans.size,
    strategyPlans: strategy.plans.size,
    matchedPlans,
    observedFillPairs,
    observedOutcomePairs,
    outcomeDifferences,
    planDifferences,
    fillDifferences,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        "require-outcomes": { type: "boolean" },
        "indicator-source": { type: "string" },
        "strategy-source": { type: "string" },
      },
    });
    requireRecord(positionals.length === 2,
      "Usage: node scripts/compare-single-target.mjs [--require-outcomes] [--indicator-source <pine> --strategy-source <pine>] <indicator-log-or-csv> <strategy-log-or-csv>");
    const [indicator, strategy] = positionals;
    const indicatorSource = values["indicator-source"];
    const strategySource = values["strategy-source"];
    const result = compareSingleTargetCaptures(readDiagnosticInput(indicator), readDiagnosticInput(strategy), {
      indicatorSource: indicatorSource === undefined ? undefined : readFileSync(indicatorSource, "utf8"),
      strategySource: strategySource === undefined ? undefined : readFileSync(strategySource, "utf8"),
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.planParity !== true || result.fillParity !== true ||
      (values["require-outcomes"] && (!result.outcomeCoverageComplete || result.outcomeParity !== true))) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
