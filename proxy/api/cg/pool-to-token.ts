import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ATTRIBUTION, fetchCg } from '../../src/cg.js';
import { isValidSolanaAddress } from '../../src/core/index.js';
import { enforceRateLimit, handlePreflight, queryStr, sendJson } from '../../src/http.js';

const QUOTE_PRIORITY_IGNORE = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
]);

interface PoolLookup {
  data?: {
    attributes?: { address?: string; name?: string };
    relationships?: {
      base_token?: { data?: { id?: string } };
      quote_token?: { data?: { id?: string } };
    };
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'cg-pool-to-token', 40, 10_000)) return;

  const pool = queryStr(req, 'pool');
  if (!isValidSolanaAddress(pool)) {
    sendJson(res, 400, { error: 'Invalid Solana pool address' });
    return;
  }

  try {
    const resPool = await fetchCg<PoolLookup>(`/onchain/networks/solana/pools/${pool}`, {
      ttlMs: 120_000,
    });
    const baseRaw = resPool.data?.data?.relationships?.base_token?.data?.id?.replace('solana_', '') ?? '';
    const quoteRaw = resPool.data?.data?.relationships?.quote_token?.data?.id?.replace('solana_', '') ?? '';

    let mint = baseRaw;
    if (QUOTE_PRIORITY_IGNORE.has(baseRaw) && quoteRaw && !QUOTE_PRIORITY_IGNORE.has(quoteRaw)) {
      mint = quoteRaw;
    }

    if (!isValidSolanaAddress(mint)) {
      sendJson(res, 404, { error: 'Pool tokens could not be resolved on Solana' });
      return;
    }

    sendJson(
      res,
      200,
      {
        pool,
        poolName: resPool.data?.data?.attributes?.name ?? null,
        mint,
        asOf: resPool.asOf,
        stale: resPool.stale,
        attribution: ATTRIBUTION,
      },
      'public, s-maxage=120, stale-while-revalidate=600'
    );
  } catch (err) {
    sendJson(res, 404, {
      error: err instanceof Error ? err.message : 'Pool not found',
    });
  }
}
