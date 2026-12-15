import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ATTRIBUTION, fetchCg } from '../../src/cg.js';
import {
  SOL_MINT,
  SOL_USDC_BENCHMARK_POOL,
  buildVerdict,
  chooseCallResolution,
  isValidSolanaAddress,
  scorePortfolio,
  type CandleResolution,
  type CandleSeriesBundle,
  type OhlcvTuple,
  type VerdictMode,
} from '../../src/core/index.js';
import { fetchSignerVerifiedHistory } from '../../src/history.js';
import { enforceRateLimit, handlePreflight, queryStr, sendJson } from '../../src/http.js';

interface OhlcvResp {
  data?: { attributes?: { ohlcv_list?: OhlcvTuple[] } };
}
interface SimplePriceResp {
  data?: { attributes?: { token_prices?: Record<string, string> } };
}
interface MultiTokenResp {
  data?: Array<{
    attributes?: { address?: string; symbol?: string; name?: string; image_url?: string };
  }>;
}

interface WindowFetchSpec {
  pool: string;
  mint: string;
  resolution: CandleResolution;
  beforeTs: number;
  limit: number;
  isClosed: boolean;
}

function windowFetchKey(spec: WindowFetchSpec): string {
  return `${spec.pool}|${spec.mint}|${spec.resolution}|${spec.beforeTs}|${spec.limit}`;
}

async function fetchCandleWindowBundle(spec: WindowFetchSpec): Promise<CandleSeriesBundle> {
  const tf = spec.resolution === '1m' ? 'minute' : 'hour';
  const ttlMs = spec.isClosed ? 86_400_000 : 30_000;
  const path = `/onchain/networks/solana/pools/${spec.pool}/ohlcv/${tf}?aggregate=1&before_timestamp=${spec.beforeTs}&limit=${spec.limit}&currency=usd&token=${spec.mint}`;
  try {
    const res = await fetchCg<OhlcvResp>(path, { ttlMs, staleMaxMs: 86_400_000 });
    const tuples = res.data?.data?.attributes?.ohlcv_list ?? [];
    return { resolution: spec.resolution, tuples, isDeadPool: tuples.length === 0 };
  } catch {
    return { resolution: spec.resolution, tuples: [], isDeadPool: false };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'score', 25, 10_000)) return;

  const addr = queryStr(req, 'addr');
  const modeRaw = queryStr(req, 'mode');
  const mode: VerdictMode = modeRaw === 'audit' ? 'audit' : 'self';

  if (!isValidSolanaAddress(addr)) {
    sendJson(res, 400, { error: 'Invalid Solana address' });
    return;
  }

  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const history = await fetchSignerVerifiedHistory(addr);

    if (history.calls.length === 0) {
      const emptySummary = scorePortfolio({
        wallet: addr,
        calls: [],
        spoofedDroppedCount: history.spoofedDroppedCount,
        candlesByPool: {},
        solBundle: { resolution: '1m', tuples: [] },
        livePricesByMint: {},
        nowSec,
      });
      sendJson(res, 200, {
        cluster: 'devnet',
        summary: emptySummary,
        verdict: buildVerdict(emptySummary, mode),
        tokenMeta: {},
        historyMeta: {
          scannedSigs: history.scannedSigs,
          truncated: history.truncated,
          partial: history.partial,
        },
        asOf: new Date().toISOString(),
        attribution: ATTRIBUTION,
      });
      return;
    }

    const uniqueMints = new Set<string>();
    const fetchSpecs = new Map<string, WindowFetchSpec>();
    const callKeys = new Map<string, { tokenKey: string; solKey: string }>();
    const bucketOpenBeforeTs = Math.ceil((nowSec + 300) / 300) * 300;

    for (const c of history.calls) {
      uniqueMints.add(c.payload.mint);
      const resolution = chooseCallResolution(c.payload.horizonSec);
      const periodSec = resolution === '1m' ? 60 : 3600;
      const horizonEnd = c.blockTime + c.payload.horizonSec;
      const isClosed = nowSec >= horizonEnd;
      const beforeTs = isClosed ? horizonEnd + 300 : bucketOpenBeforeTs;
      const limit = Math.min(1000, Math.max(30, Math.ceil((c.payload.horizonSec + 1800) / periodSec)));

      const tokenSpec: WindowFetchSpec = {
        pool: c.payload.pool,
        mint: c.payload.mint,
        resolution,
        beforeTs,
        limit,
        isClosed,
      };
      const solSpec: WindowFetchSpec = {
        pool: SOL_USDC_BENCHMARK_POOL,
        mint: SOL_MINT,
        resolution,
        beforeTs,
        limit,
        isClosed,
      };
      const tokenKey = windowFetchKey(tokenSpec);
      const solKey = windowFetchKey(solSpec);
      if (!fetchSpecs.has(tokenKey)) fetchSpecs.set(tokenKey, tokenSpec);
      if (!fetchSpecs.has(solKey)) fetchSpecs.set(solKey, solSpec);
      callKeys.set(c.signature, { tokenKey, solKey });
    }

    const bundleByKey = new Map<string, CandleSeriesBundle>();
    const specEntries = Array.from(fetchSpecs.entries());
    for (let i = 0; i < specEntries.length; i += 8) {
      const slice = specEntries.slice(i, i + 8);
      const bundles = await Promise.all(slice.map(([, spec]) => fetchCandleWindowBundle(spec)));
      slice.forEach(([key], idx) => {
        bundleByKey.set(key, bundles[idx]!);
      });
    }

    const candlesBySignature: Record<string, CandleSeriesBundle> = {};
    const solBundlesBySignature: Record<string, CandleSeriesBundle> = {};
    for (const c of history.calls) {
      const keys = callKeys.get(c.signature)!;
      candlesBySignature[c.signature] = bundleByKey.get(keys.tokenKey) ?? {
        resolution: chooseCallResolution(c.payload.horizonSec),
        tuples: [],
      };
      solBundlesBySignature[c.signature] = bundleByKey.get(keys.solKey) ?? {
        resolution: chooseCallResolution(c.payload.horizonSec),
        tuples: [],
      };
    }

    const mintList = Array.from(uniqueMints).slice(0, 30);
    const livePricesByMint: Record<string, number> = {};
    const tokenMeta: Record<string, { symbol: string; name: string; imageUrl: string | null }> = {};

    if (mintList.length > 0) {
      const [priceRes, multiRes] = await Promise.allSettled([
        fetchCg<SimplePriceResp>(
          `/onchain/simple/networks/solana/token_price/${mintList.slice(0, 20).join(',')}`,
          { ttlMs: 20_000 }
        ),
        fetchCg<MultiTokenResp>(
          `/onchain/networks/solana/tokens/multi/${mintList.slice(0, 20).join(',')}`,
          { ttlMs: 120_000 }
        ),
      ]);
      if (priceRes.status === 'fulfilled') {
        const tp = priceRes.value.data?.data?.attributes?.token_prices ?? {};
        for (const [m, p] of Object.entries(tp)) {
          const n = Number(p);
          if (Number.isFinite(n)) livePricesByMint[m] = n;
        }
      }
      if (multiRes.status === 'fulfilled') {
        for (const item of multiRes.value.data?.data ?? []) {
          const a = item.attributes;
          if (a?.address) {
            tokenMeta[a.address] = {
              symbol: a.symbol || a.address.slice(0, 6),
              name: a.name || a.symbol || a.address.slice(0, 6),
              imageUrl: a.image_url || null,
            };
          }
        }
      }
    }

    const summary = scorePortfolio({
      wallet: addr,
      calls: history.calls,
      spoofedDroppedCount: history.spoofedDroppedCount,
      candlesByPool: {},
      candlesBySignature,
      solBundle: { resolution: '1m', tuples: [] },
      solBundlesBySignature,
      livePricesByMint,
      nowSec,
    });

    sendJson(
      res,
      200,
      {
        cluster: 'devnet',
        summary,
        verdict: buildVerdict(summary, mode),
        tokenMeta,
        historyMeta: {
          scannedSigs: history.scannedSigs,
          truncated: history.truncated,
          partial: history.partial,
        },
        asOf: new Date().toISOString(),
        attribution: ATTRIBUTION,
      },
      history.partial ? 'no-store' : 'public, s-maxage=30, stale-while-revalidate=120'
    );
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Failed to score caller history',
    });
  }
}
