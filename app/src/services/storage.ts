import { createMMKV } from 'react-native-mmkv'
import type { CallDirection, CallHorizonSec } from '@/core/index'

const storage = createMMKV({ id: 'called-it-cache' })

const PENDING_CALLS_KEY = 'pending-calls:v1'
const RECENT_AUDITS_KEY = 'recent-audits:v1'
export const PENDING_CALL_TTL_SEC = 180

export interface PendingCallItem {
  signature: string
  wallet: string
  mint: string
  pool: string
  symbol: string
  direction: CallDirection
  horizonSec: CallHorizonSec
  createdAtSec: number
}

export interface RecentAuditItem {
  address: string
  label: string
  isSeekerVerified: boolean
  checkedAt: number
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = storage.getString(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function getPendingCalls(wallet?: string): PendingCallItem[] {
  const all = readJson<PendingCallItem[]>(PENDING_CALLS_KEY, [])
  const cutoff = Math.floor(Date.now() / 1000) - PENDING_CALL_TTL_SEC
  const fresh = all.filter((c) => c.createdAtSec >= cutoff)
  if (fresh.length !== all.length) {
    storage.set(PENDING_CALLS_KEY, JSON.stringify(fresh))
  }
  return wallet ? fresh.filter((c) => c.wallet === wallet) : fresh
}

export function addPendingCall(item: PendingCallItem): void {
  const cur = getPendingCalls().filter((c) => c.signature !== item.signature)
  cur.unshift(item)
  storage.set(PENDING_CALLS_KEY, JSON.stringify(cur.slice(0, 25)))
}

export function removeConfirmedPendingCalls(confirmedSignatures: Set<string>): void {
  const cur = getPendingCalls()
  const filtered = cur.filter((c) => !confirmedSignatures.has(c.signature))
  if (filtered.length !== cur.length) {
    storage.set(PENDING_CALLS_KEY, JSON.stringify(filtered))
  }
}

export function getRecentAudits(): RecentAuditItem[] {
  return readJson<RecentAuditItem[]>(RECENT_AUDITS_KEY, [])
}

export function saveRecentAudit(item: RecentAuditItem): void {
  const cur = getRecentAudits().filter((a) => a.address !== item.address)
  cur.unshift(item)
  storage.set(RECENT_AUDITS_KEY, JSON.stringify(cur.slice(0, 8)))
}
