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

## December FOREX.com forward comparison

The predeclared comparison uses the frozen single-target Strategy on standard `FOREXCOM:XAUUSD` M5 candles, once at 1.2R and once at 3.0R. It opens on December 1, 2026 at 07:00 Cambodia time and closes to new plans on December 22 at 07:00. Use identical chart history and carry any open position through settlement before comparing the runs. The verified November maximum remains 7 wins from 8 positions. [Frozen settings](single-target-paired-2026-11-29/close-3r-forward-settings.json)

The optional Pine audit appends observations to the frozen source. It counts warm-up, window and post-window bars, records confirmed H1 closes seen during warm-up, and computes a rolling fingerprint of loaded M5 timestamps and OHLC to eight decimal places. The comparison tool requires matching fingerprints and recorded settings, at least 500 pre-window M5 candles and 50 observed completed H1 candles, post-window bars, and zero open or pending orders at capture end. The H1 floor checks that the observed warm-up spans the EMA period. Exact Pine Editor copy-back, standard candles, full Inputs and the emulator's actual Properties still require native evidence. [TradingView confirmed higher-timeframe requests](https://www.tradingview.com/pine-script-docs/faq/other-data-and-timeframes/)

The full audit source hash is `7c47b207d1ab6f596f48eca06ba78d26c565fa75a7e499c8813882e6f2307a86`. The independent parser and all 317 local tests passed. The verifier rejected the archived November pair because its admission dates differ from the frozen dates.

On November 30, TradingView compiled the candle-check portion as a standalone Indicator on `FOREXCOM:XAUUSD` M5. Two recalculations separated by a chart reload matched all recorded coverage fields and fingerprint `692196266` for the November 6–27 UTC check window. The loaded set contained 5,474 candles, with 1,116 before the window, 4,110 by candle-open time inside it, and 248 afterward. The warm-up included 92 observed completed H1 candles. The count inside the window measures chart coverage. Entry eligibility still uses the Strategy's candle-close boundary and filters. The original Pine Editor draft and Autosave were restored. [First native coverage log](single-target-paired-2026-11-29/forexcom-forward-coverage-smoke-first-native.csv) · [Repeat native coverage log](single-target-paired-2026-11-29/forexcom-forward-coverage-smoke-repeat-native.csv)

TradingView also compiled the full Strategy with the audit attached. Pine Editor copy-back matched all 81,381 UTF-16 code units of the generated source, with FNV-1a `0af51fa1`. The first calculation hit TradingView's plan time limit. The same source ran after disabling the temporary copy's plan panel, EMA plots and trade drawings. The run used the November 6–27 UTC admission window, all A–H, Close mode, London and H1 filters, structural stop, minimum 3.0R, 15-minute hold, $10,000 initial capital, 0.01% commission per side and two ticks of slippage. [Integrated Strategy export](single-target-paired-2026-11-29/strategy-close-forexcom-3r-integrated-coverage-native.csv)

All eight plan records, 16 lifecycle events and eight completed-position records matched the archived control, including log timestamps. The summary differed only in the latest observed candle and the count of loaded candles. The audit reconciled all 5,559 candles with the Strategy summary, with 1,116 M5 and 92 completed H1 warm-up observations, 4,110 M5 candles inside the window, and 333 afterward. Its fingerprint was `718335294`. The result remained 7/8 profitable positions and +$42.77 net with seven time exits, one stop and zero take-profit fills. The test tab was closed after reloading the saved layout and verifying the original Pine Editor draft and Autosave. December performance requires fresh candles. [Archived 3.0R control](single-target-paired-2026-11-29/strategy-close-forexcom-base-fee-3r-native.csv)

A later 1.2R rerun on November 30 compiled the audit build and the frozen parent. Both exceeded TradingView's calculation time limit on the temporary 5-minute chart, even after the optional displays were turned off. TradingView indicated that intraday Bar Replay required an upgraded plan, so the archived cutoff could not be replayed. The existing native 1.2R export remains the historical control. It contains 12 profitable positions out of 23, −$29.82 net, and zero take-profit fills. The original daily chart, Pine Editor draft and Autosave were verified after cleanup. [Archived 1.2R control](single-target-paired-2026-11-29/strategy-close-forexcom-base-fee-1_2r-native.csv)

The December verifier now reconciles each completed position with its native entry event and actual fill price. It rejects missing or duplicate entry observations and mismatched fills. The November 1.2R and 3.0R archived pair passed this added check. The candle counts and fingerprint compare the data captured by both runs. A gap common to both runs can still go undetected.

```sh
python3 scripts/generate_single_target.py --audit-forward-coverage > /tmp/forexcom-forward-audit.pine
node scripts/verify-single-target-forward.mjs control-1_2r.csv candidate-3r.csv
```

## CRT confirmation candle experiment

The 3.0R control's November 24 CRT stop came from a setup that confirmed on the first later M5 candle. An expiry limited to one bar would have kept that loss and removed a delayed winner. The separate research scripts instead let CRT require a directional close beyond its existing trigger with a candle body of at least 0.7 ATR, reusing the engine's displacement setting. A weak candle leaves the candidate eligible for a stronger later close until the original expiry or invalidation. The switch defaults off. Both copies require `FOREXCOM:XAUUSD` to qualify plans. [Indicator source](../../pine/experiments/indicator_single_target_crt_displacement.pine) · [Strategy source](../../pine/experiments/strategy_single_target_crt_displacement.pine)

TradingView compiled and ran both exact sources on November 30. The Pine Editor copy-back fingerprints were `85cf103e` for the Indicator and `f75f4a3e` for the Strategy. The Strategy SHA-256 is `e41d72048f303a2c0539534681044abe86d658695997ebeb11626cce0683fb9a`. The off/on Strategy pair shared 5,579 standard M5 candles and the November 6–27 UTC admission window. Both used A–H, Close mode, London with H1 alignment, structural SL and one TP, 3.0 minimum net R, a 15-minute time exit, $10,000 initial capital, 0.01% commission per side and two slippage ticks. The off run reproduced every plan, lifecycle event and closed position of the frozen 3.0R control apart from the research version label. [Filter-off export](single-target-paired-2026-11-29/strategy-close-forexcom-3r-crt-displacement-off-native.csv) · [Filter-on export](single-target-paired-2026-11-29/strategy-close-forexcom-3r-crt-displacement-on-native.csv)

| CRT confirmation body filter | Profitable positions | Net after modeled costs | Max drawdown | TP exits |
| --- | ---: | ---: | ---: | ---: |
| Off | 7/8 (87.5%) | +$42.77 | $16.81 | 0 |
| On · 0.7 ATR | 6/6 (100.0%) | +$41.95 | $3.10 | 0 |

The filter removed the November 24 CRT stop loss of $16.81 and removed a $10.29 CRT winner. It delayed a separate CRT entry by five minutes, reducing that trade's profit from $7.35 to $0.33. A later Turtle Soup position used a smaller size with the changed equity path. All six filtered wins were time exits. The Indicator's six plan records and six estimated fills matched the Strategy records in the captured window. The saved chart, original editor draft and Autosave were verified after the test. [Indicator export](single-target-paired-2026-11-29/indicator-close-forexcom-3r-crt-displacement-on-native.csv)

The filter lowered drawdown in this sample and earned $0.82 less overall. Six wins from six positions describe this historical run. The Strategy and Indicator remain research copies pending a matched test on fresh candles. Keep the existing December 1–22 threshold comparison frozen, and run any CRT off/on comparison separately with the exact research source and the single 0.7 ATR setting above. Evaluating the CRT variant on the same December dates would share that market sample. [Backtest overfitting research](https://scholarworks.wmich.edu/math_pubs/42/)

### Other November windows

The two windows below sit outside the November 6–27 CRT comparison. Earlier unrestricted 3.0R runs had already covered these dates, so these follow-ups are retrospective. The same chart loaded 5,581 standard FOREX.com M5 candles for each off/on pair. The Strategy used the same trading inputs, capital and modeled costs as the main CRT comparison. [Earlier unrestricted 3.0R log](single-target-paired-2026-11-29/strategy-close-3r-native.csv)

| Window, UTC with exclusive end | Filter off | Filter on | Selected trade |
| --- | ---: | ---: | --- |
| Nov 4 08:00 to Nov 6 00:00 | 1/1, +$8.30 net | 1/1, +$8.30 net | D confirmed support/resistance |
| Nov 27 00:00 to Nov 30 00:00 | 1/1, +$6.61 net | 1/1, +$6.61 net | B CRT |

All plan, entry, exit and closed-position records matched within each pair. The summaries differed only in the CRT switch. Both winners closed on the time limit. The earlier trade belonged to D, and the later CRT signal passed the filter. These windows show two identical outcomes under both settings. [Earlier window off](single-target-paired-2026-11-29/strategy-close-forexcom-3r-crt-nov04-06-off-native.csv) · [Earlier window on](single-target-paired-2026-11-29/strategy-close-forexcom-3r-crt-nov04-06-on-native.csv) · [Later window off](single-target-paired-2026-11-29/strategy-close-forexcom-3r-crt-nov27-30-off-native.csv) · [Later window on](single-target-paired-2026-11-29/strategy-close-forexcom-3r-crt-nov27-30-on-native.csv)

### December CRT comparison

The off/on CRT comparison is frozen at 3.0R and 0.7 body ATR for December 1 at 07:00 through December 22 at 07:00 Cambodia time. It shares market dates with the separate 1.2R versus 3.0R threshold test. The verifier checks the off/on switch direction, identical recorded settings, logged body ATR, coverage and fingerprints, and a matching entry event for every closed position. Capture the native Properties, as the Strategy summary records modeled fees and slippage. [Frozen CRT settings](single-target-paired-2026-11-29/crt-displacement-forward-settings.json)

TradingView compiled the 81,723 UTF-16-unit audit source with Pine Editor copy-back fingerprint `4c839dbe`. With the filter on, its November 27–30 smoke test reproduced the trade and logged 0.7 ATR, 5,582 total candles, 435 completed H1 warm-up observations and digest `1461190070`. The audit-enabled filter-off calculation timed out twice under the current TradingView plan. The original chart, draft and Autosave were restored. The matched retrospective off/on results above came from the research Strategy without the attached audit. [Native filter-on audit export](single-target-paired-2026-11-29/strategy-close-forexcom-3r-crt-nov27-30-on-audit-native.csv)

```sh
python3 scripts/generate_single_target.py --audit-crt-displacement > /tmp/forexcom-crt-forward-audit.pine
node scripts/verify-single-target-forward.mjs --crt-displacement filter-off.csv filter-on.csv
```

### TradingView runtime audit

The separate runtime build reuses the supply/demand candidate array, computes panel text only when the panel is shown, and collects the completed H1 timestamp in the existing H1 request. It skips price and target calculations for candidates outside the research window while retaining the original rejection state, warm-up, setup updates and open-order management. The runtime build has its own source version and hash. [TradingView execution limits](https://www.tradingview.com/pine-script-docs/writing/limitations/#script-execution)

TradingView compiled the exact runtime audit on November 30, with Pine Editor copy-back fingerprint `3ba43644`. All five runs completed on 5,627 standard FOREX.com M5 candles. Every plan, lifecycle event and position record matched its original export after accounting for the new source version. The runs all recorded candle fingerprint `450408540`. Coverage matched between settings for each window, including the observed H1 warm-up and post-window candles. The 1.2R run recovered the earlier blocked calculation and reproduced all 92 archived trade records.

| Admission window, UTC | CRT filter and threshold | Profitable positions | Net after modeled costs |
| --- | --- | ---: | ---: |
| Nov 27–30 | Off, 3.0R | 1/1 | +$6.61 |
| Nov 27–30 | On, 3.0R | 1/1 | +$6.61 |
| Nov 6–27 | Off, 3.0R | 7/8 | +$42.77 |
| Nov 6–27 | On, 3.0R | 6/6 | +$41.95 |
| Nov 6–27 | Off, 1.2R | 12/23 | −$29.82 |

The two later-window runs used the same trade and timed exit. The larger filter-on run again had six profitable timed exits. These reruns measure agreement with the historical results. TradingView's execution time can vary across otherwise identical runs. The original chart, draft and Autosave were verified after closing the temporary tab. [Later filter-off audit](single-target-paired-2026-11-29/strategy-close-forexcom-crt-runtime-audit-nov27-30-3r-off-native.csv) · [Later filter-on audit](single-target-paired-2026-11-29/strategy-close-forexcom-crt-runtime-audit-nov27-30-3r-on-native.csv) · [Larger filter-off audit](single-target-paired-2026-11-29/strategy-close-forexcom-crt-runtime-audit-nov06-27-3r-off-native.csv) · [Larger filter-on audit](single-target-paired-2026-11-29/strategy-close-forexcom-crt-runtime-audit-nov06-27-3r-on-native.csv) · [1.2R runtime check](single-target-paired-2026-11-29/strategy-close-forexcom-crt-runtime-audit-nov06-27-1_2r-off-native.csv)

The December CRT settings record the validated runtime source as an alternate audit build. Use the same pinned build for both sides of the CRT comparison. The verifier rejects a mixed-source pair or one recorded during November. The separate December threshold comparison uses its original pinned Strategy. [December CRT settings](single-target-paired-2026-11-29/crt-displacement-forward-settings.json)

```sh
python3 scripts/generate_single_target.py --audit-crt-runtime > /tmp/forexcom-crt-runtime-audit.pine
node scripts/verify-single-target-forward.mjs --crt-runtime filter-off.csv filter-on.csv
```

### Native CRT spread tests

TradingView ran eight November 6–27 UTC backtests using the exact CRT research Strategy, copy-back fingerprint `f75f4a3e`, on standard `FOREXCOM:XAUUSD` M5 candles. Each used all A–H modules, minimum 3.0 net R, 0.7 body ATR, Close entry, London with H1 alignment, structural stop, one TP and a 15-minute time exit. Properties used $10,000 initial capital, 0.01% commission per side and two slippage ticks. The captures used the same first loaded bar. The last filter-off capture loaded one extra candle after the admission window, for 5,633 versus 5,632 in the other captures. The original chart, Pine Editor draft and Autosave were restored.

I changed the round-trip spread allowance in each native run, so it could affect qualification and quantity. The FOREX.com contract audit records a $0.01 tick and point value 1. TradingView's reported P&L already includes its configured commission and slippage, and the additional allowance is applied separately to completed fills. The adjusted net below subtracts the scenario cost once per filled unit. It reflects the emulator's original equity path and its recorded fills. The allowance amounts are hypothetical. [Native contract audit](single-target-paired-2026-11-29/strategy-close-forexcom-3r-target-reach-native.csv) · [TradingView slippage model](https://www.tradingview.com/pine-script-docs/concepts/strategies/#slippage-and-unfilled-limits)

| Additional round-trip cost per ounce | CRT off, wins / closed | CRT off, adjusted net | CRT on, wins / closed | CRT on, adjusted net |
| --- | ---: | ---: | ---: | ---: |
| $0.00 | 7/8 | +$42.77 | 6/6 | +$41.95 |
| $0.20 | 7/8 | +$39.13 | 5/6 | +$39.29 |
| $0.50 | 5/6 | +$14.15 | 3/3 | +$16.10 |
| $1.00 | 5/6 | +$7.35 | 3/3 | +$12.75 |

The $0.20 scenario reproduced the zero-allowance entries, positions and exits in both runs. The November 12 filtered CRT position earned $0.330484 before spread on a quantity of 2.2. A $0.44 spread charge changed that win to a $0.109516 loss. At $0.50 and $1.00 the filter-on reruns each removed three plans, including that CRT plan, and the filter-off reruns each removed two. Neither setting added a replacement. The three remaining filter-on trades all closed at the time limit. This leaves only three outcomes behind the 100% rate at the higher assumptions. [Zero off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-off-spread-0ticks-native.csv) · [Zero on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-spread-0ticks-native.csv) · [20 ticks off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-off-spread-20ticks-native.csv) · [20 ticks on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-spread-20ticks-native.csv) · [50 ticks off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-off-spread-50ticks-native.csv) · [50 ticks on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-spread-50ticks-native.csv) · [100 ticks off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-off-spread-100ticks-native.csv) · [100 ticks on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-spread-100ticks-native.csv)

```sh
node scripts/analyze-single-target-quality.mjs --native-spread reports/native-v090/single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-spread-20ticks-native.csv
```

### Native 15-, 30- and 45-minute holding comparison

TradingView ran all six combinations of holding limit and CRT displacement with the runtime audit build `0.9.0-crt-runtime-audit.1`. The original research build reproduced the 15-minute filter-off control and hit the account's calculation limit on the 30-minute run. The six audit exports agree on 5,635 candles and fingerprint `2073953210`, including 1,116 warm-up M5 candles, 92 confirmed H1 warm-up candles, 4,110 candles in the November 6–27 UTC research window and 409 afterward. Every position settled before the window ended. Both 15-minute controls reproduce the prior zero-extra-spread plans, order events and completed positions. The original TradingView layout, Pine draft and Autosave were restored. [TradingView execution limits](https://www.tradingview.com/pine-script-docs/writing/limitations/#script-execution)

All runs used the standard `FOREXCOM:XAUUSD` M5 candles, A–H modules, minimum 3.0 modeled net R before the one opposing-level target, 0.7 minimum body ATR, Close entry, London with H1 alignment and a structural stop. The emulator used $10,000 starting equity, 0.01% commission per side, two ticks of slippage and zero additional spread allowance.

| Holding limit | CRT filter | Wins / closed positions | Net P&L | Maximum drawdown | Time exits | Stop exits | Target exits |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 15 min | Off | 7/8 | +$42.77 | $16.81 | 7 | 1 | 0 |
| 30 min | Off | 6/8 | +$28.97 | $27.55 | 7 | 1 | 0 |
| 45 min | Off | 6/8 | +$53.23 | $16.81 | 6 | 2 | 0 |
| 15 min | On | 6/6 | +$41.95 | $3.10 | 6 | 0 | 0 |
| 30 min | On | 5/6 | +$36.32 | $14.12 | 6 | 0 | 0 |
| 45 min | On | 5/6 | +$38.37 | $14.12 | 5 | 1 | 0 |

Within each CRT setting, all plans and actual entry times and prices matched across the three holding limits. One position in the 30-minute filter-off run differed in size. With the filter on, the November 23 Turtle Soup short went from +$7.67 at 15 minutes to −$10.95 at 30 minutes, both timed exits. The November 6 Turtle Soup long went from +$12.77 at 15 minutes to a −$9.22 stop at 45 minutes. The 45-minute filter-off run had the highest net P&L and two losses. The 15-minute filter-on run led this historical sample in win rate and drawdown, with six timed exits and zero target fills. The separate $0.20 spread stress test reduced its wins to five of six. Keep both holding extensions as research results. The frozen December comparison is the next independent test.

[15 minutes off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-off-hold-15min-native.csv) · [15 minutes on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-hold-15min-native.csv) · [30 minutes off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-off-hold-30min-native.csv) · [30 minutes on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-hold-30min-native.csv) · [45 minutes off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-off-hold-45min-native.csv) · [45 minutes on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-on-hold-45min-native.csv)

### September to November M15 comparisons

TradingView ran three CRT off/on pairs on standard `FOREXCOM:XAUUSD` M15 candles. Each pair used the exact runtime audit build, all A–H modules, a 15-minute holding limit, a 15-minute CRT reference, 3.0 minimum modeled net R, one structural target, a structural stop, Close entry and London with H1 alignment. The filter used 0.7 ATR when enabled. TradingView Properties used $10,000 initial capital, 0.01% commission per side, two slippage ticks and its default bar detail. The script used zero extra spread. On M15 the holding limit is one chart interval, and the previous CRT reference candle is also a chart candle. This checks behavior at a second chart interval. [TradingView intraday history limits](https://www.tradingview.com/support/solutions/43000480679-historical-intraday-data-bars-and-limits-explained/)

| Admission window, UTC with exclusive end | CRT off, wins / closed | CRT off, net | CRT off, max drawdown | CRT on, wins / closed | CRT on, net | CRT on, max drawdown |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sep 14–Oct 5 | 3/3 | +$27.67 | $11.08 | 1/1 | +$1.26 | $3.80 |
| Oct 5–Nov 2 | 0/1 | −$12.51 | $15.73 | No trades | $0.00 | $0.00 |
| Nov 6–27 | 1/1 | +$7.37 | $1.33 | 1/1 | +$7.37 | $1.33 |

The filtered M15 runs skipped two September winners worth $26.42 and one October loser worth $12.51. The two other trades had identical paired outcomes. Every completed position in these six runs was a CRT timed exit, so the samples give no M15 outcome evidence for the other seven modules. With equity reset for each window, summing the individual runs gives +$22.54 with the filter off and +$8.62 with it on. The higher percentage with the filter on comes from only two closed positions across all three windows. The October filter-on run has an undefined win rate because it had zero positions.

All six runs logged the same 5,917 candles and fingerprint `81517381`. The first available candle opened August 31 at 22:00 UTC. The earliest admission window had 826 M15 and 206 completed H1 warm-up observations. Exact settings and coverage, plan and exit counts, and the entry event for each completed position passed the local comparison.

[September off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m15-sep14-oct05-off-native.csv) · [September on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m15-sep14-oct05-on-native.csv) · [October off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m15-oct05-nov02-off-native.csv) · [October on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m15-oct05-nov02-on-native.csv) · [November off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m15-nov06-nov27-off-native.csv) · [November on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m15-nov06-nov27-on-native.csv)

### November 30 M5 comparison

The same audit and settings on M5 admitted new plans from November 30 at 07:00 through 20:00 Cambodia time, end exclusive. This includes part of the London session. Both configurations had zero qualifying plans, orders and completed positions. Both had 5,476 warm-up candles, 156 inside the window, five afterward and fingerprint `1887298814`. This adds zero outcomes to the measured M5 win rate. The original M5 layout, Pine Editor draft and Autosave were verified after both timeframe checks. The frozen December M5 test opens December 1 at 07:00 Cambodia time. [November 30 off](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m5-nov30-0000-1300utc-off-native.csv) · [November 30 on](single-target-paired-2026-11-29/strategy-close-forexcom-crt-m5-nov30-0000-1300utc-on-native.csv)

### Single-target Telegram alert validation

On December 1, TradingView compiled the separate alert-enabled Indicator with editor copy-back fingerprint `f4a27b54` and SHA-256 `bec46a6db4bf4b262d677caf35002657571ffa140d21411b69db63eea2580376`. The first compile found that the frozen engine kept candidate quality local. The corrected build saves the selected score when a plan is confirmed and reuses it in the plan's messages.

The November 6–27 FOREX.com M5 run with CRT displacement enabled reproduced all six archived plans and twelve lifecycle events. Pine Logs contained 18 alert payloads, including two BUY plans, four SELL plans, six estimated fills and six time exits. All 18 passed the authenticated webhook and Telegram formatting tests with a simulated Telegram response. Separate tests cover cancellation, stop and target messages and malformed payloads. Telegram's read-only Bot API checks accepted the locally configured bot and resolved its destination. [Native alert payloads](single-target-paired-2026-11-29/indicator-close-forexcom-3r-crt-alert-payloads-native.csv) · [Telegram Bot API](https://core.telegram.org/bots/api#getme)

TradingView offered **Any alert() function call** for this Indicator. Selecting **Webhook URL** showed a subscription prompt with Basic as the current plan. Live activation requires a webhook-enabled TradingView account and the updated relay deployed at the authenticated endpoint. The temporary chart and alert draft were closed, and the original chart, editor draft and Autosave were verified. The delivery check did not produce a live TradingView-to-Telegram notification. [Alert-enabled source](../../pine/experiments/indicator_single_target_forexcom_alerts.pine) · [Activation settings](../../TELEGRAM_SETUP.md#forexcom-single-target-indicator)

### Redesigned FOREX.com chart panel

TradingView compiled and ran the exact panel build on standard FOREX.com M5 candles. Pine Editor copy-back matched fingerprint `2a43fa35` and SHA-256 `a0aacb81872e402c385b3fb3dfefb506c176dd56a5b68f888b848f79a370d43f`. The panel shows a reason for WAIT, distinguishes a pending order from an active estimate, and displays planned entry, estimated fill, initial stop, managed stop when present and one take-profit price. Panel position comes from **Chart style → Plan panel position**. Text size uses **Readability → Dashboard text size**.

TradingView displayed WAIT at the top right and bottom left in the full Indicator. A separate display fixture exercised pending and active estimates and the maximum row count with a managed stop and queued exit. Its prices are examples. The original M5 layout, study list, Pine draft and Autosave were verified after the temporary test. [WAIT capture](single-target-paired-2026-11-29/forexcom-single-target-panel-wait.png) · [Active estimate example](single-target-paired-2026-11-29/forexcom-single-target-panel-example.png)

The matched November 6–27 M5 capture exported all six plans, twelve lifecycle records and eighteen alert payloads. The full export matched the alert-enabled parent's CSV byte for byte, SHA-256 `05a166548529ecba7402d3b24e04ed2292c5f3c6cf9da421daf4920e1920e5af`. A generation test recovers the alert source exactly after replacing only the visual options and table. This verifies the presentation revision against the historical signal and alert records. The December 1–22 forward comparison is still collecting candles. [New Indicator source](../../pine/experiments/indicator_single_target_forexcom_panel.pine) · [Identical reference export](single-target-paired-2026-11-29/indicator-close-forexcom-3r-crt-alert-payloads-native.csv)

### December 1 forward checkpoint

TradingView compiled the pinned runtime audit with exact Pine Editor fingerprint `3ba43644`. Both pairs used standard FOREX.com XAUUSD M5 candles and the original December admission dates. The Properties showed $10,000 initial capital, 0.01% commission, two ticks of slippage, default bar detail and calculation at bar close. There were zero plans, pending orders and closed positions in all four runs. The data ends before the first London session opened at 15:00 Cambodia time.

| Pair | Latest completed candle, Cambodia time | M5 candles in window | M5 / completed H1 warm-up | Shared candle fingerprint |
| --- | --- | ---: | ---: | ---: |
| CRT off / on at 3.0R | Dec 1, 14:35 | 91 | 5,752 / 479 | `64087333` |
| 1.2R / 3.0R with CRT displacement off | Dec 1, 14:40 | 92 | 5,752 / 479 | `1167365831` |

The original threshold audit exceeded the account's Pine calculation limit twice. Before the first eligible London candle, I recorded the already-verified runtime audit as an alternate for both threshold settings. It had reproduced the November 1.2R and 3.0R controls with CRT displacement off. The manifest records both source hashes and the required CRT setting. Both December checkpoint exports in the threshold pair use the alternate build. The original chart, its editor draft and Autosave were restored. [Threshold settings](single-target-paired-2026-11-29/close-3r-forward-settings.json) · [TradingView execution limits](https://www.tradingview.com/pine-script-docs/writing/limitations/#script-execution)

The verifier returns `IN_PROGRESS` and counts at a checkpoint. Final verification rejects these four exports because they end before December 22 at 07:00 Cambodia time. It also rejects impossible candle counts. Still check the native market sessions represented in the final exports because matching fingerprints can include the same data gaps.

[CRT off](single-target-paired-2026-11-29/strategy-dec01-forexcom-checkpoint-crt-off-native.csv) · [CRT on](single-target-paired-2026-11-29/strategy-dec01-forexcom-checkpoint-crt-on-native.csv) · [1.2R](single-target-paired-2026-11-29/strategy-dec01-forexcom-checkpoint-threshold-1_2r-native.csv) · [3.0R](single-target-paired-2026-11-29/strategy-dec01-forexcom-checkpoint-threshold-3r-native.csv)

### Setup watch on the FOREX.com panel

The WAIT panel shows the first enabled developing setup, its direction and the next candle condition. When a later close can advance that setup, it displays the first valid quote tick beyond the trigger. It omits the price when the last close already passed the trigger, the setup will expire before the next close or the zone has used its available retests. WAIT still shows the reason the engine withheld a plan. The watch only reads confirmed candidate state, and entries and alerts use the existing confirmation and risk rules.

TradingView compiled the exact panel revision on standard FOREX.com XAUUSD M5 candles. The editor copy-back matched fingerprint `f5fe8bea` and SHA-256 `b4ebef608f4da4d47345e791da359e9cde0074a0c382a3cc4c9a0fa0167b2aa0`. The panel showed a trend-pullback trigger that met its candle condition while the research window still blocked the entry. A separate display example verified six quote-boundary cases across buy and sell directions, including exact-tick and off-tick prices. Its displayed sweep setup, close threshold and ATR requirement illustrate the panel with example prices. [Indicator source](../../pine/experiments/indicator_single_target_forexcom_panel.pine) · [Setup watch example](single-target-paired-2026-11-29/forexcom-single-target-setup-watch-example.png)

The November 6–27 export reproduced all six plans, twelve lifecycle events and eighteen alert payloads byte for byte. The full 333-test local verification passed. The original TradingView tab remained open. The draft and Autosave were restored after the isolated tests. [Matching reference export](single-target-paired-2026-11-29/indicator-close-forexcom-3r-crt-alert-payloads-native.csv)

### December 1 London session checkpoint

Both frozen comparisons used the same 187 M5 candles through December 1 at 22:35 Cambodia time, with 5,752 M5 and 479 H1 warm-up observations and candle fingerprint `160443075`. TradingView ran the pinned runtime audit, fingerprint `3ba43644`, with all A–H modules, London, a 15-minute hold, $10,000 initial capital, 0.01% commission per side and two slippage ticks. The CRT-on trial reached the account calculation limit on earlier attempts and completed on retry with visual overlays disabled. Both verifiers returned `IN_PROGRESS` for the identical recorded coverage.

| Minimum modeled net R | CRT displacement | Plans | Profitable / closed | Net P&L |
| --- | --- | ---: | ---: | ---: |
| 1.2R | Off | 1 | 1/1 | +$3.45 |
| 3.0R | Off | 0 | 0/0 | $0.00 |
| 3.0R | On | 0 | 0/0 | $0.00 |

The 1.2R plan was a supply-and-demand long. The emulator entered at 16:15 and closed on the time limit at 16:30 Cambodia time. Net P&L includes the emulator's recorded costs. The 3.0R win rates are undefined because both runs have zero completed positions. The frozen test continues through December 22 at 07:00 Cambodia time. [1.2R CRT off](single-target-paired-2026-11-29/strategy-dec01-london-1_2r-crt-off-native.csv) · [3.0R CRT off](single-target-paired-2026-11-29/strategy-dec01-london-3r-crt-off-native.csv) · [3.0R CRT on](single-target-paired-2026-11-29/strategy-dec01-london-3r-crt-on-native.csv)

### Last-close panel check

The WAIT panel now shows the H1 bias and session eligibility used for the last closed chart candle. The **Last close check** row uses that same candle's decision. Pending and active plans still show the H1 bias recorded at plan confirmation. The session filter, trades, and alerts use the existing rules.

TradingView compiled the exact revision with Pine Editor fingerprint `388157b8` and SHA-256 `1041b2fc7206eb552c1dbe90f77ac11ae586ed7f97bb22d85164c2837d539509`. Standard FOREX.com XAUUSD M5 candles rendered **London · bar outside session** alongside **Outside selected session**. The November rerun matched all six plans, twelve lifecycle events, and eighteen alert payloads byte for byte. All 333 local tests passed. The original M15 line chart, draft and Autosave were restored after the temporary checks. [TradingView panel capture](single-target-paired-2026-11-29/forexcom-single-target-last-close.png) · [Matching November export](single-target-paired-2026-11-29/indicator-close-forexcom-3r-crt-alert-payloads-native.csv)

### December 2 checkpoint through the first London close

Three native Strategy runs at the frozen settings shared all 210 M5 candles through December 2 at 00:30 Cambodia time, with 5,752 M5 and 479 H1 warm-up observations and fingerprint `75094842`. This spans all 210 five-minute slots from the start of the research window and adds 23 candles to the previous checkpoint. Both comparison verifiers returned `IN_PROGRESS` with the same coverage.

The 1.2R setting still has one completed position, the December 1 supply-and-demand long for +$3.45 net after emulator costs. Both 3.0R runs still have zero plans or completed positions. There were no open positions or pending orders at the checkpoint. The settings remain frozen through December 22 at 07:00 Cambodia time. [1.2R CRT off](single-target-paired-2026-11-29/strategy-dec02-0030-1_2r-crt-off-native.csv) · [3.0R CRT off](single-target-paired-2026-11-29/strategy-dec02-0030-3r-crt-off-native.csv) · [3.0R CRT on](single-target-paired-2026-11-29/strategy-dec02-0030-3r-crt-on-native.csv)

### Native London coverage check

The independent coverage Indicator counts confirmed five-minute candles in each planned London session. The verifier compares each count with elapsed five-minute slots and identifies the UTC date of any missing or unexpected candles. It also checks the symbol, dates and candle fingerprint against both Strategy exports. The audit is scoped to the frozen December 1–22 window and the weekday 08:00–17:00 London schedule. It leaves the pinned Strategy, signal rules and cost assumptions as tested. [Coverage Indicator](../../pine/experiments/indicator_forexcom_london_coverage.pine) · [Verifier](../../scripts/verify-single-target-forward.mjs)

TradingView compiled the exact Indicator, Pine Editor fingerprint `a0bcf06b` and SHA-256 `122f45e96d550e81c274908d5343d62fba0259ae85f1cddcb64f9fda39383ca1`. The Indicator recorded all **108 of 108** expected candles for the first London session and zero off-grid candles. The three Strategy runs shared 286 candles inside the research window through December 2 at 07:50 Cambodia time, adding 76 candles since the 00:30 check. All three matched the coverage Indicator's candle fingerprint `1534748196`. The 1.2R run still had one completed position worth +$3.45 net. Both 3.0R runs still had zero completed positions. The saved chart, editor draft and Autosave were restored. [London audit](single-target-paired-2026-11-29/indicator-dec02-0750-london-coverage-native.csv) · [1.2R CRT off](single-target-paired-2026-11-29/strategy-dec02-0750-1_2r-crt-off-native.csv) · [3.0R CRT off](single-target-paired-2026-11-29/strategy-dec02-0750-3r-crt-off-native.csv) · [3.0R CRT on](single-target-paired-2026-11-29/strategy-dec02-0750-3r-crt-on-native.csv)

The `--london-session-audit` option accepts the separate Pine Logs export alongside the paired Strategy captures. The full review still needs all planned sessions and any final positions settled after the December 22 cutoff. For the archived checkpoint, run from the project directory:

```sh
captures=reports/native-v090/single-target-paired-2026-11-29
node scripts/verify-single-target-forward.mjs --checkpoint --threshold-runtime \
  --london-session-audit "$captures/indicator-dec02-0750-london-coverage-native.csv" \
  "$captures/strategy-dec02-0750-1_2r-crt-off-native.csv" \
  "$captures/strategy-dec02-0750-3r-crt-off-native.csv"
```

### December 2 verification updates

The WAIT panel's setup watch now uses the same allowed-direction input as the trade filter. It skips staged sweeps and other developing setups on a disabled side. The previous Pine Editor compilation cited above predates this panel change.

Both frozen forward verifiers now require a completed position's reported exit reason to agree with its Pine lifecycle event. They reject missing, duplicate, or contradictory exits. Both archived December 2 checkpoint comparisons still pass and return `IN_PROGRESS`. The frozen inputs and Strategy sources are unchanged.

To capture the historical CRT research Indicator with recorded chart coverage and the CRT displacement switch, generate the audit source with `python3 scripts/generate_single_target.py --audit-crt-indicator`. Pair it with `pine/experiments/strategy_single_target_crt_displacement.pine` and run `npm run audit:single -- indicator.csv strategy.csv` on exports from identical candles and Inputs. The comparison rejects a mismatched or one-sided CRT switch. The native results are below.

TradingView Basic showed upgrade prompts when starting intraday Replay and enabling Webhook URL in an alert draft. The local relay test delivered distinct entry and stop notifications for the same candle to a simulated Telegram endpoint. The live relay update and TradingView-to-Telegram test remain pending.

### December 2 native compile and paired CRT backtest

TradingView compiled the exact revised panel on standard FOREX.com XAUUSD five-minute candles. Pine Editor copy-back matched all 77,991 UTF-16 code units, fingerprint `4d532cfb` and SHA-256 `a1aa1cff2d978b964bf4cd3438c121aa78ebde631d01147b5694e82e3cc7fa7b`. The panel rendered **WAIT**, **Outside selected session**, and **Pine alerts off**. The live candle was outside the configured London session, so no live entry was observed during this check.

Both historical research builds compiled on December 2. Pine Editor copy-back matched the Indicator fingerprint `53b483e5` and Strategy fingerprint `5a8349ef`. The test copies changed only input defaults for all eight modules, the November 6–27 UTC admission window, CRT displacement on, research logs on, and display options off. Both used 3.0 minimum net R, 0.7 minimum body ATR, Close mode, structural stop, London, and a 15-minute time exit. Both native summaries reported 6,053 five-minute candles through December 2 at 09:05 Cambodia time with identical recorded settings.

The comparison matched **6 of 6 plans**, **6 of 6 fills**, and **12 of 12 lifecycle events**. The Strategy recorded six profitable time exits and **+$41.95 net** after its modeled costs, with zero take-profit fills. These are historical results for that window. The December forward comparison remains open. After the test, the saved layout and original Pine draft were verified on reload, and Autosave was restored. [Indicator CSV](single-target-paired-2026-11-29/indicator-dec02-crt-nov06-27-paired-native.csv) · [Strategy CSV](single-target-paired-2026-11-29/strategy-dec02-crt-nov06-27-paired-native.csv)

### December 2 exit and cancellation comparison

The comparator now checks the logged reason and observation candle for each exit or cancellation tied to an identical plan. The `--require-outcomes` option requires matching plans and fills, matching outcomes, and enough records to account for every accepted plan as closed, cancelled, open, or pending. Missing observations fail the strict check. The Indicator payload has no exit price. [Comparator](../../scripts/compare-single-target.mjs)

| FOREX.com M5 historical run | Original Indicator | Execution review 2 | Execution review 3 |
| --- | ---: | ---: | ---: |
| Close | 37 / 37 | 37 / 37 | 37 / 37 |
| Limit | 48 / 65 | 65 / 66 | 67 / 67 |
| Breakout | 5 / 27 | 29 / 29 | 29 / 29 |

The counts include cancellations alongside closed positions and use only identical plans with an observed outcome. The strict check still fails if a tested pair differs on a plan or fill. The separate execution review 3 passed across all three entry modes on these historical exports. The December 2 CRT Close pair above also passes the strict check. The current alert panel retains its existing execution logic. [Execution review results](#execution-review-retest) · [Indicator CSV](single-target-paired-2026-11-29/indicator-dec02-crt-nov06-27-paired-native.csv)

### December 2 native Limit alert branches

TradingView compiled the single-target alert panel with test input defaults for all eight modules, Limit mode, a November 2–28 UTC admission window, 1.2 minimum net R, and CRT displacement off. The test enabled Pine Logs and disabled outbound alerts. Editor copy-back matched fingerprint `7fc61d26` and SHA-256 `90a7b185a3a77db338d0f177d8a7d9d3819a148055e5acbe6d1006c4c2dcc1f0`. All 67 plans and 92 lifecycle records reproduced the archived Limit Indicator results, apart from the script version on plans.

Pine Logs produced 159 payloads: 67 plan confirmations, 25 estimated fills, 42 cancellations, nine stops, one target, and 15 timed exits. The regression test reconciles each payload to its logged plan and lifecycle, then sends it through the authenticated local relay with a simulated Telegram response. The temporary chart was closed after log export and the original Pine draft and Autosave were verified. Live TradingView and Telegram delivery remain open. [Native alert export](single-target-paired-2026-11-29/indicator-dec02-limit-native-alerts.csv.gz) · [Alert checks](../../tests/single-target-alerts.test.mjs)

### December 2 combined execution and alert panel

The new `0.9.0-forexcom-alerts.2` research Indicator combines the FOREX.com single-target panel with execution review 3. It preserves the panel, setup checks, and optional CRT rule. It estimates market fills at whole ticks, measures holds from the filling candle's opening time, and uses the modeled candle path to decide whether a Limit fill preceded a stop or target. The script version is part of each alert's ID. The previous alert panel and the frozen December Strategy remain available. [Execution panel source](../../pine/experiments/indicator_single_target_forexcom_execution_panel.pine)

TradingView compiled three test copies with research logging enabled and live alerts disabled. All three used 6,065 standard five-minute FOREX.com XAUUSD candles through December 2 at 10:05 Cambodia time. The Limit and Breakout copies used the November 2–28 UTC window, 1.2 minimum net R and CRT displacement off. The Close copy used November 6–27 UTC, 3.0 minimum net R and CRT displacement on.

| Test | Pine Editor fingerprint | Plans | Estimated fills | Cancellations | Stops | Target hits | Time exits | Alert payloads |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Limit | `0cbcaa39` | 67 | 27 | 40 | 8 | 1 | 18 | 161 |
| Breakout | `018e31c7` | 29 | 25 | 4 | 2 | 0 | 23 | 83 |
| Close | `f256c752` | 6 | 6 | 0 | 0 | 0 | 6 | 18 |

Plans matched the archived references after accounting for the version label. Lifecycle records matched exactly. The Limit run reproduced one fill-and-target and two fill-and-stop pairs on the same candle, with distinct event IDs. One expired Limit emitted a cancellation with no reported fill. All 262 payloads passed the local webhook and Telegram formatting checks with a simulated response. The saved M15 line chart and Pine draft were verified after reload and Autosave was restored. The native comparison covers the observed historical plan and lifecycle records. Live delivery and forward performance remain open. [Limit export](single-target-paired-2026-11-29/execution-panel-dec02-limit-native-alerts.csv.gz) · [Breakout export](single-target-paired-2026-11-29/execution-panel-dec02-breakout-native-alerts.csv.gz) · [Close export](single-target-paired-2026-11-29/execution-panel-dec02-close-native-alerts.csv.gz)

### December 2 paired candle fingerprint and trade verification

TradingView compiled both unoptimized audit drafts, then stopped their calculations at the account's Pine runtime limit. The lighter copies reuse the earlier Strategy runtime optimizations and compute a fingerprint of the chart's candle timestamps and OHLC. The lighter Strategy also reached the calculation limit on its first attempt and completed on retry. The native Pine Editor copy-back fingerprints were `aa651465` for the Indicator and `7bb94b51` for the Strategy. Both ran with overlays off, research logs on, A–H enabled, Close entries, London and H1 filters, the CRT displacement check at 0.7 ATR, structural stops, 3.0 minimum modeled net R, and a 15-minute time exit. The Strategy Properties showed $10,000 USD initial capital, 0.01% commission, two slippage ticks, no pyramiding, 1x leverage, default four ticks per bar, bar-close calculation, and one-tick order delay. [TradingView execution limits](https://www.tradingview.com/pine-script-docs/writing/limitations/#script-execution)

Both scripts recorded **6,116** standard five-minute FOREX.com XAUUSD candles through **December 2 at 14:20 Cambodia time**. The fingerprint was `27202653`, with 1,116 warm-up candles and 92 observed completed H1 candles, 4,110 five-minute candles measured by open time inside the November 6–27 UTC window, and 890 after the window. The strict comparison matched **six plans, six fills, and six time exits**, including fill prices, exit reasons, and the candles on which both scripts observed them. The Strategy returned **+$41.95** net in six profitable positions and zero take-profit fills. The Indicator's 18 plan and lifecycle records and the Strategy's 24 records reproduced their respective archived observations after accounting for the script version. The recorded match covers the loaded candles and the specified historical admission window. The original M15 candlestick layout with five studies, Pine draft and Autosave were verified after reload. [Indicator capture](single-target-paired-2026-11-29/indicator-dec02-crt-candle-coverage-native.csv.gz) · [Strategy capture](single-target-paired-2026-11-29/strategy-dec02-crt-candle-coverage-native.csv.gz)

Generate the source bound to each coverage record and run the strict comparison from the project directory:

```sh
captures=reports/native-v090/single-target-paired-2026-11-29
audit_dir=$(mktemp -d)
python3 scripts/generate_single_target.py --audit-execution-panel --parent-only > "$audit_dir/indicator.pine"
python3 scripts/generate_single_target.py --audit-crt-runtime --parent-only > "$audit_dir/strategy.pine"
node scripts/compare-single-target.mjs --require-outcomes \
  --indicator-source "$audit_dir/indicator.pine" --strategy-source "$audit_dir/strategy.pine" \
  "$captures/indicator-dec02-crt-candle-coverage-native.csv.gz" \
  "$captures/strategy-dec02-crt-candle-coverage-native.csv.gz"
```

### December 2 OHLC execution upgrade

The `0.9.0-forexcom-ohlc.1` Indicator adds estimated exit prices, flags cases where candle data leaves the sequence uncertain, and records Module D setup types on the selected plan. It uses TradingView's historical open, high, low and close assumptions when both exit levels occur on one candle. When equally distant wicks allow different outcomes, it records the conservative estimate and the uncertainty. The existing qualification rules and frozen Strategy build remain in place. [Indicator source](../../pine/experiments/indicator_single_target_forexcom_ohlc_review.pine) · [TradingView broker emulator](https://www.tradingview.com/pine-script-docs/concepts/strategies/#broker-emulator)

TradingView compiled the exact default Indicator. Pine Editor copy-back matched fingerprint `945966cb` and SHA-256 `004c8186ba4e39213c7fde4a649f823adce3235c2456eb17b5274515c101917a`. The panel showed **WAIT**, the London session and the price and candle condition to watch. The default enables Module A only. The historical presets enable A–H, require H1 alignment, use London and a structural stop, and use a 15-minute time exit. Live alerts were off in all tests.

| Preset | Admission window, UTC | Min net R / CRT filter | Plans | Estimated fills | Time / SL / TP exits |
| --- | --- | --- | ---: | ---: | ---: |
| Close | Nov 6–27 | 3.0 / 0.7 ATR | 6 | 6 | 6 / 0 / 0 |
| Limit | Nov 2–28 | 1.2 / off | 67 | 27 | 18 / 8 / 1 |
| Breakout | Nov 2–28 | 1.2 / off | 29 | 25 | 23 / 2 / 0 |

The Close test used 6,175 loaded five-minute candles and editor fingerprint `e96477b5`. The unoptimized Limit and Breakout drafts hit the TradingView calculation limit. The lighter presets completed across 6,176 loaded candles with fingerprints `43dae035` and `1aef5cd9`. They skip price analysis outside the date window, skip display work with the panel off, and continue managing open or pending plans after the admission window. In all three runs, each plan and lifecycle event reproduced the earlier records. All six Close exit prices matched the archived Strategy. The Limit log identified one Module D breakout retest and four failed breakouts. The 262 alert messages passed the local relay with a simulated Telegram response. The saved chart, five studies, original Pine draft and Autosave were restored. [Close export](single-target-paired-2026-11-29/ohlc-review-dec02-close-native.csv) · [Limit export](single-target-paired-2026-11-29/ohlc-review-dec02-limit-native.csv) · [Breakout export](single-target-paired-2026-11-29/ohlc-review-dec02-breakout-native.csv)

Generate a historical research draft with the same trading settings, using `Close`, `Limit` or `Breakout`:

```sh
python3 scripts/generate_single_target.py --ohlc-review-preset Limit > /tmp/forexcom-limit-review.pine
```

The target-reach analyzer now reports actual hold duration, the gap to the structural target, and the best modeled net reward during the completed position. For the archived 3.0R FOREX.com sample, zero of eight positions reached the structural target or the nearest price meeting the 3.0R requirement. Its largest estimated favorable net move was **1.55R**. The new `--release-check` option for the December forward verifier requires a final settled capture with an independent London candle audit. Full native Inputs and Properties still accompany the exports. [Target-reach archive](single-target-paired-2026-11-29/strategy-close-forexcom-3r-target-reach-native.csv) · [Analyzer](../../scripts/analyze-single-target-quality.mjs) · [Forward verifier](../../scripts/verify-single-target-forward.mjs)

### December 2 forward checkpoint at 19:50 Cambodia time

The frozen Strategy completed three TradingView runs on the same 6,182 standard FOREX.com XAUUSD M5 candles. The Pine Editor copy-back fingerprint was `3ba43644`. Strategy Properties showed $10,000 USD initial capital, 0.01% commission, two slippage ticks, no pyramiding, 1x leverage, default four ticks per bar, bar-close calculation, and one-tick order delay. The independent London check counted **166 of 166 expected candles** through the cutoff. The three runs and the London audit recorded the same timestamp/OHLC fingerprint `1692832694`.

| Frozen setting | Plans | Pending at cutoff | Closed positions | Wins | Strategy net P&L |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.2R, CRT displacement off | 2 | 1 | 1 | 1 | +$3.45 |
| 3.0R, CRT displacement off | 1 | 1 | 0 | 0 | $0.00 |
| 3.0R, CRT displacement on | 0 | 0 | 0 | 0 | $0.00 |

Both CRT-off runs recorded the same B_CRT buy plan at 19:50. The pending plan has no outcome at this cutoff. The one closed position was the December 1 demand setup and exited on time. Both automated comparisons return `IN_PROGRESS`; the frozen admission window ends December 22 at 07:00 Cambodia time. [1.2R CRT off](single-target-paired-2026-11-29/strategy-dec02-1950-1_2r-crt-off-native.csv) · [3.0R CRT off](single-target-paired-2026-11-29/strategy-dec02-1950-3r-crt-off-native.csv) · [3.0R CRT on](single-target-paired-2026-11-29/strategy-dec02-1950-3r-crt-on-native.csv) · [London audit](single-target-paired-2026-11-29/indicator-dec02-1950-london-coverage-native.csv)

### December 3 forward checkpoint at 20:50 Cambodia time

The three frozen Strategy runs used the same **5,090 standard FOREX.com XAUUSD M5 candles**, including 4,372 chart candles and 364 observed H1 candles before the window. The independent audit counted **286 of 286 expected London candles**, with no off-grid candles. All four exports recorded the same timestamp/OHLC fingerprint `626988135`. The editor copy matched the pinned `3ba43644` Strategy. Strategy Properties showed $10,000 initial capital, 0.01% commission, two slippage ticks, 1x leverage, no pyramiding, default four ticks per bar, bar-close calculation, requested limit prices and one-tick order delay.

| Frozen setting | Completed positions | Wins | Stop / time / TP exits | Net P&L | Max drawdown |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.2R, CRT displacement off | 3 | 2 | 1 / 2 / 0 | −$0.41 | $27.58 |
| 3.0R, CRT displacement off | 1 | 0 | 1 / 0 / 0 | −$19.27 | $19.27 |
| 3.0R, CRT displacement on | 0 | 0 | 0 / 0 / 0 | $0.00 | $0.00 |

The December 2 CRT buy filled at **3,641.12** and stopped at **3,633.82** in both CRT-off runs. The exit at 20:00 Cambodia time cost **$19.27** after commission. The CRT-on run skipped this setup. The later CRT buy admitted at 1.2R had a planned net R of 2.16 and closed on time for **+$15.40**. Another time exit contributed **+$3.45**. Both comparisons return `IN_PROGRESS` with zero open or pending positions at the December 3 cutoff. The 3.0R CRT-on sample has no win rate. The endpoint remains December 22 at 07:00 Cambodia time. [1.2R CRT off](single-target-paired-2026-11-29/strategy-dec03-2050-1_2r-crt-off-native.csv) · [3.0R CRT off](single-target-paired-2026-11-29/strategy-dec03-2050-3r-crt-off-native.csv) · [3.0R CRT on](single-target-paired-2026-11-29/strategy-dec03-2050-3r-crt-on-native.csv) · [London audit](single-target-paired-2026-11-29/indicator-dec03-2050-london-coverage-native.csv)

```sh
captures=reports/native-v090/single-target-paired-2026-11-29
node scripts/verify-single-target-forward.mjs --checkpoint --threshold-runtime \
  --london-session-audit "$captures/indicator-dec03-2050-london-coverage-native.csv" \
  "$captures/strategy-dec03-2050-1_2r-crt-off-native.csv" \
  "$captures/strategy-dec03-2050-3r-crt-off-native.csv"
node scripts/verify-single-target-forward.mjs --checkpoint --crt-runtime \
  --london-session-audit "$captures/indicator-dec03-2050-london-coverage-native.csv" \
  "$captures/strategy-dec03-2050-3r-crt-off-native.csv" \
  "$captures/strategy-dec03-2050-3r-crt-on-native.csv"
```

### December 3 realtime and reload check

TradingView compiled the OHLC Indicator with an observation-only probe. The Pine Editor copy matched fingerprint `984585fa` and SHA-256 `3361ca55d2077b5a7869cab42a6e3780a7beb82b9e9368620480465d95219512`. It used the Indicator defaults, including Module A, 3.0 minimum net R, and alerts off. The 20:45 and 20:50 Cambodia-time closes were confirmed in realtime. The second candle was observed from its opening update. Both were found as historical candles after reloading the page and reapplying the exact source. The first loaded candle and all recorded inputs matched.

The comparator returned `FEED_OR_HISTORY_CHANGED`. Both candles had identical OHLC prices, trend/context and decision state. Volume was zero live and unavailable after reload on both candles. The native live export contained two equivalent confirmed updates per candle, which the comparator retains in the raw evidence and counts once per candle after comparing their data and decision state. Neither candle qualified for a trade, so first appearance and persistence of a qualified live signal remain unverified. The saved 15-minute candlestick chart, five studies, original Pine draft and Autosave were verified after restoration. [Live export](single-target-paired-2026-11-29/ohlc-review-dec03-2050-live-native.csv) · [Reload export](single-target-paired-2026-11-29/ohlc-review-dec03-2050-reload-native.csv) · [TradingView on historical feed revisions](https://www.tradingview.com/pine-script-docs/concepts/repainting/#revision-of-historical-data)

```sh
captures=reports/native-v090/single-target-paired-2026-11-29
node scripts/compare-single-target-live.mjs \
  "$captures/ohlc-review-dec03-2050-live-native.csv" \
  "$captures/ohlc-review-dec03-2050-reload-native.csv"
```

### December 4 forward checkpoint at 13:05 Cambodia time

Three runs of the frozen FOREX.com XAUUSD M5 Strategy and an independent London audit recorded the same **5,273 candles** and timestamp/OHLC fingerprint `938733388`. The history included 4,372 five-minute warm-up candles, 364 observed H1 candles before the window, and 901 five-minute candles inside the admission window. The London audit found all **324 expected candles** through the cutoff. The Strategy editor copy matched `3ba43644` and used the same Properties as the December 3 checkpoint. There were zero new completed positions and zero open positions or pending entries at the cutoff.

| Frozen setting | Completed positions | Wins | Stop / time / TP exits | Net P&L |
| --- | ---: | ---: | ---: | ---: |
| 1.2R, CRT displacement off | 3 | 2 | 1 / 2 / 0 | −$0.41 |
| 3.0R, CRT displacement off | 1 | 0 | 1 / 0 / 0 | −$19.27 |
| 3.0R, CRT displacement on | 0 | 0 | 0 / 0 / 0 | $0.00 |

At 1.2R, the two profitable timed exits contributed $18.86 net and the CRT stop cost $19.27. The three positions earned $4.85 before commission, including the modeled slippage, and paid $5.26 commission. The stopped position was already losing on price movement. An extra modeled $0.20/oz of round-trip spread on the same fills would put the 1.2R run at −$1.85. Both automated forward comparisons report `IN_PROGRESS`. The fixed admission window ends December 22 at 07:00 Cambodia time. [1.2R CRT off](single-target-paired-2026-11-29/strategy-dec04-1305-1_2r-crt-off-native.csv) · [3.0R CRT off](single-target-paired-2026-11-29/strategy-dec04-1305-3r-crt-off-native.csv) · [3.0R CRT on](single-target-paired-2026-11-29/strategy-dec04-1305-3r-crt-on-native.csv) · [London audit](single-target-paired-2026-11-29/indicator-dec04-1305-london-coverage-native.csv)

### December 4 matched closer take-profit test

The research Strategy's optional **Use closer TP at minimum modeled net R** setting selects the first tick that meets the reward-to-risk floor after modeled costs, within the originally qualified structural target. Structural qualification, module selection, planned entries and stops are evaluated by the existing engine. TradingView compiled the exact optimized Strategy, editor fingerprint `b4d3bf92`. All four native runs used **5,275** standard FOREX.com XAUUSD M5 candles through December 4 at 13:15 Cambodia time, timestamp/OHLC fingerprint `1628449081`. The controls enabled A–H, London and H1 alignment with CRT displacement off, a 1.2R floor, a 15-minute time limit, 0.01% commission and two slippage ticks. Both historical windows used zero extra modeled spread.

| Admission window, UTC | Target | Wins / positions | Stop / time / TP exits | Net P&L |
| --- | --- | ---: | ---: | ---: |
| Nov 16–23 | Structural | 2 / 4 | 2 / 2 / 0 | −$11.27 |
| Nov 16–23 | Closer | 2 / 4 | 2 / 2 / 0 | −$11.27 |
| Nov 23–30 | Structural | 6 / 11 | 2 / 9 / 0 | −$28.17 |
| Nov 23–30 | Closer | 6 / 11 | 2 / 8 / 1 | −$18.87 |

All 15 entries and stops matched. The closer target moved the planned TP by $0.25 to $202.95 per ounce. One November 26 Turtle Soup buy moved from a time exit at 3,569.21 (+$5.34) to a target exit at 3,572.93 (+$14.64). Both versions won **8 of 15 positions (53.3%)**. The combined net loss fell from **$39.44 to $30.14**. In the structural runs, four stops cost $74.42 and eleven time exits contributed $34.98. Six of the seven net losing positions were CRT. Every losing position was already losing before commission. The closer target remains off by default and separate from production. The original Pine draft was verified after reload, Autosave was restored, and the temporary test tab was closed. [Research Strategy](../../pine/experiments/strategy_single_target_closer_target.pine) · [Nov 16–23 structural](single-target-closer-target-2026-12-04/nov16-23-off-native.csv) · [Nov 16–23 closer](single-target-closer-target-2026-12-04/nov16-23-on-native.csv) · [Nov 23–30 structural](single-target-closer-target-2026-12-04/nov23-30-off-native.csv) · [Nov 23–30 closer](single-target-closer-target-2026-12-04/nov23-30-on-native.csv)

The paired verifier checks the source hash, settings, candle fingerprint, plan and actual position records. It also recomputes the net reward-to-risk and nearest qualifying target from the calibrated tick size and recorded costs. Run it from the project directory:

```sh
captures=reports/native-v090/single-target-closer-target-2026-12-04
calibration=reports/native-v090/single-target-paired-2026-11-29/strategy-close-forexcom-3r-target-reach-native.csv
audit_dir=$(mktemp -d)
python3 scripts/generate_single_target.py --audit-closer-target-runtime --parent-only > "$audit_dir/strategy.pine"
for window in nov16-23 nov23-30; do
  node scripts/analyze-single-target-quality.mjs --compare-closer-target \
    --source "$audit_dir/strategy.pine" --calibration "$calibration" \
    "$captures/$window-off-native.csv" "$captures/$window-on-native.csv"
done
```

### December 4 CRT module and confirmation test

CRT accounted for six of the seven losses across the two previous 1.2R November controls. It earned $11.79 in the first week and lost $41.18 in the second. This study separately toggled **B: CRT** and the existing **CRT: require a displaced confirmation close** input with its 0.7 ATR body requirement. Each run used the original structural TP, a 1.2R modeled floor, London trading, H1 alignment, a 15-minute time limit, 0.01% commission and two slippage ticks. All other setup modules stayed enabled. All nine captures used the same 5,382 standard FOREX.com XAUUSD M5 candles through **December 4 at 22:10 Cambodia time**, with digest `1134343111` and exact Pine Editor fingerprint `b4d3bf92`. All accepted entries had settled by the cutoff and no fills violated the recorded risk checks.

| Admission window | CRT on | CRT disabled | CRT with stronger confirmation |
| --- | ---: | ---: | ---: |
| Nov 16–23 UTC | 2 / 4, −$11.27 | 0 / 1, −$23.06 | 0 / 2, −$29.22 |
| Nov 23–30 UTC | 6 / 11, −$28.17 | 2 / 4, −$12.43 | 4 / 5, +$5.28 |
| Dec 1–22 UTC, elapsed checkpoint | 2 / 3, −$0.41 | 1 / 1, +$3.45 | 2 / 2, +$20.10 |

Values show wins / closed positions and emulator net P&L after costs. In the early week, stronger confirmation removed two profitable CRT trades and admitted a different CRT short that lost $6.15 on a timed exit. In the later week, four time exits earned $29.24 after commission and one Turtle Soup stop cost $23.97. Disabling CRT admitted a demand trade in that week that was absent from the control. These are whole-strategy comparisons because CRT changes which setups arrive while the trade slot is free.

In the December checkpoint, stronger confirmation avoided the December 2 CRT stop (−$19.27) and moved the December 3 CRT buy from 16:15 to 16:25 Cambodia time. The later entry closed on time for $16.65, contributing to two winning timed exits. The stronger confirmation won **6 of 9** positions across all three samples and lost **$3.84** combined. Applying an extra $0.20/oz of round-trip spread to the same fills gives **−$8.20**. Results from the two historical weeks and the elapsed December checkpoint remain separate periods. The filter stays available for research. The pinned December protocol still ends December 22 at 07:00 Cambodia time.

Native exports for [Nov 16–23](single-target-crt-module-2026-12-04/nov16-23-on-native.csv), [Nov 23–30](single-target-crt-module-2026-12-04/nov23-30-on-native.csv) and the [December filtered run](single-target-crt-module-2026-12-04/dec01-22-checkpoint-filtered-native.csv) are archived with all three settings. The verifier checks the exact source, matched candle coverage, controlled settings, and entry and exit reconciliation. Run it from the project directory:

```sh
captures=reports/native-v090/single-target-crt-module-2026-12-04
audit_dir=$(mktemp -d)
python3 scripts/generate_single_target.py --audit-closer-target-runtime --parent-only > "$audit_dir/strategy.pine"
for window in nov16-23 nov23-30; do
  node scripts/analyze-single-target-quality.mjs --compare-crt-module --source "$audit_dir/strategy.pine" \
    "$captures/$window-on-native.csv" "$captures/$window-off-native.csv" "$captures/$window-filtered-native.csv"
done
window=dec01-22-checkpoint
node scripts/analyze-single-target-quality.mjs --compare-crt-module --checkpoint --source "$audit_dir/strategy.pine" \
  "$captures/$window-on-native.csv" "$captures/$window-off-native.csv" "$captures/$window-filtered-native.csv"
```

### December 6 first-week forward verification

The weekend capture included every **432 expected London five-minute candle** for December 1–4. The three frozen Strategy runs and independent London Indicator used the same 5,464 standard FOREX.com XAUUSD M5 candles, from a warm-up of 4,372 M5 and 364 H1 candles through the last observed close at **December 5, 05:00 Cambodia time**. The independent audit reported 108 candles each day, zero off-grid candles, and the same timestamp/OHLC fingerprint `1676296023`. Both frozen protocol checks returned `IN_PROGRESS`.

| Frozen setting | Wins / completed positions | Take-profit exits | Net P&L |
| --- | ---: | ---: | ---: |
| 1.2R, CRT confirmation filter off | 2 / 3 | 0 | −$0.41 |
| 3.0R, CRT confirmation filter off | 0 / 1 | 0 | −$19.27 |
| 3.0R, CRT confirmation filter on | 0 / 0 | 0 | $0.00 |

The entire Friday London session produced zero new accepted entries in these runs. All three strategies were flat with no pending entries. The frozen admission window ends December 22 at 07:00 Cambodia time. [1.2R control](single-target-week-one-2026-12-06/frozen-1_2r-crt-off-native.csv) · [3.0R control](single-target-week-one-2026-12-06/frozen-3r-crt-off-native.csv) · [3.0R filtered](single-target-week-one-2026-12-06/frozen-3r-crt-on-native.csv) · [Independent London audit](single-target-week-one-2026-12-06/london-coverage-native.csv)

### December 6 stronger CRT spread check

On the same loaded candles, the exact `b4d3bf92` research Strategy repeated the stronger CRT confirmation test with the structural TP and a 1.2R floor. A–H, London and H1 were enabled. The test changed the round-trip spread allowance from 0 to 20 ticks ($0.20/oz). This allowance affects plan qualification and sizing. The emulator applies the configured commission and slippage, so the comparison subtracts the separate spread charge once from the realized fills. Each pair matched in source, market data, date window and all other checked settings. All eight retained positions had matching entries and terminal events, with no risk exceptions.

| Admission window | No extra spread | $0.20/oz modeled spread |
| --- | ---: | ---: |
| Nov 16–23 | 0 / 2, −$29.22 | 0 / 2, −$30.18 |
| Nov 23–30 | 4 / 5, +$5.28 | 4 / 5, +$2.84 |
| Dec 1–4 checkpoint | 2 / 2, +$20.10 | 1 / 1, +$16.17 |

The allowance rejected the profitable December 1 demand buy because its modeled net R dropped from 1.247R to 1.192R. The December 3 CRT buy remained eligible and closed on time. The spread-adjusted runs won **5 of 8** and lost **$11.17** combined, with zero take-profit exits. The $0.20/oz is a modeled scenario. These figures leave the stronger confirmation option in research. [Early November $0.20 run](single-target-week-one-2026-12-06/nov16-23-spread-20-native.csv) · [Later November $0.20 run](single-target-week-one-2026-12-06/nov23-30-spread-20-native.csv) · [December $0.20 run](single-target-week-one-2026-12-06/dec01-22-checkpoint-spread-20-native.csv)

```sh
captures=reports/native-v090/single-target-week-one-2026-12-06
for window in nov16-23 nov23-30 dec01-22-checkpoint; do
  node scripts/analyze-single-target-quality.mjs --native-spread "$captures/$window-spread-20-native.csv"
  node scripts/analyze-single-target-quality.mjs --spread-stress "$captures/$window-spread-0-native.csv"
done
```

### December 6 setup watch repair

The new Setup Watch Review Indicator gives priority to setups that can still confirm on the next candle. An expired setup or a demand/supply zone with no retests left will show its blocker when no eligible setup is available. The tests cover an expiring A setup masking a valid CRT setup, an exhausted zone masking a trend pullback, the exact expiry boundary, direction restrictions and the blocked fallback. The trading engine matches the previous OHLC review source.

The exact Indicator compiled and rendered on a native FOREX.com XAUUSD five-minute chart. Pine Editor readback matched `b4053574` and source SHA-256 `ca76d8a76fd44a441b7614715b45fc4fb86e9e74ea94687dc592fa527cc04dbd`. At the weekend cutoff the chart showed **WAIT**, the London session closed and Pine alerts off. The ranking cases were exercised in the local tests. TradingView confirmed compilation and rendering. The saved chart, editor draft and Autosave were restored. [Setup Watch Review source](../../pine/experiments/indicator_single_target_forexcom_watch_review.pine) · [Setup watch tests](../../tests/single-target-watch-review.test.mjs)
