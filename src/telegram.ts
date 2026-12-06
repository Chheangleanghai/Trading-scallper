import type { Signal } from "./types.js";
import type { TelegramOutcome } from "./delivery.js";
export const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const conceptNames: Readonly<Record<string, string>> = {
  A_SWEEP_MSS_FVG: "A · Sweep / MSS / FVG",
  B_CRT: "B · CRT range reversal",
  C_TURTLE_SOUP: "C · Confirmed-pivot false breakout",
  D_SNR: "D · K-SNR (confirmed support/resistance)",
  E_DEMAND: "E · Demand retest",
  E_SUPPLY: "E · Supply retest",
  F_TREND_PULLBACK: "F · Structural trend pullback",
  G_AMD: "G · Compressed-range AMD approximation",
  H_QUASIMODO: "H · Confirmed Quasimodo approximation",
};
export function formatMessage(s: Signal): string {
  const concept = Object.hasOwn(conceptNames, s.strategy) ? conceptNames[s.strategy] : s.strategy;
  const risk = Math.abs(s.entry - s.sl);
  const formatTarget = (label: string, price: number) =>
    `${label}: ${price} (${(Math.abs(price - s.entry) / risk).toFixed(2)}R)`;
  const targetPrices = s.targetMode === "SINGLE"
    ? formatTarget("TP", s.tp)
    : [formatTarget("TP1", s.tp1), formatTarget("TP2", s.tp2), formatTarget("TP3", s.tp3)].join("\n");
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Phnom_Penh",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(s.eventTimestamp ?? s.timestamp));
  const model =
    s.executionModel === "STRATEGY_EMULATOR"
      ? "Strategy emulator"
      : s.executionModel === "INDICATOR_ESTIMATE"
        ? "Indicator estimate"
        : "Execution model not reported";
  const fillLabel = s.executionModel
    ? `Filled entry (${model})`
    : "Reported filled entry (model not reported)";
  const status = s.targetMode === "SINGLE" && s.status === "CONFIRMED"
    ? "Plan confirmed · awaiting modeled entry"
    : s.status;
  const details = [
    s.scriptVersion ? `Script: ${escapeHtml(s.scriptVersion)}` : "",
    s.reason ? `Why: ${escapeHtml(s.reason)}` : "",
    s.setupProgress ? `Setup: ${escapeHtml(s.setupProgress)}` : "",
    s.alignment ? `Alignment: ${escapeHtml(s.alignment)}` : "",
    s.entryMode ? `Entry mode: ${escapeHtml(s.entryMode)}` : "",
    status ? `Status: ${escapeHtml(status)}` : "",
    s.signalPrice !== undefined ? `Signal close: ${s.signalPrice}` : "",
    s.filledEntry != null
      ? `${fillLabel}: ${s.filledEntry}`
      : "Filled entry: not reported",
    s.managedSl !== undefined ? `Managed SL: ${s.managedSl}` : "",
    s.targetSource ? `${s.targetMode === "SINGLE" ? "Target" : "Targets"}: ${escapeHtml(s.targetSource)}` : "",
    s.closeReason ? `Closed: ${escapeHtml(s.closeReason)} at ${new Date(s.closedAt!).toISOString()}` : "",
    s.exitPrice !== undefined ? `Exit price (emulator): ${s.exitPrice}` : "",
    s.realizedNet !== undefined ? `Realized net (emulator, after fees): ${s.realizedNet.toFixed(2)} ${escapeHtml(s.realizedCurrency!)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return `🚨 <b>XAUUSD SMART SCALPER PRO</b>
${s.direction === "BUY" ? "🟢" : "🔴"} ${escapeHtml(s.eventType)}
━━━━━━━━━━━━━━━━
Symbol: ${escapeHtml(s.symbol)}
Timeframe: ${escapeHtml(s.timeframe)}
H1: ${escapeHtml(s.h1Trend)}
Strategy: ${escapeHtml(s.strategy)}
Concept: ${escapeHtml(concept)}
Quality: ${s.quality}/100 (heuristic)
ENTRY (planned): ${s.entry}
INITIAL SL: ${s.sl}
${targetPrices}
${details}
Event time: ${time} Cambodia (UTC+7)
Plan time (UTC): ${new Date(s.timestamp).toISOString()}
ID: ${escapeHtml(s.eventId)}
${model}; no broker fill confirmation.
⚠️ Trading involves risk.`;
}
function asObject(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function requestTelegram(s: Signal, token: string, chatId: string): Promise<Response> {
  return fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: formatMessage(s), parse_mode: "HTML" }),
    signal: AbortSignal.timeout(2200),
  });
}

export async function sendTelegramWithOutcome(
  s: Signal,
  token: string,
  chatId: string,
): Promise<TelegramOutcome> {
  let response: Response;
  try {
    response = await requestTelegram(s, token, chatId);
  } catch {
    return { kind: "transport_error", requestMayHaveReachedTelegram: true };
  }

  const body = asObject(await response.json().catch(() => undefined));
  if (response.ok && body?.ok === true) {
    const messageId = asObject(body.result)?.message_id;
    return typeof messageId === "number" && Number.isSafeInteger(messageId) && messageId >= 0
      ? { kind: "accepted", messageId }
      : { kind: "transport_error", requestMayHaveReachedTelegram: true };
  }

  const apiError = body?.error_code;
  const explicitRejection = body?.ok === false && typeof apiError === "number" &&
    Number.isInteger(apiError) && apiError >= 400 && apiError <= 599 &&
    (response.ok || apiError === response.status);
  const status = explicitRejection ? apiError : response.status;
  if (status === 429) {
    const retryAfter = asObject(body?.parameters)?.retry_after;
    if (
      typeof retryAfter === "number" && Number.isSafeInteger(retryAfter) && retryAfter >= 0 &&
      Number.isSafeInteger(Date.now() + retryAfter * 1000)
    ) {
      return { kind: "http_error", status, retryAfterSeconds: retryAfter };
    }
    return { kind: "http_error", status };
  }
  if (status !== 408 && ((status >= 400 && status < 500) || explicitRejection))
    return { kind: "http_error", status };

  // An unreadable success or intermediary failure leaves the send result unknown.
  return { kind: "transport_error", requestMayHaveReachedTelegram: true };
}

export async function sendTelegram(s: Signal, token: string, chatId: string): Promise<void> {
  const response = await requestTelegram(s, token, chatId);
  if (!response.ok) throw new Error("Telegram request failed");
  if (asObject(await response.json())?.ok !== true) throw new Error("Telegram delivery rejected");
}
