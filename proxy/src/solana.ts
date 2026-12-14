import { createKeyPairSignerFromBytes, createSolanaRpc, type KeyPairSigner } from '@solana/kit';
import bs58 from 'bs58';

const DEFAULT_DEVNET_RPC = 'https://api.devnet.solana.com';
const DEFAULT_MAINNET_RPC = 'https://api.mainnet-beta.solana.com';

let cachedSponsorPromise: Promise<KeyPairSigner> | null = null;

export function getDevnetRpcUrl(): string {
  return process.env.SOLANA_DEVNET_RPC_URL?.trim() || DEFAULT_DEVNET_RPC;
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

const RPC_BACKOFF_MS = [350, 900, 1800];

export async function devnetJsonRpc<T>(body: unknown): Promise<T> {
  const url = getDevnetRpcUrl();
  const payload = JSON.stringify(body);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });

    if (resp.ok) {
      return (await resp.json()) as T;
    }

    if ((resp.status === 429 || resp.status === 503) && attempt < 2) {
      await new Promise((r) => setTimeout(r, RPC_BACKOFF_MS[attempt]));
      continue;
    }

    throw new Error(`Devnet RPC HTTP ${resp.status}`);
  }

  throw new Error('Devnet RPC HTTP 429');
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
