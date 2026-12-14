import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  AccountRole,
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit';
import {
  MEMO_PROGRAM_ID,
  decodeCallMemo,
  encodeCallMemo,
  isValidSolanaAddress,
  type CallDirection,
  type CallHorizonSec,
  type CallSnapshot,
} from '../../src/core/index.js';
import { enforceRateLimit, handlePreflight, sendJson } from '../../src/http.js';
import { checkDailyCap, getDevnetKitRpc, getSponsorSigner } from '../../src/solana.js';

interface CommitBody {
  userPubkey?: string;
  memo?: string;
  mint?: string;
  pool?: string;
  direction?: CallDirection;
  horizonSec?: CallHorizonSec;
  snapshot?: Partial<CallSnapshot>;
  format?: 'legacy' | 'v0';
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'tx-commit', 20, 60_000)) return;

  const body = (req.body ?? {}) as CommitBody;
  const userPubkey = typeof body.userPubkey === 'string' ? body.userPubkey.trim() : '';
  if (!isValidSolanaAddress(userPubkey)) {
    sendJson(res, 400, { error: 'Invalid userPubkey' });
    return;
  }

  let memoText: string;
  try {
    if (typeof body.memo === 'string' && body.memo.trim().length > 0) {
      const parsed = decodeCallMemo(body.memo);
      if (!parsed) {
        sendJson(res, 400, { error: 'Invalid ci1 memo payload' });
        return;
      }
      memoText = body.memo.trim();
    } else if (body.mint && body.pool && body.direction && body.horizonSec) {
      memoText = encodeCallMemo({
        mint: body.mint,
        pool: body.pool,
        direction: body.direction,
        horizonSec: body.horizonSec,
        snapshot: body.snapshot,
      });
    } else {
      sendJson(res, 400, { error: 'Provide either valid memo or call fields' });
      return;
    }
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid call fields' });
    return;
  }

  if (!checkDailyCap('commit', userPubkey, 40)) {
    sendJson(res, 429, { error: 'Daily sponsored call limit reached for this address' });
    return;
  }

  try {
    const sponsor = await getSponsorSigner();
    const rpc = getDevnetKitRpc();
    const { value: latestBlockhash } = await rpc
      .getLatestBlockhash({ commitment: 'confirmed' })
      .send();

    const format = body.format === 'v0' ? 'v0' : 'legacy';
    const memoIx = {
      programAddress: address(MEMO_PROGRAM_ID),
      accounts: [{ address: address(userPubkey), role: AccountRole.READONLY_SIGNER }],
      data: new TextEncoder().encode(memoText),
    };

    const message = pipe(
      createTransactionMessage({ version: format === 'v0' ? 0 : 'legacy' }),
      (m) => setTransactionMessageFeePayerSigner(sponsor, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
      (m) => appendTransactionMessageInstruction(memoIx, m)
    );

    const compiled = compileTransaction(message);
    const partiallySigned = await partiallySignTransaction([sponsor.keyPair], compiled);
    const transactionBase64 = String(getBase64EncodedWireTransaction(partiallySigned));

    sendJson(res, 200, {
      cluster: 'devnet',
      format,
      memo: memoText,
      sponsorPubkey: String(sponsor.address),
      blockhash: String(latestBlockhash.blockhash),
      lastValidBlockHeight: Number(latestBlockhash.lastValidBlockHeight),
      transactionBase64,
    });
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Failed to build sponsored commitment',
    });
  }
}
