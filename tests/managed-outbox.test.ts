/// <reference types="emscripten" />

import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import deliveryDrain from "../api/delivery-drain.js";
import webhook from "../api/webhook.js";
import { enqueueSignal } from "../src/delivery.js";
import { ManagedOutbox } from "../src/managed-outbox.js";
import { validate } from "../src/validation.js";

const origin = "https://queue.example.test";
const key = "sb_secret_fake-test-key";
const webhookSecret = "a".repeat(48);
const drainSecret = "b".repeat(48);
const now = 1796210000000;
const plan = {
  targetMode: "SINGLE", eventId: "forexcom:5:plan-1:BUY_SIGNAL",
  eventType: "BUY_SIGNAL", status: "CONFIRMED", symbol: "FOREXCOM:XAUUSD",
  timeframe: "5", strategy: "B_CRT", direction: "BUY", entry: 4000, sl: 3995,
  tp: 4015, quality: 80, timestamp: now, h1Trend: "Bullish",
};
const statements = {
  accept: ["p_source", "p_event_id", "p_hash", "p_payload", "p_now"],
  claim: ["p_now", "p_lease_until", "p_lease_token", "p_max_attempts"],
  start: ["p_source", "p_event_id", "p_token", "p_now"],
  finish: ["p_source", "p_event_id", "p_token", "p_now", "p_state", "p_retry_at", "p_message_id", "p_last_error"],
} as const;
let db: PGlite;
let upstream: () => Response;
let rpcUnavailable: boolean;
let loseAcceptResponse: boolean;
const sent: string[] = [];

beforeAll(async () => {
  db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  const migration = readFileSync(new URL("../src/managed-outbox.sql", import.meta.url), "utf8");
  await db.exec(migration);
  await db.exec(migration);
});

afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await db.exec("truncate signal_delivery.outbox, signal_delivery.collisions");
  vi.setSystemTime(now);
  vi.stubEnv("SIGNAL_OUTBOX_URL", origin);
  vi.stubEnv("SIGNAL_OUTBOX_KEY", key);
  vi.stubEnv("CRON_SECRET", drainSecret);
  vi.stubEnv("TRADINGVIEW_WEBHOOK_SECRET", webhookSecret);
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-bot");
  vi.stubEnv("TELEGRAM_CHAT_ID", "test-chat");
  sent.length = 0;
  rpcUnavailable = false;
  loseAcceptResponse = false;
  upstream = () => Response.json({ ok: true, result: { message_id: 123 } });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    if (url === "https://api.telegram.org/bottest-bot/sendMessage") {
      expect(body.chat_id).toBe("test-chat");
      sent.push(String(body.text));
      return upstream();
    }
    const prefix = origin + "/rest/v1/rpc/signal_outbox_";
    expect(url.startsWith(prefix)).toBe(true);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("apikey")).toBe(key);
    expect(init.redirect).toBe("error");
    const name = url.slice(prefix.length) as keyof typeof statements;
    const params = statements[name];
    expect(params).toBeDefined();
    expect(Object.keys(body).sort()).toEqual([...params].sort());
    if (rpcUnavailable) return Response.json({ message: "Store unavailable" }, { status: 503 });
    const markers = params.map((_, index) => "$" + (index + 1));
    const result = await db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      return tx.query<{ result: unknown }>(
        `select public.signal_outbox_${name}(${markers.join(",")}) as result`,
        params.map((param) => body[param]),
      );
    });
    if (name === "accept" && loseAcceptResponse) return new Response("", { status: 502 });
    return Response.json(result.rows[0].result);
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const mockResponse = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn(), setHeader: vi.fn() });

async function receive(body: unknown, secret = webhookSecret) {
  const res = mockResponse();
  await webhook({ method: "POST", query: { secret }, body, headers: { "content-type": "application/json" } }, res);
  return [res.status.mock.lastCall?.[0], res.json.mock.lastCall?.[0]] as const;
}

async function drain(secret = drainSecret, method = "POST") {
  const res = mockResponse();
  await deliveryDrain({ method, headers: { authorization: "Bearer " + secret } }, res);
  return [res.status.mock.lastCall?.[0], res.json.mock.lastCall?.[0]] as const;
}

it("exposes only service-role operations and keeps the durable tables private", async () => {
  const { rows } = await db.query(`
    select
      has_function_privilege('anon', 'public.signal_outbox_accept(text,text,text,jsonb,bigint)', 'execute') as anon_accept,
      has_function_privilege('authenticated', 'public.signal_outbox_claim(bigint,bigint,uuid,integer)', 'execute') as authenticated_claim,
      has_function_privilege('service_role', 'public.signal_outbox_claim(bigint,bigint,uuid,integer)', 'execute') as service_claim,
      has_schema_privilege('service_role', 'signal_delivery', 'usage') as service_table_access`);
  expect(rows).toEqual([{ anon_accept: false, authenticated_claim: false, service_claim: true, service_table_access: false }]);
});

it("accepts concurrent identical webhook alerts once, quarantines conflicts and records one Telegram receipt", async () => {
  const accepted = [202, { ok: true, eventId: plan.eventId, delivery: "queued" }];
  expect(await Promise.all([receive(plan), receive(plan)])).toEqual([accepted, accepted]);
  expect(sent).toHaveLength(0);
  expect(await receive({ ...plan, tp: 4016 })).toEqual([409, { error: "Conflicting event ID", eventId: plan.eventId }]);
  expect((await db.query("select * from signal_delivery.collisions")).rows).toHaveLength(1);

  expect(await drain(webhookSecret)).toEqual([401, { error: "Unauthorized" }]);
  expect(sent).toHaveLength(0);
  const drains = await Promise.all([drain(), drain(drainSecret, "GET")]);
  expect(drains.map(([status]) => status)).toEqual([200, 200]);
  expect(drains.map(([, result]) => result.sent).sort()).toEqual([0, 1]);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("TP: 4015");
  const receipt = await db.query("select event_id, state, attempt_count, message_id from signal_delivery.outbox");
  expect(receipt.rows).toEqual([{ event_id: plan.eventId, state: "sent", attempt_count: 1, message_id: "123" }]);
  expect(await receive(plan)).toEqual([202, { ok: true, eventId: plan.eventId, delivery: "sent" }]);
  expect((await drain())[1].sent).toBe(0);
  expect(sent).toHaveLength(1);
});

it("respects Telegram retry_after and records the subsequent receipt", async () => {
  expect((await receive(plan))[0]).toBe(202);
  upstream = () => Response.json({ ok: false, error_code: 429, parameters: { retry_after: 30 } }, { status: 429 });
  expect((await drain())[1].retry_scheduled).toBe(1);
  expect((await db.query("select state, next_attempt_at::text from signal_delivery.outbox")).rows)
    .toEqual([{ state: "retry_scheduled", next_attempt_at: String(now + 30_000) }]);
  vi.setSystemTime(now + 29_999);
  expect((await drain())[1].sent).toBe(0);
  expect(sent).toHaveLength(1);
  vi.setSystemTime(now + 30_000);
  upstream = () => Response.json({ ok: true, result: { message_id: 456 } });
  expect((await drain())[1].sent).toBe(1);
  expect(sent).toHaveLength(2);
  expect((await db.query("select state, attempt_count, message_id from signal_delivery.outbox")).rows)
    .toEqual([{ state: "sent", attempt_count: 2, message_id: "456" }]);
});

it("reconciles a committed webhook request whose acknowledgement was lost", async () => {
  loseAcceptResponse = true;
  expect(await receive(plan)).toEqual([502, { error: "Outbox acceptance not confirmed" }]);
  loseAcceptResponse = false;
  expect(await receive(plan)).toEqual([202, { ok: true, eventId: plan.eventId, delivery: "queued" }]);
  expect((await drain())[1].sent).toBe(1);
  expect(sent).toHaveLength(1);
});

it("reclaims expired pre-send work but never resends an expired lease once a request may have started", async () => {
  const store = new ManagedOutbox(origin, key);
  await enqueueSignal(store, "tradingview", validate(plan), now);
  const original = (await store.claimNext(now, 30_000, 5))!;
  expect(await store.claimNext(now + 29_999, 30_000, 5)).toBeUndefined();
  const reclaimed = (await store.claimNext(now + 30_000, 30_000, 5))!;
  expect(reclaimed.attemptCount).toBe(2);
  expect(reclaimed.leaseToken).not.toBe(original.leaseToken);
  expect(await store.markSendStarted(original, now + 30_000)).toBe(false);
  expect(await store.markSendStarted(reclaimed, now + 30_000)).toBe(true);
  vi.setSystemTime(now + 60_000);
  expect((await drain())[1].sent).toBe(0);
  expect(await store.finishClaim(reclaimed, { state: "sent", messageId: 123 }, now + 60_000)).toBe(false);
  expect((await db.query("select state, last_error from signal_delivery.outbox")).rows).toEqual([
    { state: "ambiguous", last_error: "worker lease expired after request start; outcome unknown" },
  ]);
  expect(sent).toHaveLength(0);
});

it("drains eligible events in durable queue order, preserving same-candle entry and close", async () => {
  const entry = { ...plan, eventId: "position:ENTRY_TRIGGERED", eventType: "ENTRY_TRIGGERED", status: "ENTRY_TRIGGERED", filledEntry: 4000.02 };
  const closed = { ...entry, eventId: "position:TRADE_CLOSED", eventType: "TRADE_CLOSED", status: "CLOSED", closeReason: "STOP", closedAt: now };
  await receive(closed);
  await receive(entry);
  vi.setSystemTime(now + 1);
  await receive({ ...plan, eventId: "later:BUY_SIGNAL" });
  expect((await drain())[1].sent).toBe(3);
  expect(sent.map((text) => /^ID: (.+)$/m.exec(text)?.[1])).toEqual([entry.eventId, closed.eventId, "later:BUY_SIGNAL"]);
});

it("keeps an acknowledgement without a message receipt ambiguous and avoids an automatic duplicate", async () => {
  await receive(plan);
  upstream = () => Response.json({ ok: true });
  expect((await drain())[1].ambiguous).toBe(1);
  vi.setSystemTime(now + 60_000);
  expect((await drain())[1].sent).toBe(0);
  expect((await db.query("select state, message_id from signal_delivery.outbox")).rows)
    .toEqual([{ state: "ambiguous", message_id: null }]);
  expect(sent).toHaveLength(1);
});

it("fails closed if managed configuration or persistence is unavailable", async () => {
  expect(await receive(plan, drainSecret)).toEqual([401, { error: "Unauthorized" }]);
  vi.stubEnv("CRON_SECRET", "");
  expect(await receive(plan)).toEqual([503, { error: "Managed outbox not configured" }]);
  vi.stubEnv("CRON_SECRET", drainSecret);
  rpcUnavailable = true;
  expect(await receive(plan)).toEqual([502, { error: "Outbox acceptance not confirmed" }]);
  expect((await db.query("select * from signal_delivery.outbox")).rows).toHaveLength(0);
  expect(sent).toHaveLength(0);
});
