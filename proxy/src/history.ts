import bs58 from 'bs58';
import {
  MEMO_PROGRAM_ID,
  filterSignerVerifiedCalls,
  type OnchainTxRecord,
  type VerifiedHistoryResult,
} from './core/index.js';
import { devnetJsonRpc } from './solana.js';

export interface JsonRpcTxPayload {
  blockTime?: number | null;
  meta?: {
    err?: unknown | null;
    loadedAddresses?: {
      writable?: string[];
      readonly?: string[];
    };
  } | null;
  transaction?: {
    signatures?: string[];
    message?: {
      accountKeys?: string[];
      header?: { numRequiredSignatures?: number };
      instructions?: Array<{
        programIdIndex: number;
        accounts?: number[];
        data?: string;
      }>;
    };
  };
}

export interface SigItem {
  signature: string;
  err: unknown | null;
  blockTime: number | null;
  memo: string | null;
}

export function selectCallCandidateSignatures(
  sigInfos: SigItem[],
  maxCandidates = 60
): string[] {
  return sigInfos
    .filter(
      (s) =>
        s.err === null &&
        typeof s.blockTime === 'number' &&
        typeof s.memo === 'string' &&
        s.memo.includes('ci1|')
    )
    .slice(0, maxCandidates)
    .map((s) => s.signature);
}

export function parseJsonTxForCalls(tx: JsonRpcTxPayload): OnchainTxRecord | null {
  const sig = tx.transaction?.signatures?.[0];
  const msg = tx.transaction?.message;
  if (!tx.blockTime || !sig || !msg) return null;

  const staticKeys = msg.accountKeys ?? [];
  const loadedWritable = tx.meta?.loadedAddresses?.writable ?? [];
  const loadedReadonly = tx.meta?.loadedAddresses?.readonly ?? [];
  const allKeys = [...staticKeys, ...loadedWritable, ...loadedReadonly];

  const numSigners = msg.header?.numRequiredSignatures ?? 0;
  const signers = staticKeys.slice(0, numSigners);

  const memos: string[] = [];
  for (const ix of msg.instructions ?? []) {
    const programId = allKeys[ix.programIdIndex];
    if (programId === MEMO_PROGRAM_ID && typeof ix.data === 'string' && ix.data.length > 0) {
      try {
        memos.push(Buffer.from(bs58.decode(ix.data)).toString('utf8'));
      } catch {
        // ignore invalid base58 memo bytes
      }
    }
  }

  return {
    signature: sig,
    blockTime: tx.blockTime,
    err: tx.meta?.err ?? null,
    signers,
    memos,
  };
}

export interface VerifiedHistoryWithMeta extends VerifiedHistoryResult {
  scannedSigs: number;
  truncated: boolean;
  partial: boolean;
}

interface BatchTxItem {
  id?: number;
  result?: JsonRpcTxPayload | null;
  error?: { code?: number; message?: string };
}

async function fetchTxBatch(sigs: string[]): Promise<{
  records: OnchainTxRecord[];
  failedSigs: string[];
}> {
  const payload = sigs.map((sig, idx) => ({
    jsonrpc: '2.0',
    id: idx + 1,
    method: 'getTransaction',
    params: [sig, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }],
  }));

  const responses = await devnetJsonRpc<BatchTxItem[] | { error?: { message?: string } }>(payload);
  if (!Array.isArray(responses)) {
    return { records: [], failedSigs: sigs };
  }

  const byId = new Map<number, BatchTxItem>();
  for (const item of responses) {
    if (typeof item?.id === 'number') {
      byId.set(item.id, item);
    }
  }

  const records: OnchainTxRecord[] = [];
  const failedSigs: string[] = [];
  sigs.forEach((sig, idx) => {
    const item = byId.get(idx + 1) ?? responses[idx];
    if (!item || item.error || !item.result) {
      failedSigs.push(sig);
      return;
    }
    const parsed = parseJsonTxForCalls(item.result);
    if (parsed) records.push(parsed);
  });

  return { records, failedSigs };
}

export async function fetchSignerVerifiedHistory(
  walletAddress: string,
  maxCandidates = 60,
  maxPages = 10
): Promise<VerifiedHistoryWithMeta> {
  const candidateSet = new Set<string>();
  const candidateSigs: string[] = [];
  let beforeSig: string | undefined;
  let scannedSigs = 0;
  let pages = 0;
  let lastPageCount = 0;

  while (pages < maxPages && candidateSigs.length < maxCandidates) {
    pages += 1;
    const opts: Record<string, unknown> = { limit: 100, commitment: 'confirmed' };
    if (beforeSig) opts.before = beforeSig;

    const sigRes = await devnetJsonRpc<{ result?: SigItem[]; error?: { message?: string } }>({
      jsonrpc: '2.0',
      id: 1,
      method: 'getSignaturesForAddress',
      params: [walletAddress, opts],
    });

    if (sigRes.error) {
      throw new Error(sigRes.error.message || 'getSignaturesForAddress failed');
    }

    const page = sigRes.result ?? [];
    lastPageCount = page.length;
    scannedSigs += page.length;
    if (page.length === 0) break;

    for (const sig of selectCallCandidateSignatures(page, maxCandidates - candidateSigs.length)) {
      if (!candidateSet.has(sig)) {
        candidateSet.add(sig);
        candidateSigs.push(sig);
      }
    }

    beforeSig = page[page.length - 1]?.signature;
    if (page.length < 100 || !beforeSig) break;
  }

  const truncated =
    candidateSigs.length >= maxCandidates || (pages >= maxPages && lastPageCount >= 100);

  if (candidateSigs.length === 0) {
    return {
      wallet: walletAddress,
      calls: [],
      spoofedDroppedCount: 0,
      scannedSigs,
      truncated,
      partial: false,
    };
  }

  const records: OnchainTxRecord[] = [];
  let partial = false;
  const batchSize = 8;

  for (let i = 0; i < candidateSigs.length; i += batchSize) {
    const chunk = candidateSigs.slice(i, i + batchSize);
    const firstPass = await fetchTxBatch(chunk);
    records.push(...firstPass.records);

    if (firstPass.failedSigs.length > 0) {
      await new Promise((r) => setTimeout(r, 350));
      const retryPass = await fetchTxBatch(firstPass.failedSigs);
      records.push(...retryPass.records);
      if (retryPass.failedSigs.length > 0) {
        partial = true;
      }
    }

    if (i + batchSize < candidateSigs.length) {
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  const base = filterSignerVerifiedCalls(records, walletAddress);
  return {
    ...base,
    scannedSigs,
    truncated,
    partial,
  };
}
