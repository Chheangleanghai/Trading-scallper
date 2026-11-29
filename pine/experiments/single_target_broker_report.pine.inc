// Group any exit rows by the completed position. Open positions remain visible separately.
if auditLog and barstate.islastconfirmedhistory
    string event = '{"scriptVersion":"' + SCRIPT_VERSION + '","symbol":"' + jsonEscape(syminfo.tickerid) + '","timeframe":"' + timeframe.period + '","firstLoadedBar":' + str.tostring(singleTargetFirstBarTime)
    event += ',"endObserved":' + str.tostring(time_close) + ',"loadedBars":' + str.tostring(bar_index + 1) + ',"plans":' + str.tostring(totalPlans) + ',"rejectedSizes":' + str.tostring(rejectedSizes)
    event += ',"completedPositions":' + str.tostring(singleTargetCompleted) + ',"winningPositions":' + str.tostring(singleTargetWins) + ',"exitRows":' + str.tostring(strategy.closedtrades)
    event += ',"netPnl":' + str.tostring(singleTargetClosedNet) + ',"commissionsInExitRows":' + str.tostring(singleTargetFees) + ',"maxDrawdown":' + str.tostring(strategy.max_drawdown)
    event += ',"openPosition":' + (strategy.position_size == 0 ? 'false' : 'true') + ',"pendingOrder":' + (pending ? 'true' : 'false') + ',"fillsOutsideRisk":' + str.tostring(singleTargetRiskExceptions)
    event += ',"entryMode":"' + jsonEscape(entryMode) + '","entryExpiryBars":' + str.tostring(pendingBars) + ',"timeExitMinutes":' + str.tostring(timeExit)
    event += ',"session":"' + jsonEscape(sessionPreset) + '","sessionFilter":' + (useSession ? 'true' : 'false') + ',"stopMode":"' + jsonEscape(stopMode) + '","minNetR":' + str.tostring(minRR)
    event += ',"modeledCommissionPct":' + str.tostring(MODEL_COMMISSION) + ',"modeledSlippageTicks":' + str.tostring(MODEL_SLIPPAGE) + ',"modeledSpreadTicks":' + str.tostring(spreadTicks)
    event += ',"enabledModules":[' + (enableA ? 'true' : 'false') + ',' + (enableB ? 'true' : 'false') + ',' + (enableC ? 'true' : 'false') + ',' + (enableD ? 'true' : 'false') + ',' + (enableE ? 'true' : 'false') + ',' + (enableF ? 'true' : 'false') + ',' + (enableG ? 'true' : 'false') + ',' + (enableH ? 'true' : 'false') + ']'
    event += ',"researchStart":' + (useResearchWindow ? str.tostring(researchStart) : 'null') + ',"researchEnd":' + (useResearchWindow ? str.tostring(researchEnd) : 'null') + ',"accountCurrency":"' + jsonEscape(strategy.account_currency) + '"}'
    log.info('SINGLE_TARGET_SUMMARY ' + event)

var table singleTargetPerformance = table.new(position.bottom_right, 2, 4, frame_color=color.rgb(70, 85, 108), frame_width=1)
if barstate.islast or barstate.islastconfirmedhistory
    table.clear(singleTargetPerformance, 0, 0, 1, 3)
    if showPerformance
        string observedWinRate = singleTargetCompleted > 0 ? str.tostring(100.0 * singleTargetWins / singleTargetCompleted, '#.##') + '% (' + str.tostring(singleTargetWins) + '/' + str.tostring(singleTargetCompleted) + ')' : '—'
        array<string> captions = array.from('STRATEGY TESTER', 'Closed-position win rate', 'Net P&L', 'Maximum drawdown')
        array<string> results = array.from('Emulator', observedWinRate, str.tostring(singleTargetClosedNet, '#.00') + ' ' + strategy.account_currency, str.tostring(strategy.max_drawdown, '#.00') + ' ' + strategy.account_currency)
        for row = 0 to 3
            color shading = row == 0 ? color.rgb(41, 51, 68) : color.rgb(27, 34, 46)
            table.cell(singleTargetPerformance, 0, row, array.get(captions, row), text_color=color.rgb(173, 188, 208), text_halign=text.align_left, text_size=panelText, bgcolor=shading)
            table.cell(singleTargetPerformance, 1, row, array.get(results, row), text_color=color.rgb(239, 245, 252), text_halign=text.align_right, text_size=panelText, bgcolor=shading)
