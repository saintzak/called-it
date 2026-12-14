import { buildMintFreezeFlags, type MintFreezeFlags } from './core/index.js';

export const COINGECKO_PRO_BASE = 'https://pro-api.coingecko.com/api/v3';

export const ATTRIBUTION = {
  text: 'Data provided by CoinGecko',
  url: 'https://www.coingecko.com/en/api',
  onchainText: 'On-chain data by GeckoTerminal',
  onchainUrl: 'https://www.geckoterminal.com',
} as const;

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const MAJOR_QUOTES = new Set([SOL_MINT, USDC_MINT, USDT_MINT]);

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

const memCache = new Map<string, CacheEntry<unknown>>();

export interface CgFetchResult<T> {
  data: T;
  fetchedAt: string;
  cached: boolean;
  stale: boolean;
  asOf: string;
}

function getApiKey(): string {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) {
    throw new Error('COINGECKO_API_KEY is not configured on proxy');
  }
  return key;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchCg<T>(
  pathWithQuery: string,
  opts: { ttlMs?: number; staleMaxMs?: number } = {}
): Promise<CgFetchResult<T>> {
  const { ttlMs = 30_000, staleMaxMs = 15 * 60_000 } = opts;
  const now = Date.now();
  const existing = memCache.get(pathWithQuery) as CacheEntry<T> | undefined;

  if (existing && now - existing.fetchedAt <= ttlMs) {
    const iso = new Date(existing.fetchedAt).toISOString();
    return { data: existing.data, fetchedAt: iso, cached: true, stale: false, asOf: iso };
  }

  const key = getApiKey();
  const url = `${COINGECKO_PRO_BASE}${pathWithQuery}`;

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'x-cg-pro-api-key': key,
          Accept: 'application/json',
          'User-Agent': 'called-it-proxy/1.0',
        },
      });
      if (resp.status === 429 || resp.status >= 500) {
        lastErr = new Error(`CoinGecko HTTP ${resp.status}`);
        if (attempt === 0) {
          await sleep(450);
          continue;
        }
        break;
      }
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`CoinGecko HTTP ${resp.status}: ${text.slice(0, 140)}`);
      }
      const data = (await resp.json()) as T;
      memCache.set(pathWithQuery, { data, fetchedAt: now });
      const iso = new Date(now).toISOString();
      return { data, fetchedAt: iso, cached: false, stale: false, asOf: iso };
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
      if (attempt === 0) await sleep(350);
    }
  }

  if (existing && now - existing.fetchedAt <= staleMaxMs) {
    const iso = new Date(existing.fetchedAt).toISOString();
    return { data: existing.data, fetchedAt: iso, cached: true, stale: true, asOf: iso };
  }

  throw lastErr ?? new Error('CoinGecko request failed');
}

export interface TokenConditionsCard {
  mint: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  priceUsd: number | null;
  poolAddress: string | null;
  poolName: string | null;
  liquidityUsd: number | null;
  poolAgeHours: number | null;
  buys24h: number | null;
  sells24h: number | null;
  buySellRatio: number | null;
  top10Pct: number | null;
  mintAuthority: 'yes' | 'no' | null;
  freezeAuthority: 'yes' | 'no' | null;
  mintFreeze: MintFreezeFlags | null;
  gtScore: number | null;
  fetchedAt: string;
  asOf: string;
  cached: boolean;
  stale: boolean;
  sources: {
    token: string;
    info: string;
    pools: string;
    topHolders: string;
  };
  attribution: typeof ATTRIBUTION;
}

interface RawPoolItem {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    reserve_in_usd?: string | number | null;
    pool_created_at?: string | null;
    volume_usd?: { h24?: string | number | null };
    transactions?: {
      h24?: { buys?: number; sells?: number };
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

function numOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function pickBestPool(pools: RawPoolItem[], preferredPool?: string): RawPoolItem | null {
  if (pools.length === 0) return null;
  if (preferredPool) {
    const matched = pools.find((p) => p.attributes?.address === preferredPool);
    if (matched) return matched;
  }

  const scored = pools
    .map((p) => {
      const a = p.attributes ?? {};
      const reserve = numOrNull(a.reserve_in_usd) ?? 0;
      const vol24 = numOrNull(a.volume_usd?.h24) ?? 0;
      const buys = a.transactions?.h24?.buys ?? 0;
      const sells = a.transactions?.h24?.sells ?? 0;
      const tx24 = buys + sells;
      const baseId = p.relationships?.base_token?.data?.id?.replace('solana_', '') ?? '';
      const quoteId = p.relationships?.quote_token?.data?.id?.replace('solana_', '') ?? '';
      const hasMajorQuote = MAJOR_QUOTES.has(baseId) || MAJOR_QUOTES.has(quoteId);

      // Avoid dead/manipulated pools with suspicious >$100M reserve and almost no trades
      const suspicious = reserve > 100_000_000 && tx24 < 25;
      let rank = 0;
      if (!suspicious && tx24 > 0) rank += 1_000_000_000;
      if (hasMajorQuote) rank += 100_000_000;
      rank += Math.min(vol24, 50_000_000) * 1.5 + Math.min(reserve, 50_000_000);
      return { pool: p, rank };
    })
    .sort((a, b) => b.rank - a.rank);

  return scored[0]?.pool ?? pools[0] ?? null;
}

export async function fetchTokenConditions(
  mint: string,
  preferredPool?: string
): Promise<TokenConditionsCard> {
  const tokenPath = `/onchain/networks/solana/tokens/${mint}`;
  const infoPath = `/onchain/networks/solana/tokens/${mint}/info`;
  const poolsPath = `/onchain/networks/solana/tokens/${mint}/pools?page=1`;
  const holdersPath = `/onchain/networks/solana/tokens/${mint}/top_holders?holders=10`;

  const [tokenRes, infoRes, poolsRes, holdersRes] = await Promise.allSettled([
    fetchCg<{ data?: { attributes?: Record<string, unknown> } }>(tokenPath, { ttlMs: 30_000 }),
    fetchCg<{ data?: { attributes?: Record<string, unknown> } }>(infoPath, { ttlMs: 120_000 }),
    fetchCg<{ data?: RawPoolItem[] }>(poolsPath, { ttlMs: 30_000 }),
    fetchCg<{ data?: { attributes?: { holders?: Array<{ percentage?: string | number }> } } }>(
      holdersPath,
      { ttlMs: 120_000 }
    ),
  ]);

  if (tokenRes.status === 'rejected' && poolsRes.status === 'rejected') {
    throw tokenRes.reason;
  }

  const tWrap = tokenRes.status === 'fulfilled' ? tokenRes.value : null;
  const iWrap = infoRes.status === 'fulfilled' ? infoRes.value : null;
  const pWrap = poolsRes.status === 'fulfilled' ? poolsRes.value : null;
  const hWrap = holdersRes.status === 'fulfilled' ? holdersRes.value : null;

  const tAttr = (tWrap?.data?.data?.attributes ?? {}) as Record<string, unknown>;
  const iAttr = (iWrap?.data?.data?.attributes ?? {}) as Record<string, unknown>;
  const poolsList = pWrap?.data?.data ?? [];

  let chosenPool = pickBestPool(poolsList, preferredPool);
  if (preferredPool && !chosenPool) {
    try {
      const directPool = await fetchCg<{ data?: RawPoolItem }>(
        `/onchain/networks/solana/pools/${preferredPool}`,
        { ttlMs: 30_000 }
      );
      if (directPool.data?.data) chosenPool = directPool.data.data;
    } catch {
      // ignore if pool lookup failed
    }
  }

  const pAttr = chosenPool?.attributes;
  const liquidityUsd = numOrNull(pAttr?.reserve_in_usd) ?? numOrNull(tAttr.total_reserve_in_usd);
  let poolAgeHours: number | null = null;
  if (pAttr?.pool_created_at) {
    const createdMs = Date.parse(pAttr.pool_created_at);
    if (Number.isFinite(createdMs)) {
      poolAgeHours = Math.max(0, Math.round((Date.now() - createdMs) / 3_600_000));
    }
  }

  const buys24h = typeof pAttr?.transactions?.h24?.buys === 'number' ? pAttr.transactions.h24.buys : null;
  const sells24h = typeof pAttr?.transactions?.h24?.sells === 'number' ? pAttr.transactions.h24.sells : null;
  let buySellRatio: number | null = null;
  if (buys24h !== null && sells24h !== null) {
    buySellRatio = sells24h > 0 ? Number((buys24h / sells24h).toFixed(2)) : buys24h > 0 ? buys24h : 0;
  }

  let top10Pct: number | null = null;
  const holdersObj = iAttr.holders as { distribution_percentage?: { top_10?: string | number } } | undefined;
  const infoTop10 = numOrNull(holdersObj?.distribution_percentage?.top_10);
  if (infoTop10 !== null) {
    top10Pct = Number(infoTop10.toFixed(1));
  } else if (hWrap?.data?.data?.attributes?.holders?.length) {
    const sum = hWrap.data.data.attributes.holders
      .slice(0, 10)
      .reduce((acc, h) => acc + (numOrNull(h.percentage) ?? 0), 0);
    if (sum > 0) top10Pct = Number(Math.min(100, sum).toFixed(1));
  }

  const rawMintAuth = iAttr.mint_authority;
  const rawFreezeAuth = iAttr.freeze_authority;
  const mintAuthority: 'yes' | 'no' | null =
    rawMintAuth === 'yes' || rawMintAuth === 'no' ? rawMintAuth : null;
  const freezeAuthority: 'yes' | 'no' | null =
    rawFreezeAuth === 'yes' || rawFreezeAuth === 'no' ? rawFreezeAuth : null;
  const mintFreeze = buildMintFreezeFlags(
    mintAuthority === null ? null : mintAuthority === 'yes',
    freezeAuthority === null ? null : freezeAuthority === 'yes'
  );

  const anyStale = Boolean(tWrap?.stale || iWrap?.stale || pWrap?.stale || hWrap?.stale);
  const asOf = tWrap?.asOf ?? pWrap?.asOf ?? new Date().toISOString();

  return {
    mint,
    name: String(tAttr.name || iAttr.name || mint.slice(0, 6)),
    symbol: String(tAttr.symbol || iAttr.symbol || 'TOKEN'),
    imageUrl: (tAttr.image_url as string | undefined) ?? (iAttr.image_url as string | undefined) ?? null,
    priceUsd: numOrNull(tAttr.price_usd),
    poolAddress: pAttr?.address ?? preferredPool ?? null,
    poolName: pAttr?.name ?? null,
    liquidityUsd,
    poolAgeHours,
    buys24h,
    sells24h,
    buySellRatio,
    top10Pct,
    mintAuthority,
    freezeAuthority,
    mintFreeze,
    gtScore: numOrNull(iAttr.gt_score),
    fetchedAt: tWrap?.fetchedAt ?? pWrap?.fetchedAt ?? asOf,
    asOf,
    cached: Boolean(tWrap?.cached || pWrap?.cached),
    stale: anyStale,
    sources: {
      token: tokenPath,
      info: infoPath,
      pools: poolsPath,
      topHolders: holdersPath,
    },
    attribution: ATTRIBUTION,
  };
}
