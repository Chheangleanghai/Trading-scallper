    if pending and bar_index > signalBar
        bool marketOrder = entryMode == 'Close'
        bool fillAtOpen = marketOrder or (entryMode == 'Limit' ? dir * (open - entry) <= 0 : dir * (open - entry) >= 0)
        bool invalid = (useBroker or not fillAtOpen) and (dir == 1 ? low <= stop : high >= stop)
        bool expired = not marketOrder and bar_index - signalBar > pendingBars
        bool disallowed = not marketOrder and (pause or (useSession and not inSession) or not researchBarAllowed(useResearchWindow, researchStart, researchEnd, time, time_close))
        bool touched = not useBroker and (marketOrder or (entryMode == 'Limit' ? (dir == 1 ? low <= entry : high >= entry) : (dir == 1 ? high >= entry : low <= entry)))
        float touchedPrice = marketOrder ? open : entryMode == 'Limit' ? (dir == 1 ? math.min(open, entry) : math.max(open, entry)) : (dir == 1 ? math.max(open, entry) : math.min(open, entry))
        float estimate = roundPrice(adverseEntryPrice(dir, touchedPrice, entrySlippageTicks, syminfo.mintick))
        string fillBlock = touched ? singleTargetFillBlock(dir, estimate, stop, target, signalStopCap, minRR, syminfo.mintick, MODEL_SLIPPAGE, MODEL_COMMISSION, spreadTicks) : ''
        if invalid or expired or disallowed or fillBlock != ''
            pending := false
            cancelOrder := true
            status := expired ? 'EXPIRED' : fillBlock != '' ? 'REJECTED: ' + fillBlock : 'INVALIDATED'
            lastPlanOutcome := expired ? 'Entry expired' : fillBlock != '' ? fillBlock : 'Entry cancelled'
            logTransition('ENTRY_CANCELLED')
        else if touched
            pending := false
            active := true
            fillTime := fillAtOpen ? time : time_close
            fillBar := bar_index
            filledEntry := estimate
            entryTriggered := true
            status := 'ENTRY_TRIGGERED'
            logTransition('ENTRY_TRIGGERED')
    bool assessExit = active and (bar_index > fillBar or (not useBroker and entryTriggered and fillTime == time))
    if assessExit
        bool stopTouched = dir == 1 ? low <= managedStop : high >= managedStop
        bool targetTouched = dir == 1 ? high >= target : low <= target
        bool timeDue = timeExit > 0 and time_close - fillTime >= timeExit * 60000
        if not useBroker
            bool stopAtOpen = dir * (open - managedStop) <= 0
            bool targetAtOpen = dir * (open - target) >= 0
            string outcome = stopAtOpen ? 'STOP_LOSS_HIT' : targetAtOpen ? 'TARGET_HIT' : timeExitQueued ? 'TIME_EXIT' : stopTouched ? 'STOP_LOSS_HIT' : targetTouched ? 'TARGET_HIT' : ''
            if outcome != ''
                lastPlanOutcome := outcome == 'STOP_LOSS_HIT' ? 'Stop hit (estimate)' : outcome == 'TARGET_HIT' ? 'Target hit (estimate)' : 'Time exit (estimate)'
                status := 'CLOSED'
                active := false
                timeExitQueued := false
                logTransition(outcome)
            else if timeDue
                timeExitQueued := true
        if active and not timeExitQueued
            float originalRisk = math.abs(filledEntry - stop)
            float favorableR = originalRisk > 0 ? dir * (close - filledEntry) / originalRisk : 0
            float tightened = managedStop
            if breakEven and favorableR >= breakEvenR
                tightened := tightenStop(dir, tightened, filledEntry)
            if trailing and favorableR >= trailingStartR
                tightened := tightenStop(dir, tightened, roundPrice(close - dir * atr * trailingATR))
            managedStop := roundPrice(tightened)
