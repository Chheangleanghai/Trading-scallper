# Single-target M15 alignment study

On December 4, 2026, TradingView compiled the new single-target M15 research Strategy and OHLC Indicator on standard FOREX.com XAUUSD five-minute candles. The optional filter uses the previous completed 15-minute bar's confirmed structure. It requires the setup and M15 structure to point in the same direction. The Pine Editor copies matched fingerprints `9751dea3` for the Strategy and `250d48b4` for the Indicator. The chart panel rendered its WAIT decision, next setup condition, previous outcome and disabled Pine alerts. [Strategy source](../../../pine/experiments/strategy_single_target_m15_alignment.pine) · [Indicator source](../../../pine/experiments/indicator_single_target_forexcom_ohlc_m15_alignment.pine) · [TradingView's confirmed higher-timeframe method](https://www.tradingview.com/pine-script-docs/faq/other-data-and-timeframes/#higher-timeframes)

## Strategy Tester results

The two fixed windows use UTC dates with inclusive start and exclusive end. Both comparisons enable A–H and use the existing single-target support/resistance concept, London, H1 alignment, Close entries, structural stops, 1.2 minimum modeled net reward/risk, a 15-minute hold, and CRT displacement off. The only changed rule within each pair is M15 alignment. TradingView's Strategy Properties showed $10,000 USD, 0.01% commission per side, two slippage ticks, one-tick order delay, no pyramiding, 1x leverage, default four ticks per bar, bar-close calculation, and requested limit prices. No additional spread was modeled. The December forward trials use their own fixed inputs.

| Window, UTC | M15 filter | Wins / positions | Net P&L | Fees included | Stops / time exits |
| --- | --- | ---: | ---: | ---: | ---: |
| Nov 16–23 | Off | 2 / 4 | −$11.27 | $7.10 | 2 / 2 |
| Nov 16–23 | On | 1 / 3 | −$21.56 | $5.36 | 2 / 1 |
| Nov 23–30 | Off | 6 / 11 | −$28.17 | $19.28 | 2 / 9 |
| Nov 23–30 | On | 4 / 7 | −$3.02 | $12.24 | 0 / 7 |

In the first window, the filter removed one $10.29 winning time exit. In the second, it removed four positions worth a combined −$25.14, including both stop-outs. All ten retained positions had the same prices and net P&L as their unfiltered counterparts. The two windows together produced 5 wins from 10 filtered positions and a total loss of $24.59. With the filter off, 8 of 15 positions won and the total loss was $39.44. All positions settled, and zero reached the single take-profit limit. The filter remains optional in the research builds. [November 16–23 comparison](nov16-23-m15-comparison.json) · [November 23–30 comparison](nov23-30-m15-comparison.json)

## Indicator and Strategy agreement

All four Strategy runs loaded **5,266 candles** through December 4 at 12:30 Cambodia time. Their timestamp/OHLC fingerprints matched at `241086253`. The first pair had 1,392 warm-up M5 candles and 115 observed H1 candles. The second pair had 2,772 warm-up M5 candles and 230 observed H1 candles. All four Indicator exports matched the Strategy chart bounds and recorded settings. The Indicator exports record their chart bounds and counts, and the Strategy exports carry the source-bound OHLC fingerprint.

The four Indicator/Strategy comparisons matched **25 plans, 25 fill prices and observation candles, and 25 exit causes and observation candles**. Each Indicator exit price estimate in `SINGLE_TARGET_EXECUTION` also matched the corresponding Strategy position exit price. These comparisons concern the selected historical Close-entry runs. The original Pine draft, saved 15-minute candlestick layout, five studies, and Autosave were verified after the temporary runs. [First off parity](nov16-23-off-parity.json) · [First on parity](nov16-23-on-parity.json) · [Second off parity](nov23-30-off-parity.json) · [Second on parity](nov23-30-on-parity.json)

```sh
trial=reports/native-v090/single-target-m15-2026-12-04
parent=$(mktemp)
python3 scripts/generate_single_target.py --audit-m15-runtime --parent-only > "$parent"
for window in nov16-23 nov23-30
do
  node scripts/analyze-single-target-quality.mjs --compare-m15 --source "$parent" \
    "$trial/$window-off-native.csv" "$trial/$window-on-native.csv"
done
rm "$parent"
for run in nov16-23-off nov16-23-on nov23-30-off nov23-30-on
do
  node scripts/compare-single-target.mjs --require-outcomes \
    "$trial/$run-indicator-native.csv" "$trial/$run-native.csv"
done
```
