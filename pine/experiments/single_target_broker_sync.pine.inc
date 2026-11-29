// Use emulator records for fills, including entries and exits completed on the same candle.
var float singleTargetOpenFees = 0
var int singleTargetOpenExitRows = 0
int newlyClosed = strategy.closedtrades - nz(strategy.closedtrades[1])
bool openingFill = strategy.position_size != 0 and (not active or na(filledEntry))
bool roundTripFill = newlyClosed > 0 and pending and strategy.position_size == 0
if openingFill or roundTripFill
    filledEntry := openingFill ? strategy.position_avg_price : strategy.closedtrades.entry_price(strategy.closedtrades - 1)
    fillTime := openingFill ? strategy.opentrades.entry_time(0) : strategy.closedtrades.entry_time(strategy.closedtrades - 1)
    fillBar := openingFill ? strategy.opentrades.entry_bar_index(0) : strategy.closedtrades.entry_bar_index(strategy.closedtrades - 1)
    pending := false
    active := true
    entryTriggered := true
    status := 'ENTRY_TRIGGERED'
    logTransition('ENTRY_TRIGGERED')
    string fillBlock = singleTargetFillBlock(dir, filledEntry, stop, target, signalStopCap, minRR, syminfo.mintick, MODEL_SLIPPAGE, MODEL_COMMISSION, spreadTicks)
    if fillBlock != ''
        singleTargetRiskExceptions += 1
        if auditLog
            log.info('SINGLE_TARGET_FILL_RISK ' + '{"planTimestamp":' + str.tostring(signalTime) + ',"module":"' + jsonEscape(selectedStrategy) + '","fillPrice":' + str.tostring(filledEntry, format.mintick) + ',"reason":"' + jsonEscape(fillBlock) + '"}')

if newlyClosed > 0
    for trade = strategy.closedtrades - newlyClosed to strategy.closedtrades - 1
        float fee = strategy.closedtrades.commission(trade)
        singleTargetOpenFees += fee
        singleTargetFees += fee
        singleTargetOpenExitRows += 1
    if strategy.position_size == 0
        int trade = strategy.closedtrades - 1
        string finalExit = strategy.closedtrades.exit_comment(trade)
        // A position's netprofit delta already includes all emulator commissions.
        float positionNet = strategy.netprofit - singleTargetClosedNet
        singleTargetCompleted += 1
        singleTargetWins += positionNet > 0 ? 1 : 0
        singleTargetClosedNet := strategy.netprofit
        active := false
        pending := false
        timeExitQueued := false
        status := 'CLOSED'
        string caption = finalExit == 'TARGET_HIT' ? 'Target hit' : finalExit == 'STOP_LOSS_HIT' ? 'Stop hit' : finalExit == 'TIME_EXIT' ? 'Time exit' : 'Emulator exit'
        lastPlanOutcome := caption + ' · ' + str.tostring(positionNet, '#.00') + ' ' + strategy.account_currency
        logTransition(finalExit == 'TARGET_HIT' or finalExit == 'STOP_LOSS_HIT' or finalExit == 'TIME_EXIT' ? finalExit : 'TRADE_CLOSED')
        if auditLog
            string event = '{"planTimestamp":' + str.tostring(signalTime) + ',"setupTimestamp":' + str.tostring(signalSetupTime) + ',"module":"' + jsonEscape(selectedStrategy) + '","direction":' + str.tostring(dir)
            event += ',"entryTime":' + str.tostring(fillTime) + ',"exitTime":' + str.tostring(strategy.closedtrades.exit_time(trade)) + ',"finalExit":"' + jsonEscape(na(finalExit) ? '' : finalExit) + '"'
            event += ',"plannedEntry":' + str.tostring(entry, format.mintick) + ',"actualEntry":' + str.tostring(filledEntry, format.mintick) + ',"exitPrice":' + str.tostring(strategy.closedtrades.exit_price(trade), format.mintick)
            event += ',"sl":' + str.tostring(stop, format.mintick) + ',"target":' + str.tostring(target, format.mintick) + ',"initialQty":' + str.tostring(initialQty) + ',"exitRows":' + str.tostring(singleTargetOpenExitRows)
            event += ',"commission":' + str.tostring(singleTargetOpenFees) + ',"net":' + str.tostring(positionNet) + ',"accountCurrency":"' + jsonEscape(strategy.account_currency) + '"}'
            log.info('SINGLE_TARGET_POSITION ' + event)
        singleTargetOpenFees := 0
        singleTargetOpenExitRows := 0
