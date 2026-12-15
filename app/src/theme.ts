import type { TextStyle } from 'react-native'

export const PALETTE = {
  bg: '#090B0E',
  surface: '#111419',
  surfaceElevated: '#15191E',
  surfaceHigh: '#232832',
  hairline: '#2C333D',
  dashedRule: '#43484D',
  border: '#2C333D',
  borderStrong: '#4B5058',
  text: '#F5F6F4',
  secondary: '#B7BCC3',
  muted: '#999FA8',
  dim: '#7A828E',
  up: '#28D794',
  upBg: 'rgba(40, 215, 148, 0.14)',
  upBorder: 'rgba(40, 215, 148, 0.42)',
  down: '#FF6866',
  downBg: '#371A21',
  downBorder: '#703136',
  amber: '#EAB308',
  amberBg: 'rgba(234, 179, 8, 0.14)',
  amberBorder: 'rgba(234, 179, 8, 0.35)',
  seeker: '#7DD3FC',
  seekerBg: 'rgba(125, 211, 252, 0.12)',
  seekerBorder: 'rgba(125, 211, 252, 0.35)',
  pillActiveBg: '#F5F6F4',
  pillActiveText: '#090B0E',
  tabBarBg: '#0D1015',
  tabActivePill: '#1E232B',
  accent: '#F5F6F4',
} as const

export const FONT = {
  displayMedium: 'SpaceGrotesk-Medium',
  displayBold: 'SpaceGrotesk-Bold',
  uiRegular: 'Inter-Regular',
  uiMedium: 'Inter-Medium',
  uiSemiBold: 'Inter-SemiBold',
  uiBold: 'Inter-Bold',
  mono: 'DMMono-Regular',
} as const

export const TABULAR_NUMS: Pick<TextStyle, 'fontVariant'> = {
  fontVariant: ['tabular-nums'],
}

const ANDROID_BASE: Pick<TextStyle, 'includeFontPadding'> = {
  includeFontPadding: false,
}

export const TYPE = {
  screenTitle: {
    ...ANDROID_BASE,
    fontFamily: FONT.displayBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    color: PALETTE.text,
  } satisfies TextStyle,
  heroPrice: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiBold,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.6,
    paddingRight: 2,
    color: PALETTE.text,
  } satisfies TextStyle,
  heroStat: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiBold,
    fontSize: 42,
    lineHeight: 50,
    letterSpacing: -0.8,
    paddingRight: 2,
    color: PALETTE.text,
  } satisfies TextStyle,
  heroStatEmpty: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiBold,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.6,
    color: PALETTE.text,
  } satisfies TextStyle,
  sheetHeroAlpha: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiBold,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.6,
    paddingRight: 2,
  } satisfies TextStyle,
  sectionHeader: {
    ...ANDROID_BASE,
    fontFamily: FONT.uiSemiBold,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 1.0,
    color: PALETTE.muted,
    textTransform: 'uppercase',
  } satisfies TextStyle,
  sectionHeaderPlain: {
    ...ANDROID_BASE,
    fontFamily: FONT.uiSemiBold,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 1.0,
    color: PALETTE.muted,
  } satisfies TextStyle,
  tokenSymbol: {
    ...ANDROID_BASE,
    fontFamily: FONT.displayBold,
    fontSize: 18,
    lineHeight: 23,
    letterSpacing: -0.3,
    color: PALETTE.text,
  } satisfies TextStyle,
  cardTitle: {
    ...ANDROID_BASE,
    fontFamily: FONT.displayMedium,
    fontSize: 16,
    lineHeight: 22,
    color: PALETTE.text,
  } satisfies TextStyle,
  body: {
    ...ANDROID_BASE,
    fontFamily: FONT.uiRegular,
    fontSize: 14,
    lineHeight: 20,
    color: PALETTE.secondary,
  } satisfies TextStyle,
  bodyMedium: {
    ...ANDROID_BASE,
    fontFamily: FONT.uiMedium,
    fontSize: 14,
    lineHeight: 20,
    color: PALETTE.text,
  } satisfies TextStyle,
  bodySemiBold: {
    ...ANDROID_BASE,
    fontFamily: FONT.uiSemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: PALETTE.text,
  } satisfies TextStyle,
  caption: {
    ...ANDROID_BASE,
    fontFamily: FONT.uiRegular,
    fontSize: 12,
    lineHeight: 17,
    color: PALETTE.muted,
  } satisfies TextStyle,
  captionMedium: {
    ...ANDROID_BASE,
    fontFamily: FONT.uiMedium,
    fontSize: 12,
    lineHeight: 17,
    color: PALETTE.secondary,
  } satisfies TextStyle,
  captionTabular: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiRegular,
    fontSize: 11,
    lineHeight: 15,
    color: PALETTE.muted,
  } satisfies TextStyle,
  rowMetric: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiSemiBold,
    fontSize: 14,
    lineHeight: 19,
    color: PALETTE.text,
  } satisfies TextStyle,
  button: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiSemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: PALETTE.pillActiveText,
  } satisfies TextStyle,
  buttonCompact: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.uiSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: PALETTE.text,
  } satisfies TextStyle,
  mono: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.mono,
    fontSize: 12,
    lineHeight: 17,
    color: PALETTE.secondary,
  } satisfies TextStyle,
  monoSmall: {
    ...ANDROID_BASE,
    ...TABULAR_NUMS,
    fontFamily: FONT.mono,
    fontSize: 11,
    lineHeight: 15,
    color: PALETTE.muted,
  } satisfies TextStyle,
} as const

export const QUICK_TOKENS = [
  {
    symbol: 'BONK',
    label: 'BONK',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    pool: '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9',
  },
  {
    symbol: 'JUP',
    label: 'JUP',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  },
  {
    symbol: 'WIF',
    label: 'WIF',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  },
  {
    symbol: 'POPCAT',
    label: 'POPCAT',
    mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
  },
] as const

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return ''
  let zeros = 0
  while (zeros < bytes.length && bytes[zeros] === 0) {
    zeros += 1
  }
  const size = Math.ceil(((bytes.length - zeros) * 138) / 100) + 1
  const b58 = new Uint8Array(size)
  let length = 0
  for (let i = zeros; i < bytes.length; i += 1) {
    let carry = bytes[i] ?? 0
    let j = 0
    for (let it = b58.length - 1; (carry !== 0 || j < length) && it >= 0; it -= 1, j += 1) {
      carry += 256 * (b58[it] ?? 0)
      b58[it] = carry % 58
      carry = Math.floor(carry / 58)
    }
    length = j
  }
  let start = b58.length - length
  while (start < b58.length && b58[start] === 0) {
    start += 1
  }
  let out = '1'.repeat(zeros)
  for (let i = start; i < b58.length; i += 1) {
    out += BASE58_ALPHABET[b58[i] ?? 0] ?? ''
  }
  return out
}

export function cleanTokenImageUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed.startsWith('https://')) return null
  const lower = trimmed.toLowerCase()
  if (lower.includes('missing.png') || lower.includes('/missing') || lower.endsWith('.svg')) {
    return null
  }
  return trimmed
}

export function formatRelativeTime(asOf?: string | null, nowMs = Date.now()): string | null {
  if (!asOf) return null
  const ts = Date.parse(asOf)
  if (!Number.isFinite(ts)) return null
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000))
  if (diffSec < 10) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.round(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.round(diffMin / 60)
  if (diffHr < 48) return `${diffHr}h ago`
  return `${Math.round(diffHr / 24)}d ago`
}

export function formatUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  if (n < 0) return `−${formatUsd(-n)}`
  if (n === 0) return '$0.00'
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`
  if (n >= 1) return `$${n.toFixed(2)}`
  if (n >= 0.01) return `$${n.toFixed(4)}`
  if (n >= 1e-10) {
    const decimals = Math.min(12, Math.max(4, Math.floor(-Math.log10(n)) + 3))
    const rounded = Number(n.toPrecision(3))
    return `$${rounded.toFixed(decimals)}`
  }
  return `$${n.toExponential(2)}`
}

export function formatSignedPct(r: number | null | undefined): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return '—'
  const pct = r * 100
  const rounded = Math.abs(pct) < 0.05 ? 0 : pct
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : ''
  return `${sign}${Math.abs(rounded).toFixed(1)}%`
}

export function formatSignedPct2(r: number | null | undefined): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return '—'
  const pct = r * 100
  const rounded = Math.abs(pct) < 0.005 ? 0 : pct
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : ''
  return `${sign}${Math.abs(rounded).toFixed(2)}%`
}

export function formatUsdPrecise(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  if (n < 0) return `−${formatUsdPrecise(-n)}`
  if (n === 0) return '$0.00'
  if (n >= 100) return formatUsd(n)
  if (n >= 1e-10) {
    const decimals = Math.min(12, Math.max(4, Math.floor(-Math.log10(n)) + 5))
    const rounded = Number(n.toPrecision(5))
    return `$${rounded
      .toFixed(decimals)
      .replace(/(\.\d*?[1-9])0+$/, '$1')
      .replace(/\.0+$/, '.00')}`
  }
  return `$${n.toExponential(4)}`
}

export function formatAgeHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return '—'
  if (hours < 24) return `${Math.round(hours)}h`
  const days = hours / 24
  if (days < 60) return `${Math.round(days)}d`
  return `${Math.round(days / 30)}mo`
}

export function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`
}
