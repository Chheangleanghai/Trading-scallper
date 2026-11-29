nearestOpposingLevel(array<float> levels, int direction, float planned, float tick) =>
    float nearest = na
    if (direction == 1 or direction == -1) and tick > 0 and planned > 0
        for level in levels
            if not na(level) and level > 0
                float rounded = math.round(level / tick) * tick
                if direction * (rounded - planned) > tick * 0.5 and (na(nearest) or direction * (rounded - nearest) < 0)
                    nearest := rounded
    nearest

// Entry slippage is already in fill. A limit take-profit has no modeled slippage.
netTargetRewardRisk(int direction, float fill, float stopPrice, float targetPrice, float tick, int stopSlippageTicks, float commissionPct, float spreadTicks) =>
    float stopFill = stopPrice - direction * stopSlippageTicks * tick
    float spread = spreadTicks * tick
    float stopCost = (math.abs(fill) + math.abs(stopFill)) * commissionPct / 100 + spread
    float targetCost = (math.abs(fill) + math.abs(targetPrice)) * commissionPct / 100 + spread
    float loss = direction * (fill - stopFill) + stopCost
    float gain = direction * (targetPrice - fill) - targetCost
    loss > 0 ? gain / loss : na

singleTargetFillBlock(int direction, float fill, float stopPrice, float targetPrice, float stopCap, float minimum, float tick, int stopSlippageTicks, float commissionPct, float spreadTicks) =>
    float risk = direction * (fill - stopPrice)
    float reward = direction * (targetPrice - fill)
    float rewardRisk = netTargetRewardRisk(direction, fill, stopPrice, targetPrice, tick, stopSlippageTicks, commissionPct, spreadTicks)
    string reason = ''
    if (direction != 1 and direction != -1) or na(risk) or na(reward) or math.min(fill, stopPrice, targetPrice) <= 0 or risk <= tick * 0.5 or reward <= tick * 0.5
        reason := 'Entry reached or passed SL or TP'
    else if na(stopCap) or math.round(risk / tick) < 2 or risk > stopCap + tick * 0.000001
        reason := 'Stop distance outside limits'
    else if na(rewardRisk) or rewardRisk + 0.000000001 < minimum
        reason := 'Too little reward before opposing level'
    reason
