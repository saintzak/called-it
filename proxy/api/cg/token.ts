import type { VercelRequest, VercelResponse } from '@vercel/node';
import { fetchTokenConditions } from '../../src/cg.js';
import { isValidSolanaAddress } from '../../src/core/index.js';
import { enforceRateLimit, handlePreflight, queryStr, sendJson } from '../../src/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'cg-token', 40, 10_000)) return;

  const mint = queryStr(req, 'mint');
  const pool = queryStr(req, 'pool');

  if (!isValidSolanaAddress(mint)) {
    sendJson(res, 400, { error: 'Invalid Solana mint address' });
    return;
  }
  if (pool && !isValidSolanaAddress(pool)) {
    sendJson(res, 400, { error: 'Invalid Solana pool address' });
    return;
  }

  try {
    const card = await fetchTokenConditions(mint, pool || undefined);
    sendJson(res, 200, card, 'public, s-maxage=30, stale-while-revalidate=300');
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Failed to fetch CoinGecko token data',
    });
  }
}
