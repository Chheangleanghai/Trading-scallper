emitSingleTargetAlert(string eventType, string eventStatus, string reason, string closeReason = '') =>
    bool send = sendSingleTargetAlerts and barstate.isrealtime and barstate.isconfirmed
    if auditLog or send
        string side = dir == 1 ? 'BUY' : 'SELL'
        string symbol = ticker.standard(syminfo.tickerid)
        string id = symbol + ':' + timeframe.period + ':' + str.tostring(signalTime) + ':' + side + ':' + selectedStrategy + ':' + SCRIPT_VERSION + ':' + eventType
        string message = '{"targetMode":"SINGLE","eventId":"' + jsonEscape(id) + '","eventType":"' + eventType + '","symbol":"' + jsonEscape(symbol) + '","timeframe":"' + timeframe.period + '","direction":"' + side + '","strategy":"' + selectedStrategy + '"'
        message += ',"entry":' + str.tostring(entry, format.mintick) + ',"sl":' + str.tostring(stop, format.mintick) + ',"tp":' + str.tostring(target, format.mintick) + ',"quality":' + str.tostring(singleAlertQuality)
        message += ',"timestamp":' + str.tostring(signalTime) + ',"eventTimestamp":' + str.tostring(time_close) + ',"setupTimestamp":' + str.tostring(signalSetupTime)
        message += ',"h1Trend":"' + singleAlertH1 + '","alignment":"' + signalAlignment + '","entryMode":"' + entryMode + '","status":"' + eventStatus + '","executionModel":"INDICATOR_ESTIMATE"'
        message += ',"scriptVersion":"' + SCRIPT_VERSION + '","reason":"' + jsonEscape(reason) + '","targetSource":"' + jsonEscape(targetSource) + '","filledEntry":' + (na(filledEntry) ? 'null' : str.tostring(filledEntry, format.mintick))
        if closeReason != ''
            message += ',"closeReason":"' + closeReason + '","closedAt":' + str.tostring(time_close)
        message += '}'
        if auditLog
            log.info('SINGLE_TARGET_ALERT ' + message)
        if send
            // The confirmed bar can observe both an entry and its exit, so deliver both events.
            alert(message, alert.freq_all)
    0
