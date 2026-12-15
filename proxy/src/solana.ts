import { createKeyPairSignerFromBytes, createSolanaRpc, type KeyPairSigner } from '@solana/kit';
import bs58 from 'bs58';

const DEFAULT_DEVNET_RPC = 'https://api.devnet.solana.com';
const DEFAULT_MAINNET_RPC = 'https://api.mainnet-beta.solana.com';

let cachedSponsorPromise: Promise<KeyPairSigner> | null = null;

export function getDevnetRpcUrls(): string[] {
  const candidates = [
    process.env.SOLANA_DEVNET_RPC_URL?.trim(),
    process.env.SOLANA_DEVNET_FALLBACK_RPC_URL?.trim(),
    DEFAULT_DEVNET_RPC,
  ].filter((u): u is string => Boolean(u && u.length > 0));
  return Array.from(new Set(candidates));
}

export function getDevnetRpcUrl(): string {
  return getDevnetRpcUrls()[0] ?? DEFAULT_DEVNET_RPC;
}

export function getMainnetRpcUrl(): string {
  return process.env.SOLANA_MAINNET_RPC_URL?.trim() || DEFAULT_MAINNET_RPC;
}

export function getDevnetKitRpc() {
  return createSolanaRpc(getDevnetRpcUrl());
}

export function getMainnetKitRpc() {
  return createSolanaRpc(getMainnetRpcUrl());
}

export function getSponsorSigner(): Promise<KeyPairSigner> {
  if (cachedSponsorPromise) return cachedSponsorPromise;
  const raw = process.env.DEVNET_SPONSOR_SECRET?.trim();
  if (!raw) {
    return Promise.reject(new Error('DEVNET_SPONSOR_SECRET is not configured'));
  }
  let bytes: Uint8Array;
  if (raw.startsWith('[')) {
    const arr = JSON.parse(raw) as number[];
    bytes = Uint8Array.from(arr);
  } else {
    bytes = bs58.decode(raw);
  }
  cachedSponsorPromise = createKeyPairSignerFromBytes(bytes);
  return cachedSponsorPromise;
}

const RPC_BACKOFF_MS = [300, 750, 1500];
const urlCooldownUntil = new Map<string, number>();

export function clearRpcCooldownsForTest(): void {
  urlCooldownUntil.clear();
}

function parseRetryAfterMs(headerVal: string | null, fallbackMs: number): number {
  if (!headerVal) return fallbackMs;
  const sec = Number(headerVal);
  if (Number.isFinite(sec) && sec > 0) {
    return Math.max(fallbackMs, Math.min(8000, Math.ceil(sec * 1000)));
  }
  return fallbackMs;
}

export interface RpcRetryOpts {
  maxAttempts?: number;
  backoffMs?: number[];
}

export async function devnetJsonRpc<T>(body: unknown, opts?: RpcRetryOpts): Promise<T> {
  const isBatch = Array.isArray(body);
  const now = Date.now();
  const allUrls = getDevnetRpcUrls();
  const readyUrls = allUrls.filter((u) => now >= (urlCooldownUntil.get(u) ?? 0));
  const cooledUrls = allUrls.filter((u) => now < (urlCooldownUntil.get(u) ?? 0));
  const urls = [...readyUrls, ...cooledUrls];

  const maxAttempts = opts?.maxAttempts ?? 3;
  const backoffMs = opts?.backoffMs ?? RPC_BACKOFF_MS;
  let lastStatus = 502;
  let lastErr: Error | null = null;

  for (const url of urls) {
    const payload = JSON.stringify(body);
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });

        if (resp.ok) {
          return (await resp.json()) as T;
        }

        lastStatus = resp.status;
        if (resp.status === 400 || resp.status === 403) {
          break;
        }
        if ((resp.status === 429 || resp.status === 503) && attempt + 1 < maxAttempts) {
          const fallbackWait = backoffMs[Math.min(attempt, backoffMs.length - 1)] ?? 1500;
          const waitMs = parseRetryAfterMs(resp.headers.get('retry-after'), fallbackWait);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        if (!isBatch && (resp.status === 429 || resp.status === 503)) {
          urlCooldownUntil.set(url, Date.now() + 15_000);
        }
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (attempt + 1 < maxAttempts) {
          const waitMs = backoffMs[Math.min(attempt, backoffMs.length - 1)] ?? 1500;
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        if (!isBatch) {
          urlCooldownUntil.set(url, Date.now() + 15_000);
        }
      }
    }
  }

  if (lastErr && lastStatus === 502) {
    throw lastErr;
  }
  throw new Error(`Devnet RPC HTTP ${lastStatus}`);
}

const dailyCounts = new Map<string, number>();

export function checkDailyCap(scope: string, address: string, maxPerDay: number): boolean {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${scope}:${day}:${address}`;
  const current = dailyCounts.get(key) ?? 0;
  if (current >= maxPerDay) return false;
  dailyCounts.set(key, current + 1);
  return true;
}
