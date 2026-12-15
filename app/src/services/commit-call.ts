import {
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  type Address,
  type Signature,
  type TransactionSendingSigner,
} from '@solana/kit'
import type { Account, useMobileWallet } from '@wallet-ui/react-native-kit'
import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { executeWalletSignAndSendTransaction } from '@/features/wallet/util/execute-wallet-sign-and-send-transaction'
import { formatError } from '@/features/wallet/util/format-error'
import { encodeCallMemo, type CallDirection, type CallHorizonSec, type CallSnapshot } from '@/core/index'
import { api } from './api'
import { scheduleCallResolutionNotification } from './notifications'
import { addPendingCall } from './storage'

export interface CommitCallResult {
  signature: string
  memo: string
  mode: 'sponsored' | 'faucet-self' | 'self-funded'
  resolvesAtMs: number
  notificationScheduled: boolean
  notificationNote?: string
}

export async function commitPredictionCall(params: {
  account: Account
  client: SolanaClient
  wallet: ReturnType<typeof useMobileWallet>
  mint: string
  pool: string
  symbol: string
  direction: CallDirection
  horizonSec: CallHorizonSec
  snapshot: Partial<CallSnapshot>
  onStageChange?: (stage: 'signing' | 'sending') => void
}): Promise<CommitCallResult> {
  const { account, client, wallet, mint, pool, symbol, direction, horizonSec, snapshot, onStageChange } = params
  const userPubkey = account.address.toString()
  const memo = encodeCallMemo({ mint, pool, direction, horizonSec, snapshot })

  let signature = ''
  let mode: CommitCallResult['mode'] = 'sponsored'
  let pendingSponsoredSig = ''

  // Path 1: Proxy sponsors fee (0 SOL needed in user's wallet)
  try {
    const built = await api.requestCommitTx({
      userPubkey,
      mint,
      pool,
      direction,
      horizonSec,
      snapshot,
      format: 'legacy',
    })
    const decodedTx = getTransactionDecoder().decode(getBase64Encoder().encode(built.transactionBase64))
    onStageChange?.('signing')
    const signedTx = await wallet.signTransactions(decodedTx)
    pendingSponsoredSig = String(getSignatureFromTransaction(signedTx))
    onStageChange?.('sending')
    const wireB64 = getBase64EncodedWireTransaction(signedTx)
    const sig = await client.rpc
      .sendTransaction(wireB64, { encoding: 'base64', preflightCommitment: 'confirmed' })
      .send()
    signature = String(sig)
  } catch (sponsorErr) {
    const errText = formatError(sponsorErr)
    const userCancelled = errText.toLowerCase().includes('cancel') || errText.toLowerCase().includes('declin')
    if (userCancelled) {
      throw sponsorErr
    }

    // Check if the sponsored transaction actually landed before falling back (prevents duplicate calls)
    if (pendingSponsoredSig) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 1000))
        try {
          const stResp = await client.rpc.getSignatureStatuses([pendingSponsoredSig as Signature]).send()
          const st = stResp.value?.[0]
          if (st && st.err === null) {
            signature = pendingSponsoredSig
            mode = 'sponsored'
            break
          }
          if (st && st.err !== null) {
            break
          }
        } catch {
          // continue checking status on transient RPC errors
        }
      }
    }

    if (!signature) {
      const lowerErr = errText.toLowerCase()
      const canFallback =
        lowerErr.includes('insufficient') ||
        lowerErr.includes('debit') ||
        lowerErr.includes('not found') ||
        lowerErr.includes('signtransactions') ||
        lowerErr.includes('unsupported') ||
        lowerErr.includes('sponsor') ||
        lowerErr.includes('502') ||
        lowerErr.includes('503')
      if (!canFallback) {
        throw new Error("Couldn't record right now — network fee service busy. Try again in a minute.")
      }

      // Path 2: Check user devnet SOL balance or top up via faucet, then self-send Memo v2
      const addrTyped = account.address as Address
      const { value: lamports } = await client.rpc.getBalance(addrTyped, { commitment: 'confirmed' }).send()
      if (lamports < 15_000n) {
        try {
          const faucetRes = await api.requestFaucet(userPubkey)
          if (!faucetRes.funded) {
            throw new Error("Couldn't record right now — network fee service busy. Try again in a minute.")
          }
          mode = 'faucet-self'
          await new Promise((r) => setTimeout(r, 1500))
        } catch {
          throw new Error("Couldn't record right now — network fee service busy. Try again in a minute.")
        }
      } else {
        mode = 'self-funded'
      }

      signature = await executeWalletSignAndSendTransaction({
        account,
        client,
        text: memo,
        getTransactionSigner: wallet.getTransactionSigner as (
          address: Address,
          minContextSlot: bigint,
        ) => TransactionSendingSigner,
      })
    }
  }

  const nowSec = Math.floor(Date.now() / 1000)
  addPendingCall({
    signature,
    wallet: userPubkey,
    mint,
    pool,
    symbol,
    direction,
    horizonSec,
    createdAtSec: nowSec,
  })

  const notif = await scheduleCallResolutionNotification({
    signature,
    symbol,
    direction,
    horizonSec,
    blockTimeSec: nowSec,
  })

  return {
    signature,
    memo,
    mode,
    resolvesAtMs: (nowSec + horizonSec) * 1000,
    notificationScheduled: notif.scheduled,
    notificationNote: notif.reason,
  }
}
