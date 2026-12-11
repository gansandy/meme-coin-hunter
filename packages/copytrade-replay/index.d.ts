/** Leader event: [unixSec, 'buy' | 'sell' | 'transferOut', tokenAmount, price?] */
export type LeaderEvent = [number, 'buy' | 'sell' | 'transferOut', number, number?];
/** Candle: [unixSec, high, low, close, volumeUSD?] */
export type Candle = [number, number, number, number, number?];

export interface Entry {
  /** Copy entry time (unix seconds). */
  t0: number;
  /** Your realistic entry price (include same-second copier slippage). */
  E: number;
  /** Leader's own entry price (used by replayRetrace; defaults to E). */
  leaderEntry?: number;
  /** Leader activity, chronological. */
  ev?: LeaderEvent[];
  /** Price candles after entry. */
  c?: Candle[];
}

export interface RetraceConfig {
  maxWaitSec?: number;            // default 600
  targetRatio?: number;           // enter when price <= leaderEntry * targetRatio (default 1.05)
  minSpikeRatio?: number;         // price must first reach leaderEntry * minSpikeRatio (default 1.15)
  requireLeaderStillHolding?: boolean; // default true
  minLeaderHoldFraction?: number; // default 0.5
  minCandleVolUSD?: number;       // default 0
  entrySlippagePct?: number;      // default 0.02
}

export interface ReplayConfig {
  positionUSD?: number;   // default 15
  endTime?: number;       // default t0 + 86400
  buyFeePct?: number;     // default 0
  sellFeePct?: number;    // default 0.02
  buyFixedUSD?: number;   // default 0
  sellFixedUSD?: number;  // default 0
  /** Stop loss as a price ratio of entry, e.g. 0.7 = -30 %. 0 = no stop. */
  sl?: number;
  stopSlippagePct?: number; // default 0.03
  /** Take-profit ladder: [priceRatio, fractionOfRemaining], ascending. */
  tps?: [number, number][];
  /** Sell the same fraction as the leader when the leader sells. */
  follow?: boolean;
  candleMode?: 'close' | 'ohlc-stop-first';
  retrace?: RetraceConfig;
}

export interface Action { reason: string; time: number; fractionOfInitial: number; priceRatio: number; proceeds: number; }

export interface ReplayResult {
  positionUSD: number; endTime: number; cashFlow: number; openFraction: number;
  lastPrice: number; lastPriceTime: number; markedLiquidation: number;
  pnlIncludingMark: number; closed: boolean; actions: Action[]; warnings: string[];
  evidence: 'offline_hypothetical_not_actual_execution';
}

export interface RetraceResult extends Partial<ReplayResult> {
  entered: boolean; skipReason: string | null; pnlIncludingMark: number;
  entryTime?: number; entryPrice?: number; waitSec?: number; leaderHoldFracAtEntry?: number | null;
}

export interface PeriodResult {
  start: number; endExclusive: number; count: number; enteredCount: number; skippedCount: number;
  skipReasons: Record<string, number>; pnlIncludingMark: number; closed: number; open: number;
  maxLossStreak: number; rows: RetraceResult[];
}

export function replay(entry: Entry, cfg?: ReplayConfig): ReplayResult;
export function replayRetrace(entry: Entry, cfg?: ReplayConfig): RetraceResult;
export function evaluateTwoPeriods(
  entries: Entry[], cfg: ReplayConfig, periods: { start: number; split: number; end: number },
): { periods: [PeriodResult, PeriodResult]; positiveBoth: boolean; warning: string };
