# Signal review — November 27, 2026

## Decision

Do not promote a new trading rule based on the single screenshot. The screenshot shows an indicator estimate that ended at its 15-minute time limit but omits the estimated exit price. The matching Strategy Tester row supplies the modeled entry, exit, and net result. The later move is outside that plan's stated holding period.

The screenshot's active study is `A-H Research diagnostics`, not the conservative production baseline. In that research source all A–H modules default on. The production engine defaults to A on and B–H off. The original research indicator calls `alert()` when its alert conditions occur; the estimated indicator does not represent a broker fill. The isolated review candidate gates both alert calls behind `allowResearchAlerts`, which defaults off.

## Screenshot finding

The displayed E supply/demand BUY plan was recorded at 16:25 WIB with planned entry 3680.22, initial stop 3676.44, and fixed-R targets 3684.00 / 3687.78 / 3691.56. The card reports `Time exit (est.) 16:40 WIB` and `Indicator estimate · no broker fill`. The TradingView Strategy Tester row for this plan shows E_DEMAND Long, entry 3680.24, exit 3680.36 at 16:40, and net −$1.48. Price moved 0.12 in the favorable direction, but the net result after the tester's configured costs was negative. The steep decline around 20:00 happened more than three hours later and was outside this plan's 15-minute horizon.

For the captured Nov 2–Nov 27 Strategy Tester period, the overview showed +$62.19 net, $104.08 maximum drawdown (1.04%), profit factor 1.166, and 59 profitable rows out of 115. These are the tester's closed-trade-row statistics: 115 rows are not necessarily 115 independent positions when partial exits split a position, so 59/115 must not be reported as a position-level win rate. The “By signals” display showed C_TURTLE_SOUP +$51.89, E_SUPPLY +$26.02, B_CRT +$16.76, F_TREND_PULLBACK +$6.31, E_DEMAND −$1.48, and Other •2 −$37.31; these totals alone do not validate future signal quality. TradingView blocked CSV export on the current Basic plan, preventing full position grouping from the native report.

## Code review

- The module E rule is an approximation: an opposite candle plus a displaced break of a confirmed swing creates a zone, and a later directional retest close can qualify it. It is not a universally defined supply/demand standard.
- The numeric score is a hand-weighted heuristic, not a calibrated win probability. The review candidate labels it explicitly.
- H1 values use the prior completed H1 candle in `request.security()` (`[1]` with `barmerge.lookahead_on`). Keep this confirmed-value pattern; it follows TradingView's documented method for consistent HTF values across historical and realtime bars. [TradingView Pine Script FAQ](https://www.tradingview.com/pine-script-docs/faq/other-data-and-timeframes/)
- Existing native data is too sparse by module to delete concepts permanently. In the November 6–20, 15-minute K-SNR run, the A–H selected portfolio had 36 completed positions and net −$49.13 after commission. Module counts were B 25, C 6, D 1, E 1, F 1, and G 2. Those counts cannot establish the future quality of E, F, or G. Across holding variants, portfolio results changed materially, so choosing a single duration or module from those same dates would be vulnerable to selection bias.
- The prior M15 alignment comparison was mixed: in one short captured window it changed net from +$54.69 to −$5.06; a different retrospective period moved in the other direction. Leave it as a separate hypothesis. Do not make it a default filter from those results.

Published support/resistance work in FX found predictive power that varied across pairs and firms, so it motivates testing distinct rejection and continuation rules but does not validate this XAUUSD M5 implementation. [New York Fed study by Carol Osler](https://www.newyorkfed.org/research/epr/00v06n2/0007osle.html)

## Isolated review candidate

Created `pine/experiments/indicator_signal_quality_review.pine` as an isolated copy of the 1,333-line production indicator, rather than the 2,026-line diagnostics indicator. The production engine and frozen OOS sources remain unchanged. The candidate:

- defaults to the existing A-only baseline; B–H remain available for one-at-a-time research but start disabled;
- disables notifications by default because this is an indicator estimate, not a broker fill;
- keeps the score identified as `Setup score · not win %`;
- defaults to the next candle's open for estimated time exits in Close entry mode;
- retains the production signal rules and removes the A–H diagnostic event ledger from this lighter test copy.

The next-open option queues a time-only exit at the deadline and releases the plan slot when the following candle is confirmed. A stop or TP3 on the deadline candle can still close the position. The queued exit skips later stop and target touches and reports its closure at the next confirmed close. The lighter copy does not capture an exit price. Turning the option off restores close-based timing, which is also the model for Limit and Breakout entries. The earlier two-week TradingView experiment matched all 36 K-SNR and 41 MSNR Strategy plans with this timing model. Those counts come from the previous all-module experiment. [TradingView timing comparison](time-exit-timing-2026-11-21/README.md)

## Rule-by-rule decision

- **A · Sweep/MSS/FVG:** keep as the conservative baseline. It requires a confirmed swing sweep, a later displacement/MSS with an FVG, then a later retest. This is a clearly staged rule, but the available sample does not prove an edge.
- **B–H:** keep disabled by default. Their definitions are approximations and their historical module samples are small or mixed; B and G lost money in the November 6–19 Strategy capture after costs, while that sample is retrospective and not enough to permanently reject either concept.
- **D · K-SNR/MSNR:** keep MSNR optional and research-only. The body-flip implementation is project-defined, not a canonical MSNR standard. In the D-only run it had three positions, one winner, +$9.16 net, but average outcome was −0.19R; the broader A–H MSNR run lost $10.01. The positive D-only dollars came from one winner and do not justify changing defaults.
- **M15 confirmation:** leave optional. Results changed direction across overlapping historical windows, and both variants remained negative in one comparison. Repeatedly trying filters on the same history risks selecting noise.
- **Score and exits:** keep describing the score as a heuristic, never a win probability. The 15-minute time exit is part of the tested scalping plan; a move hours later cannot retroactively turn that expired plan into a valid entry. Longer holding periods remain separate hypotheses, not automatic fixes.

This conservative decision follows the evidence rather than adding more indicator stacking: prior work on FX support/resistance found predictive power varied across currencies and providers, and prior pattern research tested different assets and frequencies. Those studies motivate precise, reproducible hypotheses but do not validate these XAUUSD M5 rules. Repeatedly selecting the best of many historical variants can overfit, so the frozen holdout must remain untouched. See [Osler's FX support/resistance study](https://www.newyorkfed.org/research/epr/00v06n2/0007osle.html), [Lo, Mamaysky and Wang's pattern-recognition study](https://www.nber.org/papers/w7613), and [Bailey et al. on backtest overfitting](https://escholarship.org/uc/item/4w1110bb).

Two studies of five-minute gold data sharpen this decision. One study of spot gold and silver (2008–2014) found no predictability for conventional moving-average settings, while a large parameter sweep found some longer settings significant for gold; that search itself requires careful out-of-sample validation. A later Shanghai gold-futures study (2018–2021) found attractive in-sample rules did not persist after accounting for data snooping and transaction costs, and reported that costs as low as 20 basis points erased the in-sample performance. The feeds, venues, costs, and rule families differ from FOREXCOM:XAUUSD, so neither result tells us which settings work here. They support one optional future hypothesis—compare the current H1 EMA50 alignment against a single slower trend regime filter on a newly predeclared holdout—without changing defaults or searching many EMA combinations. [Five-minute precious-metals study](https://doi.org/10.1016/j.intfin.2017.06.005) · [Five-minute Shanghai gold-futures study](https://doi.org/10.1016/j.intfin.2021.101481)

## Verification and remaining evidence

`npm run verify` passed on November 28. It ran 267 tests across 31 files along with TypeScript, generated Pine, diagnostic hashes, and independent Pine parsing. The new test executes the exit predicate against the legacy close mode, a queued time exit, and competing stop and final target touches. It also checks that the call site skips partial targets while a time exit is queued.

TradingView logged `Compiled.` and `Added to chart.` for the updated review candidate on November 28 at 12:10:23 UTC+7. It loaded on `FOREXCOM:XAUUSD` M5 without a runtime warning on the candidate. The native editor copy and local file matched in length, line count, and checksum after normalizing line endings (92,165 UTF-16 code units, 1,351 lines including the final empty line, FNV-1a `d4aca963`). Reloading restored the five saved studies. TradingView showed `All changes saved`, and the Autosave switch was restored to on. This was a compile and chart load check for the updated review copy. Its signal accuracy and trade results remain unverified.

The broader requested checks have earlier, bounded evidence but are not all complete. The November 19 native Strategy capture inspected its settings and grouped 31 completed positions across 49 exit rows; net was −$39.26 after modeled commission, so it is not evidence of profitability. A paired 33-plan indicator/strategy comparison was not exact: 31 shared plans matched, one shared plan differed, and each side had one plan absent from the other. Replay access on the Basic account was previously blocked, and general live non-repainting remains unverified. The fixed November 23–December 7 evaluation protocol is prepared with frozen sources and settings, but its record says the market test has not started. Since the window has now begun, any capture started later must label pre-capture bars as a historical reconstruction and report genuinely future observations separately. See the [native Strategy capture](validation-continuation-2026-11-19/README.md), [bounded parity and Replay notes](validation-continuation-2026-11-19/crt-freshness-native/indicator-replay.md), and [frozen evaluation protocol](ah-holding-comparison-2026-11-21/forward-validation.json).

## November 28 entry and stop review

Version `0.9.0-research-review.2` checks the estimated fill of any touched Limit or Breakout plan. A gap can put a breakout fill at or beyond TP1, even when the order qualified on the preceding bar. The indicator now cancels the plan if the estimated fill breaks the price order, falls outside the planned stop distance limits, or fails the minimum reward to TP2. The message shows the reason on the cancellation candle. Structure, swing, sweep, and order block stops move one tick outward when rounding would put the stop at or inside the structural reference.

By default the review build only admits new plans on XAU/USD, keeps only module A enabled, and hides historical BUY/SELL markers. The panel distinguishes pending plans, active estimates, and WAIT. Older script instances have their own settings and can still draw their historical labels.

The historical 15% execution cost cap reduced final stop exits from seven to four but took the tested MSNR portfolio from −$10.01 to −$25.91 net. Module D's MSNR stop comparison had only three completed positions. Those results support keeping the cost cap and alternate rules out of the default profile. [Execution cost experiment](execution-cost-2026-11-21/README.md) · [MSNR and stop comparison](msnr-comparison-2026-11-20/README.md)

`npm run verify` passed with 269 tests across 31 files. The Pine fixture covers both sides, outward stop rounding, gaps at or through TP1, stop distance limits and valid favorable limit fills. TradingView compiled and loaded the revision on `FOREXCOM:XAUUSD` M5 at 13:03:28 UTC+7. The pasted source was copied back and matched the fingerprint of the local file (94,193 UTF-16 code units and FNV-1a `9979f97d`). On `BITSTAMP:BTCUSD` M5 the review panel showed WAIT and “Entry plans are limited to XAU/USD,” with entry levels hidden. The saved XAUUSD chart, original studies, and Autosave were restored. The revised copy remains open as an unsaved Pine Editor draft. Live fills and performance after costs on unseen XAUUSD bars remain unverified.

## November 28 matched Strategy run

The companion [Strategy](../../pine/experiments/strategy_signal_quality_review.pine) is generated from the review Indicator. It reuses the same plan and price calculations, uses the emulator for fills, and allocates partial exits in minimum-contract units. A pending Limit or Breakout fill can reach the emulator before the script checks that bar. The Strategy keeps that fill in the results and logs any risk condition the fill violates. [TradingView broker emulator](https://www.tradingview.com/pine-script-docs/concepts/strategies/#broker-emulator)

TradingView compiled the Strategy at 14:02:34 UTC+7 after the editor copy matched the generated source. The paired Indicator run used the same revision with a logging-only coverage record appended and compiled at 14:04:41. Both observed **5,464** standard `FOREXCOM:XAUUSD` five-minute bars from November 2 at 06:00 through the November 28 02:50 close (UTC+7). Only A was enabled. The runs used the London filter, H1 alignment, Close entry, a structural stop, fixed R targets, and a 15-minute holding cap. Strategy Properties showed $10,000 USD, 0.01% commission per side, two ticks of slippage, 1x leverage in both directions, default four-tick detail, and order processing on the next available tick.

Both scripts recorded one identical BUY plan. Confirmation was November 5 at 16:20 local. Planned entry was **4,129.19**, SL **4,117.69**, and TP1/TP2/TP3 **4,140.69 / 4,152.19 / 4,163.69**. The Strategy entered at 4,129.21 and closed 2.1 units at 4,129.54 at 16:35. Gross P&L was +$0.693 and commission was $1.7343375, leaving **−$1.0413375 net**. The chart's report had one exit row, and the audit grouped it as one completed position. Pine Logs prefixes show candle timestamps. The explicit plan timestamp records the confirmation close.

[Indicator Pine Logs excerpt](conservative-pair-2026-11-28/indicator-pine-log-excerpt.txt) · [Strategy Pine Logs excerpt](conservative-pair-2026-11-28/strategy-pine-log-excerpt.txt). The local comparator reported exact matching plan fields at zero price tolerance. The Strategy SHA-256 was `8874314d9ef16f3e1752767501d8b1d993c1b719d65bd977c2971438e965fcb9`. All 270 local tests passed across 31 files. The chart, five original studies, indicator draft, and Autosave were restored. The one-plan historical run leaves broader agreement, Limit and Breakout execution, and performance on untouched data open.

## November 28 Limit and Breakout comparison

The exact companion Strategy was copied back from Pine Editor before compilation. Both native runs used the same 5,464 `FOREXCOM:XAUUSD` M5 bars and the same baseline settings as the Close run. Entry mode was changed in TradingView Inputs and the audit was enabled. Strategy Properties showed requested-price limit execution, default four-tick detail, one-tick order delay, 0.01% commission per side, and two ticks of slippage.

| Entry mode | Plans | Completed positions | Net after commission | Fills flagged by the risk audit |
| --- | ---: | ---: | ---: | ---: |
| Limit | 1 | 1 | +$1.4789145 | 0 |
| Breakout | 0 | 0 | $0 | 0 |

The Limit BUY was confirmed on November 5 at 16:20 local. The planned and filled prices were both 4,128.01. The structural stop was 4,117.69, and TP1/TP2/TP3 were 4,138.33 / 4,148.65 / 4,158.97. The emulator logged a single time exit at 16:35 with $1.7340855 commission. Neither mode ended with a position or order open. [Native Strategy Pine Logs](conservative-pair-2026-11-28/strategy-pending-entry-pine-log-excerpt.txt)

The companion Indicator compiled with a read-only coverage log appended. It independently reported the same loaded bars and exactly one Limit plan. The local comparator found identical plan fields at zero price tolerance, including setup and confirmation times, direction, entry, SL, TP1–TP3 and score. Both models reported 4,128.01 on the same fill bar. The Indicator's time exit was estimated at the 16:40 confirmation close. The emulator recorded its exit at the 16:35 open of that same candle. Breakout produced zero plans in both scripts, so the native Breakout fill and exit path was unexercised. [Native Indicator Pine Logs](conservative-pair-2026-11-28/indicator-pending-entry-pine-log-excerpt.txt)

The single Limit position is too small a sample for an entry-mode performance decision. The saved `FOREXCOM:XAUUSD` five-minute layout was reloaded with its five original studies. TradingView showed “All changes saved,” and Autosave was confirmed on. The test study and Pine Logs panel were closed, and the unsaved Indicator draft remained open with its original text verified by copy-back after reload.

## November 28 M15 Breakout execution check

Both temporary test copies used Breakout entry with audit logs enabled. The Indicator included the same coverage-only log as the M5 comparison. TradingView compiled the Indicator at 21:25:18 and the Strategy at 21:28:05 (UTC+7). Both ran on the same 5,860 standard `FOREXCOM:XAUUSD` M15 bars, from September 1 at 05:00 to the November 28 03:00 close. Only module A was enabled. The London filter, H1 alignment, structural stop, fixed R targets, three-bar pending expiry, and 15-minute holding limit were retained. The Strategy used 0.01% commission and two ticks of slippage.

| Plan confirmation (UTC+7) | Planned entry / initial SL / TP2 | Indicator | Strategy |
| --- | --- | --- | --- |
| October 2 at 21:00, BUY | 4,193.19 / 4,171.60 / 4,236.37 | Estimated fill at 4,193.19 and time closure reported at 21:30 | Filled 2.1 units at 4,193.21, closed at 4,189.03 at 21:15, and netted −$10.54 after $1.76 commission |
| November 23 at 17:00, SELL | 3,614.13 / 3,634.03 / 3,574.33 | Expired unfilled at 18:00 | Expired unfilled at 18:00 |

The comparator matched both plans at zero price tolerance. The two-tick adverse fill took the long from exactly 2.000R at the trigger to about 1.997R at the emulator fill. The Strategy kept it in the results and recorded “Fill leaves too little reward to TP2.” The Indicator estimated the trigger price and therefore passed the fill check. Its estimated closure was recorded at the close of the candle that started at 21:15. Both test runs ended flat with no pending orders. [Indicator Pine Logs](conservative-pair-2026-11-28/indicator-m15-breakout-pine-log-excerpt.txt) · [Strategy Pine Logs](conservative-pair-2026-11-28/strategy-m15-breakout-pine-log-excerpt.txt)

This historical sample exercised a buy fill, time exit, sell expiry, and the post-fill risk check. Breakout stop and target exits, and performance on untouched data, remain unverified. The saved M5 chart, all five original studies, Autosave, and the exact unsaved Indicator draft were restored and verified after reload.

## November 28 Breakout stops, targets, and pending expiry

The follow-up used the same 5,860 standard `FOREXCOM:XAUUSD` M15 bars, London session, H1 alignment, structural stops, fixed targets, partial exits, 0.01% commission, and two ticks of slippage. The holding limit was disabled in the temporary test so a time exit could not preempt a stop or target. Modules A and B were run individually.

| Native test case (UTC+7) | Indicator | Strategy Tester |
| --- | --- | --- |
| A buy, October 2 at 21:00 | Estimated entry 4,193.19. Reported the 4,171.60 stop touch on the candle that opened at 21:30. | Filled at 4,193.21. The common stop executed at 4,171.58 in three legs of 0.6, 0.6, and 0.9. One completed position, −$47.1796059 net, including $1.7566059 commission. |
| B CRT sell, September 10 at 21:15 | Estimated entry 4,359.30. Logged TP1, TP2, and TP3. | Filled at 4,359.28. Exited 0.6 at 4,340.58 (TP1), 0.6 at 4,321.86 (TP2), and 0.8 at 4,303.14 (TP3). One completed position, +$76.8481464 net, including $1.7358536 commission. This position remained identical after the expiry correction. |

The CRT-only run had 61 Indicator plans and 60 exact matching Strategy plans before the correction. The missing plan was a November 9 buy confirmed at 19:30. The preceding buy was confirmed at 17:15 with a three-bar pending window. The Indicator expired it unfilled when the fourth candle closed at 18:15. The emulator had already filled it at 4,100.87 during that fourth candle and held it until 02:30 the next day, occupying the plan slot at 19:30.

The review Strategy now cancels any unfilled Limit or Breakout order and its exits at the close of the last eligible candle. The shared lifecycle records expiry on the following candle as before. The corrected Strategy compiled at 22:03:00 local. It logged the earlier buy as expired at 18:15 and matched all 61 Indicator plans at zero price tolerance. All 54 entry events occurred on the first or second eligible candle. A separate run with a two-bar window confirmed that a September 14 CRT sell still filled at 4,284.43 on the second and final eligible bar. The generated review Strategy matched the browser-tested source at 102,202 UTF-16 code units and FNV-1a `56ed25a6` (SHA-256 `9b8bfd5a9459ebc24a604b54a58c4db6a7b54c893550df6663adae3ba82d97af`).

The corrected CRT run still flagged all 54 filled positions under the post-fill risk checks. For the September 10 sell, the specific reason was “Fill leaves too little reward to TP2” following the two-tick difference from the trigger. The expiry correction was verified on historical data. It leaves open whether a slippage-aware plan qualifies more reliably and how it performs on unseen bars. The original M5 chart and all five studies were restored with Autosave confirmed on and the original unsaved Indicator draft verified after reload.

## November 28 Breakout slippage allowance and A–H validation

Review version `0.9.0-research-review.3` uses a two-tick adverse entry allowance for Breakout plans. It uses the adjusted entry for the stop-distance cap, fixed-R projections, TP2 reward/risk, estimated Breakout fills, and simulated position sizing. Structural target selection uses the trigger, and each selected target must also pass the checks at the adjusted entry. The actual trigger and initial stop stay at their original calculated levels. The Strategy still audits the price that actually filled, including gaps outside the allowance. The allowance affects Breakout entries only. The separate Slippage setting in Strategy Properties controls the emulator and must match the allowance when comparing estimated and emulator fills. [TradingView slippage documentation](https://www.tradingview.com/pine-script-docs/concepts/strategies/#slippage-and-unfilled-limits)

For the September 10 CRT sell, the trigger was 4,359.30 and SL was 4,378.02. Two ticks gave a planning and emulator fill price of 4,359.28. TP2 now projects to 4,321.80, which leaves 2R at that fill before exit costs. An adverse gap beyond the allowance can still reduce reward/risk or exceed the stop-distance cap.

TradingView compiled both revised copies. The browser copies matched the local base source fingerprints before applying temporary test settings. All cases below used 5,860 standard `FOREXCOM:XAUUSD` M15 bars from September 1 at 05:00 through the November 28 03:00 close (UTC+7). Breakout entry, three-bar pending expiry, no time exit, London, H1 alignment, structural stops, fixed R targets, partial exits, 0.01% commission per side, and two emulator slippage ticks were applied. The detailed all-module Strategy hit TradingView's calculation limit. The paired all-module and standalone A, G, and H runs completed with optional drawings and per-event logs disabled. The plan and coverage records stayed enabled.

| Case | Matching qualified plans | Strategy closed positions | Fills flagged | Net after commission |
| --- | ---: | ---: | ---: | ---: |
| CRT only, corrected prior revision without allowance | 61 | 54 | 54 | +$237.60 |
| CRT only, two-tick allowance | 61 | 54 | 0 | +$240.13 |
| A–H together, two-tick allowance | 80 | 65 | 0 | +$44.24 |
| A only, two-tick allowance | 2 | 1 | 0 | −$47.18 |
| G AMD only, two-tick allowance | 0 | 0 | 0 | $0.00 |
| H Quasimodo only, two-tick allowance | 1 | 1 | 0 | −$21.51 |

The revised paired runs found no plan discrepancies at zero price tolerance. The combined selection was B 52, C 18, D 2, E 4, and F 4. Isolated runs showed that A and H could qualify when the other modules were off. The G run exercised its scan and returned no qualified setup. It leaves AMD fill and exit behavior unverified on this configuration. The historical P&L figures are descriptive. The CRT comparison still had 22 wins from 54 closed positions in both revisions.

TradingView offered an upgrade when asked to start intraday Replay on November 26. Live first-appearance and reload comparisons still need a native capture on later bars. The saved M5 chart was reloaded with the original five studies and Autosave confirmed on. The original unsaved Indicator draft matched on copy-back. Local verification passed all 271 tests, the generator checks, and the Pine parser.

### Forward test for the revised Breakout build

Freeze Indicator SHA-256 `daee8938148b9969abc665010233be2626d126a2624b847215e9e9c152a333c2` and Strategy SHA-256 `10fb0b16c5b1479d433df8243c5ea9f8f2d7dc20cce8ef80f4cffd0449137967`. Admit CRT-only plans on previously unseen bars from December 1, 2026 at 00:00 UTC to March 1, 2027 at 00:00 UTC, exclusive. Use identical standard M15 feed history and at least 1,000 warm-up bars. Compare allowance 0 and 2 with the same two-tick emulator slippage and the other CRT settings above. Record plan matching, grouped positions, commissions, post-fill flags, P&L, and drawdown. Keep any positions still open at the end visible until they close. Capture live events before reload if evaluating non-repainting. The future window has no observed results yet.

## Standalone AMD across M1, M3, M5, and M15

The paired TradingView runs used the `0.9.0-research-review.3` Indicator and Strategy with G AMD alone, Breakout entry, the two-tick allowance and two emulator slippage ticks, three-bar order expiry, London and H1 filters, structural stops, fixed targets, 15-minute holding limit, and 0.01% commission per side. The temporary audit counted each frozen range sweep, each later directional close, each displaced confirmation, and the first qualification blocker. Confirmations are bar evaluations, so one setup can contribute more than one. Both scripts independently returned the same counts per timeframe.

| Chart | Loaded bars | Sweeps | Directional closes | Displaced evaluations | Matched plans | Native Strategy outcome |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| M1 | 6,615 | 158 | 215 | 88 | 1 | November 27 buy at 3,681.19, timed exit 3,681.83, −$0.2311248 net |
| M3 | 6,806 | 181 | 159 | 57 | 1 | November 16 sell at 3,871.47, timed exit 3,870.38, +$0.7263745 net |
| M5 | 5,464 | 157 | 179 | 85 | 1 | November 10 sell at 4,070.09, stop fill 4,080.53 across 0.7 / 0.7 / 0.8 units, −$24.7611364 net |
| M15 | 5,860 | 166 | 200 | 66 | 0 | All 66 displaced confirmations were blocked |

The three plans matched at zero price tolerance, including Entry, SL and TP1–TP3. All three Indicator fill estimates matched the emulator prices. The Strategy recorded one completed position per case, with zero post-fill risk flags and no open positions at the end. On M15, the first blockers were outside the selected session (51), stop distance (7), opposing H1 trend (5), ATR volatility (2), and entry distance (1). M1/M3/M5 first session blocker counts were 41/37/50. These independently simulated timeframes overlap and their positions cannot be combined into one portfolio result.

An additional Strategy-only test disabled the time exit. M3 reached TP1 before the stop closed the remainder for −$6.9613942 net across three exit rows. M1 reached the stop with no target fill for −$12.1099368 net. These cases exercise native AMD fills, an initial stop, a time exit, and a partial TP1. AMD TP2/TP3 remain unexercised in this sample. The five-minute layout, original five studies, Autosave, and original unsaved draft were restored and verified. No Pine rules were changed for this test. [15-minute hold native position records](conservative-pair-2026-11-28/amd-15-minute-hold-native-position-excerpt.txt) · [No-time-exit native position records](conservative-pair-2026-11-28/amd-no-time-exit-native-position-excerpt.txt)

## November 29 all-module M5 entry-mode comparison

TradingView ran the `0.9.0-research-review.3` Indicator and Strategy on the same 5,464 standard `FOREXCOM:XAUUSD` five-minute bars from November 2 at 06:00 through the November 28 02:50 close (UTC+7). All eight modules were enabled. The tests used London, H1 alignment, structural stops, fixed R targets, partial exits, three-bar pending expiry, a 15-minute holding limit, $10,000 initial capital, 0.01% commission per side, and two emulator slippage ticks. Breakout used a matching two-tick entry allowance. The test copies disabled optional drawings and per-event logs. Plan and coverage records stayed enabled.

| Entry mode | Exactly matched plans | Strategy closed positions | Winning positions | Exit rows | Net P&L | Max drawdown |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Close | 81 | 81 | 41 | 120 | +$6.68 | $105.03 |
| Limit | 97 | 47 | 20 | 84 | −$31.94 | $113.23 |
| Breakout | 77 | 71 | 38 | 103 | +$37.35 | $91.39 |

The comparison checked every plan timestamp, setup timestamp, module, direction, entry, SL, TP1–TP3, score, and acceptance flag at zero price tolerance. Coverage matched for each pair. The Strategy reported zero size rejections, open positions, or pending orders at the end of each run. Limit and Breakout had no post-fill risk flags. The Strategy's post-fill risk audit excludes Close mode, so the zero counter in that summary does not validate its fills against planned R. The P&L figures include emulator commission. The comparison has no separate spread setting. [Native Indicator and Strategy coverage records](conservative-pair-2026-11-28/m5-all-module-entry-mode-native-coverage.txt)

The selected module counts in Close / Limit / Breakout order were B 49/49/50, C 11/10/10, D 3/4/3, E 4/4/4, F 12/26/9, and G 2/4/1. A and H had no selected plans under combined M5 arbitration. Both have separate M15 native cases above. These are parallel simulations on one historical window. The results do not establish which entry mode will perform better on new data. The code and defaults stayed fixed, and the saved M5 chart, five original studies, original unsaved draft, and Autosave were verified after reload.
