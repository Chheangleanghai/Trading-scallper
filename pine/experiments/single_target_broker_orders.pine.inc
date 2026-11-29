// Size at the planned risk price. The emulator can still fill at a different price.
if newSignal and strategy.position_size == 0
    float expectedStopFill = stop - dir * MODEL_SLIPPAGE * syminfo.mintick
    float estimatedStopCosts = (math.abs(signalRiskEntry) + math.abs(expectedStopFill)) * MODEL_COMMISSION / 100 + spreadTicks * syminfo.mintick
    float accountRisk = strategy.convert_to_account((dir * (signalRiskEntry - expectedStopFill) + estimatedStopCosts) * syminfo.pointvalue)
    float unitNotional = strategy.convert_to_account(math.max(entry, signalRiskEntry) * syminfo.pointvalue)
    float riskQty = accountRisk > 0 ? strategy.equity * riskPct / 100 / accountRisk : na
    float exposureQty = unitNotional > 0 ? strategy.equity * maxExposurePct / 100 / unitNotional : na
    float rawQty = math.min(riskQty, exposureQty)
    float qty = syminfo.mincontract > 0 ? math.floor(rawQty / syminfo.mincontract) * syminfo.mincontract : na
    if not na(qty) and qty > 0
        initialQty := qty
        strategy.entry(selectedStrategy, dir == 1 ? strategy.long : strategy.short, qty=qty, limit=entryMode == 'Limit' ? entry : na, stop=entryMode == 'Breakout' ? entry : na)
    else
        pending := false
        active := false
        status := 'REJECTED: INVALID UNIT SIZE'
        lastPlanOutcome := 'Entry rejected · trade size below minimum or unavailable'
        rejectedSizes += 1

if (newSignal and pending) or strategy.position_size != 0
    strategy.exit('FULL_EXIT', selectedStrategy, stop=managedStop, limit=target, qty=initialQty, comment_profit='TARGET_HIT', comment_loss='STOP_LOSS_HIT')

// A conditional entry may fill through the final eligible candle, but must expire before the next one.
bool pendingWindowEnds = pending and entryMode != 'Close' and bar_index - signalBar == pendingBars
if cancelOrder or pendingWindowEnds
    strategy.cancel(selectedStrategy)
    strategy.cancel('FULL_EXIT')

if strategy.position_size != 0 and timeExit > 0 and time_close - strategy.opentrades.entry_time(0) >= timeExit * 60000
    strategy.close(selectedStrategy, comment='TIME_EXIT', immediately=false)
