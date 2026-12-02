import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { createServer, request } from "node:http";
import webhook from "../api/webhook.js";
import { validate } from "../src/validation.js";
const signalCore = {
  eventId: "test",
  eventType: "BUY_SIGNAL",
  symbol: "XAUUSD",
  timeframe: "1",
  direction: "BUY",
  strategy: "A",
  entry: 100,
  sl: 99,
  quality: 85,
  timestamp: 1793332800000,
  h1Trend: "Bullish",
};
const sample = { ...signalCore, tp1: 101, tp2: 102, tp3: 103 };
const oneTarget = {
  ...signalCore,
  symbol: "FOREXCOM:XAUUSD",
  timeframe: "5",
  targetMode: "SINGLE",
  tp: 103,
  status: "CONFIRMED",
  executionModel: "INDICATOR_ESTIMATE",
};
const secret = "a".repeat(48);
beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "token");
  vi.stubEnv("TELEGRAM_CHAT_ID", "123");
  vi.stubEnv("TRADINGVIEW_WEBHOOK_SECRET", secret);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
async function call(overrides: Record<string, unknown> = {}) {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    setHeader: vi.fn(),
  };
  await webhook(
    {
      method: "POST",
      query: { secret },
      headers: { "content-type": "application/json" },
      body: sample,
      ...overrides,
    },
    res,
  );
  return res;
}
it("rejects unauthorized before sending", async () => {
  expect(
    (await call({ query: { secret: "wrong" } })).status,
  ).toHaveBeenCalledWith(401);
});
it("rejects GET", async () => {
  expect((await call({ method: "GET" })).status).toHaveBeenCalledWith(405);
});
it("rejects wrong content type", async () => {
  expect((await call({ headers: {} })).status).toHaveBeenCalledWith(415);
});
it("rejects contradictory pending entry notifications before network access", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  for (const status of ["DETECTED", "WAITING_CONFIRMATION", "ENTRY_PENDING", "INVALIDATED", "EXPIRED", "CLOSED"]) {
    expect((await call({ body: { ...sample, status } })).status).toHaveBeenCalledWith(400);
    expect(() => validate({ ...sample, eventType: "SELL_SIGNAL", direction: "SELL", sl: 101, tp1: 99, tp2: 98, tp3: 97, status })).toThrow("not confirmed");
  }
  expect(fetcher).not.toHaveBeenCalled();
});
it("preserves confirmed and legacy entry payload compatibility", () => {
  for (const status of [undefined, "CONFIRMED", "ENTRY_TRIGGERED"])
    expect(validate({ ...sample, status }).eventType).toBe("BUY_SIGNAL");
});
it("requires a provided entry-triggered status to match its event", () => {
  expect(() => validate({ ...sample, eventType: "ENTRY_TRIGGERED", status: "CONFIRMED" })).toThrow("mismatch");
  expect(validate({ ...sample, eventType: "ENTRY_TRIGGERED", status: "ENTRY_TRIGGERED" }).status).toBe("ENTRY_TRIGGERED");
});
it("rejects malformed and oversized bodies", async () => {
  expect((await call({ body: "{" })).status).toHaveBeenCalledWith(400);
  expect((await call({ body: "x".repeat(9000) })).status).toHaveBeenCalledWith(
    413,
  );
});
it("enforces the original request byte limit when the platform has parsed JSON", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(
    (
      await call({
        headers: {
          "content-type": "application/json",
          "content-length": "8193",
        },
        body: sample,
      })
    ).status,
  ).toHaveBeenCalledWith(413);
  expect(fetcher).not.toHaveBeenCalled();
});
it("rejects malformed and repeated content-length headers", async () => {
  for (const contentLength of ["-1", "8kb", "9007199254740992", ["10", "10"]])
    expect(
      (
        await call({
          headers: { "content-type": "application/json", "content-length": contentLength },
        })
      ).status,
    ).toHaveBeenCalledWith(400);
});
it("bounds streamed JSON before reading a parsed body", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    setHeader: vi.fn(),
  };
  await webhook(
    {
      method: "POST",
      query: { secret },
      headers: { "content-type": "application/json" },
      get body() {
        throw new Error("the parsed body must not be accessed");
      },
      async *[Symbol.asyncIterator]() {
        yield Buffer.alloc(8193, 32);
      },
    },
    res,
  );
  expect(res.status).toHaveBeenCalledWith(413);
  expect(fetcher).not.toHaveBeenCalled();
});
it("returns 413 over a live HTTP connection for an oversized chunked body", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  let requestDestroyedAtResponse: boolean | undefined;
  const server = createServer((req, res) => {
    void webhook(Object.assign(req, { query: { secret } }), {
      setHeader: (name, value) => res.setHeader(name, value),
      status(code) {
        requestDestroyedAtResponse = req.destroyed;
        res.statusCode = code;
        return this;
      },
      json(body) {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(body));
      },
    });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP address");
    const result = await new Promise<{ status?: number; body: string }>((resolve, reject) => {
      const client = request({
        hostname: "127.0.0.1",
        port: address.port,
        method: "POST",
        headers: { "Content-Type": "application/json", Connection: "close" },
      }, (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => { body += chunk; });
        response.on("error", reject);
        response.on("end", () => {
          client.end();
          resolve({ status: response.statusCode, body });
        });
      });
      client.on("error", reject);
      client.setTimeout(2_000, () => client.destroy(new Error("Expected oversized response")));
      // Leave the body open until the handler rejects it. No length is declared.
      client.write(Buffer.alloc(8193, 32));
    });
    expect(result.status).toBe(413);
    expect(JSON.parse(result.body)).toEqual({ error: "Payload too large" });
    expect(requestDestroyedAtResponse).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
it("parses valid streamed JSON without a database or parsed-body helper", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response('{"ok":true}')),
  );
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    setHeader: vi.fn(),
  };
  await webhook(
    {
      method: "POST",
      query: { secret },
      headers: { "content-type": "application/json" },
      async *[Symbol.asyncIterator]() {
        yield Buffer.from(JSON.stringify(sample));
      },
    },
    res,
  );
  expect(res.status).toHaveBeenCalledWith(200);
});
it("uses cached JSON after the request stream is drained and still enforces the size limit", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{"ok":true}'));
  vi.stubGlobal("fetch", fetcher);
  const stream = {
    async *[Symbol.asyncIterator]() {},
  };
  expect((await call({ ...stream, body: sample })).status).toHaveBeenCalledWith(200);
  expect((await call({ ...stream, body: { ...sample, extra: "x".repeat(8192) } })).status).toHaveBeenCalledWith(413);
  expect((await call({ ...stream, body: undefined })).status).toHaveBeenCalledWith(400);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("uses nonempty raw JSON ahead of cached body and rejects malformed raw bytes", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{"ok":true}'));
  vi.stubGlobal("fetch", fetcher);
  const response = await call({
    body: sample,
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ ...sample, eventId: "raw-event" }));
    },
  });
  expect(response.json).toHaveBeenCalledWith({ ok: true, eventId: "raw-event" });
  expect((await call({
    body: sample,
    async *[Symbol.asyncIterator]() {
      yield Buffer.from([0xff]);
    },
  })).status).toHaveBeenCalledWith(400);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("rejects reversed prices, nonfinite values, wrong direction, score and timestamp", () => {
  for (const change of [
    { sl: 101 },
    { tp2: 100 },
    { entry: NaN },
    { quality: 101 },
    { timestamp: 1.2 },
    { direction: "SELL" },
  ])
    expect(() => validate({ ...sample, ...change })).toThrow();
});
it("accepts valid short and management events", () => {
  expect(
    validate({
      ...sample,
      eventType: "STOP_LOSS_HIT",
      direction: "SELL",
      sl: 101,
      tp1: 99,
      tp2: 98,
      tp3: 97,
    }).direction,
  ).toBe("SELL");
});
it("passes single-target signal and lifecycle messages through to Telegram", async () => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response('{"ok":true}')));
  vi.stubGlobal("fetch", fetcher);
  const closedAt = oneTarget.timestamp + 300_000;
  const events = [
    {},
    { eventType: "SELL_SIGNAL", direction: "SELL", sl: 101, tp: 97 },
    { eventType: "ENTRY_TRIGGERED", status: "ENTRY_TRIGGERED", filledEntry: 100.1 },
    { eventType: "SIGNAL_INVALIDATED", status: "INVALIDATED" },
    { eventType: "SIGNAL_INVALIDATED", status: "EXPIRED" },
    ...["STOP", "TARGET", "TIME_EXIT"].map((closeReason) => ({
      eventType: "TRADE_CLOSED", status: "CLOSED", closedAt, closeReason,
    })),
  ];
  for (const [index, change] of events.entries()) {
    const alert = { ...oneTarget, ...change, eventId: `single-${index}` };
    const response = await call({ body: JSON.stringify(alert) });
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith({ ok: true, eventId: alert.eventId });
    const delivered = JSON.parse(fetcher.mock.calls[index][1].body);
    expect(delivered.chat_id).toBe("123");
    expect(delivered.text).toContain(alert.eventType);
    expect(delivered.text).toContain(`TP: ${alert.tp} (3.00R)`);
    expect(delivered.text).not.toMatch(/^TP[123]:/m);
    if (alert.status === "CONFIRMED")
      expect(delivered.text).toContain("Plan confirmed · awaiting modeled entry");
    if ("closeReason" in alert) expect(delivered.text).toContain(`Closed: ${alert.closeReason}`);
  }
  expect(fetcher).toHaveBeenCalledTimes(events.length);
});
it("rejects conflicting targets and inconsistent single-target events before delivery", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  for (const bad of [
    { ...oneTarget, tp: undefined },
    { ...oneTarget, tp: 100 },
    { ...oneTarget, tp: 99 },
    { ...oneTarget, tp1: 101 },
    { ...oneTarget, targetMode: "MULTIPLE" },
    { ...oneTarget, status: "ENTRY_PENDING" },
    { ...oneTarget, status: "ENTRY_TRIGGERED" },
    { ...oneTarget, status: undefined },
    { ...oneTarget, eventType: "TP1_HIT", status: "CLOSED" },
    { ...oneTarget, eventType: "ENTRY_TRIGGERED", status: "CONFIRMED" },
    { ...oneTarget, eventType: "SIGNAL_INVALIDATED", status: "CONFIRMED" },
    { ...oneTarget, eventType: "TRADE_CLOSED", status: "CLOSED" },
    { ...oneTarget, eventType: "TRADE_CLOSED", status: "CLOSED", closeReason: "TARGET" },
    { ...oneTarget, eventType: "TRADE_CLOSED", status: "CLOSED", closeReason: "TP1", closedAt: sample.timestamp },
    { ...sample, tp: 104 },
    { ...sample, eventType: "TRADE_CLOSED", closeReason: "TARGET", closedAt: sample.timestamp },
  ]) {
    expect((await call({ body: JSON.stringify(bad) })).status).toHaveBeenCalledWith(400);
  }
  expect(fetcher).not.toHaveBeenCalled();
});
it("returns success only after Telegram responds", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response('{"ok":true}')),
  );
  expect((await call()).status).toHaveBeenCalledWith(200);
});
it("returns 502 on delivery failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
  expect((await call()).status).toHaveBeenCalledWith(502);
});
it("returns 503 when configuration is missing", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
  expect((await call()).status).toHaveBeenCalledWith(503);
});
it("does not report success before Telegram acknowledges", async () => {
  let acknowledge!: (value: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn().mockReturnValue(
      new Promise<Response>((resolve) => {
        acknowledge = resolve;
      }),
    ),
  );
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    setHeader: vi.fn(),
  };
  const request = webhook(
    {
      method: "POST",
      query: { secret },
      headers: { "content-type": "application/json" },
      body: sample,
    },
    res,
  );
  expect(res.json).not.toHaveBeenCalled();
  acknowledge(new Response('{"ok":true}'));
  await request;
  expect(res.status).toHaveBeenCalledWith(200);
});
it("allows repeated delivery without claiming persistent deduplication", async () => {
  const fetcher = vi
    .fn()
    .mockImplementation(() => Promise.resolve(new Response('{"ok":true}')));
  vi.stubGlobal("fetch", fetcher);
  await call();
  await call();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("returns 400 for a missing body and accepts JSON charset content type", async () => {
  expect((await call({ body: undefined })).status).toHaveBeenCalledWith(400);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response('{"ok":true}')),
  );
  expect(
    (
      await call({
        headers: { "content-type": "application/json; charset=utf-8" },
      })
    ).status,
  ).toHaveBeenCalledWith(200);
});
it("rejects repeated secret query parameters and invalid configured secret lengths", async () => {
  expect(
    (await call({ query: { secret: [secret, secret] } })).status,
  ).toHaveBeenCalledWith(401);
  vi.stubEnv("TRADINGVIEW_WEBHOOK_SECRET", "x".repeat(257));
  expect((await call()).status).toHaveBeenCalledWith(503);
});
