import { Platform } from 'react-native'

export const PALETTE = {
  bg: '#0A0D12',
  surface: '#11161F',
  surfaceElevated: '#171E2B',
  border: '#1E293B',
  borderStrong: '#334155',
  text: '#F8FAFC',
  secondary: '#CBD5E1',
  muted: '#94A3B8',
  dim: '#8A94A6',
  up: '#10B981',
  upBg: 'rgba(16, 185, 129, 0.14)',
  upBorder: 'rgba(16, 185, 129, 0.35)',
  down: '#F43F5E',
  downBg: 'rgba(244, 63, 94, 0.14)',
  downBorder: 'rgba(244, 63, 94, 0.35)',
  amber: '#F59E0B',
  amberBg: 'rgba(245, 158, 11, 0.14)',
  amberBorder: 'rgba(245, 158, 11, 0.35)',
  seeker: '#38BDF8',
  seekerBg: 'rgba(56, 189, 248, 0.14)',
  seekerBorder: 'rgba(56, 189, 248, 0.35)',
  accent: '#22D3EE',
} as const

export const TABULAR_NUMS = {
  fontVariant: ['tabular-nums'] as 'tabular-nums'[],
}

export const MONO_FONT = Platform.select({
  android: 'monospace',
  default: 'monospace',
})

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

export function formatUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  if (n < 0) return `-${formatUsd(-n)}`
  if (n === 0) return '$0.00'
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`
  if (n >= 1) return `$${n.toFixed(2)}`
  if (n >= 0.01) return `$${n.toFixed(4)}`
  if (n >= 1e-10) {
    const decimals = Math.min(12, Math.max(4, Math.ceil(-Math.log10(n)) + 2))
    const fixed = n
      .toFixed(decimals)
      .replace(/(\.\d*?[1-9])0+$/, '$1')
      .replace(/\.0+$/, '.00')
    return `$${fixed}`
  }
  return `$${n.toExponential(2)}`
}

export function formatSignedPct(r: number | null | undefined): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return '—'
  const pct = r * 100
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

export function formatSignedPct2(r: number | null | undefined): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return '—'
  const pct = r * 100
  const rounded = Math.abs(pct) < 0.005 ? 0 : pct
  const sign = rounded > 0 ? '+' : ''
  return `${sign}${rounded.toFixed(2)}%`
}

export function formatUsdPrecise(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  if (n < 0) return `-${formatUsdPrecise(-n)}`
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
