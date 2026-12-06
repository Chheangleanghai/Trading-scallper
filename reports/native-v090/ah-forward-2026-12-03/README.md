# FOREX.com A–H forward checkpoint

TradingView ran all six frozen variants on standard FOREX.com XAUUSD five-minute candles. The checkpoint is December 3, 2026 at 21:00 Cambodia time. Signals enter the study from November 23 at 07:00 through December 7 at 07:00, exclusive. The split is November 30 at 07:00 and uses the plan confirmation timestamp. These are Strategy Tester results with 1R/2R/3R partial exits. [Frozen runbook](../m15-validation-2026-11-22/forward-runbook.md)

## Holding time and support/resistance

| Variant | Wins / positions | Win rate | Net P&L | Commission included | Max drawdown | Final stops / time exits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| K-SNR 15 min | 11 / 35 | 31.4% | −$138.98 | $61.25 | $169.47 | 4 / 31 |
| K-SNR 30 min | 13 / 34 | 38.2% | −$202.05 | $59.04 | $222.44 | 14 / 20 |
| K-SNR 45 min | 12 / 33 | 36.4% | −$263.70 | $57.17 | $298.28 | 16 / 17 |
| MSNR 15 min | 15 / 40 | 37.5% | −$87.09 | $70.12 | $149.10 | 3 / 37 |

MSNR improved net P&L by $51.89 over the matching 15-minute K-SNR run. The 33 exact shared plans returned −$114.02 in each run. Module D with MSNR returned +$38.30 across four positions and three wins. The MSNR portfolio lost $30.22 in week one and $56.87 in the elapsed part of week two. The two longer K-SNR holds increased final stops and drawdown. [Holding comparison](holding-checkpoint.json) · [K-SNR 15 log](ksnr-15-native.csv) · [K-SNR 30 log](ksnr-30-native.csv) · [K-SNR 45 log](ksnr-45-native.csv) · [MSNR 15 log](msnr-15-native.csv)

## M15 alignment with MSNR and a 15-minute hold

| Alignment filter | Wins / positions | Win rate | Net P&L | Commission included | Max drawdown | Final stops / time exits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Off | 15 / 40 | 37.5% | −$87.09 | $70.12 | $149.10 | 3 / 37 |
| On | 11 / 28 | 39.3% | +$21.30 | $49.11 | $41.37 | 1 / 27 |

The filtered run improved net P&L by $108.39. The 24 exact shared plans returned +$31.34 in each run. The other plans returned −$118.44 with the filter off and −$10.05 with it on. The filtered run made $21.35 in week one and lost $0.05 in the elapsed part of week two. Its average return was $0.76 per completed position after commission. The study continues through December 7 with the original settings. [M15 comparison](m15-checkpoint.json) · [Filter off log](m15-off-native.csv) · [Filter on log](m15-on-native.csv)

## Chart and accounting checks

Pine Editor copy-back matched the frozen holding/concept Strategy fingerprint `3cfca93d` and the frozen M15 Strategy fingerprint `69dd9ac4`. TradingView Properties showed $10,000 USD initial capital, 0.01% commission per side, two slippage ticks, 1x leverage, no pyramiding, the default four ticks per bar, bar-close calculation, requested limit prices, and one-tick order delay. The test applies no additional broker spread allowance. All runs used London, H1 alignment, A–H enabled, quality 75, Close entry, and structural stops. Optional EMA and market-structure drawings were disabled for both comparisons. The saved M15 candlestick layout, five original studies, Pine draft, Replay off, and Autosave on were verified after testing.

An independent chart study counted **5,092 M5 candles**, including **2,772 warm-up candles** and **936 of 936 expected London candles** through the common cutoff, with zero off-grid bars. The chart fingerprint was `1251836635`. All Strategy reports displayed the same loaded date range. Within the holding set, all 36 common entry or exit candle timestamps had the same observed bar indices. Both M15 exports matched on all 52 shared entry or exit candle indices. The Strategy exports contain trade rows and do not fingerprint every underlying candle. [Coverage export](london-coverage-native.csv) · [Coverage source](london-coverage-editor-copy.pine)

The analyzer combines partial exits using the originating plan and entry. All accepted plans reconciled to completed positions at the common cutoff. No later audit rows were discarded. Two, nine, ten, and four positions hit a partial target in the four holding/concept runs in table order. In the M15 comparison, four positions hit a partial target with the filter off and three with it on. Every position finished with a stop or time exit. The native max drawdown figures were recorded in Strategy Tester after each run. The comparison JSON reports commission once and leaves unfinished plans outside completed-trade win rate and net P&L.

```sh
trial=reports/native-v090/ah-forward-2026-12-03
node scripts/compare-ah-forward.mjs --holding \
  "$trial/ksnr-15-native.csv" "$trial/ksnr-30-native.csv" \
  "$trial/ksnr-45-native.csv" "$trial/msnr-15-native.csv" \
  --through 2026-12-03T21:00:00+07:00
node scripts/compare-ah-forward.mjs --m15 \
  "$trial/m15-off-native.csv" "$trial/m15-on-native.csv" \
  --through 2026-12-03T21:00:00+07:00
```
