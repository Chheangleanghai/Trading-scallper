// Observation only. The Strategy above supplies all plans and orders.
forwardDigestStep(int digest, int value) =>
    (digest * 131071 + value % 2147483647) % 2147483647

int forwardConfirmedH1Close = request.security(syminfo.tickerid, '60', time_close[1], lookahead=barmerge.lookahead_on)
var int forwardWarmupBars = 0
var int forwardWarmupH1Bars = 0
var int forwardLastCountedH1 = na
var int forwardWindowBars = 0
var int forwardAfterBars = 0
var int forwardDigest = 0

if auditLog and useResearchWindow and barstate.isconfirmed
    forwardDigest := forwardDigestStep(forwardDigest, time)
    forwardDigest := forwardDigestStep(forwardDigest, time_close)
    // Preserve sub-tick XAUUSD prices in the fingerprint.
    forwardDigest := forwardDigestStep(forwardDigest, math.round(open * 100000000))
    forwardDigest := forwardDigestStep(forwardDigest, math.round(high * 100000000))
    forwardDigest := forwardDigestStep(forwardDigest, math.round(low * 100000000))
    forwardDigest := forwardDigestStep(forwardDigest, math.round(close * 100000000))
    if time_close <= researchStart
        forwardWarmupBars += 1
        if not na(forwardConfirmedH1Close) and forwardConfirmedH1Close > singleTargetFirstBarTime and forwardConfirmedH1Close <= researchStart and (na(forwardLastCountedH1) or forwardConfirmedH1Close > forwardLastCountedH1)
            forwardWarmupH1Bars += 1
            forwardLastCountedH1 := forwardConfirmedH1Close
    else if time >= researchStart and time < researchEnd
        forwardWindowBars += 1
    else if time >= researchEnd
        forwardAfterBars += 1

    if barstate.islastconfirmedhistory
        string coverage = '{"schema":"single-target-forward/v1","parentSha256":"__PARENT_SHA256__","symbol":"' + jsonEscape(syminfo.tickerid) + '","timeframe":"' + timeframe.period + '"'
        coverage += ',"researchStart":' + str.tostring(researchStart) + ',"researchEnd":' + str.tostring(researchEnd)
        coverage += ',"firstOpen":' + str.tostring(singleTargetFirstBarTime) + ',"lastClose":' + str.tostring(time_close)
        coverage += ',"warmupBars":' + str.tostring(forwardWarmupBars) + ',"warmupH1Bars":' + str.tostring(forwardWarmupH1Bars)
        coverage += ',"windowBars":' + str.tostring(forwardWindowBars) + ',"afterBars":' + str.tostring(forwardAfterBars) + ',"digest":' + str.tostring(forwardDigest) + '}'
        log.info('SINGLE_TARGET_COVERAGE ' + coverage)
