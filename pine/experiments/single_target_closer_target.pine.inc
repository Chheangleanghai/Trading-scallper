// Keep qualification on the original structural target. Round only a nearer exit outward.
closestNetTarget(int direction, float modeledFill, float initialStop, float structuralTarget, float minimumNetR, float tick, int stopSlippageTicks, float commissionPct, float spreadTicks) =>
    float chosen = structuralTarget
    if (direction == 1 or direction == -1) and tick > 0 and modeledFill > 0 and structuralTarget > 0 and direction * (modeledFill - initialStop) > 0 and direction * (structuralTarget - modeledFill) > 0
        float rate = commissionPct / 100
        float spread = spreadTicks * tick
        float stopFill = initialStop - direction * stopSlippageTicks * tick
        float netStopLoss = direction * (modeledFill - stopFill) + (modeledFill + stopFill) * rate + spread
        if stopFill > 0 and netStopLoss > 0 and rate >= 0 and rate < 1 and spread >= 0 and minimumNetR > 0
            float distance = (minimumNetR * netStopLoss + 2 * modeledFill * rate + spread) / (1 - direction * rate)
            float nearer = direction * math.ceil((direction * modeledFill + distance) / tick - 0.00000001) * tick
            if nearer > 0 and direction * (nearer - modeledFill) > tick * 0.5 and direction * (structuralTarget - nearer) > tick * 0.5
                float plannedNetR = netTargetRewardRisk(direction, modeledFill, initialStop, nearer, tick, stopSlippageTicks, commissionPct, spreadTicks)
                if plannedNetR + 0.000000001 >= minimumNetR
                    chosen := nearer
    chosen
