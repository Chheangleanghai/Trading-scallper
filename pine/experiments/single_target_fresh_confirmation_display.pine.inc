// Current-plan drawings and a compact readout of the last confirmed decision.
color singleEntryColor = color.rgb(82, 137, 236)
color singleStopColor = color.rgb(225, 84, 98)
color singleTargetColor = color.rgb(36, 170, 134)
int singleObservedBar = barstate.isconfirmed ? bar_index : bar_index - 1
int singleObservedClose = barstate.isconfirmed ? time_close : time_close[1]
bool singlePlanActive = active or brokerBusy
bool singleConditionalPending = pending and entryMode != 'Close'
int singleEntryBarsLeft = singleConditionalPending ? math.max(0, pendingBars - (singleObservedBar - signalBar)) : 0
// The broker cancels a resting order at the close of its final eligible candle.
bool singleEntryWindowEnded = singleConditionalPending and singleEntryBarsLeft == 0
bool singlePlanOpen = singlePlanActive or (pending and not singleEntryWindowEnded)
float singleDisplayEntry = singlePlanActive ? nz(filledEntry, entry) : entry
float singleDisplayStop = singlePlanActive ? nz(managedStop, stop) : stop
bool singleTimeExitDue = singlePlanActive and (timeExitQueued or (useBroker and timeExit > 0 and not na(fillTime) and singleObservedClose - fillTime >= timeExit * 60000))

singlePlanLine(line previous, int start, float value, color hue, bool awaitingFill) =>
    line current = previous
    int right = bar_index + 7
    if na(value)
        if not na(current)
            line.delete(current)
        current := na
    else if na(current)
        current := line.new(start, value, right, value, color=hue, style=awaitingFill ? line.style_dashed : line.style_solid, width=2)
    else
        line.set_xy1(current, start, value)
        line.set_xy2(current, right, value)
        line.set_style(current, awaitingFill ? line.style_dashed : line.style_solid)
    current

var line singleEntryLine = na
var line singleStopLine = na
var line singleTargetLine = na
if barstate.islast or barstate.islastconfirmedhistory
    bool drawPlan = showTrade and singlePlanOpen and not na(signalBar)
    bool drawEntry = drawPlan and (singlePlanActive or entryMode != 'Close')
    int planStart = drawPlan ? math.max(signalBar, bar_index - 9999) : bar_index
    int entryStart = singlePlanActive and not na(fillBar) ? math.max(planStart, fillBar) : planStart
    // Guide a changed stop from the current candle forward, without painting it over earlier bars.
    int stopStart = singlePlanActive and singleDisplayStop != stop ? bar_index : planStart
    singleEntryLine := singlePlanLine(singleEntryLine, entryStart, drawEntry ? singleDisplayEntry : na, singleEntryColor, pending)
    singleStopLine := singlePlanLine(singleStopLine, stopStart, drawPlan ? singleDisplayStop : na, singleStopColor, pending)
    singleTargetLine := singlePlanLine(singleTargetLine, planStart, drawPlan ? target : na, singleTargetColor, pending)

float singleEMA55 = ta.ema(close, 55)
plot(showEMA ? ema21 : na, 'EMA 21', color=color.rgb(219, 161, 58))
plot(showEMA and showEMA55 ? singleEMA55 : na, 'EMA 55', color=color.rgb(83, 111, 219), linewidth=2)
plotshape(showTrade and showEntryMarkers and entryTriggered and dir == 1, 'Modeled BUY fill', shape.triangleup, location.belowbar, singleTargetColor, size=size.tiny)
plotshape(showTrade and showEntryMarkers and entryTriggered and dir == -1, 'Modeled SELL fill', shape.triangledown, location.abovebar, singleStopColor, size=size.tiny)

color singlePanelBackground = color.rgb(27, 34, 46)
color singlePanelHeader = color.rgb(41, 51, 68)
color singlePanelLabel = color.rgb(173, 188, 208)
color singlePanelText = color.rgb(239, 245, 252)
color singlePanelWarning = color.rgb(247, 203, 112)
var table singlePlanPanel = table.new(position.top_right, 2, 8, frame_color=color.rgb(70, 85, 108), frame_width=1)

singlePlanRow(int row, string key, string value, color hue, color fill) =>
    table.cell(singlePlanPanel, 0, row, key, text_color=singlePanelLabel, text_halign=text.align_left, text_size=size.small, bgcolor=fill)
    table.cell(singlePlanPanel, 1, row, value, text_color=hue, text_halign=text.align_right, text_size=size.small, bgcolor=fill)

if barstate.islast or barstate.islastconfirmedhistory
    table.clear(singlePlanPanel, 0, 0, 1, 7)
    if showPlanPanel
        string side = dir == 1 ? 'BUY' : 'SELL'
        string fillWarning = singlePlanActive and not na(filledEntry) ? singleTargetFillBlock(dir, filledEntry, stop, target, signalStopCap, minRR, syminfo.mintick, MODEL_SLIPPAGE, MODEL_COMMISSION, spreadTicks) : ''
        string statusText = decisionState
        color statusColor = singlePanelText
        if singleEntryWindowEnded
            statusText := 'ENTRY WINDOW ENDED'
            statusColor := singlePanelWarning
        else if singlePlanOpen
            statusText := side + (pending ? ' PLAN · AWAITING FILL' : singleTimeExitDue ? ' · TIME EXIT QUEUED' : useBroker ? ' · EMULATOR POSITION' : ' · ESTIMATED POSITION')
            statusColor := fillWarning != '' or singleTimeExitDue ? singlePanelWarning : dir == 1 ? color.rgb(100, 224, 183) : color.rgb(255, 149, 158)
        singlePlanRow(0, syminfo.ticker + ' · ' + timeframe.period + 'm', statusText, statusColor, singlePanelHeader)
        if singleEntryWindowEnded
            singlePlanRow(1, 'Strategy', strategyName(selectedStrategy), singlePanelText, singlePanelBackground)
            singlePlanRow(2, 'Order status', 'Final eligible candle closed', singlePanelText, singlePanelBackground)
        else if singlePlanOpen
            string entryLabel = pending ? (entryMode == 'Close' ? 'Signal close' : entryMode == 'Limit' ? 'Limit entry' : 'Breakout trigger') : useBroker ? 'Emulator fill' : 'Estimated fill'
            singlePlanRow(1, 'Strategy', strategyName(selectedStrategy), singlePanelText, singlePanelBackground)
            singlePlanRow(2, entryLabel, priceText(singleDisplayEntry), color.rgb(151, 188, 255), singlePanelBackground)
            singlePlanRow(3, singlePlanActive and singleDisplayStop != stop ? 'Managed SL' : 'SL', priceText(singleDisplayStop), color.rgb(255, 149, 158), singlePanelBackground)
            singlePlanRow(4, 'TP', priceText(target), color.rgb(100, 224, 183), singlePanelBackground)
            singlePlanRow(5, 'Target level', targetSource, singlePanelText, singlePanelBackground)
            singlePlanRow(6, 'Initial modeled net R', na(signalRewardRisk) ? '—' : str.tostring(signalRewardRisk, '#.##') + 'R', singlePanelText, singlePanelBackground)
            if pending
                string awaiting = entryMode == 'Close' ? 'Market fill at next open' : str.tostring(singleEntryBarsLeft) + (singleEntryBarsLeft == 1 ? ' eligible bar left' : ' eligible bars left')
                singlePlanRow(7, 'Order status', awaiting, singlePanelText, singlePanelBackground)
            else if fillWarning != ''
                singlePlanRow(7, 'Fill outside plan limits', fillWarning, singlePanelWarning, singlePanelBackground)
            else
                singlePlanRow(7, 'Confirmation', setupExplanation(selectedStrategy), singlePanelText, singlePanelBackground)
        else
            singlePlanRow(1, 'Why wait', decisionReason, singlePanelText, singlePanelBackground)
            singlePlanRow(2, 'Setup progress', decisionProgress, singlePanelText, singlePanelBackground)
            if lastPlanOutcome != ''
                singlePlanRow(3, 'Previous plan', lastPlanOutcome, singlePanelText, singlePanelBackground)
