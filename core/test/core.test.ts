import { describe, expect, it } from 'vitest';
import {
  ALLOWED_HORIZONS,
  SOL_USDC_BENCHMARK_POOL,
  buildMintFreezeFlags,
  buildVerdict,
  chooseCallResolution,
  decodeCallMemo,
  detectHedgedCalls,
  encodeCallMemo,
  filterSignerVerifiedCalls,
  isValidSolanaAddress,
  normalizeCandles,
  parseProfileInput,
  parseTokenIntake,
  scorePortfolio,
  selectCandleWindow,
  wilsonInterval,
  type OhlcvTuple,
  type OnchainTxRecord,
} from '../src/index.js';

const BONK_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const BONK_POOL = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
const CALLER_WALLET = 'G4RZ1nZYUX4DvwhAqHesRXx7LDSeH5943wJpYSmpFx4u';
const ATTACKER_WALLET = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';

describe('base58 & memo ci1', () => {
  it('validates real Solana addresses and rejects garbage', () => {
    expect(isValidSolanaAddress(BONK_MINT)).toBe(true);
    expect(isValidSolanaAddress(SOL_USDC_BENCHMARK_POOL)).toBe(true);
    expect(isValidSolanaAddress('not-a-solana-address')).toBe(false);
    expect(isValidSolanaAddress('0OIl1111111111111111111111111111111')).toBe(false);
    expect(isValidSolanaAddress('short')).toBe(false);
  });

  it('round-trips a full ci1 memo and fits well within Memo v2 limit', () => {
    const memo = encodeCallMemo({
      mint: BONK_MINT,
      pool: BONK_POOL,
      direction: 'U',
      horizonSec: 86400,
      snapshot: {
        liquidityUsd: 181588,
        poolAgeHours: 5424,
        buySellRatio: 0.63,
        top10Pct: 40.4,
        mintFreeze: buildMintFreezeFlags(false, false),
      },
    });
    expect(memo).toBe(
      `ci1|m=${BONK_MINT}|p=${BONK_POOL}|d=U|h=86400|liq=181588|age=5424h|bs=0.63|t10=40.4|mf=00`
    );
    expect(new TextEncoder().encode(memo).length).toBeLessThanOrEqual(256);

    const decoded = decodeCallMemo(memo);
    expect(decoded).toEqual({
      version: 'ci1',
      mint: BONK_MINT,
      pool: BONK_POOL,
      direction: 'U',
      horizonSec: 86400,
      snapshot: {
        liquidityUsd: 181588,
        poolAgeHours: 5424,
        buySellRatio: 0.63,
        top10Pct: 40.4,
        mintFreeze: '00',
      },
    });
  });

  it('handles missing snapshot values via dashes and rejects malformed memos', () => {
    const minimal = encodeCallMemo({
      mint: BONK_MINT,
      pool: BONK_POOL,
      direction: 'D',
      horizonSec: 900,
    });
    expect(decodeCallMemo(minimal)?.snapshot).toEqual({
      liquidityUsd: null,
      poolAgeHours: null,
      buySellRatio: null,
      top10Pct: null,
      mintFreeze: null,
    });

    for (const h of ALLOWED_HORIZONS) {
      const m = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'U', horizonSec: h });
      expect(decodeCallMemo(m)?.horizonSec).toBe(h);
    }

    expect(decodeCallMemo(`ci2|m=${BONK_MINT}|p=${BONK_POOL}|d=U|h=900`)).toBeNull();
    expect(decodeCallMemo(`ci1|m=bad|p=${BONK_POOL}|d=U|h=900`)).toBeNull();
    expect(decodeCallMemo(`ci1|m=${BONK_MINT}|p=${BONK_POOL}|d=X|h=900`)).toBeNull();
    expect(decodeCallMemo(`ci1|m=${BONK_MINT}|p=${BONK_POOL}|d=U|h=1234`)).toBeNull();
    expect(decodeCallMemo(`ci1|m=${BONK_MINT}|p=${BONK_POOL}|d=U|h=900|d=D`)).toBeNull();
  });
});

describe('intake parser', () => {
  it('extracts GeckoTerminal, DexScreener, pump.fun, Birdeye, solana:, and bare addresses', () => {
    expect(
      parseTokenIntake(`Check this pool out!! https://www.geckoterminal.com/solana/pools/${BONK_POOL}?utm_source=x`)
    ).toEqual({ kind: 'pool', address: BONK_POOL, source: 'geckoterminal' });

    expect(parseTokenIntake(`https://geckoterminal.com/en/solana/tokens/${BONK_MINT}`)).toEqual({
      kind: 'mint',
      address: BONK_MINT,
      source: 'geckoterminal',
    });

    expect(parseTokenIntake(`https://dexscreener.com/solana/${BONK_POOL}`)).toEqual({
      kind: 'pool',
      address: BONK_POOL,
      source: 'dexscreener',
    });

    expect(parseTokenIntake(`https://pump.fun/coin/${BONK_MINT}`)).toEqual({
      kind: 'mint',
      address: BONK_MINT,
      source: 'pumpfun',
    });

    expect(parseTokenIntake(`https://birdeye.so/token/${BONK_MINT}?chain=solana`)).toEqual({
      kind: 'mint',
      address: BONK_MINT,
      source: 'birdeye',
    });

    expect(parseTokenIntake(`solana:${CALLER_WALLET}?spl-token=${BONK_MINT}`)).toEqual({
      kind: 'mint',
      address: BONK_MINT,
      source: 'solana_uri',
    });

    expect(parseTokenIntake(`gm alpha CA: ${BONK_MINT} send it`)).toEqual({
      kind: 'wallet_or_mint',
      address: BONK_MINT,
      source: 'raw_address',
    });

    expect(parseTokenIntake('nothing valid here')).toBeNull();
  });

  it('parses profile QR and .skr domains', () => {
    expect(parseProfileInput(`calledit:///audit?addr=${CALLER_WALLET}`)).toEqual({
      addressOrDomain: CALLER_WALLET,
      isDomain: false,
      source: 'calledit_qr',
    });
    expect(parseProfileInput(`calledit:caller:${CALLER_WALLET}`)).toEqual({
      addressOrDomain: CALLER_WALLET,
      isDomain: false,
      source: 'calledit_qr',
    });
    expect(parseProfileInput('SaintZak.skr')).toEqual({
      addressOrDomain: 'saintzak.skr',
      isDomain: true,
      source: 'skr_domain',
    });
  });
});

describe('candles & no-lookahead rules', () => {
  it('picks open of next candle after blockTime (never enclosing candle close)', () => {
    const tuples: OhlcvTuple[] = [
      [1000, 1.0, 1.9, 0.9, 1.8, 100], // encloses blockTime=1020; close=1.8 must NOT be used
      [1060, 1.15, 1.25, 1.1, 1.2, 80], // first candle with ts >= 1020 -> open 1.15
      [1900, 1.2, 1.5, 1.18, 1.45, 90], // ends at 1960 <= horizonEnd(1920)? NO: 1900+60=1960 > 1920!
      [1840, 1.25, 1.4, 1.2, 1.38, 75], // ends at 1900 <= 1920 -> close 1.38
    ];
    const res = selectCandleWindow({
      candles: normalizeCandles(tuples),
      resolution: '1m',
      blockTime: 1020,
      horizonSec: 900, // horizonEnd = 1920
      nowSec: 2500,
    });
    expect(res.status).toBe('closed');
    expect(res.entryPrice).toBe(1.15);
    expect(res.entryTs).toBe(1060);
    expect(res.entryStale).toBe(false);
    expect(res.exitPrice).toBe(1.38);
    expect(res.exitTs).toBe(1840);
    expect(res.maxPrice).toBe(1.4);
    expect(res.minPrice).toBe(1.1);
  });

  it('flags stale backward entry when no forward trade occurs within gap', () => {
    const tuples: OhlcvTuple[] = [
      [1000, 0.5, 0.55, 0.48, 0.52, 10], // 900s before blockTime=1900 (>300s stale)
      [3200, 0.6, 0.65, 0.58, 0.61, 20], // 1300s after blockTime=1900 (>900s forward cap)
      [5440, 0.61, 0.66, 0.59, 0.64, 30], // ends at 5500 <= 1900+3600
    ];
    const res = selectCandleWindow({
      candles: normalizeCandles(tuples),
      resolution: '1m',
      blockTime: 1900,
      horizonSec: 3600,
      nowSec: 6000,
    });
    expect(res.status).toBe('closed');
    expect(res.entryPrice).toBe(0.52);
    expect(res.entryStale).toBe(true);
    expect(res.entryStaleSec).toBe(840);
    expect(res.exitPrice).toBe(0.64);
  });

  it('ignores an in-progress candle whose ts < blockTime < ts + periodSec for backward fallback', () => {
    const tuples: OhlcvTuple[] = [
      [1860, 0.5, 0.9, 0.45, 0.88, 50], // closes at 1920 > blockTime(1900) -> MUST NOT be used!
      [5440, 0.61, 0.66, 0.59, 0.64, 30],
    ];
    const res = selectCandleWindow({
      candles: normalizeCandles(tuples),
      resolution: '1m',
      blockTime: 1900,
      horizonSec: 3600,
      nowSec: 6000,
    });
    expect(res.status).toBe('unscorable');
    expect(res.reason).toBe('missing_entry_candle');
  });
});

describe('signer verification, scoring, hedges & Wilson CI', () => {
  it('excludes non-signer spoofed transactions and counts spoofedDroppedCount', () => {
    const validMemo = encodeCallMemo({
      mint: BONK_MINT,
      pool: BONK_POOL,
      direction: 'U',
      horizonSec: 3600,
    });
    const txs: OnchainTxRecord[] = [
      {
        signature: 'sig-real',
        blockTime: 10000,
        err: null,
        signers: [CALLER_WALLET],
        memos: [validMemo],
      },
      {
        signature: 'sig-spoofed',
        blockTime: 10060,
        err: null,
        // CALLER_WALLET is referenced in accountKeys by attacker, NOT in signers!
        signers: [ATTACKER_WALLET],
        memos: [validMemo],
      },
    ];
    const verified = filterSignerVerifiedCalls(txs, CALLER_WALLET);
    expect(verified.calls).toHaveLength(1);
    expect(verified.calls[0]?.signature).toBe('sig-real');
    expect(verified.spoofedDroppedCount).toBe(1);
  });

  it('scores quote-side token series properly, flags hedges, excludes open calls, counts dead pools', () => {
    const memoUp = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'U', horizonSec: 3600 });
    const memoDown = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'D', horizonSec: 3600 });
    const deadPoolAddr = '7Bqxw8DRkHJc1iGcxbXJFqH9NPtJABetRSFQJsPEYaJp';
    const memoDead = encodeCallMemo({ mint: BONK_MINT, pool: deadPoolAddr, direction: 'U', horizonSec: 900 });
    const memoOpen = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'U', horizonSec: 86400 });

    const calls = filterSignerVerifiedCalls(
      [
        { signature: 'c1-up', blockTime: 10000, err: null, signers: [CALLER_WALLET], memos: [memoUp] },
        { signature: 'c2-down-hedge', blockTime: 11800, err: null, signers: [CALLER_WALLET], memos: [memoDown] },
        { signature: 'c3-dead', blockTime: 16000, err: null, signers: [CALLER_WALLET], memos: [memoDead] },
        { signature: 'c4-open', blockTime: 50000, err: null, signers: [CALLER_WALLET], memos: [memoOpen] },
      ],
      CALLER_WALLET
    );

    const tokenCandles: OhlcvTuple[] = [
      // c1-up: 10000 -> 13600: token goes 0.000010 -> 0.000012 (+20%)
      [10000, 0.00001, 0.000011, 0.0000095, 0.0000105, 500],
      [13540, 0.0000118, 0.0000122, 0.0000115, 0.000012, 600],
      // c2-down-hedge: 11800 -> 15400: token goes 0.000011 -> 0.000013 (+18.18% -> D return = -18.18%)
      [11800, 0.000011, 0.0000112, 0.0000108, 0.0000111, 400],
      [15340, 0.0000128, 0.0000131, 0.0000127, 0.000013, 450],
      // c4-open: 50000 -> open at nowSec=60000
      [50000, 0.00002, 0.000025, 0.000019, 0.000021, 900],
    ];

    const solCandles: OhlcvTuple[] = [
      // SOL drops -5% in c1 window (150 -> 142.5) and flat in c2 (145 -> 145)
      [10000, 150, 151, 148, 149, 1000],
      [13540, 143, 144, 142, 142.5, 1000],
      [11800, 145, 146, 144, 145, 1000],
      [15340, 145, 145.5, 144.5, 145, 1000],
      [50000, 140, 142, 139, 141, 1000],
    ];

    const summary = scorePortfolio({
      wallet: CALLER_WALLET,
      calls: calls.calls,
      spoofedDroppedCount: calls.spoofedDroppedCount,
      candlesByPool: {
        [BONK_POOL]: { resolution: '1m', tuples: tokenCandles },
        [deadPoolAddr]: { resolution: '1m', tuples: [], isDeadPool: true },
      },
      solBundle: { resolution: '1m', tuples: solCandles },
      livePricesByMint: { [BONK_MINT]: 0.000024 },
      nowSec: 60000,
    });

    expect(summary.totalCalls).toBe(4);
    expect(summary.closedCalls).toBe(2);
    expect(summary.openCalls).toBe(1);
    expect(summary.deadPoolCalls).toBe(1);
    expect(summary.unscorableCalls).toBe(1);
    expect(summary.hedgedCalls).toBe(2);
    expect(summary.hedgedExcludedCount).toBe(2);
    expect(summary.beatSolCount).toBe(0);
    expect(summary.wilsonVsSol.n).toBe(0);

    const c1 = summary.calls.find((c) => c.signature === 'c1-up')!;
    expect(c1.directionalReturn).toBeCloseTo(0.2, 6);
    expect(c1.solReturn).toBeCloseTo(-0.05, 6);
    expect(c1.alphaVsSol).toBeCloseTo(0.25, 6);
    expect(c1.beatSol).toBe(true);
    expect(c1.hedged).toBe(true);

    const c4 = summary.calls.find((c) => c.signature === 'c4-open')!;
    expect(c4.status).toBe('open');
    expect(c4.directionalReturn).toBeCloseTo(0.2, 6);

    const verdict = buildVerdict(summary, 'self');
    expect(verdict.flagsSummary).toContain('2 hedged (2 excluded)');
    expect(verdict.flagsSummary).toContain('1 unscorable/dead');
    expect(verdict.explanation).toContain('excluded');
  });

  it('matches reference Wilson 95% CI and non-overlapping hedge boundary', () => {
    const ci = wilsonInterval(3, 9);
    expect(ci.center).toBeCloseTo(1 / 3, 4);
    expect(ci.low).toBeCloseTo(0.1206, 3);
    expect(ci.high).toBeCloseTo(0.6457, 3);

    const nonOverlap = detectHedgedCalls([
      { signature: 'a', mint: BONK_MINT, direction: 'U', blockTime: 1000, horizonSec: 900 },
      { signature: 'b', mint: BONK_MINT, direction: 'D', blockTime: 1900, horizonSec: 900 },
    ]);
    expect(nonOverlap.size).toBe(0);
  });

  it('scores DOWN calls in a falling market using sign * (tokenRet - solRet)', () => {
    const memoDown = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'D', horizonSec: 3600 });
    const verified = filterSignerVerifiedCalls(
      [{ signature: 'c-down-drop', blockTime: 10000, err: null, signers: [CALLER_WALLET], memos: [memoDown] }],
      CALLER_WALLET
    );
    // Token drops -5% (1.0 -> 0.95) while SOL drops -10% (100 -> 90). DOWN call outperformed SOL? NO: alpha = -1 * (-0.05 - (-0.10)) = -0.05
    const tokenCandles: OhlcvTuple[] = [
      [10000, 1.0, 1.02, 0.99, 1.0, 100],
      [13540, 0.96, 0.97, 0.94, 0.95, 100],
    ];
    const solCandles: OhlcvTuple[] = [
      [10000, 100, 101, 99, 100, 100],
      [13540, 91, 92, 89, 90, 100],
    ];
    const summary = scorePortfolio({
      wallet: CALLER_WALLET,
      calls: verified.calls,
      spoofedDroppedCount: 0,
      candlesByPool: { [BONK_POOL]: { resolution: '1m', tuples: tokenCandles } },
      solBundle: { resolution: '1m', tuples: solCandles },
      livePricesByMint: {},
      nowSec: 20000,
    });
    const scored = summary.calls[0]!;
    expect(scored.status).toBe('closed');
    expect(scored.directionalReturn).toBeCloseTo(0.05, 6);
    expect(scored.solReturn).toBeCloseTo(-0.1, 6);
    expect(scored.alphaVsSol).toBeCloseTo(-0.05, 6);
    expect(scored.beatSol).toBe(false);
  });

  it('keeps 15m and 1h calls closed alongside a 3-day-old call via per-signature windows', () => {
    expect(chooseCallResolution(900)).toBe('1m');
    expect(chooseCallResolution(14400)).toBe('1m');
    expect(chooseCallResolution(86400)).toBe('1h');

    const nowSec = 400_000;
    const oldTs = nowSec - 3 * 86_400;
    const c15Ts = nowSec - 7_200;
    const c1hTs = nowSec - 10_800;

    const memoOld = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'U', horizonSec: 86400 });
    const memo15 = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'U', horizonSec: 900 });
    const memo1h = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'U', horizonSec: 3600 });

    const verified = filterSignerVerifiedCalls(
      [
        { signature: 'sig-old', blockTime: oldTs, err: null, signers: [CALLER_WALLET], memos: [memoOld] },
        { signature: 'sig-15m', blockTime: c15Ts, err: null, signers: [CALLER_WALLET], memos: [memo15] },
        { signature: 'sig-1h', blockTime: c1hTs, err: null, signers: [CALLER_WALLET], memos: [memo1h] },
      ],
      CALLER_WALLET
    );

    const summary = scorePortfolio({
      wallet: CALLER_WALLET,
      calls: verified.calls,
      spoofedDroppedCount: 0,
      candlesByPool: {},
      candlesBySignature: {
        'sig-old': {
          resolution: '1h',
          tuples: [
            [oldTs, 1, 1.1, 0.9, 1.0, 100],
            [oldTs + 86400 - 3600, 1.1, 1.2, 1.05, 1.15, 100],
          ],
        },
        'sig-15m': {
          resolution: '1m',
          tuples: [
            [c15Ts, 2, 2.1, 1.9, 2.0, 50],
            [c15Ts + 900 - 60, 2.1, 2.3, 2.05, 2.2, 50],
          ],
        },
        'sig-1h': {
          resolution: '1m',
          tuples: [
            [c1hTs, 3, 3.1, 2.9, 3.0, 60],
            [c1hTs + 3600 - 60, 3.2, 3.4, 3.1, 3.3, 60],
          ],
        },
      },
      solBundle: { resolution: '1m', tuples: [] },
      solBundlesBySignature: {
        'sig-old': {
          resolution: '1h',
          tuples: [
            [oldTs, 100, 102, 99, 100, 1000],
            [oldTs + 86400 - 3600, 104, 106, 103, 105, 1000],
          ],
        },
        'sig-15m': {
          resolution: '1m',
          tuples: [
            [c15Ts, 100, 101, 99, 100, 1000],
            [c15Ts + 900 - 60, 101, 103, 100, 102, 1000],
          ],
        },
        'sig-1h': {
          resolution: '1m',
          tuples: [
            [c1hTs, 100, 101, 99, 100, 1000],
            [c1hTs + 3600 - 60, 101, 103, 100, 102, 1000],
          ],
        },
      },
      livePricesByMint: {},
      nowSec,
    });

    expect(summary.closedCalls).toBe(3);
    expect(summary.unscorableCalls).toBe(0);
    for (const s of summary.calls) {
      expect(s.status).toBe('closed');
      expect(s.solReturn).not.toBeNull();
    }
  });

  it('aligns sparse altcoin candle boundaries against dense SOL benchmark candles', () => {
    const memo = encodeCallMemo({ mint: BONK_MINT, pool: BONK_POOL, direction: 'U', horizonSec: 900 });
    const blockTime = 10_000;
    const verified = filterSignerVerifiedCalls(
      [{ signature: 'sig-sparse', blockTime, err: null, signers: [CALLER_WALLET], memos: [memo] }],
      CALLER_WALLET
    );
    // Altcoin trades sparsely: first candle opens at blockTime+120 (10120), last closed ends at 10720 (blockTime+720)
    const tokenCandles: OhlcvTuple[] = [
      [10120, 1.0, 1.1, 0.98, 1.05, 50],
      [10720, 1.08, 1.12, 1.07, 1.1, 60],
    ];
    // SOL trades every minute (10020..10840): aligned benchmark should use SOL [10120 open=100] -> [10720 close=102] (+2%)
    const solCandles: OhlcvTuple[] = [
      [10020, 99, 100, 98, 99.5, 500],
      [10120, 100, 101, 99, 100.5, 500],
      [10720, 101.5, 102.5, 101, 102, 500],
      [10840, 103, 104, 102, 103.5, 500],
    ];

    const summary = scorePortfolio({
      wallet: CALLER_WALLET,
      calls: verified.calls,
      spoofedDroppedCount: 0,
      candlesByPool: { [BONK_POOL]: { resolution: '1m', tuples: tokenCandles } },
      solBundle: { resolution: '1m', tuples: solCandles },
      livePricesByMint: {},
      nowSec: 12_000,
    });

    const scored = summary.calls[0]!;
    expect(scored.status).toBe('closed');
    expect(scored.entryTs).toBe(10120);
    expect(scored.exitTs).toBe(10720);
    expect(scored.solEntryTs).toBe(10120);
    expect(scored.solExitTs).toBe(10720);
    expect(scored.tokenReturn).toBeCloseTo(0.1, 6);
    expect(scored.solReturn).toBeCloseTo(0.02, 6);
    expect(scored.alphaVsSol).toBeCloseTo(0.08, 6);
    expect(scored.beatSol).toBe(true);
    expect(summary.wilsonVsSol.n).toBe(1);
    expect(summary.beatSolCount).toBe(1);
  });

  it('excludes hedged UP/DOWN pairs from Wilson wins and sample size n', () => {
    const tokenCandles: OhlcvTuple[] = [];
    const solCandles: OhlcvTuple[] = [];
    // Monotonically rising token vs flat SOL: every UP call beats SOL, every DOWN call loses vs SOL.
    for (let ts = 1000; ts <= 40_000; ts += 60) {
      const tokenPrice = 1.0 + (ts - 1000) * 0.0001;
      tokenCandles.push([ts, tokenPrice, tokenPrice, tokenPrice, tokenPrice, 500]);
      solCandles.push([ts, 1.0, 1.0, 1.0, 1.0, 1000]);
    }

    const txs: OnchainTxRecord[] = [];
    for (let i = 0; i < 2; i += 1) {
      const bt = 1000 + i * 2000;
      txs.push({
        signature: `win-${i}`,
        blockTime: bt,
        err: null,
        signers: [CALLER_WALLET],
        memos: [
          encodeCallMemo({
            mint: BONK_MINT,
            pool: BONK_POOL,
            direction: 'U',
            horizonSec: 900,
            snapshot: { liquidityUsd: 50000, poolAgeHours: 100, buySellRatio: 1.1, top10Pct: 20, mintFreeze: '00' },
          }),
        ],
      });
    }
    for (let i = 0; i < 8; i += 1) {
      const bt = 5000 + i * 2000;
      txs.push({
        signature: `loss-${i}`,
        blockTime: bt,
        err: null,
        signers: [CALLER_WALLET],
        memos: [
          encodeCallMemo({
            mint: BONK_MINT,
            pool: BONK_POOL,
            direction: 'D',
            horizonSec: 900,
            snapshot: { liquidityUsd: 50000, poolAgeHours: 100, buySellRatio: 1.1, top10Pct: 20, mintFreeze: '00' },
          }),
        ],
      });
    }
    // 5 overlapping hedged UP/DOWN pairs (10 hedged calls) spaced clear of all unhedged calls
    for (let p = 0; p < 5; p += 1) {
      const bt = 22_000 + p * 2000;
      for (const dir of ['U', 'D'] as const) {
        txs.push({
          signature: `hedge-${p}-${dir}`,
          blockTime: dir === 'U' ? bt : bt + 60,
          err: null,
          signers: [CALLER_WALLET],
          memos: [
            encodeCallMemo({
              mint: BONK_MINT,
              pool: BONK_POOL,
              direction: dir,
              horizonSec: 900,
              snapshot: { liquidityUsd: 50000, poolAgeHours: 100, buySellRatio: 1.1, top10Pct: 20, mintFreeze: '00' },
            }),
          ],
        });
      }
    }

    const verified = filterSignerVerifiedCalls(txs, CALLER_WALLET);
    const summary = scorePortfolio({
      wallet: CALLER_WALLET,
      calls: verified.calls,
      spoofedDroppedCount: 0,
      candlesByPool: { [BONK_POOL]: { resolution: '1m', tuples: tokenCandles } },
      solBundle: { resolution: '1m', tuples: solCandles },
      livePricesByMint: {},
      nowSec: 45_000,
    });

    expect(summary.totalCalls).toBe(20);
    expect(summary.closedCalls).toBe(20);
    expect(summary.hedgedCalls).toBe(10);
    expect(summary.hedgedExcludedCount).toBe(10);
    expect(summary.wilsonVsSol.wins).toBe(2);
    expect(summary.wilsonVsSol.n).toBe(10);
    expect(summary.beatSolCount).toBe(2);

    const verdict = buildVerdict(summary, 'audit');
    expect(verdict.headline).toContain('2/10 calls');
    expect(verdict.explanation).toContain('10 hedged calls excluded from Wilson CI');
  });
});
