import { randomUUID } from "node:crypto";
import {
  payloadSha256,
  type AtomicAcceptResult,
  type ClaimedOutboxRecord,
  type DeliveryDecision,
  type DeliveryState,
  type OutboxRecord,
  type WorkerOutboxRepository,
} from "./delivery.js";
import { validate } from "./validation.js";

const states = new Set<unknown>(["queued", "processing", "sent", "retry_scheduled", "ambiguous", "dead_lettered"]);
const secretConfigured = (secret: string | undefined): secret is string => !!secret && secret.length >= 32 && secret.length <= 256;

export type ManagedOutboxConfig =
  | { mode: "direct" }
  | { mode: "invalid" }
  | { mode: "managed"; repository: ManagedOutbox; drainSecret: string };

export function loadManagedOutbox(env: NodeJS.ProcessEnv = process.env): ManagedOutboxConfig {
  const { SIGNAL_OUTBOX_URL: address, SIGNAL_OUTBOX_KEY: key, CRON_SECRET: drainSecret } = env;
  if (!address && !key) return { mode: "direct" };
  if (!address || !key?.startsWith("sb_secret_") || !secretConfigured(drainSecret))
    return { mode: "invalid" };
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
      return { mode: "invalid" };
    return { mode: "managed", repository: new ManagedOutbox(url.origin, key), drainSecret };
  } catch {
    return { mode: "invalid" };
  }
}

const isInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid outbox response");
  return value as Record<string, unknown>;
}

function record(value: unknown): OutboxRecord {
  const row = object(value);
  const payload = validate(row.payload);
  if (typeof row.source !== "string" || row.event_id !== payload.eventId ||
      row.payload_sha256 !== payloadSha256(payload) || !states.has(row.state) ||
      !isInt(row.attempt_count) || !isInt(row.first_seen_at) || !isInt(row.updated_at))
    throw new Error("Invalid outbox record");
  return {
    source: row.source,
    eventId: payload.eventId,
    payloadSha256: row.payload_sha256 as string,
    payload,
    state: row.state as DeliveryState,
    attemptCount: row.attempt_count,
    firstSeenAt: row.first_seen_at,
    updatedAt: row.updated_at,
  };
}

/** The SQL migration owns all atomic state changes and exposes only four RPCs. */
export class ManagedOutbox implements WorkerOutboxRepository {
  constructor(private readonly origin: string, private readonly key: string) {}

  private async rpc(name: string, body: Record<string, unknown>): Promise<unknown> {
    const response = await fetch(`${this.origin}/rest/v1/rpc/signal_outbox_${name}`, {
      method: "POST",
      headers: { apikey: this.key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(1500),
      redirect: "error",
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Managed outbox request failed");
    }
    return response.json();
  }

  async acceptUnique(event: OutboxRecord): Promise<AtomicAcceptResult> {
    const reply = object(await this.rpc("accept", {
      p_source: event.source,
      p_event_id: event.eventId,
      p_hash: event.payloadSha256,
      p_payload: event.payload,
      p_now: event.firstSeenAt,
    }));
    const saved = record(reply.record);
    if (saved.source !== event.source || saved.eventId !== event.eventId)
      throw new Error("Outbox returned a different event");
    if ((reply.kind === "inserted" || reply.kind === "duplicate") && saved.payloadSha256 === event.payloadSha256)
      return { kind: reply.kind, record: saved };
    if (reply.kind === "collision_quarantined") {
      const quarantine = object(reply.quarantine);
      if (quarantine.existingPayloadSha256 === saved.payloadSha256 &&
          quarantine.incomingPayloadSha256 === event.payloadSha256 && isInt(quarantine.detectedAt)) {
        return {
          kind: reply.kind,
          record: saved,
          quarantine: {
            existingPayloadSha256: saved.payloadSha256,
            incomingPayloadSha256: event.payloadSha256,
            detectedAt: quarantine.detectedAt,
          },
        };
      }
    }
    throw new Error("Invalid outbox acceptance response");
  }

  async claimNext(now: number, leaseMs = 30_000, maxAttempts: number): Promise<ClaimedOutboxRecord | undefined> {
    const token = randomUUID();
    const leaseUntil = now + leaseMs;
    const reply = await this.rpc("claim", {
      p_now: now, p_lease_until: leaseUntil, p_lease_token: token, p_max_attempts: maxAttempts,
    });
    if (reply === null) return undefined;
    const row = object(reply);
    const claimed = record(row);
    if (claimed.state !== "processing" || row.lease_token !== token || row.lease_until !== leaseUntil ||
        claimed.attemptCount < 1 || claimed.updatedAt !== now)
      throw new Error("Invalid outbox claim");
    return { ...claimed, state: "processing", leaseToken: token, leaseUntil };
  }

  async markSendStarted(claim: ClaimedOutboxRecord, now: number): Promise<boolean> {
    return this.transition("start", claim, Math.max(now, Date.now()));
  }

  async finishClaim(claim: ClaimedOutboxRecord, decision: DeliveryDecision, now: number): Promise<boolean> {
    return this.transition("finish", claim, now, {
      p_state: decision.state,
      p_retry_at: decision.state === "retry_scheduled" ? decision.retryAt : null,
      p_message_id: decision.state === "sent" && decision.messageId !== undefined ? String(decision.messageId) : null,
      p_last_error: decision.state === "dead_lettered" || decision.state === "ambiguous" ? decision.reason : null,
    });
  }

  private async transition(
    name: "start" | "finish", claim: ClaimedOutboxRecord, now: number, extra?: Record<string, unknown>,
  ): Promise<boolean> {
    const reply = await this.rpc(name, {
      p_source: claim.source, p_event_id: claim.eventId, p_token: claim.leaseToken, p_now: now, ...extra,
    });
    if (typeof reply !== "boolean") throw new Error("Invalid outbox transition");
    return reply;
  }
}
