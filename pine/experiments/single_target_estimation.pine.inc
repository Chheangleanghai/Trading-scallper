// A continuous move from the opening side of a resting limit reaches entry before its stop.
limitCrossesStop(int direction, float opening, float lowPrice, float highPrice, float limitPrice, float stopPrice) =>
    direction == 1 ? opening > limitPrice and limitPrice > stopPrice and lowPrice <= stopPrice : direction == -1 and opening < limitPrice and limitPrice < stopPrice and highPrice >= stopPrice

// For a resting Limit filled within the candle, the entry is on the adverse wick.
// The historical model visits the extremum nearer the open first. A distance tie
// does not establish that the favorable wick came after entry.
limitTargetAfterFill(int direction, float opening, float highPrice, float lowPrice, float closing, float targetPrice, float tick) =>
    float adverseExtreme = direction == 1 ? lowPrice : highPrice
    float favorableExtreme = direction == 1 ? highPrice : lowPrice
    bool adverseFirst = math.abs(opening - adverseExtreme) + tick * 0.000001 < math.abs(favorableExtreme - opening)
    bool targetAtClose = direction * (closing - targetPrice) >= 0
    (direction == 1 or direction == -1) and (targetAtClose or (adverseFirst and direction * (favorableExtreme - targetPrice) >= 0))

// Quantize the feed open once before applying whole ticks of market slippage.
estimateMarketFill(int direction, float opening, int slippageTicks, float tick) =>
    int openingTicks = math.floor(opening / tick + 0.5)
    (openingTicks + direction * slippageTicks) * tick

estimateTimeDue(int fillBarOpen, int closeTime, int holdingMinutes) =>
    holdingMinutes > 0 and not na(fillBarOpen) and closeTime - fillBarOpen >= holdingMinutes * 60000
