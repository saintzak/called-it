import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ATTRIBUTION, fetchCg } from '../../src/cg.js';
import { isValidSolanaAddress, type OhlcvTuple } from '../../src/core/index.js';
import { enforceRateLimit, handlePreflight, queryStr, sendJson } from '../../src/http.js';

interface OhlcvResp {
  data?: {
    attributes?: {
      ohlcv_list?: OhlcvTuple[];
    };
  };
  meta?: Record<string, unknown>;
}

const ALLOWED_TF = new Set(['minute', 'hour']);

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'cg-ohlcv', 60, 10_000)) return;

  const pool = queryStr(req, 'pool');
  const mint = queryStr(req, 'mint');
  const timeframe = queryStr(req, 'timeframe') || 'minute';
  const beforeStr = queryStr(req, 'before');
  const limitStr = queryStr(req, 'limit') || '240';

  if (!isValidSolanaAddress(pool) || !isValidSolanaAddress(mint)) {
    sendJson(res, 400, { error: 'Invalid pool or mint address' });
    return;
  }
  if (!ALLOWED_TF.has(timeframe)) {
    sendJson(res, 400, { error: 'timeframe must be minute or hour' });
    return;
  }
  const limit = Number(limitStr);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    sendJson(res, 400, { error: 'limit must be an integer between 1 and 1000' });
    return;
  }
  let beforeQuery = '';
  let isHistorical = false;
  if (beforeStr) {
    const beforeTs = Number(beforeStr);
    if (!Number.isInteger(beforeTs) || beforeTs <= 0) {
      sendJson(res, 400, { error: 'before must be a positive unix timestamp' });
      return;
    }
    beforeQuery = `&before_timestamp=${beforeTs}`;
    isHistorical = beforeTs < Math.floor(Date.now() / 1000) - 300;
  }

  try {
    const path = `/onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}?aggregate=1&limit=${limit}&currency=usd&token=${mint}${beforeQuery}`;
    const cg = await fetchCg<OhlcvResp>(path, {
      ttlMs: isHistorical ? 3_600_000 : 30_000,
      staleMaxMs: 86_400_000,
    });
    const candles = cg.data?.data?.attributes?.ohlcv_list ?? [];
    sendJson(
      res,
      200,
      {
        pool,
        mint,
        timeframe,
        candles,
        meta: cg.data?.meta ?? null,
        asOf: cg.asOf,
        stale: cg.stale,
        attribution: ATTRIBUTION,
      },
      isHistorical
        ? 'public, s-maxage=3600, stale-while-revalidate=86400'
        : 'public, s-maxage=30, stale-while-revalidate=300'
    );
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Failed to fetch OHLCV data',
    });
  }
}
