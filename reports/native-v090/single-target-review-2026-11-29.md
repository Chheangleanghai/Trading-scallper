# XAUUSD single-target review

TradingView compiled and ran both `0.9.0-single-target.1` scripts on the existing `FOREXCOM:XAUUSD` five-minute chart. The Indicator displayed its WAIT panel on the last bar, which was outside the selected session. The Strategy reported closed positions and checked actual emulator fills against each plan's frozen prices. The original five studies, timeframe, Pine Editor draft, and Autosave were verified after restoring the chart.

## Signal and execution rules

The default remains A, the staged sweep, displaced structure break with an FVG, and later retest setup. B–H can be tested individually. D uses the existing repeated confirmed support/resistance rule. Research to date gives little support for enabling D by default. H1 alignment, volatility, stop location, and other existing qualification checks still apply.

The new target sits one tick before the nearest tracked opposing level. The script considers the last confirmed swing, repeated confirmed support or resistance, previous daily and weekly extremes, and the prior session extreme. It skips an entry when the first level is absent or the trade has less than 1.2 times its modeled stop risk in net reward. Commission and stop slippage affect that check. The optional spread allowance affects qualification and sizing. TradingView's net result uses the emulator's configured costs.

The plan fixes Entry, initial SL, and one TP at confirmation. The Strategy uses one full-position TP and SL bracket, with a separate time exit. The Indicator estimates fills and can reject an opening gap outside planned risk. The Strategy preserves and flags any emulator fills outside planned risk. The chart shows current or pending prices and explains WAIT, with historical prices cleared once a plan ends.

The target choice is a testable hypothesis. Published support/resistance levels predicted some intraday turning points in foreign exchange, and research on five-minute gold futures found limited evidence of persistent technical-rule profitability after data-snooping and transaction cost checks. [New York Fed support/resistance study](https://www.newyorkfed.org/research/epr/00v06n2/0007osle.html) · [Five-minute gold futures study](https://www.sciencedirect.com/science/article/pii/S1042443121001876)

## Native TradingView results

All runs below observed the same 5,464 standard five-minute bars, November 2 at 06:00 to November 28 at 02:50, UTC+7. Settings included the London session, H1 alignment, structural stop, three-bar conditional entry expiry, 15-minute holding limit, $10,000 initial capital, 0.01% commission per side, and two emulator slippage ticks. The spread allowance was zero. The earlier comparison used fixed-R targets and partial exits. The single-target build also includes modeled exit costs in position sizing and applies an entry slippage allowance in Close mode, so this compares the two builds as a whole. [Earlier native comparison](signal-review-2026-11-27.md#november-29-all-module-m5-entry-mode-comparison)

| All modules | Prior wins / closed | Prior net | Single TP wins / closed | Single TP net | Single TP max drawdown |
| --- | ---: | ---: | ---: | ---: | ---: |
| Close | 41 / 81 (50.6%) | +$6.68 | 18 / 37 (48.6%) | −$58.37 | $90.48 |
| Limit | 20 / 47 (42.6%) | −$31.94 | 11 / 27 (40.7%) | −$7.39 | $72.13 |
| Breakout | 38 / 71 (53.5%) | +$37.35 | 13 / 25 (52.0%) | −$17.58 | $82.71 |

The new Close, Limit, and Breakout runs qualified 37, 67, and 29 plans, respectively. Each closed position had one exit row. The native summary recorded zero size rejections, open positions, pending orders, and fills outside planned risk at the end of each run. Recorded commissions across closed positions were $65.24, $47.32, and $44.26, respectively, already included in net P&L.

| Isolated module, Close mode | Wins / closed | Win rate | Net P&L | Max drawdown |
| --- | ---: | ---: | ---: | ---: |
| A · Sweep, MSS, FVG | 0 / 0 | — | $0.00 | $0.00 |
| B · CRT | 12 / 28 | 42.9% | −$69.14 | $72.42 |
| C · Confirmed-pivot Turtle Soup | 3 / 7 | 42.9% | −$50.27 | $50.27 |
| D · Confirmed support/resistance | 1 / 2 | 50.0% | −$14.76 | $23.06 |
| E · Supply/demand | 3 / 5 | 60.0% | +$38.06 | $8.93 |
| F · Structural trend pullback | 1 / 2 | 50.0% | −$2.66 | $14.02 |
| G · AMD range | 0 / 1 | 0.0% | −$24.74 | $24.74 |
| H · Confirmed Quasimodo | 0 / 0 | — | $0.00 | $0.00 |

The comparison runs overlap in time. The isolated results show what each module did when it had the plan slot to itself. E's five trades yield a follow-up hypothesis, with too few trades to justify enabling it or claiming a durable edge. Keep the build in research. A forward comparison of the frozen single-target result against the earlier build needs fresh chronological data and completed-position outcomes after costs. The observed results do not establish a 95% win rate.

## Earlier supply and demand evidence

Rerunning `analyzePlanOutcomes` on the decoded `Message` column of the [archived native Strategy log](tradingview-strategy-diagnostics-2026-11-08-repeat.csv) yielded four E positions that closed before the November 2 start of the newer M5 run. All four lost. Their combined net was −$34.51 including $7.03 in commission. The four positions generated eight exit rows. The two supply positions that hit the stop contributed six of those rows. The other two positions have the older `TRADE_CLOSED` comment.

| Entry (UTC+7) | Module | Net |
| --- | --- | ---: |
| Oct 19 at 14:25 | Demand | −$9.59 |
| Oct 21 at 14:15 | Supply | −$12.86 |
| Oct 22 at 21:05 | Supply | −$1.78 |
| Oct 27 at 15:15 | Supply | −$10.27 |

The archive used the v0.8.0 three-target build with shared module arbitration. The earlier four positions cannot measure the upgraded E-only rule. A second-window result for that exact build is still missing.

The next forward comparison is specified before the window opens. Use `FOREXCOM:XAUUSD` standard M5, only E enabled, Close entry, London, H1 alignment, structural stop, 15-minute holding limit, and the same initial equity, commission, and slippage as above. Compare the single-target source below to the frozen `0.9.0-research-review.3` Strategy with its fixed-R targets and partial exits. Use a December 1, 2026 00:00 to March 1, 2027 00:00 UTC admission window, with preceding calculation history and any end-window fills followed to close. Capture exact source, inputs and properties, closed positions, wins, mean net P&L, turnover costs, drawdown, and fill risk exceptions. Evaluate the two builds at those fixed settings without selecting entry mode or parameters on the forward sample. This defines the comparison. No forward run has been recorded.

## Reproduce

The Indicator and Strategy are `pine/experiments/indicator_single_target.pine` and `pine/experiments/strategy_single_target.pine`. Run `npm run pine:single:generate` after source changes. Enable “Log qualified plans and lifecycle events (research only)” to read `SINGLE_TARGET_PLAN`, `SINGLE_TARGET_POSITION`, and `SINGLE_TARGET_SUMMARY` in Pine Logs. The research build logs its single-target events locally in TradingView.

The source copied back from Pine Editor matched the local UTF-16 length and FNV-1a fingerprint before compilation. The Indicator was 68,588 code units with fingerprint `8c016496` and SHA-256 `ab92d307fbf246a38927ff1f3e7526a57b76cc7d2d9c3f68cdf2d386ef950f08`. The Strategy was 78,920 code units with fingerprint `cefbdf4b` and SHA-256 `4edcc35e0e93a9bcfdeb30833af359d3302f0eb66b2cb7377540ea7c8f13ff45`. TypeScript, 276 local tests, generated source checks, and independent Pine parsing passed. The native test covered M5 compilation and the listed historical simulations. Live fill behavior, Bar Replay, and full Indicator/Strategy fill parity remain unverified for this build.

### Paired capture check

Use the generated audit Indicator for a temporary native comparison. This adds a coverage summary and fill count after the frozen source. Run the frozen Strategy on the same chart data and capture its Inputs and Properties. Enable the logging input on both. Export one run per file from Pine Logs, then compare the two files.

```sh
python3 scripts/generate_single_target.py --audit-indicator > /tmp/indicator_single_target_audit.pine
npm run audit:single -- indicator.log strategy.log
```

The comparator accepts Pine Logs text or a native `Date,Message` CSV, including gzip-compressed exports. It rejects duplicate or incomplete records and requires matching recorded coverage and settings before comparing plans. The fill result covers only identical plans and compares the fill price and the chart-bar close when Pine observed it. A run with no paired fill evidence leaves fill parity undetermined. The comparison still requires the captured Inputs, Properties, and chart context because the summaries record a subset of settings. Matching historical results do not establish Replay behavior or tick-level parity.

### Native paired results

The audit Indicator and frozen Strategy ran on the same 5,464 `FOREXCOM:XAUUSD` M5 bars with all eight modules enabled and the costs and filters listed above. Pine Editor source copy-back matched the audit Indicator fingerprint `2d58f3b5` (70,488 UTF-16 code units) and the frozen Strategy fingerprint `cefbdf4b` (78,920 code units). The Strategy Properties showed $10,000 initial capital, 0.01% commission, and two ticks of slippage. The logged coverage and settings matched for every pair.

| Mode | Indicator / Strategy plans | Exact plans | Exact fills on identical plans |
| --- | ---: | ---: | ---: |
| Close | 37 / 37 | 37 | 35 of 37 |
| Limit | 67 / 67 | 65 | 24 of 26 |
| Breakout | 28 / 29 | 27 | 24 of 24 |

The last column counts matching fill prices and observation bars among identical plans with at least one reported fill. Breakout's 24 matches are bounded to the identical-plan subset. See the full comparison for each mode. [Close](single-target-paired-2026-11-29/close-comparison.json) · [Limit](single-target-paired-2026-11-29/limit-comparison.json) · [Breakout](single-target-paired-2026-11-29/breakout-comparison.json)

Both Close price gaps were $0.01. A temporary native audit confirmed half-tick opening prices. On November 2 the raw price after slippage was 3,937.595. The Indicator rounded it to 3,937.60, while the emulator filled at 3,937.59. On November 26 the values were 3,558.885, 3,558.89, and 3,558.88. In all 37 Close positions, terminal event type and observation bar agreed. [Raw precision audit](single-target-paired-2026-11-29/close-fill-precision-native.txt)

Two identical Limit sell plans on November 16 and 24 were cancelled in the Indicator. TradingView filled each order and hit its stop on the same candle, recording losses of $10.82 and $6.54. The Limit runs also selected different setup details at two other plan times. In Breakout, November 3 had one setup timestamp difference with the same planned prices, and the Strategy emitted a November 11 CRT plan that the Indicator did not. [Indicator Limit logs](single-target-paired-2026-11-29/indicator-limit-native.csv) · [Strategy Limit logs](single-target-paired-2026-11-29/strategy-limit-native.csv) · [Strategy Breakout logs](single-target-paired-2026-11-29/strategy-breakout-native.csv)

Among the 24 observed terminal-event pairs in each conditional mode, the Indicator recorded 11 Limit time exits and 21 Breakout time exits one M5 candle after the Strategy's corresponding time exits. Three Limit pairs and one Breakout pair disagreed on the terminal event type. These runs establish concrete execution-model differences. The trading rules were held fixed, and the original chart, draft, five studies, and Autosave were verified after the test. Bar Replay and fresh-data performance remain open.

## Execution review retest

The separate `indicator_single_target_execution_review.pine` starts the estimated hold clock at the opening time of the candle that filled the order. Both archived models observe historical fills at a candle close, but the Strategy reports historical entries at the opening timestamp of that candle. The revised Indicator recognizes a resting Limit order that a continuous wick crosses before reaching the stop. When a fill occurs within a candle, the estimate still waits for evidence that the target was hit after entry. TradingView's historical emulator infers a price path from each candle's open, high, low, and close. [TradingView broker emulator](https://www.tradingview.com/pine-script-docs/concepts/strategies/#broker-emulator)

TradingView compiled the final Indicator and exported three complete historical runs on the same 5,464 M5 bars with all eight modules enabled. The source copied back from Pine Editor had 71,727 UTF-16 code units and fingerprint `0a1af03a`. Its SHA-256 is `a36522702d0b1ef1619e88a4e753c7ccb0a66710cc22ac9b69394dab8cc93468`. The exports identify the final logic as `executionReview: 2`. The Strategy and signal qualification logic retain the frozen baseline. All 290 local tests and Pine source checks passed.

| Mode | Exact plans before → after | Exact fills on identical plans before → after | Filled positions with matching exit reason and observation bar after |
| --- | ---: | ---: | ---: |
| Close | 37/37 → 37/37 | 35/37 → 35/37 | 37/37 |
| Limit | 65/67 → 66/67 | 24/26 → 27/27 | 26/27 |
| Breakout | 27 exact out of 29 Strategy plans → 29/29 | 24/24 → 25/25 | 25/25 |

All 41 conditional time exits matched the Strategy's observation bar. Both previously missed Limit stop-outs now show an entry and stop on the same candle in the Indicator. The remaining Limit differences occurred on November 12 (UTC+7). An F pullback plan recorded at 20:05 reached its target at the 20:15 observation in the Indicator and at 20:10 in the Strategy. At 21:35 the Indicator selected an F pullback while the Strategy selected C Turtle Soup. Both orders expired without a fill at 21:55.

The first execution review (`executionReview: 1`) also tried rounding exact half-tick modeled Close fills downward. That reduced matching fills from 35 to 26 out of 37 in the native test. The final build restores the baseline rounding and retains the two known $0.01 differences. [Rejected trial comparison](single-target-paired-2026-11-29/execution-review-close-comparison.json)

The earlier Strategy win rates and net results still apply. The revised Indicator is a historical execution estimate. The chart and original Pine Editor draft were verified after reloading the saved layout. Autosave was restored and the test tab was closed. TradingView prompted for an upgrade when a five-minute Bar Replay start was attempted on Basic. Bar Replay, live signals, and fresh-data performance remain unverified.

Final comparisons and corresponding raw Pine Logs are available for [Close comparison](single-target-paired-2026-11-29/execution-review-final-close-comparison.json), [Close logs](single-target-paired-2026-11-29/execution-review-final-close-native.csv), [Limit comparison](single-target-paired-2026-11-29/execution-review-final-limit-comparison.json), [Limit logs](single-target-paired-2026-11-29/execution-review-final-limit-native.csv), [Breakout comparison](single-target-paired-2026-11-29/execution-review-final-breakout-comparison.json), and [Breakout logs](single-target-paired-2026-11-29/execution-review-final-breakout-native.csv).

## Execution review v3

The next Indicator revision rounds the raw open to an integer tick before applying market slippage. This matched both previously discrepant $0.01 fills in the native Close run. The result validates the calculation against this sample. The feed can provide OHLC at finer precision than the symbol tick. [TradingView OHLC precision note](https://www.tradingview.com/pine-script-docs/faq/variables-and-operators/#why-do-the-ohlc-built-ins-sometimes-return-different-values-than-the-ones-shown-on-the-chart)

For a resting Limit filled within the candle, the Indicator now estimates a same-candle target when the close reaches it or the historical candle path reaches it after entry. The modeled path visits the extreme closer to the open first. Equidistant wicks alone are insufficient, and a continuous entry-to-stop crossing still takes priority. On November 12 at 20:10 UTC+7, the Indicator now records the F short entry and target on the same observation bar as the Strategy. The later 21:35 plan now selects the same C Turtle Soup setup and prices. [TradingView broker emulator](https://www.tradingview.com/pine-script-docs/concepts/strategies/#broker-emulator)

TradingView compiled the revised source and exported complete runs with `executionReview: 3`, all eight concepts enabled, and the same recorded settings and 5,464 M5 bars as the archived Strategy. Pine Editor copy-back matched the local source (73,052 UTF-16 code units, FNV-1a `14c2d111`, SHA-256 `83f056ad33825d007b09a0428fc61a1ab07713a3003d5b2e91e759990267736d`).

| Mode | Exact plans | Exact fill price and observation bar | Exact exit or cancellation reason and observation bar |
| --- | ---: | ---: | ---: |
| Close | 37/37 | 37/37 | 37/37 |
| Limit | 67/67 | 27/27 | 67/67 |
| Breakout | 29/29 | 25/25 | 29/29 |

The exit comparison checks terminal event type, module, and observation bar by plan timestamp. The Indicator's terminal event payload does not include the actual exit price. The native logs comprise 89 matched filled positions and 44 matched cancellations. All 292 local tests, TypeScript, generated source checks, and independent Pine parsing passed. The saved layout, study set, Pine Editor draft, and Autosave were checked after restoration.

The existing Strategy results after costs remain 48.6% and −$58.37 in Close, 40.7% and −$7.39 in Limit, and 52.0% and −$17.58 in Breakout. This revision improves the historical match between the two execution models. Live fills, M5 Bar Replay, and the frozen fresh-data comparison remain unverified.

[Close comparison](single-target-paired-2026-11-29/execution-review-v3-close-comparison.json) · [Close logs](single-target-paired-2026-11-29/execution-review-v3-close-native.csv) · [Limit comparison](single-target-paired-2026-11-29/execution-review-v3-limit-comparison.json) · [Limit logs](single-target-paired-2026-11-29/execution-review-v3-limit-native.csv) · [Breakout comparison](single-target-paired-2026-11-29/execution-review-v3-breakout-comparison.json) · [Breakout logs](single-target-paired-2026-11-29/execution-review-v3-breakout-native.csv)

## Close signal quality at 3.0R

In the existing Close capture, 11 of the 12 completed trades whose plans already met 3.0 modeled net reward/risk were profitable. That retrospective result led to a single candidate, which raises the existing minimum net reward/risk from 1.2 to 3.0. The Strategy still places one target and one protective stop and uses its 15-minute time exit. A new native Strategy run tests how the threshold changes plan selection and position outcomes.

TradingView compiled the exact frozen Strategy (78,920 UTF-16 code units, FNV-1a `cefbdf4b`, SHA-256 `4edcc35e0e93a9bcfdeb30833af359d3302f0eb66b2cb7377540ea7c8f13ff45`). The 1.2R control reproduced every archived Strategy log record. Both runs used the same 5,464 standard `FOREXCOM:XAUUSD` M5 bars with A–H enabled and Close entry. Properties showed $10,000 USD, 0.01% commission per side, two slippage ticks, 1× long and short leverage, default intrabar detail, calculations on bar close, and one-tick order delay. The modeled spread allowance was zero. The saved chart, studies, Pine Editor draft, and Autosave were verified after restoring the layout.

| Minimum modeled net reward/risk | Wins / closed | Win rate | Net P&L | Net per closed position | Commission included | Max drawdown |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.2 control | 18/37 | 48.6% | −$58.37 | −$1.58 | $65.24 | $90.48 |
| 3.0 candidate | 10/13 | 76.9% | +$48.00 | +$3.69 | $23.04 | $46.90 |

The higher threshold produced 11 plans identical to the control and two plans absent from it. It finished positive in three of four UTC trading weeks. The week starting November 23 lost $2.21 despite two wins in three positions. All ten wins in the candidate were time exits. The three losses were CRT positions, including two stop-loss exits and one time exit. Neither run hit its target. This measures profitable exits after modeled costs and preserves target attainment as a separate metric.

The candidate's descriptive 95% Wilson interval is 49.7%–91.8%, under an independent-trade assumption. Even 299 consecutive wins would be needed for a one-sided 95% exact lower bound of at least 99% in the idealized independent, zero-loss case. These 13 trades share a market and a window used to identify the candidate. Keep the 1.2 default and evaluate the 3.0 candidate against it on fresh candles from December 1 through the December 22 exclusive endpoint, UTC. The forward settings were recorded before that window opens. Both runs will require the same available candles, enough preceding history, and coverage through the final position close. The 21-day admission window was chosen to fit the typical Basic intraday history budget with warm-up, subject to verifying actual loaded coverage. This forward experiment is distinct from the earlier E-only comparison. [Wilson and exact interval methods](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm) · [TradingView intraday history limits](https://www.tradingview.com/support/solutions/43000480679-historical-intraday-data-bars-and-limits-explained/) · [Frozen 3.0R forward settings](single-target-paired-2026-11-29/close-3r-forward-settings.json)

The analyzer validates the capture summaries and position accounting, compares matching coverage and settings, and reports completed-position results by UTC plan week. [1.2R native logs](single-target-paired-2026-11-29/strategy-close-native.csv) · [3.0R native logs](single-target-paired-2026-11-29/strategy-close-3r-native.csv) · [Comparison with weekly results](single-target-paired-2026-11-29/close-3r-comparison.json)

```sh
node scripts/analyze-single-target-quality.mjs \
  reports/native-v090/single-target-paired-2026-11-29/strategy-close-native.csv \
  reports/native-v090/single-target-paired-2026-11-29/strategy-close-3r-native.csv
```

## Feed and commission sensitivity

Six native TradingView runs tested both thresholds on standard XAUUSD M5 candles in Close mode with A–H enabled. The shared admission window was November 6 at 00:00 UTC through the November 27 exclusive endpoint. Both feeds loaded from November 1 at 23:00 UTC and ran beyond the admission endpoint. FOREX.com loaded 5,464 bars through November 27 at 19:50 UTC, while OANDA loaded 5,463 through 19:45 UTC. Each pair had matching recorded coverage and settings apart from its reward/risk threshold. The same frozen Strategy source compiled and matched the local copy-back fingerprint `cefbdf4b`.

| Feed and commission per side | 1.2R wins / closed | 1.2R net | 3.0R wins / closed | 3.0R net | 3.0R max drawdown |
| --- | ---: | ---: | ---: | ---: | ---: |
| FOREX.com · 0.01% | 12/23 · 52.2% | −$29.82 | 7/8 · 87.5% | +$42.77 | $16.81 |
| OANDA · 0.01% | 11/21 · 52.4% | −$6.22 | 7/9 · 77.8% | +$50.33 | $16.12 |
| FOREX.com · 0.02% | 12/23 · 52.2% | −$70.38 | 7/8 · 87.5% | +$29.09 | $17.87 |

The commission stress changed the Strategy Properties fee from 0.01% to 0.02% per side. The frozen source still uses 0.01% when qualifying and sizing plans. All recorded FOREX.com fees reconcile to the selected rate on the actual emulated fills. Both higher-fee runs recalculated normally, so account equity and size could change. The source uses each feed's tick size for two ticks of simulated slippage and applies zero separate spread allowance. [TradingView Strategy Properties](https://www.tradingview.com/support/solutions/43000628599-strategy-properties/)

All wins in the 3.0R runs came from time exits. The FOREX.com candidate had one stop-loss on each fee setting. Both OANDA candidate losses were time exits. All six runs ended flat with zero pending orders or recorded fill-risk exceptions. The 3.0R result was positive across the two quote feeds and the increased fee on this shared historical period. These samples overlap in time and contain only eight or nine closed candidate positions each. They do not establish a 99% win rate or profitability on new candles. The 3.0R threshold remains a research candidate for the frozen December 1–22 UTC comparison. The original chart, study list, Pine Editor draft, and Autosave were verified after restoring the saved layout.

[Comparison with weekly results](single-target-paired-2026-11-29/close-feed-cost-comparison.json) · [FOREX.com 1.2R](single-target-paired-2026-11-29/strategy-close-forexcom-base-fee-1_2r-native.csv) · [FOREX.com 3.0R](single-target-paired-2026-11-29/strategy-close-forexcom-base-fee-3r-native.csv) · [OANDA 1.2R](single-target-paired-2026-11-29/strategy-close-oanda-base-fee-1_2r-native.csv) · [OANDA 3.0R](single-target-paired-2026-11-29/strategy-close-oanda-base-fee-3r-native.csv) · [Double-fee FOREX.com 1.2R](single-target-paired-2026-11-29/strategy-close-forexcom-double-fee-1_2r-native.csv) · [Double-fee FOREX.com 3.0R](single-target-paired-2026-11-29/strategy-close-forexcom-double-fee-3r-native.csv)

## 15-minute versus 30-minute holding limit

The 3.0R control had zero take-profit hits on either feed. The follow-up tested whether allowing more time would reach those targets and improve after-cost results. TradingView compiled the same source (78,920 UTF-16 code units, FNV-1a `cefbdf4b`). Each feed reused the November 6–27 UTC admission window, matched its recorded bar coverage and A–H Close settings, and retained one structural TP and SL, two slippage ticks, and 0.01% commission per side. The only input change was the holding limit from 15 to 30 minutes.

| Feed | 15-minute wins / closed | 15-minute net | 30-minute wins / closed | 30-minute net | Drawdown at 15 → 30 min |
| --- | ---: | ---: | ---: | ---: | ---: |
| FOREX.com | 7/8 · 87.5% | +$42.77 | 6/8 · 75.0% | +$28.97 | $16.81 → $27.55 |
| OANDA | 7/9 · 77.8% | +$50.33 | 6/9 · 66.7% | +$15.41 | $16.12 → $28.06 |

All plans, entries and frozen prices matched per feed. One FOREX.com position size and two OANDA position sizes changed with the equity path. Each feed lost one profitable outcome when the November 23 C Turtle Soup trade was held longer. FOREX.com retained seven time exits and one stop. Two OANDA time exits became stops. The logged 30-minute time exits occurred 30 minutes after entry. Take-profit hits remained zero in all four runs. The emulated time close uses a market order filled on the next available tick, so a separate sample with gaps may observe a longer interval. [TradingView market close behavior](https://www.tradingview.com/pine-script-docs/concepts/strategies/#strategyclose-and-strategyclose_all)

The longer hold lowered the win rate and net expectancy on both feeds and increased drawdown. The 15-minute rule remains in the frozen December 1–22 UTC experiment. The November results are retrospective and use overlapping market dates. The original chart, studies, Pine Editor draft, and Autosave were verified after the test. All 302 local tests passed, including the new paired holding-limit checks.

[FOREX.com paired outcomes](single-target-paired-2026-11-29/close-forexcom-3r-holding-comparison.json) · [FOREX.com 30-minute logs](single-target-paired-2026-11-29/strategy-close-forexcom-base-fee-3r-30min-native.csv) · [OANDA paired outcomes](single-target-paired-2026-11-29/close-oanda-3r-holding-comparison.json) · [OANDA 30-minute logs](single-target-paired-2026-11-29/strategy-close-oanda-base-fee-3r-30min-native.csv)

## Take-profit reach at 3.0R

TradingView compiled a temporary audit of the 15-minute, 3.0R Strategy on both M5 feeds using the same November 6–27 UTC admission window. The audit added five fields to each closed-position log. Removing those fields reproduced all 33 FOREX.com and 37 OANDA plan, lifecycle, position and summary records exactly. The audit source fingerprint was FNV-1a `a48102fe` and SHA-256 `79c766f678a00913ee3cedc91089237dbf70a02a15998abb583b8d879b256bbc`.

For each position, the analyzer solved for the closest price that would still offer 3.0R after the Strategy's modeled fees and stop slippage, given the original estimated entry and initial stop. It rounded the result outward to the feed's tick. TradingView's per-trade maximum run-up was logged as `grossRunup`. On these percentage-commission captures, adding back the entry fee before dividing by quantity and point value reconciled all 17 inferred prices to the feed's price grid. The original realized net P&L was used directly. [TradingView favorable excursion](https://www.tradingview.com/support/solutions/43000681748-list-of-trades-favorable-excursion/)

| Feed | Reached the closest 3.0R price | Actual TP exits | Smallest gap | Median gap |
| --- | ---: | ---: | ---: | ---: |
| FOREX.com | 0/8 | 0 | $6.07 per ounce | $19.33 per ounce |
| OANDA | 0/9 | 0 | $6.07 per ounce | $19.54 per ounce |

This measures the price movement TradingView modeled while each original position was open. Testing target reach on these paths provides no evidence for moving the take-profit closer within the 3.0R floor. I kept the single structural take-profit and the frozen December 1–22 UTC comparison settings. The November wins of 7/8 and 7/9 were profitable time exits after modeled costs. The two feeds share market dates and the December comparison needs fresh candles. I restored Autosave and verified the original study list and exact editor draft after reloading the saved layout. All 305 local tests and the Pine source checks passed.

[FOREX.com reach analysis](single-target-paired-2026-11-29/close-forexcom-3r-target-reach.json) · [FOREX.com logs](single-target-paired-2026-11-29/strategy-close-forexcom-3r-target-reach-native.csv) · [OANDA reach analysis](single-target-paired-2026-11-29/close-oanda-3r-target-reach.json) · [OANDA logs](single-target-paired-2026-11-29/strategy-close-oanda-3r-target-reach-native.csv)

```sh
python3 scripts/generate_single_target.py --audit-target-reach
node scripts/analyze-single-target-quality.mjs --target-reach \
  reports/native-v090/single-target-paired-2026-11-29/strategy-close-forexcom-3r-target-reach-native.csv
```

## Fresh-close confirmation

The older break predicate could accept a later directional candle after the previous close was already beyond the trigger. For example, a candle could cross during a blocked session or news window, followed by a continuation candle that the engine counted as a new confirmation. The new research pair requires the previous close to be at or on the setup side of the trigger and the confirming candle to close beyond it with a directional body. The rule applies to the directional break paths in B, C, D, F and G. Module A must confirm a fresh structure break, displacement and an FVG together, before a later retest. The retest paths retain their zone-touch requirement. A valid later recross can confirm while the setup is still eligible.

The Indicator includes the execution-estimate corrections already validated in review v3. Its panel distinguishes the signal candle close, the resting order price and the modeled fill. After a resting Limit or Breakout expires, the panel shows the entry window ended and clears its levels. A Close-mode market plan displays the signal close and waits for the next-open estimate before drawing an entry line. The panel flags out-of-risk fills and a queued time exit. The Strategy uses the same signal rule and display.

Both exact scripts compiled in TradingView. Pine Editor copy-back matched the Indicator fingerprint `5b2446e6` and Strategy fingerprint `f7a4c96a`. Both tests used standard XAUUSD M5, A–H, Close entry, London, H1 alignment, structural SL, one TP, a 1.2 minimum modeled net R, a 15-minute hold, 0.01% commission per side and two ticks of slippage. Coverage and settings matched the archived 1.2R controls per feed over November 6–27 UTC with November 27 exclusive.

| Feed | Control wins / closed | Fresh-close wins / closed | Net P&L before → after | Max drawdown before → after |
| --- | ---: | ---: | ---: | ---: |
| FOREX.com | 12/23 · 52.2% | 11/20 · 55.0% | −$29.82 → −$3.07 | $68.47 → $55.26 |
| OANDA | 11/21 · 52.4% | 10/17 · 58.8% | −$6.22 → +$8.91 | $39.02 → $44.74 |

Across the two candidate runs, all 37 plans matched between the Indicator and the Strategy, including setup times, Entry, SL, TP, fill price and fill observation bar. All 37 terminal event types and observation bars also matched. The candidate produced four stop exits on FOREX.com and two on OANDA, equal to each control. Both candidate runs recorded zero TP exits. B/CRT positions fell from 16 to 12 and 16 to 11. Other module selections changed as plan slots became available, so the P&L differences include the full sequence of new and retained plans.

The research pair reduces delayed confirmations and improved this shared historical period on both feeds. FOREX.com still lost money, and OANDA drawdown increased. The saved chart and its original draft and Autosave were restored. Bar Replay and fresh-data performance remain pending. For a forward test, freeze this pair against the existing 1.2R control with these settings and the December 1–22 UTC admission window, end exclusive. The previously frozen 3.0R comparison uses its original source and settings.

[FOREX.com comparison](single-target-paired-2026-11-29/close-forexcom-fresh-confirmation-parity.json) · [FOREX.com Strategy logs](single-target-paired-2026-11-29/strategy-close-forexcom-fresh-confirmation-native.csv) · [FOREX.com Indicator logs](single-target-paired-2026-11-29/indicator-close-forexcom-fresh-confirmation-native.csv) · [OANDA comparison](single-target-paired-2026-11-29/close-oanda-fresh-confirmation-parity.json) · [OANDA Strategy logs](single-target-paired-2026-11-29/strategy-close-oanda-fresh-confirmation-native.csv) · [OANDA Indicator logs](single-target-paired-2026-11-29/indicator-close-oanda-fresh-confirmation-native.csv)

## FOREX.com-only at 3.0R

The separate FOREX.com Indicator and Strategy require the normalized TradingView ticker `FOREXCOM:XAUUSD` before processing plans. They retain the standard-candle timeframe guard and single structural take-profit, with 3.0 as the default minimum modeled net reward/risk. Module A remains the default enabled module. The native comparison enabled all A–H. [TradingView ticker identification](https://www.tradingview.com/pine-script-docs/concepts/chart-information/#symbol-information)

TradingView compiled both sources. Pine Editor copy-back matched FNV-1a `c92fa636` for the Indicator and `711f55fc` for the Strategy. The runs used 5,464 standard FOREX.com M5 bars, the November 6–27 UTC admission window with November 27 exclusive, Close entries, London, H1 alignment, structural stop, a 15-minute hold, 0.01% commission per side and two slippage ticks. The historical comparison reused the archived controls with the same settings and coverage apart from the 1.2R row.

| FOREX.com run | Wins / closed | Win rate | Net after modeled costs | Max drawdown |
| --- | ---: | ---: | ---: | ---: |
| Earlier break rule · 3.0R | 7/8 | 87.5% | +$42.77 | $16.81 |
| Fresh-close rule · 1.2R | 11/20 | 55.0% | −$3.07 | $55.26 |
| FOREX.com-only fresh-close rule · 3.0R | 6/8 | 75.0% | +$39.17 | $17.87 |

Against the earlier 3.0R run, six exact plans stayed the same. Two profitable B/CRT and C/Turtle Soup plans were replaced by an E/Demand winner and an E/Supply loss. The original CRT stop remained. The new run recorded seven timed exits and one stop with zero take-profit fills. All eight new plans, fill prices, exit types and observation bars matched between the Indicator and Strategy. On the OANDA XAUUSD chart, the same enabled Indicator generated zero plans and zero fills. This was a check of the symbol restriction. The saved FOREX.com chart, original studies, Pine Editor draft and Autosave were restored.

The fresh-close build stays separate for research. The earlier 3.0R rule performed better over this shared November window. The December 1–22 UTC comparison still needs fresh data and keeps its previously recorded source and settings. All 311 local tests and the full Pine source checks passed.

[FOREX.com Strategy export](single-target-paired-2026-11-29/strategy-close-forexcom-only-3r-native.csv) · [FOREX.com Indicator export](single-target-paired-2026-11-29/indicator-close-forexcom-only-3r-native.csv) · [Plan and fill comparison](single-target-paired-2026-11-29/close-forexcom-only-3r-parity.json) · [Wrong-feed check](single-target-paired-2026-11-29/indicator-forexcom-only-wrong-feed-native.csv)

## FOREX.com break-even and spread stress

The earlier 3.0R Strategy's only losing position was a November 24 CRT buy. TradingView recorded a fill at 3,620.72 and an initial stop at 3,614.74. The existing break-even rule needs a closed price of at least 3,626.70 and can first manage the Strategy trade after its fill candle. The maximum modeled price while the position was open was 3,622.48, or 0.29 of initial price risk, and the stop had already triggered by the first later close. Turning on the existing 1R break-even switch could not have prevented this loss. Moving a stop to the entry price also leaves commission and adverse stop slippage in net P&L. [Archived maximum excursion](single-target-paired-2026-11-29/close-forexcom-3r-target-reach.json) · [TradingView strategy costs](https://www.tradingview.com/support/solutions/43000628599-strategy-properties/)

I used the two matching November FOREX.com 3.0R captures to charge an additional hypothetical round-trip cost once per filled ounce. Both had USD accounts and one exit per position. The FOREX.com excursion audit reports a point value of 1 and a tick size of 0.01. Commission and emulator slippage were already included in net P&L. The estimates below use the recorded fills and position sizes and do not measure live spreads.

| Extra cost per ounce | Earlier 3.0R net | FOREX.com-only fresh 3.0R net | Prior plans still meeting 3.0R in each run |
| --- | ---: | ---: | ---: |
| $0.00 | +$42.77 | +$39.17 | 8/8 |
| $0.20 | +$39.13 | +$35.55 | 8/8 |
| $0.50 | +$33.67 | +$30.12 | 6/8 |
| $1.00 | +$24.57 | +$21.07 | 6/8 |

With fills held fixed, the two win counts stayed at 7/8 and 6/8. The aggregate break-even extra cost was $2.35 per ounce for the earlier run and $2.16 for the fresh-close run. Rechecking the 3.0R qualification with the extra allowance disqualifies two previous winners at $0.50 per ounce in each run. A native allowance change can alter later plan selection and position size. The fixed-fill table does not predict those results. The evidence supports keeping the existing rules and the frozen December 1–22 UTC comparison pending fresh data. All 312 local tests passed. [Earlier rule stress results](single-target-paired-2026-11-29/strategy-close-forexcom-base-fee-3r-spread-stress.json) · [Fresh-close stress results](single-target-paired-2026-11-29/strategy-close-forexcom-only-3r-spread-stress.json)
