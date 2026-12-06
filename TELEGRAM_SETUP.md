# Telegram and Vercel

1. Create a bot through Telegram's official BotFather; retain the token privately. Send your bot a message (or add it to the intended group with permission to post). Obtain the target chat ID from an authorized Bot API `getUpdates` response after sending a message. Do not use public third-party token-checking sites. No polling service is part of this project.
2. Generate a secret locally: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Use this generated value, not a sample. The handler requires at least 32 characters; use the 64-character generated hex string.
3. Import this project directory into Vercel. Set Node.js to 22.x. Use framework preset Other, no frontend build/output directory. For CLI deployment, run from this directory after signing in. Deployment has not been performed as part of this build.
4. Configure TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, TRADINGVIEW_WEBHOOK_SECRET in Vercel environment variables for the desired environments. Redeploy after changing variables. `.env.example` contains names only. Vercel uses the package `engines` setting for Node22.
5. The endpoint is POST `/api/webhook`. For TradingView-compatible URL authentication, the rewrite maps POST `/api/webhook/SECRET` to `/api/webhook?secret=SECRET`. The handler requires the secret, application/json, and a valid payload. It uses constant-time comparison of SHA-256 hashes, not a request signature. TradingView is not expected to supply custom authorization headers or HMAC signatures.
6. Create the TradingView alert described in TRADINGVIEW_SETUP.md. Watch alert logs, Vercel responses and the phone notification. Use only non-sensitive test payloads; never paste secrets into issue reports, source control, screenshots or shared logs. URL secrets can appear in access logs—restrict log access and rotate exposed secrets.

In direct mode the API returns 200 after it receives Telegram JSON `ok:true`. In managed mode 202 confirms durable acceptance and reports the stored delivery state. A conflicting payload with the same event ID returns 409. Both modes return 400 for malformed signals, 401 for bad authentication, 405 for unsupported methods, 413 for application bodies over 8 KiB, 415 for other content types, 503 for missing configuration and 502 when the upstream outcome cannot be confirmed. Platform body limits may reject earlier. Core fields and any supplied recognized metadata must pass validation. Optional metadata includes executionModel, signalPrice, filledEntry (nullable), managedSl, targetSource, setupTimestamp, eventTimestamp, entryMode and status. Initial plan price ordering is validated independently of a tightened stop or slipped fill, which can legitimately cross earlier levels. Trade prices must be positive and strictly ordered by direction, scores within 0–100, timestamps positive safe-integer milliseconds through 2100. Authentication also applies to historical and manual test events.

Leave `SIGNAL_OUTBOX_URL` and `SIGNAL_OUTBOX_KEY` unset to use the default direct mode. The Telegram request times out after 2.2 seconds, and the webhook function has a 10-second maximum. TradingView allows three seconds including overhead. In direct mode a failure can result in a missed alert or a repeated message when TradingView resubmits it. The webhook response hides tokens and upstream response bodies.

Messages escape all dynamic string markup, display actual signal prices and R ratios, and format the event timestamp in Asia/Phnom_Penh (UTC+7), falling back to plan time for older payloads. The plan timestamp is also shown in UTC. H1 context is frozen at plan confirmation. Signal price, planned entry and indicator/emulator filled entry are distinguished; initial SL and managed SL are separate. Notifications describe chart simulation, never a broker fill. V1 does not place trades.

## Optional managed delivery

The webhook reads raw JSON first and accepts cached parsed JSON when the runtime has already consumed the stream. Both paths enforce the 8 KiB limit. An oversized streamed body returns HTTP 413 before forwarding a message. [Vercel request body](https://vercel.com/docs/functions/runtimes/node-js#request-body) · [Node.js stream iterator](https://nodejs.org/api/stream.html#readableiteratoroptions)

1. Apply [the SQL migration](src/managed-outbox.sql) in the Supabase SQL Editor for a project with the Data API enabled. The tables use a private schema, and only the service role can call the four public functions. The Git checkout keeps the migration and local tests. [Supabase Data API permissions](https://supabase.com/docs/guides/api/securing-your-api)
2. Configure `SIGNAL_OUTBOX_URL` with the HTTPS project URL and `SIGNAL_OUTBOX_KEY` with its server-side `sb_secret_` key, kept in the Vercel secret environment. Set a separate random `CRON_SECRET` of at least 32 characters. Keep the existing Telegram and TradingView variables. Incomplete managed delivery settings fail closed to avoid accidental direct delivery. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
3. Deploy the webhook and drain functions. Schedule frequent requests to `/api/delivery-drain` with the `Authorization: Bearer <CRON_SECRET>` header. An external scheduler can use POST. Vercel Cron uses GET and plan limits determine scheduling frequency. The repository leaves scheduling to the deployment. Enable the TradingView alert only after the drain is running. [Vercel Cron setup](https://vercel.com/docs/cron-jobs/manage-cron-jobs)

The webhook uses a bounded database request and acknowledges only after insert or deduplication. The drain handles up to four ready events per invocation. It uses database leases to coordinate concurrent workers, records Telegram's message ID on acknowledgement, respects Telegram's retry delay for rate limits and stops retrying after the configured policy limit. The drain selects ready events by first acceptance time and then event ID. Separate webhook requests and Telegram can arrive in a different order. Matching delivery records by event ID preserves their original plan and observation timestamps. [Telegram response parameters](https://core.telegram.org/bots/api#responseparameters)

A timeout after a send may have started, or an expired lease after request start, leaves the event `ambiguous` for review. This prevents an automatic duplicate at the cost of leaving the final outcome uncertain. Check the Telegram chat before manually replacing an ambiguous notification. A `dead_lettered` row records a definitive failure or exhausted retry budget. The database owner can inspect authorization, queue and receipt state through the SQL Editor:

```sql
select event_id, state, attempt_count, message_id, last_error
from signal_delivery.outbox
order by first_seen_at desc
limit 100;
```

Local tests execute the migration in embedded PostgreSQL and exercise the relay with simulated Telegram responses. Hosted configuration, scheduler execution and a native TradingView alert through the hosted relay still require a live check.

## FOREX.com single-target Indicator

For a paper alert, use [the FOREX.com OHLC review Indicator](pine/experiments/indicator_single_target_forexcom_ohlc_review.pine) with a relay deployment that accepts `targetMode: "SINGLE"` and one `tp` price. The default chart settings enable Module A only. The all-module research presets and native checks are documented separately. The relay also accepts older alerts with three ordered target prices. [Native tests and settings](reports/native-v090/single-target-review-2026-11-29.md#december-2-ohlc-execution-upgrade)

1. On a standard `FOREXCOM:XAUUSD` chart, load the Indicator and review its timeframe, strategy modules, risk filters and session. Disable **Restrict new plans to date window** for ongoing paper alerts.
2. Enable **Send single-target webhook alerts** in the Indicator's Inputs. Create an alert with the Indicator as the condition and **Any alert() function call**. TradingView stores the script, symbol, timeframe and inputs when it creates the alert. Recreate it when those settings change.
3. Enable **Webhook URL** and use the authenticated relay URL described above. This requires a TradingView plan that supports webhook alerts and two-factor authentication. Check **Webhook status** in TradingView's alert log and match its event ID to the Telegram message during the first authorized delivery test.

BUY and SELL messages report a confirmed plan awaiting an estimated entry. Follow-up messages report the estimated entry, an expired or invalidated plan, or an estimated stop, target or time exit. Each message carries the same planned prices and its own stable event ID. The Indicator only sends on confirmed realtime bars. The research log input can output the same JSON for inspection on historical candles.

TradingView gives a webhook three seconds to respond and can resend eligible HTTP 5xx responses up to three times. Verify the event ID in the alert log, the managed delivery record if enabled, and the Telegram message. [TradingView webhook setup](https://www.tradingview.com/support/solutions/43000529348-how-to-configure-webhook-alerts/) · [TradingView webhook resubmission](https://www.tradingview.com/support/solutions/43000735201-webhook-resubmission/) · [TradingView alert snapshots](https://www.tradingview.com/pine-script-docs/faq/alerts/)

[Telegram Bot API](https://core.telegram.org/bots/api#sendmessage) · [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
