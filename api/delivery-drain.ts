import { deliverNext } from "../src/delivery.js";
import { loadManagedOutbox } from "../src/managed-outbox.js";
import { secretMatches } from "../src/request-auth.js";
import { sendTelegramWithOutcome } from "../src/telegram.js";

interface Request {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface Response {
  status(code: number): Response;
  json(body: unknown): unknown;
  setHeader(name: string, value: string): unknown;
}

export default async function deliveryDrain(req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  // Vercel Cron uses GET. An external scheduler can use POST.
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const config = loadManagedOutbox();
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = process.env;
  if (config.mode !== "managed" || !token || !chat)
    return res.status(503).json({ error: "Managed delivery not configured" });
  const auth = req.headers.authorization;
  if (typeof auth !== "string" || !auth.startsWith("Bearer ") || !secretMatches(auth.slice(7), config.drainSecret))
    return res.status(401).json({ error: "Unauthorized" });

  const results = { sent: 0, retry_scheduled: 0, ambiguous: 0, dead_lettered: 0, lease_lost: 0 };
  const start = Date.now();
  try {
    for (let count = 0; count < 4 && Date.now() - start < 20_000; count++) {
      const result = await deliverNext(config.repository, (signal) => sendTelegramWithOutcome(signal, token, chat), Date.now());
      if (result.kind === "idle") break;
      if (result.kind === "lease_lost") {
        results.lease_lost++;
        break;
      }
      results[result.decision.state]++;
      if (result.decision.state !== "sent") break;
    }
    return res.status(200).json({ ok: true, ...results });
  } catch {
    return res.status(502).json({ error: "Outbox drain not confirmed", ...results });
  }
}
