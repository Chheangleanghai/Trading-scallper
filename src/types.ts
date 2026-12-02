export const events = [
  "BUY_SIGNAL",
  "SELL_SIGNAL",
  "ENTRY_TRIGGERED",
  "TP1_HIT",
  "TP2_HIT",
  "TP3_HIT",
  "STOP_LOSS_HIT",
  "SIGNAL_INVALIDATED",
  "TRADE_CLOSED",
] as const;
interface SignalCore extends SignalMetadata {
  eventId: string;
  eventType: (typeof events)[number];
  symbol: string;
  timeframe: string;
  direction: "BUY" | "SELL";
  strategy: string;
  entry: number;
  sl: number;
  quality: number;
  timestamp: number;
  h1Trend: string;
}

export type Signal = SignalCore & (
  | { targetMode: "SINGLE"; tp: number; tp1?: never; tp2?: never; tp3?: never }
  | { targetMode?: never; tp?: never; tp1: number; tp2: number; tp3: number }
);

export type ExecutionModel = "INDICATOR_ESTIMATE" | "STRATEGY_EMULATOR";
export interface SignalMetadata {
  reason?: string;
  setupProgress?: string;
  alignment?: "ALIGNED" | "COUNTER_TREND" | "NEUTRAL";
  scriptVersion?: string;
  targetSource?: string;
  setupTimestamp?: number;
  eventTimestamp?: number;
  invalidation?: number;
  signalPrice?: number;
  managedSl?: number;
  filledEntry?: number | null;
  status?:
    | "DETECTED"
    | "WAITING_CONFIRMATION"
    | "CONFIRMED"
    | "ENTRY_PENDING"
    | "ENTRY_TRIGGERED"
    | "INVALIDATED"
    | "EXPIRED"
    | "CLOSED";
  entryMode?: "Close" | "Limit" | "Breakout";
  executionModel?: ExecutionModel;
  closeReason?: 'STOP' | 'TARGET' | 'TP1' | 'TP2' | 'TP3' | 'TIME_EXIT' | 'CLOSED_OTHER';
  closedAt?: number;
  exitPrice?: number;
  realizedNet?: number;
  realizedCurrency?: string;
}
