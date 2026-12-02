import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { compareSingleTargetCrtDisplacement, compareSingleTargetThresholds } from "./analyze-single-target-quality.mjs";
import { decodePineCapture, readDiagnosticInput } from "./analyze-signal-diagnostics.mjs";

const root = new URL("../", import.meta.url);
const manifests = new URL("reports/native-v090/single-target-paired-2026-11-29/", root);
const thresholdManifest = JSON.parse(readFileSync(new URL("close-3r-forward-settings.json", manifests), "utf8"));
const crtManifest = JSON.parse(readFileSync(new URL("crt-displacement-forward-settings.json", manifests), "utf8"));
const marker = /^(?:\[[^\r\n\]]+\]: )?SINGLE_TARGET_COVERAGE /;
const londonMarker = /^(?:\[[^\r\n\]]+\]: )?SINGLE_TARGET_LONDON_COVERAGE /;
const schema = "single-target-forward/v1";
const londonSchema = "single-target-london-coverage/v1";
const londonAuditStart = Date.parse("2026-12-01T00:00:00Z");
const londonAuditEnd = Date.parse("2026-12-22T00:00:00Z");
const m5Millis = 5 * 60_000;
const hourMillis = 3_600_000;
const dayMillis = 24 * hourMillis;
const coverageFields = [
  "schema", "parentSha256", "symbol", "timeframe", "researchStart", "researchEnd", "firstOpen", "lastClose",
  "warmupBars", "warmupH1Bars", "windowBars", "afterBars", "digest",
];

function requireMatch(value, expected, detail) {
  if (JSON.stringify(value) !== JSON.stringify(expected)) throw new Error(`${detail} mismatch`);
}

function readCoverageRecord(text, name, recordMarker) {
  const records = decodePineCapture(text).split(/\r?\n/).filter((line) => recordMarker.test(line));
  if (records.length !== 1) throw new Error(`${name} needs exactly one record`);
  let record;
  try {
    record = JSON.parse(records[0].replace(recordMarker, ""));
  } catch {
    throw new Error(`${name} has a malformed record`);
  }
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new Error(`${name} has an invalid record`);
  }
  return record;
}

function readCoverage(text, name, fields) {
  const record = readCoverageRecord(text, `${name} forward coverage`, marker);
  return Object.fromEntries(fields.map((field) => [field, record[field]]));
}

function verifyLondonSessionAudit(text, coverage) {
  const { researchStart, researchEnd, firstOpen, lastClose, windowBars } = coverage;
  if (coverage.symbol !== "FOREXCOM:XAUUSD" || coverage.timeframe !== "5" ||
      researchStart !== londonAuditStart || researchEnd !== londonAuditEnd) {
    throw new Error("London session audit supports the frozen December 1–22 FOREXCOM:XAUUSD M5 window");
  }
  if (firstOpen % m5Millis !== 0 || lastClose % m5Millis !== 0) {
    throw new Error("London session audit requires timestamps aligned to the five-minute grid");
  }

  const record = readCoverageRecord(text, "London session audit", londonMarker);
  requireMatch(record.schema, londonSchema, "London session audit schema");
  for (const field of ["symbol", "timeframe", "researchStart", "researchEnd", "firstOpen", "lastClose", "digest"]) {
    requireMatch(record[field], coverage[field], `London session audit ${field}`);
  }
  if (record.offGridBars !== 0) throw new Error("London session audit must report zero off-grid bars");
  if (!Array.isArray(record.sessions) || record.sessions.length !== (researchEnd - researchStart) / dayMillis ||
      !record.sessions.every((count) => Number.isSafeInteger(count) && count >= 0)) {
    throw new Error("London session audit requires 21 nonnegative integer candle counts in UTC date order");
  }

  let observedBars = 0;
  let expectedBars = 0;
  const sessions = record.sessions.map((observed, index) => {
    const day = researchStart + index * dayMillis;
    const date = new Date(day);
    const dateUtc = date.toISOString().slice(0, 10);
    const weekday = date.getUTCDay();
    const sessionOpen = day + 8 * hourMillis;
    const sessionClose = day + 17 * hourMillis;
    // London is on UTC during the frozen December window. Count only closed bars at a checkpoint.
    const elapsed = weekday === 0 || weekday === 6 ? 0 : Math.max(0, Math.min(lastClose, sessionClose) - sessionOpen);
    const expected = elapsed / m5Millis;
    if (observed !== expected) {
      throw new Error(`London session candle count mismatch on ${dateUtc} (observed ${observed}, expected ${expected})`);
    }
    observedBars += observed;
    expectedBars += expected;
    return { dateUtc, observedBars: observed, expectedBars: expected };
  });
  if (observedBars > windowBars) {
    throw new Error(`London session audit recorded ${observedBars} candles but the Strategy recorded only ${windowBars} in the window`);
  }
  return { observedBars, expectedBars, sessions };
}

function validateCoverage(coverage, result, name, manifest, checkpoint) {
  const { settings, counts } = result;
  requireMatch(coverage.schema, schema, `${name} coverage schema`);
  requireMatch(coverage.parentSha256, manifest.coverageParentSha256 ?? manifest.sourceSha256, `${name} declared parent SHA-256`);
  if (manifest.commonInputs.confirmationBodyAtr !== undefined) {
    requireMatch(coverage.confirmationBodyAtr, manifest.commonInputs.confirmationBodyAtr, `${name} confirmation body ATR`);
  }
  for (const field of ["symbol", "timeframe", "researchStart", "researchEnd"]) {
    requireMatch(coverage[field], settings[field], `${name} coverage ${field}`);
  }
  requireMatch(coverage.firstOpen, settings.firstLoadedBar, `${name} first bar`);
  requireMatch(coverage.lastClose, settings.endObserved, `${name} last bar`);
  const { firstOpen, lastClose, researchStart, researchEnd, warmupBars, warmupH1Bars, windowBars, afterBars, digest } = coverage;
  const coverageNumbers = [warmupBars, warmupH1Bars, windowBars, afterBars, digest];
  if (!coverageNumbers.every((value) => Number.isSafeInteger(value) && value >= 0) || digest >= 2147483647 ||
      warmupBars + windowBars + afterBars !== settings.loadedBars || warmupH1Bars > warmupBars) {
    throw new Error(`${name} has inconsistent coverage counts or digest`);
  }
  const barMs = manifest.timeframeMinutes * 60_000;
  const warmupDuration = Math.min(lastClose, researchStart) - firstOpen;
  const windowDuration = Math.max(0, Math.min(lastClose, researchEnd) - researchStart);
  const afterDuration = Math.max(0, lastClose - researchEnd);
  if (warmupBars > Math.floor(warmupDuration / barMs) || warmupH1Bars > Math.ceil(warmupDuration / 3_600_000) ||
      windowBars > Math.floor(windowDuration / barMs) || afterBars > Math.floor(afterDuration / barMs)) {
    throw new Error(`${name} candle counts exceed the available time slots`);
  }
  if (firstOpen >= researchStart || warmupBars < 500 || warmupH1Bars < 50) {
    throw new Error(`${name} needs at least 500 pre-window M5 bars and 50 observed completed H1 bars`);
  }
  if (checkpoint) {
    if (windowBars === 0 || lastClose <= researchStart || lastClose >= researchEnd || afterBars !== 0) {
      throw new Error(`${name} needs an in-progress checkpoint inside the frozen window`);
    }
    return;
  }
  if (windowBars === 0 || afterBars === 0 || lastClose <= researchEnd) {
    throw new Error(`${name} needs chart bars in the window and beyond its exclusive endpoint`);
  }
  if (counts.openPositions || counts.pendingOrders) {
    throw new Error(`${name} still has an open position or pending order`);
  }
}

function verifyForwardPair(controlText, candidateText, manifest, { control, candidate }, { checkpoint, londonSessionAudit }) {
  const sourceHash = createHash("sha256").update(readFileSync(new URL(manifest.source, root))).digest("hex");
  requireMatch(sourceHash, manifest.sourceSha256, "Local frozen Strategy SHA-256");
  const common = manifest.commonInputs;
  const expected = {
    scriptVersion: manifest.scriptVersion,
    symbol: manifest.symbol,
    timeframe: String(manifest.timeframeMinutes),
    accountCurrency: "USD",
    entryMode: common.entryMode,
    entryExpiryBars: 3,
    enabledModules: [..."ABCDEFGH"].map((module) => common.enabledModules.includes(module)),
    session: common.sessionPreset,
    sessionFilter: common.sessionFilter,
    stopMode: common.stopMode,
    timeExitMinutes: common.maximumHoldingMinutes,
    modeledCommissionPct: manifest.properties.commissionPercentPerSide,
    modeledSlippageTicks: manifest.properties.slippageTicks,
    modeledSpreadTicks: common.spreadAllowanceTicks,
    researchStart: Date.parse(manifest.admissionWindowUtc.startInclusive),
    researchEnd: Date.parse(manifest.admissionWindowUtc.endExclusive),
  };
  for (const [field, value] of Object.entries(expected)) {
    requireMatch(control.settings[field], value, `Frozen setting ${field}`);
  }
  requireMatch(control.settings.minNetR, manifest.variants.controlMinNetRewardRisk, "Control threshold");
  requireMatch(candidate.settings.minNetR, manifest.variants.candidateMinNetRewardRisk, "Candidate threshold");

  const fields = common.confirmationBodyAtr === undefined ? coverageFields : [...coverageFields, "confirmationBodyAtr"];
  const controlCoverage = readCoverage(controlText, "Control", fields);
  const candidateCoverage = readCoverage(candidateText, "Candidate", fields);
  validateCoverage(controlCoverage, control, "Control", manifest, checkpoint);
  validateCoverage(candidateCoverage, candidate, "Candidate", manifest, checkpoint);
  for (const field of fields) {
    requireMatch(candidateCoverage[field], controlCoverage[field], `Paired coverage ${field}`);
  }
  const result = {
    recordedCoverage: controlCoverage,
    ...(londonSessionAudit === undefined ? {} : {
      londonSessionAudit: verifyLondonSessionAudit(londonSessionAudit, controlCoverage),
    }),
    control,
    candidate,
    nativeEvidenceRequired: [
      manifest.auditSourceSha256
        ? `Verify the Pine Editor copy-back against audit SHA-256 ${manifest.auditSourceSha256} and confirm standard candles.`
        : "Verify the Pine Editor copy-back against the generated audit source and confirm standard candles.",
      "Capture both complete Inputs and Properties, including actual fees and slippage. The log records modeled costs.",
      "The digest compares recorded M5 timestamps and OHLC to eight decimal places. The H1 count is observed coverage.",
      londonSessionAudit === undefined
        ? "Check the market sessions represented in the native capture. Matching digests can include the same missing candles."
        : "Confirm the standard M5 chart and exact Pine source used for the London session audit. It covers the planned London slots.",
    ],
  };
  if (checkpoint) {
    return {
      status: "IN_PROGRESS",
      recordedCoverage: result.recordedCoverage,
      ...(result.londonSessionAudit === undefined ? {} : { londonSessionAudit: result.londonSessionAudit }),
      control: { counts: control.counts },
      candidate: { counts: candidate.counts },
      nativeEvidenceRequired: result.nativeEvidenceRequired,
    };
  }
  return result;
}

export function verifySingleTargetForward(controlText, candidateText, { checkpoint = false, runtimeAudit = false, londonSessionAudit } = {}) {
  const manifest = runtimeAudit ? {
    ...thresholdManifest,
    ...thresholdManifest.runtimeAudit,
    commonInputs: { ...thresholdManifest.commonInputs, confirmationBodyAtr: thresholdManifest.runtimeAudit.confirmationBodyAtr },
  } : thresholdManifest;
  const pair = compareSingleTargetThresholds(controlText, candidateText, {
    verifyEntryEvents: true,
    requireCrtDisabled: manifest.crtDisplacement === false,
  });
  return verifyForwardPair(controlText, candidateText, manifest, pair, { checkpoint, londonSessionAudit });
}

export function verifySingleTargetCrtForward(controlText, candidateText, { runtimeAudit = false, checkpoint = false, londonSessionAudit } = {}) {
  const pair = compareSingleTargetCrtDisplacement(controlText, candidateText);
  const manifest = runtimeAudit ? { ...crtManifest, ...crtManifest.runtimeAudit } : crtManifest;
  return verifyForwardPair(controlText, candidateText, manifest, pair, { checkpoint, londonSessionAudit });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const usage = "Usage: node scripts/verify-single-target-forward.mjs [--checkpoint] " +
    "[--crt-displacement | --crt-runtime | --threshold-runtime] [--london-session-audit <log-or-csv>] " +
    "<control-log-or-csv> <candidate-log-or-csv>";
  try {
    const { values, positionals } = parseArgs({
      options: {
        checkpoint: { type: "boolean" },
        "crt-displacement": { type: "boolean" },
        "crt-runtime": { type: "boolean" },
        "threshold-runtime": { type: "boolean" },
        "london-session-audit": { type: "string" },
      },
      allowPositionals: true,
    });
    const modes = ["crt-displacement", "crt-runtime", "threshold-runtime"];
    if (positionals.length !== 2 || modes.filter((mode) => values[mode]).length > 1) {
      console.error(usage);
      process.exitCode = 2;
    } else {
      const [control, candidate] = positionals;
      const controlText = readDiagnosticInput(control);
      const candidateText = readDiagnosticInput(candidate);
      const auditPath = values["london-session-audit"];
      const options = {
        checkpoint: values.checkpoint,
        londonSessionAudit: auditPath === undefined ? undefined : readDiagnosticInput(auditPath),
      };
      const isCrt = values["crt-displacement"] || values["crt-runtime"];
      const report = isCrt
        ? verifySingleTargetCrtForward(controlText, candidateText, { ...options, runtimeAudit: values["crt-runtime"] })
        : verifySingleTargetForward(controlText, candidateText, { ...options, runtimeAudit: values["threshold-runtime"] });
      console.log(JSON.stringify(report, null, 2));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
