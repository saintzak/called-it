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

interface SingleTxResp {
  result?: JsonRpcTxPayload | null;
  error?: { code?: number; message?: string };
}

const TX_CACHE_LIMIT = 2000;
const txRecordCache = new Map<string, OnchainTxRecord>();
let batchCooldownUntil = 0;

export function clearTxCacheForTest(): void {
  txRecordCache.clear();
  batchCooldownUntil = 0;
}

function cacheTxRecord(record: OnchainTxRecord): void {
  if (txRecordCache.size >= TX_CACHE_LIMIT && !txRecordCache.has(record.signature)) {
    const firstKey = txRecordCache.keys().next().value;
    if (firstKey) txRecordCache.delete(firstKey);
  }
  txRecordCache.set(record.signature, record);
}

async function fetchSingleTxFallback(sigs: string[]): Promise<{
  records: OnchainTxRecord[];
  failedSigs: string[];
}> {
  const records: OnchainTxRecord[] = [];
  const failedSigs: string[] = [];
  let cursor = 0;
  const workerCount = Math.min(2, sigs.length);

  async function worker(workerIdx: number): Promise<void> {
    if (workerIdx > 0) {
      await new Promise((r) => setTimeout(r, workerIdx * 250));
    }
    while (cursor < sigs.length) {
      const idx = cursor;
      cursor += 1;
      const sig = sigs[idx]!;
      try {
        const resp = await devnetJsonRpc<SingleTxResp>(
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'getTransaction',
            params: [sig, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }],
          },
          { maxAttempts: 2, backoffMs: [1500] }
        );
        if (resp.error || !resp.result) {
          failedSigs.push(sig);
          continue;
        }
        const parsed = parseJsonTxForCalls(resp.result);
        if (parsed) {
          cacheTxRecord(parsed);
          records.push(parsed);
        }
      } catch {
        failedSigs.push(sig);
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, (_, idx) => worker(idx)));
  return { records, failedSigs };
}

async function fetchTxBatch(sigs: string[]): Promise<{
  records: OnchainTxRecord[];
  failedSigs: string[];
}> {
  if (Date.now() < batchCooldownUntil) {
    return fetchSingleTxFallback(sigs);
  }

  const payload = sigs.map((sig, idx) => ({
    jsonrpc: '2.0',
    id: idx + 1,
    method: 'getTransaction',
    params: [sig, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }],
  }));

  try {
    const responses = await devnetJsonRpc<BatchTxItem[] | { error?: { message?: string } }>(
      payload,
      { maxAttempts: 2, backoffMs: [3500] }
    );
    if (!Array.isArray(responses)) {
      batchCooldownUntil = Date.now() + 60_000;
      return fetchSingleTxFallback(sigs);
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
      if (parsed) {
        cacheTxRecord(parsed);
        records.push(parsed);
      }
    });

    return { records, failedSigs };
  } catch (err) {
    const msg = String(err);
    if (msg.includes('400') || msg.includes('403')) {
      batchCooldownUntil = Date.now() + 60_000;
      return fetchSingleTxFallback(sigs);
    }
    return { records: [], failedSigs: sigs };
  }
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
  const uncachedSigs: string[] = [];
  for (const sig of candidateSigs) {
    const cached = txRecordCache.get(sig);
    if (cached) {
      records.push(cached);
    } else {
      uncachedSigs.push(sig);
    }
  }

  let partial = false;
  const batchSize = 8;

  for (let i = 0; i < uncachedSigs.length; i += batchSize) {
    const chunk = uncachedSigs.slice(i, i + batchSize);
    const firstPass = await fetchTxBatch(chunk);
    records.push(...firstPass.records);

    if (firstPass.failedSigs.length > 0) {
      await new Promise((r) => setTimeout(r, firstPass.failedSigs.length > 2 ? 5500 : 1200));
      const retryPass =
        Date.now() < batchCooldownUntil
          ? await fetchSingleTxFallback(firstPass.failedSigs)
          : await fetchTxBatch(firstPass.failedSigs);
      records.push(...retryPass.records);
      if (retryPass.failedSigs.length > 0) {
        partial = true;
      }
    }

    if (i + batchSize < uncachedSigs.length) {
      await new Promise((r) => setTimeout(r, 6500));
    }
  }

  if (uncachedSigs.length > 0 && records.length === 0) {
    throw new Error('Devnet RPC failed to fetch caller call transactions');
  }

  const base = filterSignerVerifiedCalls(records, walletAddress);
  return {
    ...base,
    scannedSigs,
    truncated,
    partial,
  };
}
