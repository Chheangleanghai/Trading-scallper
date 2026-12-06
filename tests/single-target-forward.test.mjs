import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canTranspilePineScript } from "@opus-aether-ai/pine-transpiler";
import { expect, it } from "vitest";
import { decodePineCapture } from "../scripts/analyze-signal-diagnostics.mjs";
import { verifySingleTargetCrtForward, verifySingleTargetForward } from "../scripts/verify-single-target-forward.mjs";

const researchStart = Date.parse("2026-12-01T00:00:00Z");
const researchEnd = Date.parse("2026-12-22T00:00:00Z");
const firstOpen = researchStart - 86_400_000 * 4;
const lastClose = researchEnd + 300_000;
const context = {
  scriptVersion: "0.9.0-single-target.1",
  symbol: "FOREXCOM:XAUUSD",
  timeframe: "5",
  entryMode: "Close",
};
const defaultCoverage = {
  schema: "single-target-forward/v1",
  parentSha256: "4edcc35e0e93a9bcfdeb30833af359d3302f0eb66b2cb7377540ea7c8f13ff45",
  symbol: context.symbol,
  timeframe: context.timeframe,
  researchStart,
  researchEnd,
  firstOpen,
  lastClose,
  warmupBars: 720,
  warmupH1Bars: 60,
  windowBars: 4100,
  afterBars: 1,
  digest: 348_273_101,
};

function capture(threshold, { summaryOverrides = {}, coverageOverrides = {}, plan, includeCoverage = true } = {}) {
  const coverage = { ...defaultCoverage, ...coverageOverrides };
  const summary = {
    ...context, accountCurrency: "USD", firstLoadedBar: coverage.firstOpen, endObserved: coverage.lastClose,
    loadedBars: coverage.warmupBars + coverage.windowBars + coverage.afterBars,
    researchStart: coverage.researchStart, researchEnd: coverage.researchEnd, enabledModules: Array(8).fill(true),
    session: "London", sessionFilter: true, stopMode: "Structure", minNetR: threshold,
    entryExpiryBars: 3, timeExitMinutes: 15, modeledCommissionPct: 0.01, modeledSlippageTicks: 2, modeledSpreadTicks: 0,
    plans: plan ? 1 : 0, rejectedSizes: 0, completedPositions: 0, winningPositions: 0, exitRows: 0, fillsOutsideRisk: 0,
    netPnl: 0, commissionsInExitRows: 0, maxDrawdown: 0, openPosition: false, pendingOrder: false,
    ...summaryOverrides,
  };
  const lines = [`SINGLE_TARGET_SUMMARY ${JSON.stringify(summary)}`];
  if (plan) lines.unshift(`SINGLE_TARGET_PLAN ${JSON.stringify(plan)}`);
  if (includeCoverage) lines.push(`SINGLE_TARGET_COVERAGE ${JSON.stringify(coverage)}`);
  return lines.join("\n");
}

const control = capture(1.2);
const candidate = capture(3);

const londonSessionBars = [
  108, 108, 108, 108, 0, 0,
  108, 108, 108, 108, 108, 0, 0,
  108, 108, 108, 108, 108, 0, 0,
  108,
];

function londonAudit(overrides = {}) {
  return `SINGLE_TARGET_LONDON_COVERAGE ${JSON.stringify({
    schema: "single-target-london-coverage/v1",
    symbol: context.symbol,
    timeframe: context.timeframe,
    researchStart, researchEnd, firstOpen, lastClose,
    digest: defaultCoverage.digest,
    sessions: londonSessionBars,
    offGridBars: 0,
    ...overrides,
  })}`;
}

it("validates matching recorded coverage and leaves the rate undefined with zero positions", () => {
  const candidateCsv = ["Date,Message", ...candidate.split("\n").map(line => `2026-12-22,"${line.replaceAll('"', '""')}"`)].join("\r\n");
  const result = verifySingleTargetForward(control, candidateCsv);
  expect(result.recordedCoverage).toEqual(defaultCoverage);
  expect(result.control.performance.winRate).toBeNull();
  expect(result.candidate.counts.closedPositions).toBe(0);
  expect(result.nativeEvidenceRequired.join(" ")).toContain("complete Inputs and Properties");
});

it("requires independent London coverage and settled final captures in release-check mode", () => {
  expect(() => verifySingleTargetForward(control, candidate, { releaseCheck: true })).toThrow(/independent London candle audit/);
  expect(() => verifySingleTargetForward(control, candidate, { releaseCheck: true, checkpoint: true, londonSessionAudit: londonAudit() }))
    .toThrow(/requires a final capture/);
  const evidence = verifySingleTargetForward(control, candidate, { releaseCheck: true, londonSessionAudit: londonAudit() });
  expect(evidence.londonSessionAudit.observedBars).toBe(1_620);
  expect(evidence.control.performance.winRate).toBeNull();
  expect(evidence.nativeEvidenceRequired.join(" ")).toContain("complete Inputs and Properties");
});

it("rejects a matching pair from a different window, venue, or threshold", () => {
  const dates = { coverageOverrides: { researchStart: researchStart + 300_000 } };
  expect(() => verifySingleTargetForward(capture(1.2, dates), capture(3, dates))).toThrow(/Frozen setting researchStart/);
  const venue = { summaryOverrides: { symbol: "OANDA:XAUUSD" } };
  expect(() => verifySingleTargetForward(capture(1.2, venue), capture(3, venue))).toThrow(/Frozen setting symbol/);
  expect(() => verifySingleTargetForward(control, capture(4))).toThrow(/Candidate threshold/);
});

it("rejects missing or duplicate coverage, unequal candles, or an unpinned parent", () => {
  expect(() => verifySingleTargetForward(control, capture(3, { includeCoverage: false }))).toThrow(/exactly one/);
  expect(() => verifySingleTargetForward(control, candidate + "\n" + candidate.split("\n").at(-1))).toThrow(/exactly one/);
  expect(() => verifySingleTargetForward(control, capture(3, { coverageOverrides: { digest: 453 } })))
    .toThrow(/Paired coverage digest/);
  expect(() => verifySingleTargetForward(control, capture(3, { coverageOverrides: { parentSha256: "wrong" } })))
    .toThrow(/parent SHA-256/);
});

it("requires observed warm-up, post-window bars and a closed capture", () => {
  const warmup = { coverageOverrides: { warmupH1Bars: 49 } };
  expect(() => verifySingleTargetForward(capture(1.2, warmup), capture(3, warmup))).toThrow(/50 observed/);
  const settlement = { coverageOverrides: { afterBars: 0 } };
  expect(() => verifySingleTargetForward(capture(1.2, settlement), capture(3, settlement))).toThrow(/beyond its exclusive endpoint/);
  const plan = {
    ...context, planTimestamp: researchStart + 300_000, setupTimestamp: researchStart, module: "A_SWEEP_MSS_FVG",
    direction: 1, entry: 100, estimatedEntry: 100.02, sl: 99, tp: 104, netR: 3.4, targetSource: "Confirmed swing high",
    executionAccepted: true,
  };
  expect(() => verifySingleTargetForward(control, capture(3, { plan, summaryOverrides: { pendingOrder: true } })))
    .toThrow(/pending order/);
  expect(() => verifySingleTargetForward(control, capture(3, { plan: { ...plan, planTimestamp: researchStart } })))
    .toThrow(/out-of-context plan/);
});

it("validates an interim checkpoint without calculating a forward performance result", () => {
  const progress = { coverageOverrides: {
    lastClose: researchStart + 10 * 300_000, windowBars: 10, afterBars: 0,
  } };
  const currentControl = capture(1.2, progress);
  const currentCandidate = capture(3, progress);
  const checkpoint = { checkpoint: true };
  const result = verifySingleTargetForward(currentControl, currentCandidate, checkpoint);
  expect(result.status).toBe("IN_PROGRESS");
  expect(result.recordedCoverage.windowBars).toBe(10);
  expect(result.candidate.counts.closedPositions).toBe(0);
  expect(result.candidate).not.toHaveProperty("performance");
  expect(() => verifySingleTargetForward(currentControl, currentCandidate)).toThrow(/beyond its exclusive endpoint/);
  expect(() => verifySingleTargetForward(control, candidate, checkpoint)).toThrow(/in-progress checkpoint/);

  const different = { coverageOverrides: { ...progress.coverageOverrides, digest: 193 } };
  expect(() => verifySingleTargetForward(currentControl, capture(3, different), checkpoint)).toThrow(/Paired coverage digest/);
});

it("rejects recorded candle counts that exceed the elapsed time buckets", () => {
  const impossibleWarmup = { coverageOverrides: { warmupH1Bars: 720 } };
  expect(() => verifySingleTargetForward(capture(1.2, impossibleWarmup), capture(3, impossibleWarmup)))
    .toThrow(/candle counts exceed/);
  const impossibleWindow = { coverageOverrides: { lastClose: researchStart + 300_000, afterBars: 0, windowBars: 2 } };
  expect(() => verifySingleTargetForward(capture(1.2, impossibleWindow), capture(3, impossibleWindow), { checkpoint: true }))
    .toThrow(/candle counts exceed/);
});

it("verifies all 15 London sessions from an optional native audit CSV", () => {
  const date = "2026-12-22T00:05:00.000Z";
  const csv = `Date,Message\r\n${date},"[${date}]: ${londonAudit().replaceAll('"', '""')}"\r\n`;
  const result = verifySingleTargetForward(control, candidate, { londonSessionAudit: csv });
  expect(result.londonSessionAudit).toMatchObject({ observedBars: 1620, expectedBars: 1620 });
  expect(result.londonSessionAudit.sessions[0]).toEqual({ dateUtc: "2026-12-01", observedBars: 108, expectedBars: 108 });
  expect(result.londonSessionAudit.sessions[4]).toEqual({ dateUtc: "2026-12-05", observedBars: 0, expectedBars: 0 });
  expect(result.londonSessionAudit.sessions.at(-1)).toEqual({ dateUtc: "2026-12-21", observedBars: 108, expectedBars: 108 });
  expect(verifySingleTargetForward(control, candidate)).not.toHaveProperty("londonSessionAudit");
});

it("verifies only elapsed London slots at the checkpoint and rejects a missing candle", () => {
  const checkpointEnd = Date.parse("2026-12-01T08:10:00Z");
  const progress = { coverageOverrides: { lastClose: checkpointEnd, windowBars: 98, afterBars: 0 } };
  const currentControl = capture(1.2, progress);
  const currentCandidate = capture(3, progress);
  const sessions = [2, ...Array(20).fill(0)];
  const result = verifySingleTargetForward(currentControl, currentCandidate, {
    checkpoint: true, londonSessionAudit: londonAudit({ lastClose: checkpointEnd, sessions }),
  });
  expect(result.status).toBe("IN_PROGRESS");
  expect(result.londonSessionAudit).toMatchObject({ observedBars: 2, expectedBars: 2 });
  expect(result.candidate).not.toHaveProperty("performance");
  expect(() => verifySingleTargetForward(currentControl, currentCandidate, {
    checkpoint: true,
    londonSessionAudit: londonAudit({ lastClose: checkpointEnd, sessions: [1, ...sessions.slice(1)] }),
  })).toThrow(/2026-12-01 \(observed 1, expected 2\)/);
});

it("rejects stale and malformed London evidence, weekend counts, and a truncated Strategy window", () => {
  const weekendBars = [...londonSessionBars];
  weekendBars[4] = 1;
  const auditCases = [
    ["", /exactly one/],
    [londonAudit() + "\n" + londonAudit(), /exactly one/],
    [londonAudit({ schema: "other" }), /schema mismatch/],
    [londonAudit({ symbol: "OANDA:XAUUSD" }), /symbol mismatch/],
    [londonAudit({ timeframe: "15" }), /timeframe mismatch/],
    [londonAudit({ firstOpen: firstOpen + 300_000 }), /firstOpen mismatch/],
    [londonAudit({ lastClose: lastClose + 300_000 }), /lastClose mismatch/],
    [londonAudit({ researchEnd: researchEnd + 86_400_000 }), /researchEnd mismatch/],
    [londonAudit({ digest: 99 }), /digest mismatch/],
    [londonAudit({ offGridBars: 1 }), /zero off-grid/],
    [londonAudit({ sessions: [108] }), /21 nonnegative integer/],
    [londonAudit({ sessions: [107.5, ...londonSessionBars.slice(1)] }), /21 nonnegative integer/],
    [londonAudit({ sessions: weekendBars }), /2026-12-05 \(observed 1, expected 0\)/],
  ];
  for (const [audit, error] of auditCases) {
    expect(() => verifySingleTargetForward(control, candidate, { londonSessionAudit: audit })).toThrow(error);
  }
  const truncated = { coverageOverrides: { windowBars: 1 } };
  expect(() => verifySingleTargetForward(capture(1.2, truncated), capture(3, truncated), {
    londonSessionAudit: londonAudit(),
  })).toThrow(/recorded 1620 candles but the Strategy recorded only 1/);
});

it("reads the optional London audit path from the CLI before both captures", () => {
  const directory = mkdtempSync(join(tmpdir(), "single-target-forward-"));
  try {
    const files = ["london.csv", "control.log", "candidate.log"].map((name) => join(directory, name));
    const date = "2026-12-22T00:05:00.000Z";
    writeFileSync(files[0], `Date,Message\n${date},"${londonAudit().replaceAll('"', '""')}"\n`);
    writeFileSync(files[1], control);
    writeFileSync(files[2], candidate);
    const script = fileURLToPath(new URL("../scripts/verify-single-target-forward.mjs", import.meta.url));
    const result = JSON.parse(execFileSync(process.execPath, [script, "--london-session-audit", ...files], { encoding: "utf8" }));
    expect(result.londonSessionAudit.observedBars).toBe(1620);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("reconciles native entry and exit observations with completed positions", () => {
  const plan = {
    ...context, planTimestamp: researchStart + 300_000, setupTimestamp: researchStart,
    module: "A_SWEEP_MSS_FVG", direction: 1, entry: 100, estimatedEntry: 100.02,
    sl: 99, tp: 104, netR: 3.4, targetSource: "Confirmed swing high", executionAccepted: true,
  };
  const position = {
    planTimestamp: plan.planTimestamp, setupTimestamp: plan.setupTimestamp, module: plan.module, direction: 1,
    entryTime: plan.planTimestamp, exitTime: plan.planTimestamp + 900_000, finalExit: "TIME_EXIT",
    plannedEntry: plan.entry, actualEntry: 100.02, exitPrice: 101, sl: 99, target: 104,
    initialQty: 1, exitRows: 1, commission: 0.02, net: 0.96, accountCurrency: "USD",
  };
  const event = {
    kind: "ENTRY_TRIGGERED", planTimestamp: plan.planTimestamp, module: plan.module,
    observedAt: position.entryTime + 300_000, fill: position.actualEntry,
  };
  const terminal = { ...event, kind: position.finalExit, observedAt: position.exitTime + 300_000 };
  const settled = capture(3, {
    plan,
    summaryOverrides: { completedPositions: 1, winningPositions: 1, exitRows: 1, netPnl: 0.96, commissionsInExitRows: 0.02 },
  }).replace("SINGLE_TARGET_SUMMARY", [
    `SINGLE_TARGET_EVENT ${JSON.stringify(terminal)}`,
    `SINGLE_TARGET_POSITION ${JSON.stringify(position)}`,
    "SINGLE_TARGET_SUMMARY",
  ].join("\n"));
  const withEntry = (fill) => settled.replace("SINGLE_TARGET_EVENT", `SINGLE_TARGET_EVENT ${JSON.stringify(fill)}\nSINGLE_TARGET_EVENT`);
  expect(verifySingleTargetForward(control, withEntry(event)).candidate.counts.closedPositions).toBe(1);
  expect(() => verifySingleTargetForward(control, settled)).toThrow(/captured fill count/);
  expect(() => verifySingleTargetForward(control, withEntry({ ...event, fill: 100.03 }))).toThrow(/Entry event does not match/);
  const unexpectedExit = withEntry(event).replace('"kind":"TIME_EXIT"', '"kind":"TRADE_CLOSED"')
    .replace('"finalExit":"TIME_EXIT"', '"finalExit":"Margin Call"');
  expect(verifySingleTargetForward(control, unexpectedExit).candidate.counts.closedPositions).toBe(1);
});

it("rejects missing or inconsistent terminal records in the December native checkpoint", () => {
  const directory = new URL("../reports/native-v090/single-target-paired-2026-11-29/", import.meta.url);
  const read = (name) => readFileSync(new URL(name, directory), "utf8");
  const nativeControl = read("strategy-dec02-0750-1_2r-crt-off-native.csv");
  const nativeCandidate = read("strategy-dec02-0750-3r-crt-off-native.csv");
  const options = {
    checkpoint: true,
    runtimeAudit: true,
    londonSessionAudit: read("indicator-dec02-0750-london-coverage-native.csv"),
  };
  const verify = (first) => verifySingleTargetForward(first, nativeCandidate, options);
  expect(verify(nativeControl)).toMatchObject({ status: "IN_PROGRESS", control: { counts: { closedPositions: 1 } } });
  const messageLines = decodePineCapture(nativeControl).split(/\r?\n/);
  const terminalLine = messageLines.find((line) => line.includes('"kind":"TIME_EXIT"'));
  const terminal = JSON.parse(terminalLine.slice(terminalLine.indexOf("{")));
  const replaceTerminal = (line) => messageLines.map((message) => message === terminalLine ? line : message).join("\n");
  const terminalWith = (fields) => `SINGLE_TARGET_EVENT ${JSON.stringify({ ...terminal, ...fields })}`;

  const wrongReason = messageLines.join("\n").replace('"finalExit":"TIME_EXIT"', '"finalExit":"TARGET_HIT"');
  expect(() => verify(wrongReason)).toThrow(/Terminal event does not match completed position.*TARGET_HIT/);
  expect(() => verify(replaceTerminal(""))).toThrow(/Terminal event does not match completed position.*TIME_EXIT/);
  expect(() => verify(replaceTerminal(`${terminalLine}\n${terminalLine}`))).toThrow(/duplicate terminal event/);
  expect(() => verify(replaceTerminal(terminalWith({ module: "A_SWEEP_MSS_FVG" })))).toThrow(/Invalid terminal event/);
  expect(() => verify(replaceTerminal(terminalWith({ observedAt: terminal.observedAt - 600_000 }))))
    .toThrow(/Terminal event does not match completed position/);
  expect(() => verify(replaceTerminal(terminalWith({ kind: "ENTRY_CANCELLED" }))))
    .toThrow(/Terminal event contradicts captured position state/);
});

it("generates an independently parseable audit by appending observations to the exact frozen Strategy", () => {
  const generator = fileURLToPath(new URL("../scripts/generate_single_target.py", import.meta.url));
  const frozen = readFileSync(new URL("../pine/experiments/strategy_single_target.pine", import.meta.url), "utf8");
  const audit = execFileSync("python3", [generator, "--audit-forward-coverage"], { encoding: "utf8" });
  const manifest = JSON.parse(readFileSync(new URL(
    "../reports/native-v090/single-target-paired-2026-11-29/close-3r-forward-settings.json", import.meta.url,
  ), "utf8"));
  expect(createHash("sha256").update(audit).digest("hex")).toBe(manifest.auditSourceSha256);
  expect(audit.startsWith(frozen)).toBe(true);
  const extension = audit.slice(frozen.length);
  expect(extension).toContain(defaultCoverage.parentSha256);
  expect(extension).toContain("SINGLE_TARGET_COVERAGE");
  expect(extension).not.toMatch(/strategy\.(?:entry|exit|close|cancel)\(/);
  expect(canTranspilePineScript(audit)).toMatchObject({ valid: true });
});

it("validates the optional threshold runtime pair with CRT displacement disabled in both captures", () => {
  const runtime = (threshold, crtDisplacement = false) => capture(threshold, {
    summaryOverrides: { scriptVersion: "0.9.0-crt-runtime-audit.1", crtDisplacement },
    coverageOverrides: {
      confirmationBodyAtr: 0.7,
      parentSha256: "ddc8205d43e984cee4b7f4b296e81201e1725640ed9651e3c60d12edf2b35100",
    },
  });
  const options = { runtimeAudit: true };
  expect(verifySingleTargetForward(runtime(1.2), runtime(3), options).candidate.settings.minNetR).toBe(3);
  expect(() => verifySingleTargetForward(runtime(1.2), runtime(3, true), options)).toThrow(/requires CRT displacement off/);
  expect(() => verifySingleTargetForward(runtime(1.2), candidate, options)).toThrow(/scriptVersion/);
  expect(() => verifySingleTargetForward(runtime(1.2), runtime(3))).toThrow(/Frozen setting scriptVersion/);
});

it("validates the separate CRT pair against one fixed R threshold and the logged body ATR", () => {
  const crtCapture = (crtDisplacement, confirmationBodyAtr = 0.7, minNetR = 3) => capture(minNetR, {
    summaryOverrides: { scriptVersion: "0.9.0-crt-displacement.1", crtDisplacement },
    coverageOverrides: {
      confirmationBodyAtr,
      parentSha256: "e41d72048f303a2c0539534681044abe86d658695997ebeb11626cce0683fb9a",
    },
  });
  const off = crtCapture(false);
  const on = crtCapture(true);
  expect(verifySingleTargetCrtForward(off, on).recordedCoverage.confirmationBodyAtr).toBe(0.7);
  expect(() => verifySingleTargetCrtForward(on, off)).toThrow(/CRT displacement off/);
  expect(() => verifySingleTargetCrtForward(off, crtCapture(true, 0.6))).toThrow(/confirmation body ATR/);
  expect(() => verifySingleTargetCrtForward(off, crtCapture(true, 0.7, 3.1))).toThrow(/settings? mismatch: minNetR/i);

  const generator = fileURLToPath(new URL("../scripts/generate_single_target.py", import.meta.url));
  const parent = readFileSync(new URL("../pine/experiments/strategy_single_target_crt_displacement.pine", import.meta.url), "utf8");
  const audit = execFileSync("python3", [generator, "--audit-crt-displacement"], { encoding: "utf8" });
  const manifest = JSON.parse(readFileSync(new URL(
    "../reports/native-v090/single-target-paired-2026-11-29/crt-displacement-forward-settings.json", import.meta.url,
  ), "utf8"));
  expect(createHash("sha256").update(audit).digest("hex")).toBe(manifest.auditSourceSha256);
  expect(audit.startsWith(parent)).toBe(true);
  expect(audit.slice(parent.length)).toContain(`coverage += ',"confirmationBodyAtr":' + str.tostring(minDisp)`);
  expect(canTranspilePineScript(audit)).toMatchObject({ valid: true });
});

it("accepts the separately pinned runtime audit only when both CRT runs use its source", () => {
  const manifest = JSON.parse(readFileSync(new URL(
    "../reports/native-v090/single-target-paired-2026-11-29/crt-displacement-forward-settings.json", import.meta.url,
  ), "utf8"));
  const build = manifest.runtimeAudit;
  const crtCapture = (crtDisplacement, scriptVersion = build.scriptVersion, parentSha256 = build.coverageParentSha256) => capture(3, {
    summaryOverrides: { scriptVersion, crtDisplacement },
    coverageOverrides: { parentSha256, confirmationBodyAtr: 0.7 },
  });
  const off = crtCapture(false);
  const on = crtCapture(true);
  const options = { runtimeAudit: true };
  const runtimeResult = verifySingleTargetCrtForward(off, on, options);
  expect(runtimeResult.recordedCoverage.parentSha256).toBe(build.coverageParentSha256);
  expect(runtimeResult.nativeEvidenceRequired[0]).toContain(build.auditSourceSha256);
  expect(verifySingleTargetCrtForward(off, on, { ...options, londonSessionAudit: londonAudit() })
    .londonSessionAudit.observedBars).toBe(1620);
  expect(() => verifySingleTargetCrtForward(off, on)).toThrow(/Frozen setting scriptVersion/);
  expect(() => verifySingleTargetCrtForward(off, crtCapture(true, manifest.scriptVersion), options)).toThrow(/scriptVersion/);
  expect(() => verifySingleTargetCrtForward(off, crtCapture(true, build.scriptVersion, manifest.sourceSha256), options))
    .toThrow(/declared parent SHA-256/);

  const generator = fileURLToPath(new URL("../scripts/generate_single_target.py", import.meta.url));
  const audit = execFileSync("python3", [generator, "--audit-crt-runtime"], { encoding: "utf8" });
  expect(createHash("sha256").update(audit).digest("hex")).toBe(build.auditSourceSha256);
  expect(audit).toContain(build.coverageParentSha256);
  expect(canTranspilePineScript(audit)).toMatchObject({ valid: true });
});
