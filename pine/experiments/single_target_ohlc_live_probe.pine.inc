
// Observation-only tail bound to the exact preceding Indicator source.
liveProbeEnabled = input.bool(true, 'Capture confirmed candles', group='Live / reload review')
liveProbeFrom = input.time(timestamp('03 Dec 2026 13:40 +0000'), 'Capture first bar open (inclusive)', group='Live / reload review')
liveProbeUntil = input.time(timestamp('03 Dec 2026 14:30 +0000'), 'Capture last bar open (exclusive)', group='Live / reload review')
liveProbeRun = input.string('dec03-ohlc-reload', 'Capture run label', group='Live / reload review')
const string LIVE_PROBE_PARENT = '__PARENT_SHA256__'
var int liveProbeBoot = timenow
var bool liveProbeSettingsLogged = false
varip int liveProbeBar = na
varip int liveProbeUpdates = 0
varip bool liveProbeOpeningSeen = false
varip int liveProbeFirstPlanUpdate = na

liveProbeString(string value) => '"' + jsonEscape(value) + '"'
liveProbeNumber(float value) => na(value) ? 'null' : str.tostring(value, '#.############')
liveProbeInt(int value) => na(value) ? 'null' : str.tostring(value)
liveProbeBool(bool value) => value ? 'true' : 'false'

liveProbeHeader() =>
    string capture = '{"schema":"single-target-live/v1","parentSha256":' + liveProbeString(LIVE_PROBE_PARENT) + ',"run":' + liveProbeString(liveProbeRun) + ',"bootAt":' + liveProbeInt(liveProbeBoot)
    capture += ',"symbol":' + liveProbeString(ticker.standard(syminfo.tickerid)) + ',"timeframe":' + liveProbeString(timeframe.period) + ',"firstDataTime":' + liveProbeInt(singleTargetFirstBarTime)
    capture + ',"windowStart":' + liveProbeInt(liveProbeFrom) + ',"windowEnd":' + liveProbeInt(liveProbeUntil)

liveProbeSettings() =>
    string settings = '{'
__SETTINGS_PAYLOAD__
    settings + '}'

if liveProbeEnabled and marketAllowed and time >= liveProbeFrom and time < liveProbeUntil
    if na(liveProbeBar) or liveProbeBar != time
        liveProbeBar := time
        liveProbeUpdates := 0
        liveProbeOpeningSeen := barstate.isrealtime and barstate.isnew and not barstate.isconfirmed
        liveProbeFirstPlanUpdate := na
    liveProbeUpdates += 1
    bool qualifiedNow = newSignal and signalTime == time_close
    if qualifiedNow and na(liveProbeFirstPlanUpdate)
        liveProbeFirstPlanUpdate := liveProbeUpdates
    if barstate.isconfirmed
        if not liveProbeSettingsLogged
            log.info('SINGLE_TARGET_LIVE_SETTINGS ' + liveProbeHeader() + ',"inputs":' + liveProbeSettings() + '}')
            liveProbeSettingsLogged := true
        string row = liveProbeHeader() + ',"barOpen":' + liveProbeInt(time) + ',"barClose":' + liveProbeInt(time_close)
        row += ',"observedAt":' + liveProbeInt(timenow) + ',"realtime":' + liveProbeBool(barstate.isrealtime) + ',"history":' + liveProbeBool(barstate.ishistory) + ',"confirmed":' + liveProbeBool(barstate.isconfirmed)
        row += ',"openingUpdateObserved":' + liveProbeBool(liveProbeOpeningSeen) + ',"updates":' + liveProbeInt(liveProbeUpdates) + ',"firstPlanUpdate":' + liveProbeInt(liveProbeFirstPlanUpdate)
        row += ',"feed":{"open":' + liveProbeNumber(open) + ',"high":' + liveProbeNumber(high) + ',"low":' + liveProbeNumber(low) + ',"close":' + liveProbeNumber(close) + ',"volume":' + liveProbeNumber(volume) + '}'
        row += ',"context":{"atr":' + liveProbeNumber(atr) + ',"h1Close":' + liveProbeNumber(hClose) + ',"h1EMA":' + liveProbeNumber(hEMA) + ',"h1Trend":' + liveProbeInt(hTrend) + ',"m15Trend":' + liveProbeInt(mTrend) + ',"inSession":' + liveProbeBool(inSession) + ',"structure":' + liveProbeInt(chartStructure)
        row += ',"swingHigh":' + liveProbeNumber(sh) + ',"swingLow":' + liveProbeNumber(slw) + ',"crtHigh":' + liveProbeNumber(crtHigh) + ',"crtLow":' + liveProbeNumber(crtLow) + ',"crtTime":' + liveProbeInt(crtTime) + '}'
        row += ',"state":{"stage":' + liveProbeInt(stage) + ',"direction":' + liveProbeInt(dir) + ',"status":' + liveProbeString(status) + ',"decision":' + liveProbeString(decisionReason)
        row += ',"pending":' + liveProbeBool(pending) + ',"active":' + liveProbeBool(active) + ',"entryTriggered":' + liveProbeBool(entryTriggered) + ',"cancelled":' + liveProbeBool(cancelOrder) + ',"timeExitQueued":' + liveProbeBool(timeExitQueued)
        row += ',"lastPlanTime":' + liveProbeInt(signalTime) + ',"filledEntry":' + liveProbeNumber(filledEntry) + ',"managedStop":' + liveProbeNumber(managedStop) + ',"executionNote":' + liveProbeString(singleExecutionNote) + ',"previousOutcome":' + liveProbeString(lastPlanOutcome) + ',"estimatedExit":' + liveProbeNumber(singleExitEstimate) + '}'
        row += ',"plan":'
        if qualifiedNow
            row += '{"module":' + liveProbeString(selectedStrategy) + ',"setupMode":' + liveProbeString(singleSetupMode) + ',"setupTime":' + liveProbeInt(signalSetupTime) + ',"planTime":' + liveProbeInt(signalTime)
            row += ',"direction":' + liveProbeInt(dir) + ',"entry":' + liveProbeNumber(entry) + ',"stop":' + liveProbeNumber(stop) + ',"target":' + liveProbeNumber(target) + ',"netR":' + liveProbeNumber(signalRewardRisk) + '}'
        else
            row += 'null'
        log.info('SINGLE_TARGET_LIVE_BAR ' + row + '}')
