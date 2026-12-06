// Display the current plan and the latest confirmed decision.
color singlePanelHeader = color.rgb(35, 49, 68)
color singlePanelLabel = color.rgb(173, 188, 208)
color singlePanelText = color.rgb(242, 247, 253)
color singlePanelEntry = color.rgb(151, 188, 255)
color singlePanelStop = color.rgb(255, 152, 160)
color singlePanelTarget = color.rgb(112, 231, 193)
color singlePanelWait = color.rgb(246, 204, 130)
string singlePanelPosition = switch singlePanelCorner
    'Top left' => position.top_left
    'Bottom left' => position.bottom_left
    'Bottom right' => position.bottom_right
    => position.top_right
var table singlePlanPanel = table.new(singlePanelPosition, 2, 11, frame_color=color.rgb(76, 96, 120), frame_width=1)

singlePanelWrap(string value) =>
    string wrapped = ''
    string row = ''
    for word in str.split(value, ' ')
        if str.length(row) > 0 and str.length(row) + 1 + str.length(word) > 33
            wrapped += row + '\n'
            row := word
        else
            row += (row == '' ? '' : ' ') + word
    wrapped + row

singlePlanRow(int row, string key, string value, color hue, bool price = false, string detail = '') =>
    color fill = row == 0 ? singlePanelHeader : row % 2 == 0 ? color.rgb(24, 34, 48) : color.rgb(29, 41, 57)
    table.cell(singlePlanPanel, 0, row, key, text_color=row == 0 ? singlePanelText : singlePanelLabel, text_halign=text.align_left, text_size=panelText, bgcolor=fill, text_formatting=row == 0 ? text.format_bold : text.format_none)
    table.cell(singlePlanPanel, 1, row, value, text_color=hue, text_halign=text.align_right, text_size=panelText, bgcolor=fill, tooltip=detail, text_font_family=price ? font.family_monospace : font.family_default, text_formatting=price or row == 0 ? text.format_bold : text.format_none)

singleWatchClose(int direction, float trigger) =>
    float nearestTick = roundPrice(trigger)
    float qualifyingTick = direction * (nearestTick - trigger) > 0 ? nearestTick : roundPrice(nearestTick + direction * syminfo.mintick)
    (direction == 1 ? '≥ ' : '≤ ') + priceText(qualifyingTick)

singleWatchSetup(int confirmedBar) =>
    bool stagedSweep = enableA and stage > 0 and directionAllowed(tradeSide, dir)
    Candidate watching = na
    if stagedSweep
        watching := candA
    else
        for candidate in candidates
            if candidate.id != candA.id and candidate.enabled and candidate.stage > 0 and directionAllowed(tradeSide, candidate.direction)
                watching := candidate
                break
    string module = ''
    string condition = ''
    string guide = ''
    if not na(watching)
        int direction = stagedSweep ? dir : watching.direction
        int watchBar = stagedSweep ? setupBar : watching.setupBar
        module := strategyName(watching.id) + (direction == 1 ? ' · Buy setup' : ' · Sell setup')
        bool supplyDemand = str.startswith(watching.id, 'E_')
        bool firstSweepStage = stagedSweep and stage == 1
        bool retest = (stagedSweep and stage == 2) or supplyDemand or watching.id == candH.id or (watching.id == candD.id and watching.mode == 'Breakout retest')
        float lower = stagedSweep ? gapBottom : watching.lower
        float upper = stagedSweep ? gapTop : watching.upper
        float trigger = firstSweepStage ? breakLevel : retest ? (direction == 1 ? upper : lower) : watching.trigger
        bool displacement = firstSweepStage or watching.id == candG.id or (watching.id == candB.id and requireCrtDisplacement)
        if watching.ready and not firstSweepStage
            condition := 'Last close passed the trigger'
        else if confirmedBar + 1 - watchBar > expiry
            condition := 'Setup expires before next close'
        else if supplyDemand and watching.tests >= maxZoneTests
            condition := 'Zone retest limit reached'
        else if not na(trigger)
            guide := singleWatchClose(direction, trigger)
            condition := firstSweepStage ? 'Directional MSS with a new FVG' : retest ? 'Touch zone ' + priceText(lower) + '–' + priceText(upper) + '\nClose directionally' : 'Close directionally'
            if displacement
                condition += '\nBody ≥ ' + str.tostring(minDisp, '#.##') + ' × ATR'
    [module, guide, condition]

if barstate.islast or barstate.islastconfirmedhistory
    table.clear(singlePlanPanel, 0, 0, 1, 10)
    if showPlanPanel
        string side = dir == 1 ? 'BUY' : 'SELL'
        string stateText = not marketAllowed ? 'FOREX.COM ONLY' : pending ? side + ' · PENDING' : singlePlanActive ? side + ' · ACTIVE ESTIMATE' : 'WAIT'
        color stateColor = pending or not singlePlanActive ? singlePanelWait : dir == 1 ? singlePanelTarget : singlePanelStop
        singlePlanRow(0, syminfo.ticker + '  /  ' + timeframe.period + 'm', stateText, stateColor)
        int row = 1
        if not marketAllowed
            singlePlanRow(row, 'Required feed', 'FOREXCOM:XAUUSD', singlePanelText)
        else
            int confirmedTrend = barstate.isconfirmed ? hTrend : hTrend[1]
            bool confirmedInSession = barstate.isconfirmed ? inSession : inSession[1]
            string h1Text = singlePlanOpen ? singleAlertH1 : confirmedTrend == 1 ? 'Bullish' : confirmedTrend == -1 ? 'Bearish' : 'Neutral'
            string sessionStatus = useSession ? sessionPreset + (confirmedInSession ? ' · bar in session' : ' · bar outside session') : 'Session filter off'
            string contextDetail = (singlePlanOpen ? 'H1 at plan confirmation' : 'H1 bias used on the last closed chart bar') + '\nSession eligibility uses the last closed chart bar.'
            singlePlanRow(row, 'H1 · ' + h1Text, singlePanelWrap(sessionStatus), singlePanelText, detail=contextDetail)
            row += 1
            if singlePlanOpen
                singlePlanRow(row, 'Strategy', singlePanelWrap(strategyName(selectedStrategy)), singlePanelText)
                singlePlanRow(row + 1, 'Planned entry', priceText(entry), singlePanelEntry, true)
                row += 2
                if singlePlanActive and not na(filledEntry)
                    singlePlanRow(row, 'Estimated fill', priceText(filledEntry), singlePanelEntry, true)
                    row += 1
                singlePlanRow(row, 'Initial SL', priceText(stop), singlePanelStop, true)
                row += 1
                if singlePlanActive and singleDisplayStop != stop
                    singlePlanRow(row, 'Managed SL', priceText(singleDisplayStop), singlePanelStop, true)
                    row += 1
                singlePlanRow(row, 'Take profit', priceText(target), singlePanelTarget, true, targetSource)
                singlePlanRow(row + 1, 'Planned net R', str.tostring(signalRewardRisk, '#.##') + 'R', singlePanelText, detail='Modeled reward/risk at plan confirmation')
                row += 2
                if pending or timeExitQueued
                    string action = not pending ? 'Time exit queued' : entryMode == 'Close' ? 'Next candle open' : entryMode + ' trigger'
                    singlePlanRow(row, 'Awaiting', action, singlePanelWait)
                    row += 1
            else
                singlePlanRow(row, 'Last close check', singlePanelWrap(decisionReason), singlePanelWait)
                row += 1
                [watchModule, watchGuide, watchCondition] = singleWatchSetup(barstate.isconfirmed ? bar_index : bar_index - 1)
                if watchModule != ''
                    singlePlanRow(row, 'Watch only', singlePanelWrap(watchModule), singlePanelLabel)
                    row += 1
                    if watchGuide != ''
                        singlePlanRow(row, 'Close to watch', watchGuide, singlePanelWait, true, 'First quote tick beyond the trigger. All setup and risk checks still apply.')
                        row += 1
                    if watchCondition != ''
                        singlePlanRow(row, 'Condition', watchCondition, singlePanelText)
                        row += 1
                if lastPlanOutcome != ''
                    singlePlanRow(row, 'Previous outcome', singlePanelWrap(lastPlanOutcome), singlePanelLabel)
                    row += 1
            singlePlanRow(row, 'Pine alerts', sendSingleTargetAlerts ? 'On in script' : 'Off in script', singlePanelLabel, detail='TradingView alert and webhook settings are configured separately.')
