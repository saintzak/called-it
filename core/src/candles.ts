export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const SOL_USDC_BENCHMARK_POOL = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';

/**
 * [timestampSec, open, high, low, close, volume]
 */
export type OhlcvTuple = readonly [number, number, number, number, number, number];
export type CandleResolution = '1m' | '1h';

export function chooseCallResolution(horizonSec: number): CandleResolution {
  return horizonSec <= 14_400 ? '1m' : '1h';
}

export interface NormalizedCandle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CandleWindowSelection {
  status: 'closed' | 'open' | 'unscorable';
  reason?: 'missing_entry_candle' | 'missing_exit_candle' | 'invalid_price' | 'dead_pool';
  candleResolution: CandleResolution;
  entryPrice: number | null;
  entryTs: number | null;
  entryStale: boolean;
  entryStaleSec: number;
  exitPrice: number | null;
  exitTs: number | null;
  maxPrice: number | null;
  minPrice: number | null;
}

export function normalizeCandles(tuples: readonly OhlcvTuple[]): NormalizedCandle[] {
  const byTs = new Map<number, NormalizedCandle>();
  for (const row of tuples) {
    const [ts, open, high, low, close, volume] = row;
    if (
      !Number.isFinite(ts) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      close <= 0
    ) {
      continue;
    }
    byTs.set(ts, { ts, open, high, low, close, volume: Number.isFinite(volume) ? volume : 0 });
  }
  return Array.from(byTs.values()).sort((a, b) => a.ts - b.ts);
}

/**
 * Select deterministic entry and exit candles with zero future lookahead.
 * Entry rule: open of the first candle with ts >= blockTime (within maxForwardGapSec).
 * Fallback if no candle starts right after blockTime: close of last candle strictly before blockTime (flagged stale if > 300s).
 * Exit rule: close of the last candle whose close completes at or before horizonEnd (ts + periodSec <= horizonEnd).
 */
export function selectCandleWindow(params: {
  candles: readonly NormalizedCandle[];
  resolution: CandleResolution;
  blockTime: number;
  horizonSec: number;
  nowSec: number;
  isDeadPool?: boolean;
}): CandleWindowSelection {
  const { candles, resolution, blockTime, horizonSec, nowSec, isDeadPool = false } = params;
  const periodSec = resolution === '1m' ? 60 : 3600;
  const maxForwardGapSec = resolution === '1m' ? 900 : 7200;
  const maxBackwardGapSec = resolution === '1m' ? 3600 : 21600;
  const maxExitGapSec = resolution === '1m' ? 1800 : 14400;
  const horizonEnd = blockTime + horizonSec;

  if (candles.length === 0) {
    return {
      status: 'unscorable',
      reason: isDeadPool ? 'dead_pool' : 'missing_entry_candle',
      candleResolution: resolution,
      entryPrice: null,
      entryTs: null,
      entryStale: false,
      entryStaleSec: 0,
      exitPrice: null,
      exitTs: null,
      maxPrice: null,
      minPrice: null,
    };
  }

  let forwardEntry: NormalizedCandle | null = null;
  let backwardEntry: NormalizedCandle | null = null;

  for (const c of candles) {
    if (c.ts < blockTime) {
      if (c.ts + periodSec <= blockTime) {
        backwardEntry = c;
      }
    } else {
      forwardEntry = c;
      break;
    }
  }

  let entryPrice: number | null = null;
  let entryTs: number | null = null;
  let entryStale = false;
  let entryStaleSec = 0;

  if (forwardEntry && forwardEntry.ts - blockTime <= maxForwardGapSec) {
    entryPrice = forwardEntry.open;
    entryTs = forwardEntry.ts;
    entryStaleSec = 0;
    entryStale = false;
  } else if (backwardEntry && blockTime - (backwardEntry.ts + periodSec) <= maxBackwardGapSec) {
    entryPrice = backwardEntry.close;
    entryTs = backwardEntry.ts;
    entryStaleSec = blockTime - (backwardEntry.ts + periodSec);
    entryStale = entryStaleSec > 300;
  }

  if (entryPrice === null || entryTs === null || entryPrice <= 0) {
    return {
      status: 'unscorable',
      reason: isDeadPool ? 'dead_pool' : 'missing_entry_candle',
      candleResolution: resolution,
      entryPrice: null,
      entryTs: null,
      entryStale: false,
      entryStaleSec: 0,
      exitPrice: null,
      exitTs: null,
      maxPrice: null,
      minPrice: null,
    };
  }

  if (nowSec < horizonEnd) {
    let maxPrice: number | null = null;
    let minPrice: number | null = null;
    for (const c of candles) {
      if (c.ts >= entryTs && c.ts <= nowSec) {
        maxPrice = maxPrice === null ? c.high : Math.max(maxPrice, c.high);
        minPrice = minPrice === null ? c.low : Math.min(minPrice, c.low);
      }
    }
    return {
      status: 'open',
      candleResolution: resolution,
      entryPrice,
      entryTs,
      entryStale,
      entryStaleSec,
      exitPrice: null,
      exitTs: null,
      maxPrice,
      minPrice,
    };
  }

  let exitCandle: NormalizedCandle | null = null;
  for (const c of candles) {
    if (c.ts >= entryTs && c.ts + periodSec <= horizonEnd) {
      exitCandle = c;
    }
  }

  // Allow exact single-candle boundary when entryTs === forwardEntry and horizon fits >= 1 period
  if (!exitCandle || horizonEnd - (exitCandle.ts + periodSec) > maxExitGapSec) {
    return {
      status: 'unscorable',
      reason: isDeadPool ? 'dead_pool' : 'missing_exit_candle',
      candleResolution: resolution,
      entryPrice,
      entryTs,
      entryStale,
      entryStaleSec,
      exitPrice: null,
      exitTs: null,
      maxPrice: null,
      minPrice: null,
    };
  }

  let maxPrice = exitCandle.high;
  let minPrice = exitCandle.low;
  for (const c of candles) {
    if (c.ts >= entryTs && c.ts <= exitCandle.ts) {
      maxPrice = Math.max(maxPrice, c.high);
      minPrice = Math.min(minPrice, c.low);
    }
  }

  return {
    status: 'closed',
    candleResolution: resolution,
    entryPrice,
    entryTs,
    entryStale,
    entryStaleSec,
    exitPrice: exitCandle.close,
    exitTs: exitCandle.ts,
    maxPrice,
    minPrice,
  };
}
