import { describe, expect, it } from "vitest";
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
