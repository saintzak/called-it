import { createHash, generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bs58 from 'bs58';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { beforeEach, describe, expect, it } from 'vitest';
import catchAllCg from '../api/cg/[...slug].js';
import tokenHandler from '../api/cg/token.js';
import faucetHandler from '../api/faucet.js';
import scoreHandler from '../api/score/[addr].js';
import { MEMO_PROGRAM_ID, SOL_MINT, SOL_USDC_BENCHMARK_POOL, encodeCallMemo } from '../src/core/index.js';
import { clearTxCacheForTest, fetchSignerVerifiedHistory, parseJsonTxForCalls, selectCallCandidateSignatures } from '../src/history.js';
import { clearRateBucketsForTest, enforceRateLimit } from '../src/http.js';
import { clearRpcCooldownsForTest } from '../src/solana.js';

function mockRes() {
  const state: { status: number; headers: Record<string, string>; body: unknown } = {
    status: 200,
    headers: {},
    body: null,
  };
  const res = {
    setHeader(k: string, v: string) {
      state.headers[k.toLowerCase()] = v;
      return this;
    },
    status(code: number) {
      state.status = code;
      return this;
    },
    send(payload: string) {
      state.body = JSON.parse(payload);
      return this;
    },
    end() {
      return this;
    },
  } as unknown as VercelResponse;
  return { res, state };
}

function mockReq(
  method: string,
  query: Record<string, string> = {},
  ip = '10.0.0.1',
  body?: unknown
): VercelRequest {
  return {
    method,
    query,
    body,
    headers: { 'x-forwarded-for': ip },
    socket: { remoteAddress: ip },
  } as unknown as VercelRequest;
}

describe('proxy guards & tx parser', () => {
  beforeEach(() => {
    clearRateBucketsForTest();
    clearTxCacheForTest();
    clearRpcCooldownsForTest();
  });

  it('rejects non-allowlisted cg routes with 404', async () => {
    const { res, state } = mockRes();
    await catchAllCg(mockReq('GET'), res);
    expect(state.status).toBe(404);
  });

  it('rejects invalid mint on /api/cg/token with 400', async () => {
    const { res, state } = mockRes();
    await tokenHandler(mockReq('GET', { mint: 'invalid-mint' }), res);
    expect(state.status).toBe(400);
  });

  it('returns 429 on request bursts', () => {
    const req = mockReq('GET', {}, '192.168.1.99');
    for (let i = 0; i < 3; i += 1) {
      const { res } = mockRes();
      expect(enforceRateLimit(req, res, 'burst', 3, 10_000)).toBe(true);
    }
    const { res, state } = mockRes();
    expect(enforceRateLimit(req, res, 'burst', 3, 10_000)).toBe(false);
    expect(state.status).toBe(429);
  });

  it('verifies signer requirement and excludes spoofed non-signer account keys', () => {
    const sponsor = '336sDT58GdtBr8sgP7T7CkPYvuGKqX2dAXd3YsudiAqj';
    const caller = 'G4RZ1nZYUX4DvwhAqHesRXx7LDSeH5943wJpYSmpFx4u';
    const victim = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';
    const bonkMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const bonkPool = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
    const memo = encodeCallMemo({
      mint: bonkMint,
      pool: bonkPool,
      direction: 'U',
      horizonSec: 3600,
    });
    const memoB58 = bs58.encode(Buffer.from(memo, 'utf8'));

    // Real caller signed (numRequiredSignatures=2 -> sponsor + caller)
    const realParsed = parseJsonTxForCalls({
      blockTime: 1700000000,
      meta: { err: null },
      transaction: {
        signatures: ['sigReal'],
        message: {
          accountKeys: [sponsor, caller, MEMO_PROGRAM_ID],
          header: { numRequiredSignatures: 2 },
          instructions: [{ programIdIndex: 2, accounts: [1], data: memoB58 }],
        },
      },
    });
    expect(realParsed?.signers).toEqual([sponsor, caller]);
    expect(realParsed?.memos).toEqual([memo]);

    // Spoofed tx: victim is at index 1, but numRequiredSignatures=1 -> only sponsor signed!
    const spoofParsed = parseJsonTxForCalls({
      blockTime: 1700000100,
      meta: { err: null },
      transaction: {
        signatures: ['sigSpoof'],
        message: {
          accountKeys: [sponsor, victim, MEMO_PROGRAM_ID],
          header: { numRequiredSignatures: 1 },
          instructions: [{ programIdIndex: 2, accounts: [1], data: memoB58 }],
        },
      },
    });
    expect(spoofParsed?.signers).toEqual([sponsor]);
    expect(spoofParsed?.signers).not.toContain(victim);
  });

  it('selects only succeeded transactions carrying ci1| memo prefix', () => {
    const picked = selectCallCandidateSignatures([
      { signature: 'sigNoMemo', err: null, blockTime: 1700000001, memo: null },
      { signature: 'sigFailed', err: { InstructionError: [0, 'Custom'] }, blockTime: 1700000002, memo: '[42] ci1|a|b|U|3600' },
      { signature: 'sigOtherMemo', err: null, blockTime: 1700000003, memo: '[10] hello' },
      { signature: 'sigNoTime', err: null, blockTime: null, memo: '[42] ci1|a|b|U|3600' },
      { signature: 'sigValidCall', err: null, blockTime: 1700000004, memo: '[66] ci1|mint|pool|U|3600' },
    ]);
    expect(picked).toEqual(['sigValidCall']);
  });

  it('paginates with before past 100 non-call signatures and retries partial batch errors', async () => {
    const sponsor = '336sDT58GdtBr8sgP7T7CkPYvuGKqX2dAXd3YsudiAqj';
    const caller = 'G4RZ1nZYUX4DvwhAqHesRXx7LDSeH5943wJpYSmpFx4u';
    const bonkMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const bonkPool = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
    const memo = encodeCallMemo({ mint: bonkMint, pool: bonkPool, direction: 'U', horizonSec: 3600 });
    const memoB58 = bs58.encode(Buffer.from(memo, 'utf8'));

    const page1 = Array.from({ length: 100 }, (_, i) => ({
      signature: `noncall-${i}`,
      err: null,
      blockTime: 1700001000 - i,
      memo: null,
    }));
    const page2 = [
      ...Array.from({ length: 20 }, (_, i) => ({
        signature: `noncall2-${i}`,
        err: null,
        blockTime: 1700000500 - i,
        memo: null,
      })),
      {
        signature: 'sigEarlierCall',
        err: null,
        blockTime: 1700000000,
        memo: `[${memo.length}] ${memo}`,
      },
    ];

    let batchAttempts = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      if (Array.isArray(parsed)) {
        batchAttempts += 1;
        if (batchAttempts === 1) {
          return new Response(
            JSON.stringify([{ id: 1, error: { code: 429, message: 'rate limited' } }]),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify([
            {
              id: 1,
              result: {
                blockTime: 1700000000,
                meta: { err: null },
                transaction: {
                  signatures: ['sigEarlierCall'],
                  message: {
                    accountKeys: [sponsor, caller, MEMO_PROGRAM_ID],
                    header: { numRequiredSignatures: 2 },
                    instructions: [{ programIdIndex: 2, accounts: [1], data: memoB58 }],
                  },
                },
              },
            },
          ]),
          { status: 200 }
        );
      }

      const before = parsed?.params?.[1]?.before;
      const result = before === 'noncall-99' ? page2 : page1;
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { status: 200 });
    }) as typeof fetch;

    try {
      const history = await fetchSignerVerifiedHistory(caller);
      expect(batchAttempts).toBe(2);
      expect(history.scannedSigs).toBe(121);
      expect(history.truncated).toBe(false);
      expect(history.partial).toBe(false);
      expect(history.calls.map((c) => c.signature)).toEqual(['sigEarlierCall']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('keeps SHA-256 parity across core/src, proxy/src/core, and app/src/core', () => {
    const repoRoot = path.resolve(process.cwd(), '..');
    const coreDir = path.join(repoRoot, 'core', 'src');
    const proxyDir = path.join(repoRoot, 'proxy', 'src', 'core');
    const appDir = path.join(repoRoot, 'app', 'src', 'core');
    const hashMap = (dir: string, stripJsSuffix: boolean) => {
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.ts')).sort();
      return files.map((f) => {
        let text = fs.readFileSync(path.join(dir, f), 'utf8');
        if (stripJsSuffix) {
          text = text.replace(/(from\s+['"]\.\/[^'"]+)\.js(['"])/g, '$1$2');
        }
        return {
          file: f,
          sha256: createHash('sha256').update(text, 'utf8').digest('hex'),
        };
      });
    };
    const exactCore = hashMap(coreDir, false);
    const metroCore = hashMap(coreDir, true);
    expect(exactCore.length).toBeGreaterThanOrEqual(8);
    expect(hashMap(proxyDir, false)).toEqual(exactCore);
    expect(hashMap(appDir, false)).toEqual(metroCore);
  });

  it('faucet preserves 1 SOL sponsor reserve instead of draining sponsor below reserve', async () => {
    const kp = generateKeyPairSync('ed25519');
    const privSeed = kp.privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(-32);
    const pubBytes = kp.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
    const sponsorAddr = bs58.encode(pubBytes);
    const caller = 'G4RZ1nZYUX4DvwhAqHesRXx7LDSeH5943wJpYSmpFx4u';

    const origSecret = process.env.DEVNET_SPONSOR_SECRET;
    process.env.DEVNET_SPONSOR_SECRET = JSON.stringify([...privSeed, ...pubBytes]);
    const origFetch = globalThis.fetch;

    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      const queriedAddr = parsed?.params?.[0];
      const lamports = queriedAddr === sponsorAddr ? 500_000_000 : 0; // 0.5 SOL < 1 SOL reserve
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: parsed.id ?? 1, result: { context: { slot: 1 }, value: lamports } }),
        { status: 200 }
      );
    }) as typeof fetch;

    try {
      const { res, state } = mockRes();
      await faucetHandler(mockReq('POST', {}, '10.0.0.2', { address: caller }), res);
      expect(state.status).toBe(200);
      expect(state.body).toEqual({
        funded: false,
        reason: 'Devnet faucet reserve temporarily unavailable; sponsored commits take priority.',
      });
    } finally {
      globalThis.fetch = origFetch;
      if (origSecret === undefined) delete process.env.DEVNET_SPONSOR_SECRET;
      else process.env.DEVNET_SPONSOR_SECRET = origSecret;
    }
  });

  it('scores 15m call alongside 3d-old call via before_timestamp and avoids dead_pool on transient CoinGecko errors', async () => {
    const sponsor = '336sDT58GdtBr8sgP7T7CkPYvuGKqX2dAXd3YsudiAqj';
    const caller = '2c43Cag8oYcLKdSDKde9dj632LpejDAXB6DF32z9Ef7P';
    const bonkMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const bonkPool = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
    const jupMint = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
    const failPool = '7Bqxw8DRkHJc1iGcxbXJFqH9NPtJABetRSFQJsPEYaJp';

    const nowSec = Math.floor(Date.now() / 1000);
    const oldTs = nowSec - 3 * 86_400;
    const recent15Ts = nowSec - 3_600;
    const failTs = nowSec - 7_200;

    const memoOld = encodeCallMemo({ mint: bonkMint, pool: bonkPool, direction: 'U', horizonSec: 86400 });
    const memo15 = encodeCallMemo({ mint: bonkMint, pool: bonkPool, direction: 'U', horizonSec: 900 });
    const memoFail = encodeCallMemo({ mint: jupMint, pool: failPool, direction: 'U', horizonSec: 900 });

    const origCgKey = process.env.COINGECKO_API_KEY;
    process.env.COINGECKO_API_KEY = 'test-cg-key';
    const origFetch = globalThis.fetch;
    const cgUrls: string[] = [];

    globalThis.fetch = (async (input: unknown, init?: { body?: string }) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : String(input);
      if (url.includes('pro-api.coingecko.com')) {
        cgUrls.push(url);
        if (url.includes(failPool)) {
          return new Response(JSON.stringify({ error: 'rate limit' }), { status: 429 });
        }
        if (url.includes('/ohlcv/hour')) {
          const candles = [
            [oldTs, 1, 1.1, 0.9, 1.0, 100],
            [oldTs + 86400 - 3600, 1.1, 1.2, 1.05, 1.15, 100],
          ];
          return new Response(JSON.stringify({ data: { attributes: { ohlcv_list: candles } } }), { status: 200 });
        }
        if (url.includes('/ohlcv/minute')) {
          const candles = [
            [recent15Ts, 2, 2.2, 1.9, 2.0, 100],
            [recent15Ts + 900 - 60, 2.1, 2.3, 2.0, 2.2, 100],
          ];
          return new Response(JSON.stringify({ data: { attributes: { ohlcv_list: candles } } }), { status: 200 });
        }
        if (url.includes('/token_price/')) {
          return new Response(JSON.stringify({ data: { attributes: { token_prices: {} } } }), { status: 200 });
        }
        if (url.includes('/tokens/multi/')) {
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }
      }

      const rpcBody = JSON.parse(String(init?.body ?? '{}'));
      if (Array.isArray(rpcBody)) {
        const makeTx = (sig: string, ts: number, memo: string) => ({
          id: 1,
          result: {
            blockTime: ts,
            meta: { err: null },
            transaction: {
              signatures: [sig],
              message: {
                accountKeys: [sponsor, caller, MEMO_PROGRAM_ID],
                header: { numRequiredSignatures: 2 },
                instructions: [{ programIdIndex: 2, accounts: [1], data: bs58.encode(Buffer.from(memo, 'utf8')) }],
              },
            },
          },
        });
        const items = rpcBody.map((r: { id: number; params: [string] }) => {
          const sig = r.params[0];
          const base =
            sig === 'sig-old'
              ? makeTx(sig, oldTs, memoOld)
              : sig === 'sig-15m'
                ? makeTx(sig, recent15Ts, memo15)
                : makeTx(sig, failTs, memoFail);
          return { ...base, id: r.id };
        });
        return new Response(JSON.stringify(items), { status: 200 });
      }

      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: [
            { signature: 'sig-old', err: null, blockTime: oldTs, memo: `[${memoOld.length}] ${memoOld}` },
            { signature: 'sig-15m', err: null, blockTime: recent15Ts, memo: `[${memo15.length}] ${memo15}` },
            { signature: 'sig-fail', err: null, blockTime: failTs, memo: `[${memoFail.length}] ${memoFail}` },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    try {
      const { res, state } = mockRes();
      await scoreHandler(mockReq('GET', { addr: caller, mode: 'audit' }, '10.0.0.99'), res);
      expect(state.status).toBe(200);
      const body = state.body as {
        summary: {
          closedCalls: number;
          deadPoolCalls: number;
          unscorableCalls: number;
          calls: Array<{ signature: string; status: string; candleResolution: string }>;
        };
      };
      expect(body.summary.closedCalls).toBe(2);
      expect(body.summary.deadPoolCalls).toBe(0);
      expect(body.summary.unscorableCalls).toBe(1);
      expect(body.summary.calls.find((c) => c.signature === 'sig-old')?.status).toBe('closed');
      expect(body.summary.calls.find((c) => c.signature === 'sig-15m')?.status).toBe('closed');
      expect(body.summary.calls.find((c) => c.signature === 'sig-fail')?.status).toBe('unscorable');
      expect(cgUrls.some((u) => u.includes('/ohlcv/hour') && u.includes('before_timestamp='))).toBe(true);
      expect(cgUrls.some((u) => u.includes('/ohlcv/minute') && u.includes('before_timestamp='))).toBe(true);
      expect(cgUrls.some((u) => u.includes(SOL_USDC_BENCHMARK_POOL) && u.includes(SOL_MINT))).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
      if (origCgKey === undefined) delete process.env.COINGECKO_API_KEY;
      else process.env.COINGECKO_API_KEY = origCgKey;
    }
  });

  it('falls back to single getTransaction on batch 429 and serves subsequent calls from immutable TX cache', async () => {
    const sponsor = '336sDT58GdtBr8sgP7T7CkPYvuGKqX2dAXd3YsudiAqj';
    const caller = '3DkGM9WhxbApVGZSD6PxKipma7DrTxFrpie1rptpA3YK';
    const bonkMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const bonkPool = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
    const memo = encodeCallMemo({ mint: bonkMint, pool: bonkPool, direction: 'U', horizonSec: 900 });
    const memoB58 = bs58.encode(Buffer.from(memo, 'utf8'));

    let singleTxCalls = 0;
    const origFetch = globalThis.fetch;
    const origRpc = process.env.SOLANA_DEVNET_RPC_URL;
    process.env.SOLANA_DEVNET_RPC_URL = 'https://api.devnet.solana.com';

    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      if (Array.isArray(parsed)) {
        return new Response(JSON.stringify({ error: 'batch unsupported' }), { status: 400 });
      }
      if (parsed.method === 'getSignaturesForAddress') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: [{ signature: 'sigCached1', err: null, blockTime: 1700000000, memo: `[${memo.length}] ${memo}` }],
          }),
          { status: 200 }
        );
      }
      if (parsed.method === 'getTransaction') {
        singleTxCalls += 1;
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: {
              blockTime: 1700000000,
              meta: { err: null },
              transaction: {
                signatures: ['sigCached1'],
                message: {
                  accountKeys: [sponsor, caller, MEMO_PROGRAM_ID],
                  header: { numRequiredSignatures: 2 },
                  instructions: [{ programIdIndex: 2, accounts: [1], data: memoB58 }],
                },
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    try {
      const first = await fetchSignerVerifiedHistory(caller);
      expect(first.partial).toBe(false);
      expect(first.calls.map((c) => c.signature)).toEqual(['sigCached1']);
      expect(singleTxCalls).toBe(1);

      const second = await fetchSignerVerifiedHistory(caller);
      expect(second.calls.map((c) => c.signature)).toEqual(['sigCached1']);
      expect(singleTxCalls).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
      if (origRpc === undefined) delete process.env.SOLANA_DEVNET_RPC_URL;
      else process.env.SOLANA_DEVNET_RPC_URL = origRpc;
    }
  });
});
