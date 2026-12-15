import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isValidSolanaAddress } from '../../src/core/index.js';
import { fetchSignerVerifiedHistory } from '../../src/history.js';
import { enforceRateLimit, handlePreflight, queryStr, sendJson } from '../../src/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'history', 40, 10_000)) return;

  const addr = queryStr(req, 'addr');
  if (!isValidSolanaAddress(addr)) {
    sendJson(res, 400, { error: 'Invalid Solana address' });
    return;
  }

  try {
    const history = await fetchSignerVerifiedHistory(addr);
    sendJson(
      res,
      200,
      {
        cluster: 'devnet',
        address: history.wallet,
        calls: history.calls,
        spoofedDroppedCount: history.spoofedDroppedCount,
        scannedSigs: history.scannedSigs,
        truncated: history.truncated,
        partial: history.partial,
        fetchedAt: new Date().toISOString(),
      },
      history.partial ? 'no-store' : 'public, s-maxage=15, stale-while-revalidate=60'
    );
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Failed to fetch signer-verified history',
    });
  }
}
