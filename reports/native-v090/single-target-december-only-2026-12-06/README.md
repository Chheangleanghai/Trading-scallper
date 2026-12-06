# December-only XAUUSD single-target scorecard

The four TradingView runs scored plans admitted in December on standard **FOREX.com XAUUSD five-minute candles**. The admission window is December 1, 00:00 UTC through December 22, 00:00 UTC, exclusive. The last available candle closed **December 5 at 05:00 Cambodia time**. Each run used the same 5,464 candles and fingerprint `1676296023`, with all 432 expected London candles observed in the independent audit. [London coverage](../single-target-week-one-2026-12-06/london-coverage-native.csv)

## Results through the first December week

| Maximum hold | Single take-profit | Wins / positions | Observed exit | Net after modeled spread |
| --- | --- | ---: | --- | ---: |
| 15 min | Structural at 3,679.91 | 1 / 1 | Time at 3,669.09 | +$16.17 |
| 15 min | Nearest qualifying target at 3,677.46 | 1 / 1 | Time at 3,669.09 | +$16.17 |
| 30 min | Structural at 3,679.91 | 1 / 1 | TP at 3,679.91 | +$42.13 |
| 45 min | Structural at 3,679.91 | 1 / 1 | TP at 3,679.91 | +$42.13 |

Every row is the same December 3 CRT buy. It filled at **3,661.42** at **16:25** Cambodia time with a **3,649.79** stop and quantity **2.4**. Both 15-minute configurations closed at **16:40**. The structural target filled at **16:45** in both longer-hold runs. The longer holding limit improved simulated net P&L by **$25.97 on this position** and did not change the win count. All runs ended flat, with no pending orders or recorded risk exceptions. [15-minute structural](hold-15-structural-native.csv) · [15-minute closer target](hold-15-closer-native.csv) · [30-minute structural](hold-30-structural-native.csv) · [45-minute structural](hold-45-structural-native.csv)

The research build is `0.9.0-closer-target.1`, exact editor fingerprint `b4d3bf92` and source SHA-256 `b29c200f5b4ce3df76f313d25fb558bf53b3e679265a7296eeb239ce9a820ddf`. Common inputs were A–H enabled, Close entry, structural stop, London session, H1 alignment, stronger CRT confirmation at 0.7 ATR, and at least 1.2 modeled net R. The emulator used 0.01% commission per side, two ticks of slippage, $10,000 initial capital, 1x leverage, no pyramiding, and a one-tick order delay. The spread setting checked a 20-tick ($0.20/oz) allowance during qualification. The scorecard deducted $0.48 from the realized position to include that allowance once. [Research Strategy](../../pine/experiments/strategy_single_target_closer_target.pine)

These are Strategy Tester results with an independent London candle-coverage audit. This folder does not contain a matching Indicator plan/fill/outcome capture, so these results do not establish Indicator-to-Strategy trade parity.

## Fixed December continuation

Use the 15-minute structural-target control and the 30-minute structural-target candidate on the same Strategy source, dates, settings and candle series above. Count new accepted plans dated December 7 through December 22, 00:00 UTC, exclusive, and follow each filled position to closure. Keep the December 3 observation out of this follow-up count. The 30-minute cap was selected for the follow-up because the 45-minute cap produced the identical exit on the observed position. A run with zero completed positions has no win rate.

This comparison evaluates simulated December positions. TradingView compiled the exact test source and the original chart, Pine draft and Autosave were restored. The 30-minute setting remains a research candidate.

At the December 6 checkpoint, the fixed continuation window has not started: it begins December 7 at 00:00 UTC (07:00 Cambodia time). No new continuation bars or positions are eligible yet, so this checkpoint has no additional win-rate result. The only admitted December observation above is one position replayed under four settings; it is not four independent wins.

## Reproduce the scorecard

```sh
captures=reports/native-v090/single-target-december-only-2026-12-06
audit_dir=$(mktemp -d)
python3 scripts/generate_single_target.py --audit-closer-target-runtime --parent-only > "$audit_dir/strategy.pine"
for result in "$captures"/*-native.csv; do
  node scripts/analyze-single-target-quality.mjs --december-scorecard --source "$audit_dir/strategy.pine" "$result"
done
```
