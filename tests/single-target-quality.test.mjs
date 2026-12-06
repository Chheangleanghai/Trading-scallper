import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { decodePineCapture } from "../scripts/analyze-signal-diagnostics.mjs";
import { analyzeForexcomNativeSpread, analyzeForexcomSpreadStress, analyzeSingleTargetQuality, analyzeSingleTargetReach, compareSingleTargetHoldingLimits, compareSingleTargetThresholds, scorecardSingleTargetDecember, scorecardSingleTargetDecemberContinuation } from "../scripts/analyze-single-target-quality.mjs";

const start = 1_793_574_000_000;
const context = {
  scriptVersion: "0.9.0-single-target.1",
  symbol: "FOREXCOM:XAUUSD",
  timeframe: "5",
  entryMode: "Close",
};
const settings = {
  ...context,
  accountCurrency: "USD",
  firstLoadedBar: start,
  endObserved: start + 12_000_000,
  loadedBars: 40,
  enabledModules: Array(8).fill(true),
  session: "London",
  sessionFilter: true,
  stopMode: "Structure",
  minNetR: 2.2,
  modeledCommissionPct: 0.01,
  modeledSlippageTicks: 2,
  modeledSpreadTicks: 0,
  entryExpiryBars: 3,
  timeExitMinutes: 15,
  researchStart: null,
  researchEnd: null,
  maxDrawdown: 12,
  openPosition: false,
  pendingOrder: false,
  fillsOutsideRisk: 0,
};

function planAt(index, fields = {}) {
  const planTimestamp = start + index * 1_200_000;
  return {
    ...context, planTimestamp, setupTimestamp: planTimestamp - 300_000, module: "A_SWEEP_MSS_FVG", direction: 1,
    entry: 100, estimatedEntry: 100.02, sl: 99, tp: 103, netR: 2.4, targetSource: "Confirmed swing high",
    executionAccepted: true, ...fields,
  };
}

function positionFor(plan, net, commission, fields = {}) {
  return {
    planTimestamp: plan.planTimestamp, setupTimestamp: plan.setupTimestamp, module: plan.module, direction: plan.direction,
    entryTime: plan.planTimestamp, exitTime: plan.planTimestamp + 900_000, finalExit: "TIME_EXIT",
    plannedEntry: plan.entry, actualEntry: plan.estimatedEntry, exitPrice: 101, sl: plan.sl, target: plan.tp,
    initialQty: 10, exitRows: 1, accountCurrency: "USD", net, commission, ...fields,
  };
}

const sum = (rows, field) => rows.reduce((result, row) => result + row[field], 0);
const record = (name, row) => `SINGLE_TARGET_${name} ${JSON.stringify(row)}`;

function capture(plans, positions, overrides = {}) {
  return [
    ...plans.map((plan) => record("PLAN", plan)),
    ...positions.map((position) => record("POSITION", position)),
    record("SUMMARY", {
      ...settings, plans: plans.length, rejectedSizes: plans.filter((plan) => !plan.executionAccepted).length,
      completedPositions: positions.length, winningPositions: positions.filter((position) => position.net > 0).length,
      exitRows: sum(positions, "exitRows"), netPnl: sum(positions, "net"),
      commissionsInExitRows: sum(positions, "commission"), ...overrides,
    }),
  ].join("\n");
}

it("computes win rate and expectancy from closed positions and charges commission once", () => {
  const plans = [planAt(1), planAt(2), planAt(3), planAt(4), planAt(5, { executionAccepted: false })];
  const positions = [positionFor(plans[0], 5, 1.25, { finalExit: "TARGET_HIT" }), positionFor(plans[1], -3, 1.25), positionFor(plans[2], 0, 1)];
  const text = capture(plans, positions, { pendingOrder: true });
  const csv = ["Date,Message", ...text.split("\n").map((line) => `2026-11-02,"${line.replaceAll('"', '""')}"`)].join("\r\n");
  const result = analyzeSingleTargetQuality(csv);
  expect(result.settings).toMatchObject({ symbol: "FOREXCOM:XAUUSD", minNetR: 2.2, modeledCommissionPct: 0.01 });
  expect(result.counts).toMatchObject({ plans: 5, acceptedPlans: 4, rejectedPlans: 1, closedPositions: 3, openPositions: 0, pendingOrders: 1, unfilledPlans: 0 });
  expect(result.performance).toMatchObject({
    wins: 1, losses: 1, breakevens: 1, targetExits: 1, winRate: 1 / 3, netPnl: 2, netExpectancy: 2 / 3,
    closedCommission: 3.5, commissionsInExitRows: 3.5, maxDrawdown: 12,
  });
  expect(result.performance.winRateWilson95IID.lower).toBeCloseTo(0.06149);
  expect(result.performance.winRateWilson95IID.upper).toBeCloseTo(0.79234);
});

it("groups weekly outcomes by the plan's UTC Monday, even if the exit is in the next week", () => {
  const sunday = Date.parse("2026-11-08T23:55:00Z");
  const monday = Date.parse("2026-11-09T00:05:00Z");
  const plans = [sunday, monday].map((planTimestamp) => planAt(1, { planTimestamp, setupTimestamp: planTimestamp - 300_000 }));
  const positions = [positionFor(plans[0], -3, 1), positionFor(plans[1], 5, 1, { finalExit: "TARGET_HIT" })];
  const summary = analyzeSingleTargetQuality(capture(plans, positions, { endObserved: monday + 1_200_000 }));
  expect(summary.weeksByPlanUtc).toEqual([
    { weekStartUtc: "2026-11-02", closedPositions: 1, wins: 0, losses: 1, targetExits: 0, timeExits: 1, stopExits: 0, netPnl: -3 },
    { weekStartUtc: "2026-11-09", closedPositions: 1, wins: 1, losses: 0, targetExits: 1, timeExits: 0, stopExits: 0, netPnl: 5 },
  ]);
});

it("charges one extra round-trip spread at the original size and keeps zero-profit trades out of the wins", () => {
  const plans = [planAt(1), planAt(2)];
  const positions = [positionFor(plans[0], 5, 1.5), positionFor(plans[1], -1, 1)];
  const report = analyzeForexcomSpreadStress(capture(plans, positions));
  expect(report.netBreakEvenSpread).toBe(0.20);
  expect(report.scenarios).toEqual([
    { roundTripSpread: 0, extraCost: 0, netPnl: 4, wins: 1, winRate: 0.5, priorPlansMeetingFloor: 2 },
    { roundTripSpread: 0.20, extraCost: 4, netPnl: 0, wins: 1, winRate: 0.5, priorPlansMeetingFloor: 0 },
    { roundTripSpread: 0.50, extraCost: 10, netPnl: -6, wins: 0, winRate: 0, priorPlansMeetingFloor: 0 },
    { roundTripSpread: 1, extraCost: 20, netPnl: -16, wins: 0, winRate: 0, priorPlansMeetingFloor: 0 },
  ]);
  expect(() => analyzeForexcomSpreadStress(capture(plans, positions, { modeledSpreadTicks: 1 }))).toThrow(/zero modeled spread/);
});

it("charges the native rerun's logged allowance only to completed positions", () => {
  const plans = [planAt(1), planAt(2), planAt(3, { executionAccepted: false })];
  const positions = [positionFor(plans[0], 4.5, 1), positionFor(plans[1], 5, 1.25)];
  const log = capture(plans, positions, { modeledSpreadTicks: 50, crtDisplacement: true });
  const events = positions.map((position) => record("EVENT", {
    kind: "ENTRY_TRIGGERED", planTimestamp: position.planTimestamp, module: position.module,
    observedAt: position.entryTime + 300_000, fill: position.actualEntry,
  }));
  const result = analyzeForexcomNativeSpread([...events, log].join("\n"));
  expect(result.crtDisplacement).toBe(true);
  expect(result.counts).toMatchObject({ rejectedPlans: 1, closedPositions: 2 });
  expect(result.emulatorPerformance).toMatchObject({ netPnl: 9.5, wins: 2, closedCommission: 2.25 });
  expect(result.spreadAdjustment).toEqual({ roundTripSpreadPerUnit: 0.5, totalCost: 10, netPnl: -0.5, wins: 0, losses: 1, breakevens: 1, winRate: 0 });
  expect(result.trades.map(({ netAfterSpread }) => netAfterSpread)).toEqual([-0.5, 0]);
  expect(() => analyzeForexcomNativeSpread(log)).toThrow(/captured fill count/);
});

const weekOne = new URL("../reports/native-v090/single-target-week-one-2026-12-06/", import.meta.url);
const decemberOnly = new URL("../reports/native-v090/single-target-december-only-2026-12-06/", import.meta.url);
const decemberLog = (name) => readFileSync(new URL(name, weekOne), "utf8");
const preCoveragePine = (experiment) => execFileSync("python3", [
  fileURLToPath(new URL("../scripts/generate_single_target.py", import.meta.url)), experiment, "--parent-only",
], { encoding: "utf8" });

it("scores completed December positions and binds the reports to the archived sources", () => {
  const source = preCoveragePine("--audit-closer-target-runtime");
  const spreadLog = decemberLog("dec01-22-checkpoint-spread-20-native.csv");
  const pressured = scorecardSingleTargetDecember(spreadLog, { source });
  expect(pressured).toMatchObject({
    performanceModel: "TRADINGVIEW_BROKER_EMULATOR",
    status: "CHECKPOINT",
    historicalCutoffUtc: "2026-12-04T22:00:00.000Z",
    recordedCoverage: { windowBars: 1092, digest: 1676296023 },
    counts: { closedPositions: 1 },
    emulatorPerformance: { wins: 1, netPnl: 16.6486776 },
    spreadAdjustment: { wins: 1, totalCost: 0.48, netPnl: 16.1686776 },
  });
  expect(() => scorecardSingleTargetDecember(spreadLog)).toThrow(/requires the exact pre-coverage Pine source/);
  expect(() => scorecardSingleTargetDecember(spreadLog, { source: source + "\n" })).toThrow(/coverage parent/);

  const frozenSource = preCoveragePine("--audit-crt-runtime");
  const empty = scorecardSingleTargetDecember(decemberLog("frozen-3r-crt-on-native.csv"), { source: frozenSource });
  expect(empty.counts.closedPositions).toBe(0);
  expect(empty.emulatorPerformance.winRate).toBeNull();
  expect(empty.spreadAdjustment.winRate).toBeNull();
});

it("rejects pre-December admission and stale pre-window positions in a December report", () => {
  const source = preCoveragePine("--audit-closer-target-runtime");
  const oldLog = decemberLog("nov16-23-spread-0-native.csv");
  expect(() => scorecardSingleTargetDecember(oldLog, { source })).toThrow(/requires admission from December 1/);
  const messages = decodePineCapture(decemberLog("dec01-22-checkpoint-spread-20-native.csv"));
  const stalePosition = messages.replace(/"planTimestamp":\d+/g, '"planTimestamp":1796079600000');
  expect(() => scorecardSingleTargetDecember(stalePosition, { source })).toThrow(/Invalid or out-of-context plan/);
});

it("retains settled December wins when another position is still open at the checkpoint", () => {
  const researchStart = Date.parse("2026-12-01T00:00:00Z");
  const researchEnd = Date.parse("2026-12-22T00:00:00Z");
  const endObserved = researchStart + 3_600_000;
  const [closed, open] = [300_000, 3_300_000].map((offset) => planAt(1, {
    planTimestamp: researchStart + offset, setupTimestamp: researchStart + offset - 300_000,
  }));
  const position = positionFor(closed, 5, 1);
  const fills = [closed, open].map((plan) => record("EVENT", {
    kind: "ENTRY_TRIGGERED", planTimestamp: plan.planTimestamp, module: plan.module,
    observedAt: plan.planTimestamp + 300_000, fill: plan.estimatedEntry,
  }));
  const exit = record("EVENT", {
    kind: "TIME_EXIT", planTimestamp: closed.planTimestamp, module: closed.module,
    observedAt: position.exitTime, fill: position.actualEntry,
  });
  const log = [...fills, exit, capture([closed, open], [position], {
    researchStart, researchEnd, endObserved, openPosition: true, modeledSpreadTicks: 20,
  })].join("\n");
  expect(scorecardSingleTargetDecember(log)).toMatchObject({
    counts: { closedPositions: 1, openPositions: 1 },
    spreadAdjustment: { wins: 1, winRate: 1, netPnl: 3 },
  });
  expect(() => analyzeForexcomNativeSpread(log)).toThrow(/single-exit capture/);
});

it("reconciles the four matched December holding and target variants", () => {
  const source = preCoveragePine("--audit-closer-target-runtime");
  for (const [name, hold, closer, outcome, net] of [
    ["hold-15-structural", 15, false, "TIME_EXIT", 16.1686776],
    ["hold-30-structural", 30, false, "TARGET_HIT", 42.1340808],
    ["hold-45-structural", 45, false, "TARGET_HIT", 42.1340808],
    ["hold-15-closer", 15, true, "TIME_EXIT", 16.1686776],
  ]) {
    const log = readFileSync(new URL(`${name}-native.csv`, decemberOnly), "utf8");
    const result = scorecardSingleTargetDecember(log, { source });
    expect(result).toMatchObject({
      status: "CHECKPOINT", useCloserTarget: closer,
      settings: { timeExitMinutes: hold, minNetR: 1.2, modeledSpreadTicks: 20 },
      recordedCoverage: { digest: 1676296023 },
      counts: { closedPositions: 1, openPositions: 0, pendingOrders: 0 },
      spreadAdjustment: { wins: 1, winRate: 1, totalCost: 0.48 },
      trades: [{ module: "B_CRT", planTimestamp: 1796289900000, finalExit: outcome }],
    });
    expect(result.spreadAdjustment.netPnl).toBeCloseTo(net, 8);
  }
});

it("holds the continuation score open for the December 7 start and rejects mismatched native variants", () => {
  const source = preCoveragePine("--audit-closer-target-runtime");
  const [short, long, tooLong, closer] = ["15-structural", "30-structural", "45-structural", "15-closer"]
    .map((name) => readFileSync(new URL(`hold-${name}-native.csv`, decemberOnly), "utf8"));
  const result = scorecardSingleTargetDecemberContinuation(short, long, { source });
  const waiting = { plans: 0, excludedEarlierPlans: 1, closedPositions: 0, spreadAdjustment: { winRate: null, netPnl: 0 } };
  expect(result).toMatchObject({
    status: "WAITING_FOR_WINDOW",
    historicalCutoffUtc: "2026-12-04T22:00:00.000Z",
    hold15: waiting,
    hold30: waiting,
  });
  expect(() => scorecardSingleTargetDecemberContinuation(short, tooLong, { source })).toThrow(/unexpected timeExitMinutes/);
  expect(() => scorecardSingleTargetDecemberContinuation(closer, long, { source })).toThrow(/unexpected useCloserTarget/);
  expect(() => scorecardSingleTargetDecemberContinuation(short, long, { source: source + "\n" })).toThrow(/coverage parent/);
  const conflictingDigest = decodePineCapture(long).replace('"digest":1676296023', '"digest":1676296024');
  expect(() => scorecardSingleTargetDecemberContinuation(short, conflictingDigest, { source })).toThrow(/coverage mismatch: digest/);
});

it("scores by plan time across the continuation boundary and waits for unsettled orders", () => {
  const source = preCoveragePine("--audit-closer-target-runtime");
  const researchStart = Date.parse("2026-12-01T00:00:00Z");
  const researchEnd = Date.parse("2026-12-22T00:00:00Z");
  const startScoring = Date.parse("2026-12-07T00:00:00Z");
  const step = 300_000;
  const planFields = { scriptVersion: "0.9.0-closer-target.1", structuralTarget: 103, structuralNetR: 2.4 };
  const at = (planTimestamp) => planAt(1, { ...planFields, planTimestamp, setupTimestamp: planTimestamp - step });
  const [oldPlan, newPlan] = [at(startScoring - step), at(startScoring)];
  const endObserved = researchEnd + step;
  const caseLog = (timeExitMinutes, newNet, unresolved = null) => {
    const plans = [oldPlan, newPlan];
    const positions = [positionFor(oldPlan, 20, 1), positionFor(newPlan, newNet, 1)];
    const events = [];
    const addFill = (plan) => events.push(record("EVENT", {
      kind: "ENTRY_TRIGGERED", planTimestamp: plan.planTimestamp, module: plan.module,
      observedAt: plan.planTimestamp + step, fill: plan.estimatedEntry,
    }));
    for (const [index, plan] of plans.entries()) {
      addFill(plan);
      events.push(record("EVENT", {
        kind: "TIME_EXIT", planTimestamp: plan.planTimestamp, module: plan.module,
        observedAt: positions[index].exitTime, fill: plan.estimatedEntry,
      }));
    }
    if (unresolved !== null) {
      // A plan at the final admitted close can settle on a post-window candle.
      const last = at(researchEnd - step);
      plans.push(last);
      if (unresolved === "open") addFill(last);
    }
    const coverage = {
      schema: "single-target-forward/v1", parentSha256: createHash("sha256").update(source).digest("hex"),
      symbol: settings.symbol, timeframe: settings.timeframe, researchStart, researchEnd,
      firstOpen: start, lastClose: endObserved, warmupBars: 1200, warmupH1Bars: 100,
      confirmationBodyAtr: 0.7, windowBars: 1500, afterBars: 1, digest: 1,
    };
    return [...events, capture(plans, positions, {
      scriptVersion: planFields.scriptVersion, researchStart, researchEnd, timeExitMinutes, endObserved, loadedBars: 2701,
      minNetR: 1.2, crtDisplacement: true, useCloserTarget: false, modeledSpreadTicks: 20,
      openPosition: unresolved === "open", pendingOrder: unresolved === "pending",
    }), record("COVERAGE", coverage)].join("\n");
  };
  const checkpoint = scorecardSingleTargetDecemberContinuation(caseLog(15, 5, "open"), caseLog(30, 1, "pending"), { source });
  expect(checkpoint).toMatchObject({
    status: "IN_PROGRESS",
    allOrdersSettled: false,
    hold15: { plans: 2, closedPositions: 1, openPositionPlanTimestamps: [researchEnd - step],
      emulatorNetPnl: 5, spreadAdjustment: { wins: 1, winRate: 1, netPnl: 3 } },
    hold30: { plans: 2, closedPositions: 1, pendingOrderPlanTimestamps: [researchEnd - step],
      emulatorNetPnl: 1, spreadAdjustment: { wins: 0, winRate: 0, netPnl: -1 } },
  });
  const settled = scorecardSingleTargetDecemberContinuation(caseLog(15, 5), caseLog(30, 1), { source });
  expect(settled).toMatchObject({ status: "SETTLED", allOrdersSettled: true, hold15: { closedPositions: 1, excludedEarlierPlans: 1 } });
  expect(settled.hold15.trades[0].planTimestamp).toBe(startScoring);
});

it("restores percentage entry commission before comparing native excursion to the feasible net target", () => {
  const long = planAt(1, { direction: 1, entry: 4000, estimatedEntry: 4000, sl: 3998, tp: 4015, netR: 4 });
  const short = planAt(2, { direction: -1, entry: 4000, estimatedEntry: 4000, sl: 4002, tp: 3985, netR: 4 });
  const audit = { grossRunup: 88.6, tickSize: 0.01, pointValue: 1, quoteCurrency: "USD", closedQty: 10 };
  const positions = [
    positionFor(long, 5, 8.001, { exitPrice: 4001, ...audit }),
    positionFor(short, 5, 7.999, { exitPrice: 3999, ...audit }),
  ];
  const measured = analyzeSingleTargetReach(capture([long, short], positions, { minNetR: 3 }));
  expect(measured.reachedClosestTarget).toBe(1);
  expect(measured.outcomes[0].closestModeledTarget).toBeCloseTo(4009.27, 8);
  expect(measured.outcomes[0].gapToClosestTarget).toBeCloseTo(0.01, 8);
  expect(measured.outcomes[0].grossBestPrice).toBeCloseTo(4009.26, 8);
  expect(measured.outcomes[0].grossBestR).toBeCloseTo(4.63, 8);
  expect(measured.outcomes[0]).toMatchObject({ holdMinutes: 15, touchedStructuralPrice: false, actualExit: "TIME_EXIT" });
  expect(measured.outcomes[0].gapToStructuralPrice).toBeCloseTo(5.74, 8);
  expect(measured.outcomes[0].bestModeledNetR).toBeCloseTo(2.999, 2);
  expect(measured.outcomes[1].closestModeledTarget).toBeCloseTo(3990.74, 8);
  expect(measured.outcomes[1].reachedClosestTarget).toBe(true);
  expect(measured.performance.targetExits).toBe(0);
  expect(measured.performance.timeExits).toBe(2);
  expect(measured.touchedStructuralPrice).toBe(0);
  const spread = analyzeSingleTargetReach(capture([long, short], positions, { minNetR: 3, modeledSpreadTicks: 20 }));
  expect(spread.outcomes[0].bestModeledNetR).toBeLessThan(measured.outcomes[0].bestModeledNetR);
  expect(() => analyzeSingleTargetReach(capture([long], [positionFor(long, 5, 1)]))).toThrow(/audit fields/);
  expect(() => analyzeSingleTargetReach(capture([long], [{ ...positions[0], quoteCurrency: "EUR" }]))).toThrow(/audit fields/);
  expect(() => analyzeSingleTargetReach(capture([long], [{ ...positions[0], grossRunup: 88.63 }])))
    .toThrow(/does not reconcile to a price tick/);
});

it("treats a zero native excursion as a bound rather than a confirmed touch", () => {
  const long = planAt(1, { direction: 1, entry: 4000, estimatedEntry: 4000, sl: 3998, tp: 4015, netR: 4 });
  const position = positionFor(long, -1, 200, {
    exitPrice: 3999, grossRunup: 0, tickSize: 0.01, pointValue: 1, quoteCurrency: "USD", closedQty: 10,
  });
  const measured = analyzeSingleTargetReach(capture([long], [position], { minNetR: 3 }));
  expect(measured).toMatchObject({
    reachedClosestTarget: 0,
    indeterminateTargetReach: 1,
    outcomes: [{ bestPriceIsUpperBound: true, reachedClosestTarget: null }],
  });
});

it("only compares higher thresholds on the same captured settings and bar coverage", () => {
  const plan = planAt(1, { netR: 3.1 });
  const positions = [positionFor(plan, 5, 1)];
  const control = capture([plan], positions);
  const candidate = capture([plan], positions, { minNetR: 3 });
  expect(compareSingleTargetThresholds(control, candidate).candidate.settings.minNetR).toBe(3);
  expect(() => compareSingleTargetThresholds(candidate, control)).toThrow(/higher minimum/);
  expect(() => compareSingleTargetThresholds(control, capture([plan], positions, { minNetR: 3, loadedBars: 39 })))
    .toThrow(/mismatch: loadedBars/);
  expect(() => compareSingleTargetThresholds(control, capture([plan], positions, { minNetR: 3, modeledSlippageTicks: 3 })))
    .toThrow(/mismatch: modeledSlippageTicks/);
});

it("compares the 15 and 30 minute reruns and pairs only exact matching closed plans", () => {
  const both = planAt(1);
  const changed = planAt(2);
  const shortOnly = planAt(3);
  const longOnly = planAt(4);
  const closesInShort = planAt(5);
  const closesInLong = planAt(6);
  const short = capture([both, changed, shortOnly, closesInShort, closesInLong], [
    positionFor(both, -3, 1),
    positionFor(changed, 2, 1),
    positionFor(shortOnly, -2, 1),
    positionFor(closesInShort, 1, 1),
  ]);
  const longerChanged = { ...changed, tp: 104 };
  const long = capture([both, longerChanged, longOnly, closesInShort, closesInLong], [
    positionFor(both, 4, 1.2, { exitTime: both.planTimestamp + 1_800_000, initialQty: 8, finalExit: "TARGET_HIT" }),
    positionFor(longerChanged, 3, 1),
    positionFor(longOnly, -1, 1),
    positionFor(closesInLong, 2, 1),
  ], { timeExitMinutes: 30 });
  const result = compareSingleTargetHoldingLimits(short, long);
  expect(result.short.settings.timeExitMinutes).toBe(15);
  expect(result.long.settings.timeExitMinutes).toBe(30);
  expect(result.short.performance.netPnl).toBe(-2);
  expect(result.long.performance.netPnl).toBe(8);
  expect(result.matchingPlans).toMatchObject({
    exactPlans: 3, changedAtSameTimestamp: 1, shortOnlyPlans: 1, longOnlyPlans: 1,
    closedInBoth: 1, closedOnlyInShort: 1, closedOnlyInLong: 1, pairedNetPnlDelta: 7,
    outcomes: [{
      planTimestamp: both.planTimestamp, module: both.module, direction: 1, shortNetPnl: -3, longNetPnl: 4,
      netPnlDelta: 7, holdMinutesDelta: 15, shortExit: "TIME_EXIT", longExit: "TARGET_HIT", sameEntry: true, sameSize: false,
    }],
  });
});

it("requires only the holding limit to change and does not assign a delta to an empty pairing", () => {
  const short = capture([], []);
  const long = capture([], [], { timeExitMinutes: 30 });
  expect(compareSingleTargetHoldingLimits(short, long).matchingPlans).toMatchObject({
    exactPlans: 0, closedInBoth: 0, pairedNetPnlDelta: null, outcomes: [],
  });
  expect(() => compareSingleTargetHoldingLimits(long, short)).toThrow(/15-minute control first/);
  expect(() => compareSingleTargetHoldingLimits(short, short)).toThrow(/30-minute or 45-minute holding limit second/);
  expect(() => compareSingleTargetHoldingLimits(short, capture([], [], { timeExitMinutes: 30, endObserved: settings.endObserved + 300_000 })))
    .toThrow(/mismatch: endObserved/);
  expect(() => compareSingleTargetHoldingLimits(short, capture([], [], { timeExitMinutes: 30, minNetR: 3 })))
    .toThrow(/mismatch: minNetR/);
});

it("compares a 45-minute hold only with the same recorded CRT filter setting", () => {
  const control = capture([], [], { crtDisplacement: true });
  const longerHold = capture([], [], { timeExitMinutes: 45, crtDisplacement: true });
  expect(compareSingleTargetHoldingLimits(control, longerHold).long.settings.timeExitMinutes).toBe(45);
  expect(() => compareSingleTargetHoldingLimits(control, capture([], [], { timeExitMinutes: 45, crtDisplacement: false })))
    .toThrow(/mismatch: crtDisplacement/);
  expect(() => compareSingleTargetHoldingLimits(control, capture([], [], { timeExitMinutes: 45 })))
    .toThrow(/mismatch: crtDisplacement/);
});

it("keeps open positions and their partial exit accounting separate from closed results", () => {
  const plans = [planAt(1), planAt(2), planAt(3)];
  const closed = positionFor(plans[0], 2, 1, { exitRows: 2 });
  const result = analyzeSingleTargetQuality(capture(plans, [closed], { openPosition: true, exitRows: 3, commissionsInExitRows: 1.4 }));
  expect(result.counts).toMatchObject({ closedPositions: 1, openPositions: 1, pendingOrders: 0, unfilledPlans: 1, closedExitRows: 2, openExitRows: 1 });
  expect(result.performance).toMatchObject({ winRate: 1, netPnl: 2, netExpectancy: 2, closedCommission: 1, commissionsInExitRows: 1.4 });
});

it("reports null win statistics and expectancy when no positions closed", () => {
  const result = analyzeSingleTargetQuality(capture([], [], { maxDrawdown: 0 }));
  expect(result.counts.closedPositions).toBe(0);
  expect(result.performance).toMatchObject({ wins: 0, losses: 0, winRate: null, winRateWilson95IID: null, netPnl: 0, netExpectancy: null });
});

it("rejects duplicate, truncated, or mixed runs and mismatched totals", () => {
  const plan = planAt(1);
  const position = positionFor(plan, 5, 1);
  const text = capture([plan], [position]);
  expect(() => analyzeSingleTargetQuality(text.slice(0, text.lastIndexOf("\n")))).toThrow(/Missing historical Strategy summary/);
  expect(() => analyzeSingleTargetQuality(`${text}\n${text.split("\n").at(-1)}`)).toThrow(/multiple summaries/);
  expect(() => analyzeSingleTargetQuality(capture([plan, plan], [position]))).toThrow(/duplicate PLAN/);
  expect(() => analyzeSingleTargetQuality(capture([plan, planAt(2)], [position, position]))).toThrow(/duplicate POSITION/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [position], { plans: 2 }))).toThrow(/Plan count/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [], { completedPositions: 1, exitRows: 1 }))).toThrow(/Completed position count/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [position], { winningPositions: 0 }))).toThrow(/Winner count/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [position], { netPnl: 4 }))).toThrow(/Closed net P&L/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [position], { commissionsInExitRows: 1.4 }))).toThrow(/commission/);
});

it("requires an entry with the same accepted plan, target, and settings", () => {
  const plan = planAt(1);
  const position = positionFor(plan, 5, 1);
  expect(() => analyzeSingleTargetQuality(capture([plan], [{ ...position, planTimestamp: planAt(2).planTimestamp }]))).toThrow(/accepted plan/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [{ ...position, target: 104 }]))).toThrow(/accepted plan/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [position], { minNetR: 2.5 }))).toThrow(/out-of-context plan/);
  expect(() => analyzeSingleTargetQuality(capture([plan], [position], { symbol: "OTHER:XAUUSD" }))).toThrow(/out-of-context plan/);
});

it("limits results to the completed historical capture even when live logs follow it", () => {
  const plan = planAt(1);
  const closing = positionFor(plan, 5, 1, { exitTime: settings.endObserved });
  const text = capture([plan], [], { openPosition: true });
  const later = planAt(11);
  const result = analyzeSingleTargetQuality(`${text}\n${record("POSITION", closing)}\n${record("PLAN", later)}`);
  expect(result.counts).toMatchObject({ plans: 1, openPositions: 1, closedPositions: 0 });
  expect(() => analyzeSingleTargetQuality(`${text}\n${record("POSITION", { ...closing, exitTime: start + 300_000 })}`)).toThrow(/historical POSITION/);
});
