import type {
  CallDirection,
  CallHorizonSec,
  CallSnapshot,
  CallerVerdict,
  MintFreezeFlags,
  OhlcvTuple,
  PortfolioScoreSummary,
  VerdictMode,
} from '@/core/index'

export const API_BASE = (process.env.EXPO_PUBLIC_API_BASE_URL || 'https://called-it-api.vercel.app').replace(/\/+$/, '')

export interface AttributionInfo {
  text: string
  url: string
  onchainText: string
  onchainUrl: string
}

export interface HealthResponse {
  ok: boolean
  cluster: string
  coingecko?: {
    plan?: string
    rate_limit_request_per_minute?: number | null
    monthly_call_credit?: number | null
    current_remaining_monthly_calls?: number | null
    asOf?: string
    stale?: boolean
  }
  sponsorAddress?: string | null
  sponsorDevnetSol?: number | null
  sponsorBalanceError?: string | null
  attribution?: AttributionInfo
}

export interface TokenConditionsCard {
  mint: string
  name: string
  symbol: string
  imageUrl: string | null
  priceUsd: number | null
  poolAddress: string | null
  poolName: string | null
  liquidityUsd: number | null
  poolAgeHours: number | null
  buys24h: number | null
  sells24h: number | null
  buySellRatio: number | null
  top10Pct: number | null
  mintAuthority: 'yes' | 'no' | null
  freezeAuthority: 'yes' | 'no' | null
  mintFreeze: MintFreezeFlags | null
  gtScore: number | null
  fetchedAt: string
  asOf: string
  cached: boolean
  stale: boolean
  sources: {
    token: string
    info: string
    pools: string
    topHolders: string
  }
  attribution: AttributionInfo
}

export interface PoolToTokenResponse {
  pool: string
  poolName: string | null
  mint: string
  asOf: string
  stale: boolean
  attribution: AttributionInfo
}

export interface CommitTxResponse {
  cluster: string
  format: 'legacy' | 'v0'
  memo: string
  sponsorPubkey: string
  blockhash: string
  lastValidBlockHeight: number
  transactionBase64: string
}

export interface FaucetResponse {
  funded: boolean
  cluster?: string
  amountSol?: number
  signature?: string
  reason?: string
  balanceSol?: number
}

export interface TokenMetaEntry {
  symbol: string
  name: string
  imageUrl: string | null
}

export interface ScoreResponse {
  cluster: string
  summary: PortfolioScoreSummary
  verdict: CallerVerdict
  tokenMeta: Record<string, TokenMetaEntry>
  historyMeta?: {
    scannedSigs: number
    truncated: boolean
    partial: boolean
  }
  asOf: string
  attribution: AttributionInfo
}

export interface OhlcvSeriesResponse {
  pool: string
  mint: string
  timeframe: 'minute' | 'hour'
  candles: OhlcvTuple[]
  asOf: string
  stale: boolean
  attribution: AttributionInfo
}

export interface SeekerProfileResponse {
  found: boolean
  input: string
  address: string | null
  skrDomain: string | null
  isSeekerVerified: boolean
  memberNumbers: string[]
  mints: string[]
  network: string
  fetchedAt: string
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init)
  const text = await resp.text()
  let parsed: unknown = null
  try {
    parsed = JSON.parse(text)
  } catch {
    // plain text fallback
  }
  if (!resp.ok) {
    const errMsg =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `HTTP ${resp.status}`
    throw new Error(errMsg)
  }
  return parsed as T
}

export const api = {
  getHealth(): Promise<HealthResponse> {
    return fetchJson<HealthResponse>(`${API_BASE}/api/health`)
  },

  getTokenConditions(mint: string, pool?: string): Promise<TokenConditionsCard> {
    const qs = new URLSearchParams({ mint })
    if (pool) qs.set('pool', pool)
    return fetchJson<TokenConditionsCard>(`${API_BASE}/api/cg/token?${qs.toString()}`)
  },

  resolvePoolToToken(pool: string): Promise<PoolToTokenResponse> {
    const qs = new URLSearchParams({ pool })
    return fetchJson<PoolToTokenResponse>(`${API_BASE}/api/cg/pool-to-token?${qs.toString()}`)
  },

  requestCommitTx(body: {
    userPubkey: string
    mint: string
    pool: string
    direction: CallDirection
    horizonSec: CallHorizonSec
    snapshot?: Partial<CallSnapshot>
    format?: 'legacy' | 'v0'
  }): Promise<CommitTxResponse> {
    return fetchJson<CommitTxResponse>(`${API_BASE}/api/tx/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  },

  requestFaucet(address: string): Promise<FaucetResponse> {
    return fetchJson<FaucetResponse>(`${API_BASE}/api/faucet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
  },

  getScore(address: string, mode: VerdictMode): Promise<ScoreResponse> {
    const qs = new URLSearchParams({ mode })
    return fetchJson<ScoreResponse>(`${API_BASE}/api/score/${encodeURIComponent(address)}?${qs.toString()}`)
  },

  getSeekerProfile(addrOrDomain: string): Promise<SeekerProfileResponse> {
    return fetchJson<SeekerProfileResponse>(`${API_BASE}/api/seeker/${encodeURIComponent(addrOrDomain)}`)
  },

  getOhlcv(
    pool: string,
    mint: string,
    timeframe: 'minute' | 'hour' = 'hour',
    limit = 24,
  ): Promise<OhlcvSeriesResponse> {
    const qs = new URLSearchParams({
      pool,
      mint,
      timeframe,
      limit: String(limit),
    })
    return fetchJson<OhlcvSeriesResponse>(`${API_BASE}/api/cg/ohlcv?${qs.toString()}`)
  },
}
