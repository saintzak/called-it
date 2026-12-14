import type { VercelRequest, VercelResponse } from '@vercel/node';
import { address } from '@solana/kit';
import { getPrimarySkrDomain, resolveSkrDomain } from '@solana-mobile/skr-domain';
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token';
import { isValidSolanaAddress } from '../../src/core/index.js';
import { enforceRateLimit, handlePreflight, queryStr, sendJson } from '../../src/http.js';
import { getMainnetKitRpc } from '../../src/solana.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'seeker', 30, 10_000)) return;

  const input = queryStr(req, 'addr');
  if (!input) {
    sendJson(res, 400, { error: 'Missing wallet address or .skr domain' });
    return;
  }

  const rpc = getMainnetKitRpc();
  let resolvedWallet: string | null = null;
  let requestedDomain: string | null = null;

  try {
    if (input.toLowerCase().endsWith('.skr')) {
      requestedDomain = input.toLowerCase();
      const resolved = await resolveSkrDomain(rpc, requestedDomain);
      if (!resolved) {
        sendJson(res, 200, {
          found: false,
          input,
          address: null,
          skrDomain: requestedDomain,
          isSeekerVerified: false,
          memberNumbers: [],
          mints: [],
          network: 'mainnet-beta',
          fetchedAt: new Date().toISOString(),
        });
        return;
      }
      resolvedWallet = String(resolved.owner);
    } else if (isValidSolanaAddress(input)) {
      resolvedWallet = input;
    } else {
      sendJson(res, 400, { error: 'Must be a valid Solana address or .skr domain' });
      return;
    }

    const ownerAddr = address(resolvedWallet);
    const [tokens, primaryDomain] = await Promise.all([
      getSeekerGenesisTokens(rpc, ownerAddr),
      requestedDomain
        ? Promise.resolve(requestedDomain)
        : getPrimarySkrDomain(rpc, ownerAddr),
    ]);

    sendJson(
      res,
      200,
      {
        found: true,
        input,
        address: resolvedWallet,
        skrDomain: primaryDomain,
        isSeekerVerified: tokens.length > 0,
        memberNumbers: tokens.map((t) => t.memberNumber.toString()),
        mints: tokens.map((t) => String(t.mint)),
        network: 'mainnet-beta',
        fetchedAt: new Date().toISOString(),
      },
      'public, s-maxage=60, stale-while-revalidate=300'
    );
  } catch (err) {
    // Never map RPC errors to "not verified" — return 503 explicitly
    sendJson(res, 503, {
      error: err instanceof Error ? err.message : 'Mainnet Seeker lookup unavailable',
    });
  }
}
