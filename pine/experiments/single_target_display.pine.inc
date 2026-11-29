// Current-plan drawings and a compact readout of the last confirmed decision.
color singleEntryColor = color.rgb(82, 137, 236)
color singleStopColor = color.rgb(225, 84, 98)
color singleTargetColor = color.rgb(36, 170, 134)
bool singlePlanActive = active or brokerBusy
bool singlePlanOpen = pending or singlePlanActive
float singleDisplayEntry = singlePlanActive ? nz(filledEntry, entry) : entry
float singleDisplayStop = singlePlanActive ? nz(managedStop, stop) : stop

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
    int planStart = drawPlan ? math.max(signalBar, bar_index - 9999) : bar_index
    int entryStart = singlePlanActive and not na(fillBar) ? math.max(planStart, fillBar) : planStart
    // Guide a changed stop from the current candle forward, without painting it over earlier bars.
    int stopStart = singlePlanActive and singleDisplayStop != stop ? bar_index : planStart
    singleEntryLine := singlePlanLine(singleEntryLine, entryStart, drawPlan ? singleDisplayEntry : na, singleEntryColor, pending)
    singleStopLine := singlePlanLine(singleStopLine, stopStart, drawPlan ? singleDisplayStop : na, singleStopColor, pending)
    singleTargetLine := singlePlanLine(singleTargetLine, planStart, drawPlan ? target : na, singleTargetColor, pending)

float singleEMA55 = ta.ema(close, 55)
plot(showEMA ? ema21 : na, 'EMA 21', color=color.rgb(219, 161, 58))
plot(showEMA and showEMA55 ? singleEMA55 : na, 'EMA 55', color=color.rgb(83, 111, 219), linewidth=2)
plotshape(showTrade and showEntryMarkers and entryTriggered and dir == 1, 'BUY entry', shape.triangleup, location.belowbar, singleTargetColor, size=size.tiny)
plotshape(showTrade and showEntryMarkers and entryTriggered and dir == -1, 'SELL entry', shape.triangledown, location.abovebar, singleStopColor, size=size.tiny)

color singlePanelBackground = color.rgb(27, 34, 46)
color singlePanelHeader = color.rgb(41, 51, 68)
color singlePanelLabel = color.rgb(173, 188, 208)
color singlePanelText = color.rgb(239, 245, 252)
var table singlePlanPanel = table.new(position.top_right, 2, 8, frame_color=color.rgb(70, 85, 108), frame_width=1)

singlePlanRow(int row, string key, string value, color hue, color fill) =>
    table.cell(singlePlanPanel, 0, row, key, text_color=singlePanelLabel, text_halign=text.align_left, text_size=size.small, bgcolor=fill)
    table.cell(singlePlanPanel, 1, row, value, text_color=hue, text_halign=text.align_right, text_size=size.small, bgcolor=fill)

if barstate.islast or barstate.islastconfirmedhistory
    table.clear(singlePlanPanel, 0, 0, 1, 7)
    if showPlanPanel
        string side = dir == 1 ? 'BUY' : 'SELL'
        string statusText = singlePlanOpen ? side + (pending ? ' · PENDING' : useBroker ? ' · SIMULATED' : ' · ESTIMATED') : decisionState
        color statusColor = singlePlanOpen ? (dir == 1 ? color.rgb(100, 224, 183) : color.rgb(255, 149, 158)) : singlePanelText
        singlePlanRow(0, syminfo.ticker + ' · ' + timeframe.period + 'm', statusText, statusColor, singlePanelHeader)
        if singlePlanOpen
            singlePlanRow(1, 'Strategy', strategyName(selectedStrategy), singlePanelText, singlePanelBackground)
            singlePlanRow(2, 'Entry' + (pending ? ' planned' : useBroker ? ' fill' : ' estimate'), priceText(singleDisplayEntry), color.rgb(151, 188, 255), singlePanelBackground)
            singlePlanRow(3, singlePlanActive and singleDisplayStop != stop ? 'Managed SL' : 'SL', priceText(singleDisplayStop), color.rgb(255, 149, 158), singlePanelBackground)
            singlePlanRow(4, 'TP', priceText(target), color.rgb(100, 224, 183), singlePanelBackground)
            singlePlanRow(5, 'Target level', targetSource, singlePanelText, singlePanelBackground)
            singlePlanRow(6, 'Planned net R', na(signalRewardRisk) ? '—' : str.tostring(signalRewardRisk, '#.##') + 'R', singlePanelText, singlePanelBackground)
            singlePlanRow(7, pending ? 'Order status' : 'Confirmation', pending ? 'Waiting for fill' : setupExplanation(selectedStrategy), singlePanelText, singlePanelBackground)
        else
            singlePlanRow(1, 'Why wait', decisionReason, singlePanelText, singlePanelBackground)
            singlePlanRow(2, 'Setup progress', decisionProgress, singlePanelText, singlePanelBackground)
            if lastPlanOutcome != ''
                singlePlanRow(3, 'Previous plan', lastPlanOutcome, singlePanelText, singlePanelBackground)
