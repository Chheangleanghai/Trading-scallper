singleWatchBlock(int confirmedBar, int watchedBar, bool zone, int tests) =>
    confirmedBar + 1 - watchedBar > expiry ? 'Setup expires before next close' : zone and tests >= maxZoneTests ? 'Zone retest limit reached' : ''

singleWatchSetup(int confirmedBar) =>
    bool hasSetup = enableA and stage > 0 and directionAllowed(tradeSide, dir)
    Candidate watching = candA
    string watchBlock = hasSetup ? singleWatchBlock(confirmedBar, setupBar, false, 0) : ''
    if not hasSetup or watchBlock != ''
        for candidate in candidates
            if candidate.id != candA.id and candidate.enabled and candidate.stage > 0 and directionAllowed(tradeSide, candidate.direction)
                string candidateBlock = singleWatchBlock(confirmedBar, candidate.setupBar, str.startswith(candidate.id, 'E_'), candidate.tests)
                // Keep the first blocked setup as a fallback when none can confirm on the next close.
                if not hasSetup or candidateBlock == ''
                    hasSetup := true
                    watching := candidate
                    watchBlock := candidateBlock
                if candidateBlock == ''
                    break
    string module = ''
    string condition = ''
    string guide = ''
    if hasSetup
        bool watchingSweep = watching.id == candA.id
        int direction = watchingSweep ? dir : watching.direction
        module := strategyName(watching.id) + (direction == 1 ? ' · Buy setup' : ' · Sell setup')
        bool firstSweepStage = watchingSweep and stage == 1
        bool retest = (watchingSweep and stage == 2) or str.startswith(watching.id, 'E_') or watching.id == candH.id or (watching.id == candD.id and watching.mode == 'Breakout retest')
        float lower = watchingSweep ? gapBottom : watching.lower
        float upper = watchingSweep ? gapTop : watching.upper
        float trigger = firstSweepStage ? breakLevel : retest ? (direction == 1 ? upper : lower) : watching.trigger
        bool displacement = firstSweepStage or watching.id == candG.id or (watching.id == candB.id and requireCrtDisplacement)
        if watchBlock != ''
            condition := watchBlock
        else if watching.ready and not firstSweepStage
            condition := 'Last close passed the trigger'
        else if not na(trigger)
            guide := singleWatchClose(direction, trigger)
            condition := firstSweepStage ? 'Directional MSS with a new FVG' : retest ? 'Touch zone ' + priceText(lower) + '–' + priceText(upper) + '\nClose directionally' : 'Close directionally'
            if displacement
                condition += '\nBody ≥ ' + str.tostring(minDisp, '#.##') + ' × ATR'
    [module, guide, condition]
