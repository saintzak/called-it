import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  AccountRole,
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransaction,
} from '@solana/kit';
import { isValidSolanaAddress } from '../src/core/index.js';
import { enforceRateLimit, handlePreflight, sendJson } from '../src/http.js';
import { checkDailyCap, getDevnetKitRpc, getSponsorSigner } from '../src/solana.js';

const SYSTEM_PROGRAM = '11111111111111111111111111111111';
const FAUCET_SOL = 0.003;
const FAUCET_LAMPORTS = BigInt(Math.round(FAUCET_SOL * 1e9));
const MAX_EXISTING_LAMPORTS = BigInt(Math.round(0.01 * 1e9));
const MIN_SPONSOR_RESERVE_LAMPORTS = BigInt(1_000_000_000);

function encodeSystemTransferData(lamports: bigint): Uint8Array {
  const buf = new ArrayBuffer(12);
  const view = new DataView(buf);
  view.setUint32(0, 2, true); // SystemInstruction::Transfer = 2
  view.setBigUint64(4, lamports, true);
  return new Uint8Array(buf);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!enforceRateLimit(req, res, 'faucet', 5, 60_000)) return;

  const targetAddr = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
  if (!isValidSolanaAddress(targetAddr)) {
    sendJson(res, 400, { error: 'Invalid Solana address' });
    return;
  }

  try {
    const rpc = getDevnetKitRpc();
    const dest = address(targetAddr);
    const { value: currentLamports } = await rpc.getBalance(dest, { commitment: 'confirmed' }).send();

    if (currentLamports >= MAX_EXISTING_LAMPORTS) {
      sendJson(res, 200, {
        funded: false,
        reason: 'Wallet already has sufficient devnet SOL',
        balanceSol: Number((Number(currentLamports) / 1e9).toFixed(6)),
      });
      return;
    }

    if (!checkDailyCap('faucet', targetAddr, 1) || !checkDailyCap('faucet-global', 'all', 120)) {
      sendJson(res, 429, { error: 'Daily devnet faucet limit reached' });
      return;
    }

    const sponsor = await getSponsorSigner();
    const { value: sponsorLamports } = await rpc
      .getBalance(sponsor.address, { commitment: 'confirmed' })
      .send();
    if (sponsorLamports < MIN_SPONSOR_RESERVE_LAMPORTS + FAUCET_LAMPORTS) {
      sendJson(res, 200, {
        funded: false,
        reason: 'Devnet faucet reserve temporarily unavailable; sponsored commits take priority.',
      });
      return;
    }

    const { value: latestBlockhash } = await rpc
      .getLatestBlockhash({ commitment: 'confirmed' })
      .send();

    const transferIx = {
      programAddress: address(SYSTEM_PROGRAM),
      accounts: [
        { address: sponsor.address, role: AccountRole.WRITABLE_SIGNER },
        { address: dest, role: AccountRole.WRITABLE },
      ],
      data: encodeSystemTransferData(FAUCET_LAMPORTS),
    };

    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(sponsor, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
      (m) => appendTransactionMessageInstruction(transferIx, m)
    );

    const signed = await signTransaction([sponsor.keyPair], compileTransaction(message));
    const wire = getBase64EncodedWireTransaction(signed);
    const signature = await rpc
      .sendTransaction(wire, { encoding: 'base64', preflightCommitment: 'confirmed' })
      .send();

    sendJson(res, 200, {
      funded: true,
      cluster: 'devnet',
      amountSol: FAUCET_SOL,
      signature: String(signature),
    });
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Devnet faucet transfer failed',
    });
  }
}
