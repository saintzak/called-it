import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bs58 from 'bs58';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { beforeEach, describe, expect, it } from 'vitest';
import catchAllCg from '../api/cg/[...slug].js';
import tokenHandler from '../api/cg/token.js';
import { MEMO_PROGRAM_ID, encodeCallMemo } from '../src/core/index.js';
import { fetchSignerVerifiedHistory, parseJsonTxForCalls, selectCallCandidateSignatures } from '../src/history.js';
import { clearRateBucketsForTest, enforceRateLimit } from '../src/http.js';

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

function mockReq(method: string, query: Record<string, string> = {}, ip = '10.0.0.1'): VercelRequest {
  return {
    method,
    query,
    headers: { 'x-forwarded-for': ip },
    socket: { remoteAddress: ip },
  } as unknown as VercelRequest;
}

describe('proxy guards & tx parser', () => {
  beforeEach(() => {
    clearRateBucketsForTest();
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
});
