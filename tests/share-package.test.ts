import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { afterEach, expect, it } from "vitest";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

it("builds a share archive with the placeholder template and no local secrets or caches", () => {
  const temp = mkdtempSync(join(tmpdir(), "xauusd-share-test-"));
  roots.push(temp);
  const project = join(temp, "project");
  const output = join(temp, "share.zip");
  mkdirSync(project);
  writeFileSync(join(project, ".env.example"), ["TELEGRAM_BOT_TOKEN=", "TELEGRAM_CHAT_ID=", "TRADINGVIEW_WEBHOOK_SECRET="].join("\n") + "\n");
  writeFileSync(join(project, ".env"), "SENSITIVE_SENTINEL_ENV");
  writeFileSync(join(project, ".env.production"), "SENSITIVE_SENTINEL_PROD");
  writeFileSync(join(project, "README.md"), "safe project file");
  for (const path of [".git/config", "node_modules/pkg/index.js", "__pycache__/mod.pyc", ".vercel/project.json", "certs/private.pem", "certs/key.p12", "local.sqlite", ".npmrc", "app/.env.staging", "app/secrets.json", "app/production-secrets.toml", "config/api-credentials.json", ".aws/credentials", ".ssh/id_ed25519", ".config/gcloud/application_default_credentials.json", "service.envrc", "project-backup.zip"]) {
    const full = join(project, path);
    mkdirSync(resolve(full, ".."), { recursive: true });
    writeFileSync(full, "SENSITIVE_SENTINEL_ARTIFACT");
  }
  symlinkSync(join(project, "README.md"), join(project, "linked-readme.md"));
  const script = resolve("scripts/package_share.py");
  const created = spawnSync("python3", [script, "--root", project, "--output", output], { encoding: "utf8" });
  expect(created.status, created.stderr).toBe(0);
  const inspect = spawnSync("python3", ["-c", [
    "import json,sys,zipfile",
    "z=zipfile.ZipFile(sys.argv[1])",
    "print(json.dumps({'names':z.namelist(),'contents':[z.read(n).decode('utf8','replace') for n in z.namelist()]}))",
  ].join(";"), output], { encoding: "utf8" });
  expect(inspect.status).toBe(0);
  const archive = JSON.parse(inspect.stdout) as { names: string[]; contents: string[] };
  expect(archive.names).toContain(".env.example");
  expect(archive.names).toContain("README.md");
  for (const forbidden of [".env", ".env.production", ".git/config", "node_modules/pkg/index.js", "__pycache__/mod.pyc", ".vercel/project.json", "certs/private.pem", "certs/key.p12", "local.sqlite", ".npmrc", "app/.env.staging", "app/secrets.json", "app/production-secrets.toml", "config/api-credentials.json", ".aws/credentials", ".ssh/id_ed25519", ".config/gcloud/application_default_credentials.json", "service.envrc", "project-backup.zip", "linked-readme.md"]) {
    expect(archive.names).not.toContain(forbidden);
  }
  expect(archive.contents.join("\n")).not.toContain("SENSITIVE_SENTINEL");
  expect(readFileSync(join(project, ".env.example"), "utf8")).toContain("TRADINGVIEW_WEBHOOK_SECRET=");

  mkdirSync(join(project, "logs"), { recursive: true });
  writeFileSync(join(project, "logs/pasted-log.txt"), `token=${"1234567890" + ":" + "A".repeat(40)}`);
  const contaminated = spawnSync("python3", [script, "--root", project, "--output", output], { encoding: "utf8" });
  expect(contaminated.status).not.toBe(0);
  expect(contaminated.stderr).toContain("credential-like value");
  expect(contaminated.stderr).not.toContain("1234567890" + ":");
});

it("rejects credentials in shared Pine includes and files with unrecognized suffixes", () => {
  const temp = mkdtempSync(join(tmpdir(), "xauusd-share-include-test-"));
  roots.push(temp);
  const project = join(temp, "project");
  mkdirSync(join(project, "pine"), { recursive: true });
  writeFileSync(join(project, ".env.example"), "TELEGRAM_BOT_TOKEN=\n");
  const credential = "1234567890" + ":" + "A".repeat(40);
  for (const path of ["pine/engine.pine.inc", "capture.dump"]) {
    const full = join(project, path);
    writeFileSync(full, `token=${credential}`);
    const created = spawnSync("python3", [resolve("scripts/package_share.py"), "--root", project,
      "--output", join(temp, "share.zip")], { encoding: "utf8" });
    expect(created.status).not.toBe(0);
    expect(created.stderr).toContain("credential-like value");
    expect(created.stderr).not.toContain(credential);
    rmSync(full);
  }
});

it("accepts standard JPEG Huffman bytes while scanning metadata, appended text and malformed framing", () => {
  const temp = mkdtempSync(join(tmpdir(), "xauusd-share-jpeg-test-"));
  roots.push(temp);
  const project = join(temp, "project"), output = join(temp, "share.zip");
  mkdirSync(project);
  writeFileSync(join(project, ".env.example"), "TELEGRAM_BOT_TOKEN=\n");
  const jpeg = readFileSync(resolve("tests/fixtures/jpeg-huffman-token-shape.jpg"));
  // Actual standard AC Huffman symbols contain a sequence matching this token
  // shape. The fixture is a complete 1x1 baseline JPEG, not arbitrary plaintext.
  expect(jpeg.toString("latin1")).toMatch(/\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/);
  const path = join(project, "screenshot.png"); // Detect JPEG magic despite .png.
  writeFileSync(path, jpeg);
  const invoke = () => spawnSync("python3", [resolve("scripts/package_share.py"), "--root", project,
    "--output", output], { encoding: "utf8" });
  const created = invoke();
  expect(created.status, created.stderr).toBe(0);
  const previousArchive = readFileSync(output);
  const credential = Buffer.from("1234567890" + ":" + "A".repeat(40));
  const metadata = (marker: number) => Buffer.concat([jpeg.subarray(0, 2),
    Buffer.from([0xFF, marker, 0, credential.length + 2]), credential, jpeg.subarray(2)]);
  const malformedLength = Buffer.from(jpeg);
  malformedLength.writeUInt16BE(0xFFFF, jpeg.indexOf(Buffer.from([0xFF, 0xC4])) + 2);
  for (const contents of [
    Buffer.concat([jpeg, Buffer.from("\n"), credential]),
    metadata(0xE1), metadata(0xFE),
    malformedLength, jpeg.subarray(0, -2),
    Buffer.concat([Buffer.from([0xFF, 0xD8]), credential]),
  ]) {
    writeFileSync(path, contents);
    const rejected = invoke();
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toContain("credential-like value");
    expect(rejected.stderr).not.toContain(credential.toString());
    expect(readFileSync(output)).toEqual(previousArchive);
  }
});

it("preserves the native TradingView test captures and excludes unlisted gzip files", () => {
  const temp = mkdtempSync(join(tmpdir(), "xauusd-share-native-captures-"));
  roots.push(temp);
  const project = join(temp, "project"), output = join(temp, "share.zip");
  const captureDirectory = "reports/native-v090/single-target-paired-2026-11-29";
  mkdirSync(join(project, captureDirectory), { recursive: true });
  writeFileSync(join(project, ".env.example"), "TELEGRAM_BOT_TOKEN=\n");
  const names = [
    "execution-panel-dec02-breakout-native-alerts.csv.gz",
    "execution-panel-dec02-close-native-alerts.csv.gz",
    "execution-panel-dec02-limit-native-alerts.csv.gz",
    "indicator-dec02-crt-candle-coverage-native.csv.gz",
    "indicator-dec02-limit-native-alerts.csv.gz",
    "strategy-dec02-crt-candle-coverage-native.csv.gz",
  ];
  const paths = names.map((name) => `${captureDirectory}/${name}`);
  paths.push("reports/native-v090/ah-holding-comparison-2026-11-21/ksnr-strategy-15-native.csv.gz");
  const captures = paths.map((path) => readFileSync(resolve(path)));
  paths.forEach((path, index) => {
    const destination = join(project, path);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, captures[index]);
  });
  writeFileSync(join(project, names[0]), captures[0]);
  writeFileSync(join(project, captureDirectory, "unlisted.csv.gz"), captures[0]);
  const created = spawnSync("python3", [resolve("scripts/package_share.py"), "--root", project,
    "--output", output], { encoding: "utf8" });
  expect(created.status, created.stderr).toBe(0);
  const inspected = spawnSync("python3", ["-c", [
    "import json,sys,zipfile",
    "z=zipfile.ZipFile(sys.argv[1])",
    "print(json.dumps({name:z.read(name).hex() for name in z.namelist() if name.endswith('.gz')}))",
  ].join(";"), output], { encoding: "utf8" });
  expect(inspected.status, inspected.stderr).toBe(0);
  expect(JSON.parse(inspected.stdout)).toEqual(Object.fromEntries(paths.map((path, index) =>
    [path, captures[index].toString("hex")])));
});

it("rejects malformed, oversized, or contaminated allowlisted captures before publication", () => {
  const temp = mkdtempSync(join(tmpdir(), "xauusd-share-unsafe-native-capture-"));
  roots.push(temp);
  const project = join(temp, "project"), output = join(temp, "share.zip");
  const captureDirectory = "reports/native-v090/single-target-paired-2026-11-29";
  mkdirSync(join(project, captureDirectory), { recursive: true });
  writeFileSync(join(project, ".env.example"), "TELEGRAM_BOT_TOKEN=\n");
  const file = join(project, captureDirectory, "indicator-dec02-crt-candle-coverage-native.csv.gz");
  const csv = "Date,Message\n2026-11-06T18:15:00.000+07:00,test\n";
  const valid = gzipSync(csv);
  const credential = "1234567890" + ":" + "A".repeat(40);
  const withOptionalField = Buffer.from(valid);
  withOptionalField[3] = 0x10;
  const cases: [Buffer, string][] = [
    [gzipSync(csv.replace("test", credential)), "credential-like value"],
    [Buffer.alloc(256 * 1024 + 1), "compressed size limit"],
    [gzipSync(Buffer.alloc(2 * 1024 * 1024 + 1)), "decompressed size limit"],
    [gzipSync("Date,Message\nwrong,column,count\n"), "Date,Message CSV"],
    [withOptionalField, "without optional fields"],
    [Buffer.concat([valid, gzipSync(csv)]), "one complete gzip member"],
    [valid.subarray(0, -3), "one complete gzip member"],
  ];
  for (const [contents, reason] of cases) {
    writeFileSync(file, contents);
    const result = spawnSync("python3", [resolve("scripts/package_share.py"), "--root", project,
      "--output", output], { encoding: "utf8" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(reason);
    expect(result.stderr).not.toContain(credential);
    expect(existsSync(output)).toBe(false);
  }
});
