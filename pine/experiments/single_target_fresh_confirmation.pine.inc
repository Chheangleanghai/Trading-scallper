freshDirectionalBreak(int direction, float trigger, float previousClose, float candleOpen, float candleClose) =>
    bool wasOnSetupSide = direction == 1 ? previousClose <= trigger : direction == -1 and previousClose >= trigger
    wasOnSetupSide and breakConfirmed(direction, trigger, candleOpen, candleClose)
