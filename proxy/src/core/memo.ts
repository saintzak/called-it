import { isValidSolanaAddress } from './base58.js';

export const MEMO_PROGRAM_ID = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const MEMO_SCHEMA_PREFIX = 'ci1';
export const MAX_MEMO_BYTES = 256;

export const ALLOWED_HORIZONS = [900, 3600, 14400, 86400, 604800] as const;
export type CallHorizonSec = (typeof ALLOWED_HORIZONS)[number];
export type CallDirection = 'U' | 'D';
export type MintFreezeFlags = '00' | '10' | '01' | '11';

export interface CallSnapshot {
  liquidityUsd: number | null;
  poolAgeHours: number | null;
  buySellRatio: number | null;
  top10Pct: number | null;
  mintFreeze: MintFreezeFlags | null;
}

export interface CallMemoPayload {
  version: 'ci1';
  mint: string;
  pool: string;
  direction: CallDirection;
  horizonSec: CallHorizonSec;
  snapshot: CallSnapshot;
}

const HORIZON_SET = new Set<number>(ALLOWED_HORIZONS);
const MF_SET = new Set<string>(['00', '10', '01', '11']);

export function isAllowedHorizon(sec: number): sec is CallHorizonSec {
  return Number.isInteger(sec) && HORIZON_SET.has(sec);
}

export function formatHorizonLabel(sec: CallHorizonSec): string {
  switch (sec) {
    case 900:
      return '15m';
    case 3600:
      return '1h';
    case 14400:
      return '4h';
    case 86400:
      return '24h';
    case 604800:
      return '7d';
  }
}

export function buildMintFreezeFlags(
  mintAuthorityActive: boolean | null,
  freezeAuthorityActive: boolean | null
): MintFreezeFlags | null {
  if (mintAuthorityActive === null && freezeAuthorityActive === null) return null;
  const m = mintAuthorityActive ? '1' : '0';
  const f = freezeAuthorityActive ? '1' : '0';
  return `${m}${f}` as MintFreezeFlags;
}

function fmtOptInt(val: number | null): string {
  if (val === null || !Number.isFinite(val) || val < 0) return '-';
  return String(Math.round(val));
}

function fmtOptHours(val: number | null): string {
  if (val === null || !Number.isFinite(val) || val < 0) return '-';
  return `${Math.round(val)}h`;
}

function fmtOptRatio(val: number | null): string {
  if (val === null || !Number.isFinite(val) || val < 0) return '-';
  return Math.min(999.99, val).toFixed(2);
}

function fmtOptPct(val: number | null): string {
  if (val === null || !Number.isFinite(val) || val < 0 || val > 100) return '-';
  return val.toFixed(1);
}

/**
 * Encode a validated ci1 Memo v2 commitment string.
 * Throws if mint, pool, direction, or horizon is invalid or serialized length exceeds MAX_MEMO_BYTES.
 */
export function encodeCallMemo(input: {
  mint: string;
  pool: string;
  direction: CallDirection;
  horizonSec: CallHorizonSec;
  snapshot?: Partial<CallSnapshot>;
}): string {
  if (!isValidSolanaAddress(input.mint)) {
    throw new Error('Invalid mint address for ci1 memo');
  }
  if (!isValidSolanaAddress(input.pool)) {
    throw new Error('Invalid pool address for ci1 memo');
  }
  if (input.direction !== 'U' && input.direction !== 'D') {
    throw new Error('Invalid direction for ci1 memo');
  }
  if (!isAllowedHorizon(input.horizonSec)) {
    throw new Error('Invalid horizonSec for ci1 memo');
  }

  const snap: CallSnapshot = {
    liquidityUsd: input.snapshot?.liquidityUsd ?? null,
    poolAgeHours: input.snapshot?.poolAgeHours ?? null,
    buySellRatio: input.snapshot?.buySellRatio ?? null,
    top10Pct: input.snapshot?.top10Pct ?? null,
    mintFreeze: input.snapshot?.mintFreeze ?? null,
  };

  if (snap.mintFreeze !== null && !MF_SET.has(snap.mintFreeze)) {
    throw new Error('Invalid mintFreeze flags for ci1 memo');
  }

  const parts = [
    MEMO_SCHEMA_PREFIX,
    `m=${input.mint}`,
    `p=${input.pool}`,
    `d=${input.direction}`,
    `h=${input.horizonSec}`,
    `liq=${fmtOptInt(snap.liquidityUsd)}`,
    `age=${fmtOptHours(snap.poolAgeHours)}`,
    `bs=${fmtOptRatio(snap.buySellRatio)}`,
    `t10=${fmtOptPct(snap.top10Pct)}`,
    `mf=${snap.mintFreeze ?? '-'}`,
  ];

  const memo = parts.join('|');
  const byteLength = new TextEncoder().encode(memo).length;
  if (byteLength > MAX_MEMO_BYTES) {
    throw new Error(`Encoded memo exceeds ${MAX_MEMO_BYTES} bytes (${byteLength})`);
  }
  return memo;
}

function parseNonNegNumber(raw: string | undefined): number | null {
  if (!raw || raw === '-') return null;
  if (!/^\d+(\.\d+)?$/.test(raw)) return Number.NaN;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function parseOptionalHours(raw: string | undefined): number | null {
  if (!raw || raw === '-') return null;
  const m = /^(\d+)h$/.exec(raw);
  if (!m) return Number.NaN;
  return Number(m[1]);
}

const ALLOWED_KEYS = new Set(['m', 'p', 'd', 'h', 'liq', 'age', 'bs', 't10', 'mf']);

/**
 * Decode and strictly validate a ci1 Memo v2 string. Returns null on any malformed input.
 */
export function decodeCallMemo(raw: string): CallMemoPayload | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (new TextEncoder().encode(trimmed).length > MAX_MEMO_BYTES) return null;

  const segments = trimmed.split('|');
  if (segments.length < 5 || segments[0] !== MEMO_SCHEMA_PREFIX) return null;

  const kv = new Map<string, string>();
  for (let i = 1; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const eqIdx = seg.indexOf('=');
    if (eqIdx <= 0) return null;
    const key = seg.slice(0, eqIdx);
    const val = seg.slice(eqIdx + 1);
    if (!ALLOWED_KEYS.has(key) || kv.has(key) || val.length === 0) return null;
    kv.set(key, val);
  }

  const mint = kv.get('m');
  const pool = kv.get('p');
  const dir = kv.get('d');
  const hStr = kv.get('h');
  if (!mint || !pool || !dir || !hStr) return null;
  if (!isValidSolanaAddress(mint) || !isValidSolanaAddress(pool)) return null;
  if (dir !== 'U' && dir !== 'D') return null;
  if (!/^\d+$/.test(hStr)) return null;
  const horizonSec = Number(hStr);
  if (!isAllowedHorizon(horizonSec)) return null;

  const liquidityUsd = parseNonNegNumber(kv.get('liq'));
  const poolAgeHours = parseOptionalHours(kv.get('age'));
  const buySellRatio = parseNonNegNumber(kv.get('bs'));
  const top10Pct = parseNonNegNumber(kv.get('t10'));
  if (
    Number.isNaN(liquidityUsd) ||
    Number.isNaN(poolAgeHours) ||
    Number.isNaN(buySellRatio) ||
    Number.isNaN(top10Pct)
  ) {
    return null;
  }
  if (top10Pct !== null && top10Pct > 100) return null;

  const mfRaw = kv.get('mf');
  let mintFreeze: MintFreezeFlags | null = null;
  if (mfRaw !== undefined && mfRaw !== '-') {
    if (!MF_SET.has(mfRaw)) return null;
    mintFreeze = mfRaw as MintFreezeFlags;
  }

  return {
    version: 'ci1',
    mint,
    pool,
    direction: dir,
    horizonSec,
    snapshot: {
      liquidityUsd,
      poolAgeHours,
      buySellRatio,
      top10Pct,
      mintFreeze,
    },
  };
}
