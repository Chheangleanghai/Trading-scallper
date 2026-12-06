    bool estimatedFillAtOpen = false
    if pending and bar_index > signalBar
        bool marketOrder = entryMode == 'Close'
        bool limitEntry = entryMode == 'Limit'
        bool fillAtOpen = marketOrder or (limitEntry ? dir * (open - entry) <= 0 : dir * (open - entry) >= 0)
        bool touched = marketOrder or (limitEntry ? (dir == 1 ? low <= entry : high >= entry) : (dir == 1 ? high >= entry : low <= entry))
        // A stop reached before a resting entry does not close that entry. The
        // wick model below checks protection after entry when both are reached.
        bool invalid = not touched and (dir == 1 ? low <= stop : high >= stop)
        bool expired = not marketOrder and bar_index - signalBar > pendingBars
        bool disallowed = not marketOrder and (pause or (useSession and not inSession) or not researchBarAllowed(useResearchWindow, researchStart, researchEnd, time, time_close))
        float touchedPrice = limitEntry ? (dir == 1 ? math.min(open, entry) : math.max(open, entry)) : (dir == 1 ? math.max(open, entry) : math.min(open, entry))
        float estimate = marketOrder ? estimateMarketFill(dir, open, entrySlippageTicks, syminfo.mintick) : roundPrice(adverseEntryPrice(dir, touchedPrice, entrySlippageTicks, syminfo.mintick))
        string fillBlock = touched and not expired and not disallowed ? singleTargetFillBlock(dir, estimate, stop, target, signalStopCap, minRR, syminfo.mintick, MODEL_SLIPPAGE, MODEL_COMMISSION, spreadTicks) : ''
        if invalid or expired or disallowed or fillBlock != ''
            pending := false
            cancelOrder := true
            status := expired ? 'EXPIRED' : fillBlock != '' ? 'REJECTED: ' + fillBlock : 'INVALIDATED'
            lastPlanOutcome := expired ? 'Entry expired' : fillBlock != '' ? 'Fill estimate rejected at ' + str.tostring(estimate, format.mintick) + ' · ' + fillBlock : 'Entry cancelled'
            if fillBlock != ''
                singleRejectedFill := estimate
                singleExecutionNote := (fillAtOpen ? 'Opening fill risk' : 'Intrabar fill risk') + ' · ' + fillBlock
                logExecutionObservation('FILL_RISK')
            logTransition('ENTRY_CANCELLED')
        else if touched
            pending := false
            active := true
            // The historical hold clock starts at the filling candle's open.
            fillTime := time
            estimatedFillAtOpen := fillAtOpen
            fillBar := bar_index
            filledEntry := estimate
            entryTriggered := true
            status := 'ENTRY_TRIGGERED'
            logTransition('ENTRY_TRIGGERED')
    bool filledAtOpen = bar_index > fillBar or estimatedFillAtOpen
    if active and (filledAtOpen or entryTriggered)
        [outcome, uncertain] = estimateBracketExit(dir, open, high, low, close, entry, managedStop, target, filledAtOpen, entryMode == 'Limit', timeExitQueued, syminfo.mintick)
        if uncertain
            singleExecutionNote := outcome == OHLC_STOP ? 'Wick order tied; conservative stop estimate' : 'Wick order tied; target unconfirmed'
        if outcome != OHLC_NO_EXIT
            singleExitEstimate := estimateBracketPrice(dir, outcome, open, managedStop, target, filledAtOpen, syminfo.mintick, MODEL_SLIPPAGE)
            string kind = outcome == OHLC_STOP ? 'STOP_LOSS_HIT' : outcome == OHLC_TARGET ? 'TARGET_HIT' : 'TIME_EXIT'
            lastPlanOutcome := outcome == OHLC_STOP ? 'Stop hit (estimate)' : outcome == OHLC_TARGET ? 'Target hit (estimate)' : 'Time exit (estimate)'
            if singleExecutionNote != ''
                lastPlanOutcome += ' · ' + singleExecutionNote
            status := 'CLOSED'
            active := false
            timeExitQueued := false
            logTransition(kind)
            logExecutionObservation(kind)
        else
            if uncertain
                logExecutionObservation('AMBIGUOUS_PATH')
            if estimateTimeDue(fillTime, time_close, timeExit)
                timeExitQueued := true
        if filledAtOpen and active and not timeExitQueued
            float originalRisk = math.abs(filledEntry - stop)
            float favorableR = originalRisk > 0 ? dir * (close - filledEntry) / originalRisk : 0
            float tightened = managedStop
            if breakEven and favorableR >= breakEvenR
                tightened := tightenStop(dir, tightened, filledEntry)
            if trailing and favorableR >= trailingStartR
                tightened := tightenStop(dir, tightened, roundPrice(close - dir * atr * trailingATR))
            managedStop := roundPrice(tightened)
