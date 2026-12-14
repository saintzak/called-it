import type { VercelRequest, VercelResponse } from '@vercel/node';
import { address } from '@solana/kit';
import { fetchCg, ATTRIBUTION } from '../src/cg.js';
import { enforceRateLimit, handlePreflight, sendJson } from '../src/http.js';
import { getDevnetKitRpc, getSponsorSigner } from '../src/solana.js';

interface KeyResponse {
  plan?: string;
  rate_limit_request_per_minute?: number;
  monthly_call_credit?: number;
  current_total_monthly_calls?: number;
  current_remaining_monthly_calls?: number;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'health', 30, 10_000)) return;

  try {
    const cg = await fetchCg<KeyResponse>('/key', { ttlMs: 60_000, staleMaxMs: 300_000 });
    let sponsorAddress: string | null = null;
    let sponsorDevnetSol: number | null = null;
    let sponsorBalanceError: string | null = null;
    try {
      const sponsor = await getSponsorSigner();
      sponsorAddress = String(sponsor.address);
      try {
        const { value: lamports } = await getDevnetKitRpc()
          .getBalance(address(sponsorAddress), { commitment: 'confirmed' })
          .send();
        sponsorDevnetSol = Number((Number(lamports) / 1e9).toFixed(6));
      } catch (rpcErr) {
        sponsorBalanceError =
          rpcErr instanceof Error ? rpcErr.message : 'Failed to query sponsor balance';
      }
    } catch (signerErr) {
      sponsorBalanceError =
        signerErr instanceof Error ? signerErr.message : 'Sponsor signer unavailable';
    }

    sendJson(
      res,
      200,
      {
        ok: true,
        cluster: 'devnet',
        coingecko: {
          plan: cg.data.plan ?? 'unknown',
          rate_limit_request_per_minute: cg.data.rate_limit_request_per_minute ?? null,
          monthly_call_credit: cg.data.monthly_call_credit ?? null,
          current_remaining_monthly_calls: cg.data.current_remaining_monthly_calls ?? null,
          asOf: cg.asOf,
          stale: cg.stale,
        },
        sponsorAddress,
        sponsorDevnetSol,
        sponsorBalanceError,
        attribution: ATTRIBUTION,
      },
      'public, s-maxage=30, stale-while-revalidate=120'
    );
  } catch (err) {
    sendJson(res, 502, {
      ok: false,
      error: err instanceof Error ? err.message : 'Health check failed',
    });
  }
}
