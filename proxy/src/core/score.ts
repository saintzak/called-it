import {
  type CandleResolution,
  type NormalizedCandle,
  type OhlcvTuple,
  normalizeCandles,
  selectCandleWindow,
} from './candles.js';
import { detectHedgedCalls } from './flags.js';
import { type CallMemoPayload, decodeCallMemo } from './memo.js';
import { type WilsonInterval, wilsonInterval } from './stats.js';

export interface OnchainTxRecord {
  signature: string;
  blockTime: number;
  err: unknown | null;
  signers: readonly string[];
  memos: readonly string[];
}

export interface VerifiedCallRecord {
  signature: string;
  blockTime: number;
  caller: string;
  memoRaw: string;
  payload: CallMemoPayload;
}

export interface VerifiedHistoryResult {
  wallet: string;
  calls: VerifiedCallRecord[];
  spoofedDroppedCount: number;
}

/**
 * Filter parsed transactions so ONLY calls where targetWallet is an actual transaction signer
 * and a valid ci1 Memo v2 exists are accepted. Non-signer spoofed transactions are counted and dropped.
 */
export function filterSignerVerifiedCalls(
  txs: readonly OnchainTxRecord[],
  targetWallet: string
): VerifiedHistoryResult {
  const calls: VerifiedCallRecord[] = [];
  const seenSigs = new Set<string>();
  let spoofedDroppedCount = 0;

  for (const tx of txs) {
    if (tx.err !== null && tx.err !== undefined) continue;
    if (!Number.isFinite(tx.blockTime) || tx.blockTime <= 0) continue;
    if (seenSigs.has(tx.signature)) continue;

    let decoded: CallMemoPayload | null = null;
    let rawMemo = '';
    for (const m of tx.memos) {
      const parsed = decodeCallMemo(m);
      if (parsed) {
        decoded = parsed;
        rawMemo = m;
        break;
      }
    }
    if (!decoded) continue;

    const isSigner = tx.signers.includes(targetWallet);
    if (!isSigner) {
      spoofedDroppedCount += 1;
      continue;
    }

    seenSigs.add(tx.signature);
    calls.push({
      signature: tx.signature,
      blockTime: tx.blockTime,
      caller: targetWallet,
      memoRaw: rawMemo,
      payload: decoded,
    });
  }

  calls.sort((a, b) => b.blockTime - a.blockTime);
  return { wallet: targetWallet, calls, spoofedDroppedCount };
}

export interface CandleSeriesBundle {
  resolution: CandleResolution;
  tuples: readonly OhlcvTuple[];
  isDeadPool?: boolean;
}

export type CallStatus = 'closed' | 'open' | 'unscorable' | 'dead_pool';

export interface ScoredCall {
  signature: string;
  blockTime: number;
  horizonEnd: number;
  payload: CallMemoPayload;
  status: CallStatus;
  reason?: string;
  candleResolution: CandleResolution;
  entryPrice: number | null;
  entryTs: number | null;
  entryStale: boolean;
  entryStaleSec: number;
  exitPrice: number | null;
  exitTs: number | null;
  livePrice: number | null;
  tokenReturn: number | null;
  directionalReturn: number | null;
  solReturn: number | null;
  solEntryTs: number | null;
  solExitTs: number | null;
  alphaVsSol: number | null;
  beatSol: boolean | null;
  bestReturn: number | null;
  worstReturn: number | null;
  hedged: boolean;
}

export interface PortfolioScoreSummary {
  wallet: string;
  totalCalls: number;
  closedCalls: number;
  openCalls: number;
  unscorableCalls: number;
  deadPoolCalls: number;
  hedgedCalls: number;
  hedgedExcludedCount: number;
  spoofedDroppedCount: number;
  beatSolCount: number;
  positiveReturnCount: number;
  wilsonVsSol: WilsonInterval;
  meanAlphaVsSol: number | null;
  calls: ScoredCall[];
}

function directionalReturn(rawReturn: number, dir: 'U' | 'D'): number {
  return dir === 'U' ? rawReturn : -rawReturn;
}

function alignBenchmarkWindow(
  solCandles: readonly NormalizedCandle[],
  entryTs: number,
  exitTs: number,
  periodSec: number,
  nowSec: number
): { entryPrice: number; exitPrice: number; entryTs: number; exitTs: number } | null {
  let solEntry = solCandles.find((c) => c.ts === entryTs);
  if (!solEntry) {
    const entryCandidates = solCandles
      .filter((c) => Math.abs(c.ts - entryTs) <= periodSec)
      .sort((a, b) => {
        const diff = Math.abs(a.ts - entryTs) - Math.abs(b.ts - entryTs);
        if (diff !== 0) return diff;
        return (b.ts >= entryTs ? 1 : 0) - (a.ts >= entryTs ? 1 : 0);
      });
    solEntry = entryCandidates[0];
  }

  const closedSol = solCandles.filter((c) => c.ts + periodSec <= nowSec);
  let solExit = closedSol.find((c) => c.ts === exitTs);
  if (!solExit) {
    const exitCandidates = closedSol
      .filter((c) => Math.abs(c.ts - exitTs) <= periodSec)
      .sort((a, b) => {
        const diff = Math.abs(a.ts - exitTs) - Math.abs(b.ts - exitTs);
        if (diff !== 0) return diff;
        return (b.ts <= exitTs ? 1 : 0) - (a.ts <= exitTs ? 1 : 0);
      });
    solExit = exitCandidates[0];
  }

  if (!solEntry || !solExit || solEntry.open <= 0 || solExit.close <= 0 || solEntry.ts > solExit.ts) {
    return null;
  }

  return {
    entryPrice: solEntry.open,
    exitPrice: solExit.close,
    entryTs: solEntry.ts,
    exitTs: solExit.ts,
  };
}

export function scoreCall(params: {
  call: VerifiedCallRecord;
  tokenBundle: CandleSeriesBundle | undefined;
  solCandles: readonly NormalizedCandle[];
  solResolution: CandleResolution;
  livePriceUsd: number | null;
  nowSec: number;
  hedged: boolean;
}): ScoredCall {
  const { call, tokenBundle, solCandles, solResolution, livePriceUsd, nowSec, hedged } = params;
  const { payload, blockTime, signature } = call;
  const horizonEnd = blockTime + payload.horizonSec;

  const resolution: CandleResolution = tokenBundle?.resolution ?? '1m';
  const normalized = tokenBundle ? normalizeCandles(tokenBundle.tuples) : [];

  const win = selectCandleWindow({
    candles: normalized,
    resolution,
    blockTime,
    horizonSec: payload.horizonSec,
    nowSec,
    isDeadPool: tokenBundle?.isDeadPool ?? false,
  });

  if (win.status === 'unscorable') {
    return {
      signature,
      blockTime,
      horizonEnd,
      payload,
      status: win.reason === 'dead_pool' ? 'dead_pool' : 'unscorable',
      reason: win.reason,
      candleResolution: win.candleResolution,
      entryPrice: win.entryPrice,
      entryTs: win.entryTs,
      entryStale: win.entryStale,
      entryStaleSec: win.entryStaleSec,
      exitPrice: null,
      exitTs: null,
      livePrice: livePriceUsd,
      tokenReturn: null,
      directionalReturn: null,
      solReturn: null,
      solEntryTs: null,
      solExitTs: null,
      alphaVsSol: null,
      beatSol: null,
      bestReturn: null,
      worstReturn: null,
      hedged,
    };
  }

  const entryPrice = win.entryPrice!;

  if (win.status === 'open') {
    const rawMtm =
      livePriceUsd !== null && Number.isFinite(livePriceUsd) && livePriceUsd > 0
        ? (livePriceUsd - entryPrice) / entryPrice
        : null;
    const dirMtm = rawMtm !== null ? directionalReturn(rawMtm, payload.direction) : null;
    return {
      signature,
      blockTime,
      horizonEnd,
      payload,
      status: 'open',
      candleResolution: win.candleResolution,
      entryPrice,
      entryTs: win.entryTs,
      entryStale: win.entryStale,
      entryStaleSec: win.entryStaleSec,
      exitPrice: null,
      exitTs: null,
      livePrice: livePriceUsd,
      tokenReturn: rawMtm,
      directionalReturn: dirMtm,
      solReturn: null,
      solEntryTs: null,
      solExitTs: null,
      alphaVsSol: null,
      beatSol: null,
      bestReturn:
        win.maxPrice !== null
          ? payload.direction === 'U'
            ? (win.maxPrice - entryPrice) / entryPrice
            : (entryPrice - (win.minPrice ?? entryPrice)) / entryPrice
          : null,
      worstReturn:
        win.minPrice !== null
          ? payload.direction === 'U'
            ? (win.minPrice - entryPrice) / entryPrice
            : (entryPrice - (win.maxPrice ?? entryPrice)) / entryPrice
          : null,
      hedged,
    };
  }

  const exitPrice = win.exitPrice!;
  const rawRet = (exitPrice - entryPrice) / entryPrice;
  const dirRet = directionalReturn(rawRet, payload.direction);

  let solRet: number | null = null;
  let solEntryTs: number | null = null;
  let solExitTs: number | null = null;
  let alphaVsSol: number | null = null;
  let beatSol: boolean | null = null;
  if (
    win.entryTs !== null &&
    win.exitTs !== null &&
    solResolution === win.candleResolution
  ) {
    const periodSec = win.candleResolution === '1m' ? 60 : 3600;
    const aligned = alignBenchmarkWindow(solCandles, win.entryTs, win.exitTs, periodSec, nowSec);
    if (aligned) {
      solRet = (aligned.exitPrice - aligned.entryPrice) / aligned.entryPrice;
      solEntryTs = aligned.entryTs;
      solExitTs = aligned.exitTs;
      const sign = payload.direction === 'U' ? 1 : -1;
      alphaVsSol = sign * (rawRet - solRet);
      beatSol = alphaVsSol > 0;
    }
  }

  const bestReturn =
    win.maxPrice !== null && win.minPrice !== null
      ? payload.direction === 'U'
        ? (win.maxPrice - entryPrice) / entryPrice
        : (entryPrice - win.minPrice) / entryPrice
      : null;

  const worstReturn =
    win.maxPrice !== null && win.minPrice !== null
      ? payload.direction === 'U'
        ? (win.minPrice - entryPrice) / entryPrice
        : (entryPrice - win.maxPrice) / entryPrice
      : null;

  return {
    signature,
    blockTime,
    horizonEnd,
    payload,
    status: 'closed',
    candleResolution: win.candleResolution,
    entryPrice,
    entryTs: win.entryTs,
    entryStale: win.entryStale,
    entryStaleSec: win.entryStaleSec,
    exitPrice,
    exitTs: win.exitTs,
    livePrice: livePriceUsd,
    tokenReturn: rawRet,
    directionalReturn: dirRet,
    solReturn: solRet,
    solEntryTs,
    solExitTs,
    alphaVsSol,
    beatSol,
    bestReturn,
    worstReturn,
    hedged,
  };
}

export function scorePortfolio(params: {
  wallet: string;
  calls: readonly VerifiedCallRecord[];
  spoofedDroppedCount: number;
  candlesByPool: Readonly<Record<string, CandleSeriesBundle>>;
  candlesBySignature?: Readonly<Record<string, CandleSeriesBundle>>;
  solBundle: CandleSeriesBundle;
  solBundlesBySignature?: Readonly<Record<string, CandleSeriesBundle>>;
  livePricesByMint: Readonly<Record<string, number>>;
  nowSec: number;
}): PortfolioScoreSummary {
  const {
    wallet,
    calls,
    spoofedDroppedCount,
    candlesByPool,
    candlesBySignature,
    solBundle,
    solBundlesBySignature,
    livePricesByMint,
    nowSec,
  } = params;
  const defaultSolCandles = normalizeCandles(solBundle.tuples);
  const solNormCache = new WeakMap<CandleSeriesBundle, NormalizedCandle[]>();

  const hedgedSet = detectHedgedCalls(
    calls.map((c) => ({
      signature: c.signature,
      mint: c.payload.mint,
      direction: c.payload.direction,
      blockTime: c.blockTime,
      horizonSec: c.payload.horizonSec,
    }))
  );

  const scored = calls.map((call) => {
    const tokenBundle = candlesBySignature?.[call.signature] ?? candlesByPool[call.payload.pool];
    const callSolBundle = solBundlesBySignature?.[call.signature] ?? solBundle;
    let callSolCandles = defaultSolCandles;
    if (callSolBundle !== solBundle) {
      let cached = solNormCache.get(callSolBundle);
      if (!cached) {
        cached = normalizeCandles(callSolBundle.tuples);
        solNormCache.set(callSolBundle, cached);
      }
      callSolCandles = cached;
    }
    return scoreCall({
      call,
      tokenBundle,
      solCandles: callSolCandles,
      solResolution: callSolBundle.resolution,
      livePriceUsd: livePricesByMint[call.payload.mint] ?? null,
      nowSec,
      hedged: hedgedSet.has(call.signature),
    });
  });

  let closedCalls = 0;
  let openCalls = 0;
  let unscorableCalls = 0;
  let deadPoolCalls = 0;
  let hedgedCalls = 0;
  let hedgedExcludedCount = 0;
  let beatSolCount = 0;
  let positiveReturnCount = 0;
  let scoredBenchmarkedCount = 0;
  let alphaSum = 0;

  for (const s of scored) {
    if (s.hedged) hedgedCalls += 1;
    if (s.status === 'open') {
      openCalls += 1;
    } else if (s.status === 'dead_pool') {
      deadPoolCalls += 1;
      unscorableCalls += 1;
    } else if (s.status === 'unscorable') {
      unscorableCalls += 1;
    } else if (s.status === 'closed') {
      closedCalls += 1;
      if (s.hedged) {
        hedgedExcludedCount += 1;
        continue;
      }
      if ((s.directionalReturn ?? 0) > 0) positiveReturnCount += 1;
      if (s.beatSol !== null) {
        scoredBenchmarkedCount += 1;
        if (s.beatSol) beatSolCount += 1;
        if (s.alphaVsSol !== null) alphaSum += s.alphaVsSol;
      }
    }
  }

  return {
    wallet,
    totalCalls: scored.length,
    closedCalls,
    openCalls,
    unscorableCalls,
    deadPoolCalls,
    hedgedCalls,
    hedgedExcludedCount,
    spoofedDroppedCount,
    beatSolCount,
    positiveReturnCount,
    wilsonVsSol: wilsonInterval(beatSolCount, scoredBenchmarkedCount),
    meanAlphaVsSol: scoredBenchmarkedCount > 0 ? alphaSum / scoredBenchmarkedCount : null,
    calls: scored,
  };
}
