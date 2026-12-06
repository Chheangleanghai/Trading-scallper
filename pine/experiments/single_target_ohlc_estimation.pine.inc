const int OHLC_NO_EXIT = 0
const int OHLC_TARGET = 1
const int OHLC_STOP = -1
const int OHLC_TIME_EXIT = 2

bracketAtPrice(float price, float stopLevel, float targetLevel) =>
    price <= stopLevel ? OHLC_STOP : price >= targetLevel ? OHLC_TARGET : OHLC_NO_EXIT

// Signed prices put the target above the stop in either direction. A continuous
// segment can fill a resting order before reaching its destination.
bracketPath(bool filledAtOpen, bool limitEntry, float trigger, float stopLevel, float targetLevel, float first, float second, float closing) =>
    bool filled = filledAtOpen or (limitEntry ? first <= trigger : first >= trigger)
    int outcome = filled ? bracketAtPrice(first, stopLevel, targetLevel) : OHLC_NO_EXIT
    if outcome == OHLC_NO_EXIT
        filled := filled or (limitEntry ? second <= trigger : second >= trigger)
        outcome := filled ? bracketAtPrice(second, stopLevel, targetLevel) : OHLC_NO_EXIT
    if outcome == OHLC_NO_EXIT and filled
        outcome := bracketAtPrice(closing, stopLevel, targetLevel)
    outcome

// Use TradingView's documented default historical wick order when the open is
// closer to one extreme. An equal distance has no documented order.
estimateBracketExit(int direction, float opening, float highPrice, float lowPrice, float closing, float trigger, float stopPrice, float targetPrice, bool filledAtOpen, bool limitEntry, bool timeExitQueued, float tick) =>
    float stopLevel = direction * stopPrice
    float targetLevel = direction * targetPrice
    float adverse = direction == 1 ? lowPrice : -highPrice
    float favorable = direction == 1 ? highPrice : -lowPrice
    int outcome = filledAtOpen ? bracketAtPrice(direction * opening, stopLevel, targetLevel) : OHLC_NO_EXIT
    bool uncertain = false
    if outcome == OHLC_NO_EXIT
        if filledAtOpen and timeExitQueued
            outcome := OHLC_TIME_EXIT
        else if adverse <= stopLevel or favorable >= targetLevel
            float distanceDifference = math.abs(highPrice - opening) - math.abs(opening - lowPrice)
            if math.abs(distanceDifference) <= tick * 0.000001
                int adverseFirst = bracketPath(filledAtOpen, limitEntry, direction * trigger, stopLevel, targetLevel, adverse, favorable, direction * closing)
                int favorableFirst = bracketPath(filledAtOpen, limitEntry, direction * trigger, stopLevel, targetLevel, favorable, adverse, direction * closing)
                uncertain := adverseFirst != favorableFirst
                // With disagreeing paths, use a possible stop. Credit a target only when both paths agree.
                outcome := not uncertain ? adverseFirst : adverseFirst == OHLC_STOP or favorableFirst == OHLC_STOP ? OHLC_STOP : OHLC_NO_EXIT
            else
                bool adverseFirst = direction == 1 ? distanceDifference > 0 : distanceDifference < 0
                outcome := bracketPath(filledAtOpen, limitEntry, direction * trigger, stopLevel, targetLevel, adverseFirst ? adverse : favorable, adverseFirst ? favorable : adverse, direction * closing)
    [outcome, uncertain]

estimateBracketPrice(int direction, int outcome, float opening, float stopPrice, float targetPrice, bool filledAtOpen, float tick, int slippageTicks) =>
    bool openStop = filledAtOpen and direction * (opening - stopPrice) <= 0
    bool openTarget = filledAtOpen and direction * (opening - targetPrice) >= 0
    outcome == OHLC_STOP ? estimateMarketFill(-direction, openStop ? opening : stopPrice, slippageTicks, tick) : outcome == OHLC_TARGET ? math.round((openTarget ? opening : targetPrice) / tick) * tick : outcome == OHLC_TIME_EXIT ? estimateMarketFill(-direction, opening, slippageTicks, tick) : na
