import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ATTRIBUTION, fetchCg } from '../../src/cg.js';
import { isValidSolanaAddress } from '../../src/core/index.js';
import { enforceRateLimit, handlePreflight, queryStr, sendJson } from '../../src/http.js';

interface SimplePriceResp {
  data?: {
    attributes?: {
      token_prices?: Record<string, string>;
    };
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'cg-price', 60, 10_000)) return;

  const raw = queryStr(req, 'mints');
  const mints = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (mints.length === 0 || mints.length > 20 || !mints.every(isValidSolanaAddress)) {
    sendJson(res, 400, { error: 'Provide 1 to 20 valid comma-separated Solana mints' });
    return;
  }

  try {
    const joined = mints.join(',');
    const cg = await fetchCg<SimplePriceResp>(
      `/onchain/simple/networks/solana/token_price/${joined}`,
      { ttlMs: 20_000 }
    );
    const rawPrices = cg.data?.data?.attributes?.token_prices ?? {};
    const prices: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawPrices)) {
      const n = Number(v);
      if (Number.isFinite(n)) prices[k] = n;
    }

    sendJson(
      res,
      200,
      { prices, asOf: cg.asOf, stale: cg.stale, attribution: ATTRIBUTION },
      'public, s-maxage=20, stale-while-revalidate=120'
    );
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Failed to fetch token prices',
    });
  }
}
