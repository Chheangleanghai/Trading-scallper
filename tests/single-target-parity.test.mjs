import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readDiagnosticInput } from "../scripts/analyze-signal-diagnostics.mjs";
import { compareSingleTargetCaptures } from "../scripts/compare-single-target.mjs";

const period = 300_000;
const firstLoadedBar = 1_800_000_000_000;
const settings = {
  scriptVersion: "0.9.0-single-target.1",
  symbol: "FOREXCOM:XAUUSD",
  timeframe: "5",
  firstLoadedBar,
  endObserved: firstLoadedBar + 40 * period,
  loadedBars: 40,
  entryMode: "Close",
  enabledModules: [false, false, false, false, true, false, false, false],
  session: "London",
  sessionFilter: true,
  stopMode: "Structure",
  minNetR: 1.2,
  modeledCommissionPct: 0.01,
  modeledSlippageTicks: 2,
  modeledSpreadTicks: 0,
  entryExpiryBars: 3,
  timeExitMinutes: 15,
  researchStart: null,
  researchEnd: null,
};

const plan = {
  scriptVersion: settings.scriptVersion,
  symbol: settings.symbol,
  timeframe: settings.timeframe,
  module: "E_DEMAND",
  planTimestamp: firstLoadedBar + 10 * period,
  setupTimestamp: firstLoadedBar + 8 * period,
  direction: 1,
  entryMode: settings.entryMode,
  entry: 4000,
  estimatedEntry: 4000.02,
  sl: 3997,
  tp: 4008,
  targetSource: "Confirmed swing high",
  netR: 1.87,
  executionAccepted: true,
};

const fill = {
  kind: "ENTRY_TRIGGERED",
  planTimestamp: plan.planTimestamp,
  observedAt: plan.planTimestamp + period,
  module: plan.module,
  fill: 4000.02,
};

const exit = { ...fill, kind: "TIME_EXIT", observedAt: fill.observedAt + 3 * period };
const settled = { openPosition: false, pendingOrder: false };

function capture({ plans = [plan], events = [fill], summary = {}, prefix = "" } = {}) {
  const line = (type, value) => `${prefix}SINGLE_TARGET_${type} ${JSON.stringify(value)}`;
  return [
    ...plans.map((value) => line("PLAN", value)),
    ...events.map((value) => line("EVENT", value)),
    line("SUMMARY", { ...settings, plans: plans.length, ...summary }),
  ].join("\n");
}

describe("single-target capture parity", () => {
  it("compares exact plans and fills from plain and timestamp-prefixed Pine Logs", () => {
    const result = compareSingleTargetCaptures(capture(), capture({ prefix: "2027-01-15 08:50:00 INFO " }));
    expect(result).toMatchObject({
      coverageMatched: true,
      planParity: true,
      fillParity: true,
      indicatorPlans: 1,
      strategyPlans: 1,
      matchedPlans: 1,
      planDifferences: [],
      fillDifferences: [],
    });
  });

  it("reports a changed take-profit as a plan difference", () => {
    const result = compareSingleTargetCaptures(capture(), capture({ plans: [{ ...plan, tp: 4007.5 }] }));
    expect(result.coverageMatched).toBe(true);
    expect(result.planParity).toBe(false);
    expect(result.planDifferences).toHaveLength(1);
  });

  it("compares the recorded M15 switch and requires alignment for filtered plans", () => {
    const aligned = [{ ...plan, confirmedM15Structure: plan.direction }];
    const off = capture({ plans: aligned, summary: { requireM15Structure: false } });
    const on = capture({ plans: aligned, summary: { requireM15Structure: true } });
    expect(compareSingleTargetCaptures(off, on).coverageDifferences).toEqual([
      { field: "requireM15Structure", indicator: false, strategy: true },
    ]);
    expect(compareSingleTargetCaptures(on, on).planParity).toBe(true);
    const opposing = capture({ plans: [{ ...plan, confirmedM15Structure: -plan.direction }], summary: { requireM15Structure: true } });
    expect(() => compareSingleTargetCaptures(on, opposing)).toThrow("invalid or out-of-context plan");
  });

  it("preserves matching plans when an emulator fill differs from the estimate", () => {
    const result = compareSingleTargetCaptures(capture(), capture({ events: [{ ...fill, fill: 4000.03 }] }));
    expect(result.planParity).toBe(true);
    expect(result.fillParity).toBe(false);
    expect(result.planDifferences).toEqual([]);
    expect(result.fillDifferences).toHaveLength(1);
  });

  it("distinguishes a missing plan from one side missing a fill for a matched plan", () => {
    const indicator = capture();
    const missingPlan = compareSingleTargetCaptures(indicator, capture({ plans: [], events: [] }));
    expect(missingPlan.planParity).toBe(false);
    expect(missingPlan.planDifferences).toHaveLength(1);
    expect(missingPlan.matchedPlans).toBe(0);

    const missingFill = compareSingleTargetCaptures(indicator, capture({ events: [] }));
    expect(missingFill.planParity).toBe(true);
    expect(missingFill.fillParity).toBe(false);
    expect(missingFill.fillDifferences).toHaveLength(1);
  });

  it("leaves parity undetermined for a valid empty run", () => {
    const empty = capture({ plans: [], events: [] });
    expect(compareSingleTargetCaptures(empty, empty)).toMatchObject({
      coverageMatched: true,
      planParity: null,
      fillParity: null,
      indicatorPlans: 0,
      strategyPlans: 0,
      matchedPlans: 0,
    });
    const unfilled = capture({ events: [] });
    expect(compareSingleTargetCaptures(unfilled, unfilled)).toMatchObject({ planParity: true, fillParity: null });
  });

  it("detects different chart coverage and trade settings even when all rows match", () => {
    for (const summary of [
      { firstLoadedBar: firstLoadedBar + period, loadedBars: settings.loadedBars - 1 },
      { minNetR: 1.3 },
      { enabledModules: [true, false, false, false, true, false, false, false] },
    ]) {
      expect(compareSingleTargetCaptures(capture(), capture({ summary }))).toMatchObject({
        coverageMatched: false,
        planParity: null,
        fillParity: null,
      });
    }
  });

  it("compares the terminal reason and observation independently of entry fills", () => {
    const indicator = capture({ events: [fill, exit], summary: settled });
    const altered = capture({ events: [fill, { ...exit, kind: "TARGET_HIT", observedAt: exit.observedAt + period }], summary: settled });
    expect(compareSingleTargetCaptures(indicator, indicator)).toMatchObject({
      fillParity: true, outcomeCoverageComplete: true, outcomeParity: true, observedOutcomePairs: 1,
    });
    const result = compareSingleTargetCaptures(indicator, altered);
    expect(result).toMatchObject({ fillParity: true, outcomeCoverageComplete: true, outcomeParity: false });
    expect(result.outcomeDifferences.map(({ field }) => field)).toEqual(["kind", "observedAt"]);
  });

  it("compares unfilled cancellations and flags incomplete or contradictory outcomes", () => {
    const cancel = { ...fill, kind: "ENTRY_CANCELLED", fill: null };
    const cancelled = capture({ events: [cancel], summary: settled });
    expect(compareSingleTargetCaptures(cancelled, cancelled)).toMatchObject({
      fillParity: null, outcomeCoverageComplete: true, outcomeParity: true,
    });
    const filled = capture({ events: [fill, exit], summary: settled });
    const missing = capture({ events: [fill], summary: settled });
    expect(compareSingleTargetCaptures(filled, missing)).toMatchObject({
      fillParity: true, outcomeCoverageComplete: false, outcomeParity: false,
      outcomeDifferences: [{ planTimestamp: plan.planTimestamp, field: "missing-outcome", missingFrom: "strategy" }],
    });
    expect(compareSingleTargetCaptures(missing, missing)).toMatchObject({
      fillParity: true, outcomeCoverageComplete: false, outcomeParity: null,
    });
    expect(() => compareSingleTargetCaptures(filled, capture({ events: [fill, cancel], summary: settled })))
      .toThrow(/cancellation conflicts with fill/);
    expect(() => compareSingleTargetCaptures(filled, capture({ events: [fill, exit, exit], summary: settled })))
      .toThrow(/duplicate outcome/);
    expect(() => compareSingleTargetCaptures(filled, capture({ events: [fill, { ...exit, observedAt: plan.planTimestamp }], summary: settled })))
      .toThrow(/exit conflicts with fill/);
  });

  it("passes the strict CLI check against the paired native CRT captures", () => {
    const directory = new URL("../reports/native-v090/single-target-paired-2026-11-29/", import.meta.url);
    const captures = ["indicator", "strategy"].map((kind) =>
      fileURLToPath(new URL(`${kind}-dec02-crt-nov06-27-paired-native.csv`, directory)));
    const script = fileURLToPath(new URL("../scripts/compare-single-target.mjs", import.meta.url));
    const strict = spawnSync(process.execPath, [script, "--require-outcomes", ...captures], { encoding: "utf8" });
    expect(strict.stderr).toBe("");
    expect(strict.status).toBe(0);
    expect(JSON.parse(strict.stdout)).toMatchObject({
      planParity: true, fillParity: true, outcomeCoverageComplete: true, outcomeParity: true, observedOutcomePairs: 6,
    });

    const older = ["indicator", "strategy"].map((kind) =>
      readFileSync(new URL(`${kind}-limit-native.csv`, directory), "utf8"));
    const differences = compareSingleTargetCaptures(...older);
    expect(differences).toMatchObject({ outcomeCoverageComplete: true, outcomeParity: false, observedOutcomePairs: 65 });
    expect(new Set(differences.outcomeDifferences.map(({ planTimestamp }) => planTimestamp)).size).toBe(17);
  });

  it("requires recorded CRT switches to match before reporting parity", () => {
    const active = capture({ summary: { crtDisplacement: true } });
    expect(compareSingleTargetCaptures(active, active).fillParity).toBe(true);
    for (const other of [capture(), capture({ summary: { crtDisplacement: false } })]) {
      const result = compareSingleTargetCaptures(active, other);
      expect(result).toMatchObject({ coverageMatched: false, planParity: null, fillParity: null });
      expect(result.coverageDifferences.map(({ field }) => field)).toEqual(["crtDisplacement"]);
    }
    expect(() => compareSingleTargetCaptures(active, capture({ summary: { crtDisplacement: "true" } })))
      .toThrow("invalid coverage or settings");
  });

  it("binds distinct versions to each audit parent and requires matching candle fingerprints", () => {
    const indicatorSource = "const string SCRIPT_VERSION = 'indicator-v1'\n";
    const strategySource = "const string SCRIPT_VERSION = 'strategy-v1'\n";
    const sources = { indicatorSource, strategySource };
    const researchStart = firstLoadedBar + 6 * period;
    const researchEnd = firstLoadedBar + 30 * period;
    const audit = (source, scriptVersion, overrides = {}) => {
      const base = capture({
        plans: [{ ...plan, scriptVersion }],
        events: [fill, exit],
        summary: { ...settled, researchStart, researchEnd, scriptVersion },
      });
      const coverage = {
        schema: "single-target-forward/v1", parentSha256: createHash("sha256").update(source).digest("hex"),
        symbol: settings.symbol, timeframe: settings.timeframe, researchStart, researchEnd,
        firstOpen: firstLoadedBar, lastClose: settings.endObserved,
        warmupBars: 6, warmupH1Bars: 0, windowBars: 24, afterBars: 10, digest: 83603, confirmationBodyAtr: 0.7,
        ...overrides,
      };
      return `${base}\nSINGLE_TARGET_COVERAGE ${JSON.stringify(coverage)}`;
    };
    const indicator = audit(indicatorSource, "indicator-v1");
    const strategy = audit(strategySource, "strategy-v1");
    expect(compareSingleTargetCaptures(indicator, strategy).coverageMatched).toBe(false);
    expect(compareSingleTargetCaptures(indicator, strategy, sources)).toMatchObject({
      candleCoverage: { matched: true }, scriptVersions: { indicator: "indicator-v1", strategy: "strategy-v1" },
      coverageMatched: true, planParity: true, fillParity: true, outcomeParity: true,
    });
    const different = audit(strategySource, "strategy-v1", { digest: 83604 });
    expect(compareSingleTargetCaptures(indicator, different, sources)).toMatchObject({
      candleCoverage: { matched: false }, coverageMatched: false, planParity: null, fillParity: null, outcomeParity: null,
      coverageDifferences: [{ scope: "candles", field: "digest" }],
    });
    expect(() => compareSingleTargetCaptures(indicator, strategy, { indicatorSource })).toThrow(/both Pine sources/);
    expect(() => compareSingleTargetCaptures(indicator, strategy, { ...sources, strategySource: strategySource + "\n" }))
      .toThrow(/coverage parent/);
    expect(() => compareSingleTargetCaptures(indicator, audit(strategySource, "strategy-v1", { windowBars: 25 }), sources))
      .toThrow(/invalid candle counts/);
    expect(() => compareSingleTargetCaptures(indicator, strategy.split("\n").slice(0, -1).join("\n"), sources))
      .toThrow(/needs exactly one record/);
  });

  it("reproduces the candle fingerprints and six historical outcomes from native runtime captures", () => {
    const directory = new URL("../reports/native-v090/single-target-paired-2026-11-29/", import.meta.url);
    const generator = fileURLToPath(new URL("../scripts/generate_single_target.py", import.meta.url));
    const parent = (mode) => execFileSync("python3", [generator, mode, "--parent-only"], { encoding: "utf8" });
    const [indicator, strategy] = ["indicator", "strategy"].map((kind) =>
      readDiagnosticInput(new URL(`${kind}-dec02-crt-candle-coverage-native.csv.gz`, directory)));
    expect(compareSingleTargetCaptures(indicator, strategy, {
      indicatorSource: parent("--audit-execution-panel"), strategySource: parent("--audit-crt-runtime"),
    })).toMatchObject({
      coverageMatched: true,
      candleCoverage: { matched: true, indicator: { digest: 27202653 } },
      planParity: true,
      fillParity: true,
      outcomeCoverageComplete: true,
      outcomeParity: true,
      matchedPlans: 6,
      observedFillPairs: 6,
      observedOutcomePairs: 6,
    });
  });

  it("rejects duplicate plans, duplicate fills, and incomplete captures", () => {
    for (const invalid of [
      capture({ plans: [plan, plan] }),
      capture({ events: [fill, fill] }),
      capture({ summary: { plans: 2 } }),
      capture().split("\n").slice(0, -1).join("\n"),
      capture().slice(0, -4),
    ]) {
      expect(() => compareSingleTargetCaptures(capture(), invalid)).toThrow();
    }
  });

  it("rejects a fill that cannot be joined to a plan", () => {
    const orphan = capture({ events: [{ ...fill, planTimestamp: plan.planTimestamp - period }] });
    expect(() => compareSingleTargetCaptures(capture(), orphan)).toThrow();
  });

  it("reconciles captured fills against the reported counts for each model", () => {
    const indicator = capture({ summary: { filledPlans: 1 } });
    const strategy = capture({ summary: { completedPositions: 0, openPosition: true } });
    expect(compareSingleTargetCaptures(indicator, strategy).fillParity).toBe(true);
    expect(() => compareSingleTargetCaptures(
      capture({ events: [], summary: { filledPlans: 1 } }),
      strategy,
    )).toThrow(/fill count/i);
    expect(() => compareSingleTargetCaptures(
      indicator,
      capture({ events: [], summary: { completedPositions: 1, openPosition: false } }),
    )).toThrow(/fill count/i);
  });

  it("limits the comparison to the declared historical boundary", () => {
    const nextLiveBar = {
      ...plan,
      planTimestamp: settings.endObserved + period,
      setupTimestamp: settings.endObserved - period,
    };
    const withLivePlan = `${capture()}\nSINGLE_TARGET_PLAN ${JSON.stringify(nextLiveBar)}`;
    expect(compareSingleTargetCaptures(capture(), withLivePlan)).toMatchObject({
      planParity: true,
      strategyPlans: 1,
    });
    const lateHistoricalRecord = `${capture()}\nSINGLE_TARGET_PLAN ${JSON.stringify(plan)}`;
    expect(() => compareSingleTargetCaptures(capture(), lateHistoricalRecord)).toThrow(/after capture summary/i);
  });
});
