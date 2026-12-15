import Ionicons from '@expo/vector-icons/Ionicons'
import React, { memo, useCallback, useMemo, useState } from 'react'
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { formatHorizonLabel, type ScoredCall } from '@/core/index'
import type { ScoreResponse, SeekerProfileResponse, TokenMetaEntry } from '@/services/api'
import type { PendingCallItem } from '@/services/storage'
import {
  MONO_FONT,
  PALETTE,
  TABULAR_NUMS,
  formatAgeHours,
  formatSignedPct,
  formatSignedPct2,
  formatUsd,
  formatUsdPrecise,
  shortAddr,
} from '@/theme'
import { AttributionFooter } from './attribution-footer'

type FilterKind = 'all' | 'open' | 'closed' | 'flagged'

function formatMintFreeze(flags: string | null | undefined): string {
  switch (flags) {
    case '00':
      return 'Mint & Freeze renounced ✓'
    case '10':
      return 'Mint active · Freeze renounced'
    case '01':
      return 'Mint renounced · Freeze active'
    case '11':
      return 'Mint active · Freeze active'
    default:
      return '—'
  }
}

export function ScoreBoard({
  score,
  seeker,
  seekerError,
  onRetrySeeker,
  pendingCalls = [],
  isLoading,
  error,
  onRefresh,
  onMakeCall,
  mode = 'self',
}: {
  score: ScoreResponse | undefined
  seeker: SeekerProfileResponse | undefined
  seekerError?: string | null
  onRetrySeeker?: () => void
  pendingCalls?: PendingCallItem[]
  isLoading: boolean
  error: string | null
  onRefresh: () => void
  onMakeCall?: () => void
  mode?: 'self' | 'audit'
}) {
  const [filter, setFilter] = useState<FilterKind>('all')
  const [selectedCall, setSelectedCall] = useState<ScoredCall | null>(null)

  const filteredCalls = useMemo(() => {
    const list = score?.summary.calls ?? []
    switch (filter) {
      case 'open':
        return list.filter((c) => c.status === 'open')
      case 'closed':
        return list.filter((c) => c.status === 'closed')
      case 'flagged':
        return list.filter((c) => c.hedged || c.status === 'unscorable' || c.status === 'dead_pool' || c.entryStale)
      default:
        return list
    }
  }, [score, filter])

  const indexedSigs = useMemo(() => new Set((score?.summary.calls ?? []).map((c) => c.signature)), [score])
  const unindexedPending = useMemo(
    () => pendingCalls.filter((p) => !indexedSigs.has(p.signature)),
    [pendingCalls, indexedSigs],
  )

  const handleOpenCall = useCallback((call: ScoredCall) => {
    setSelectedCall(call)
  }, [])

  const seekerCard =
    seeker?.isSeekerVerified || seekerError ? (
      <View
        style={[styles.seekerCard, seeker?.isSeekerVerified ? styles.seekerCardVerified : styles.seekerCardStandard]}
      >
        <View style={styles.seekerTop}>
          <Ionicons
            color={seeker?.isSeekerVerified ? PALETTE.seeker : PALETTE.amber}
            name={seeker?.isSeekerVerified ? 'shield-checkmark' : 'alert-circle-outline'}
            size={18}
          />
          <Text style={[styles.seekerTitle, seeker?.isSeekerVerified && { color: PALETTE.seeker }]}>
            {seeker?.isSeekerVerified
              ? `Seeker-Verified Caller · SGT #${seeker.memberNumbers[0] ?? '—'}`
              : 'Seeker Genesis Token check unavailable (503)'}
          </Text>
        </View>
        {seeker?.address ? (
          <Text style={[styles.seekerAddr, { fontFamily: MONO_FONT }]}>
            {seeker.skrDomain ? `${seeker.skrDomain} · ${shortAddr(seeker.address)}` : shortAddr(seeker.address)}
          </Text>
        ) : null}
        <Text style={styles.seekerSub}>
          {seeker?.isSeekerVerified
            ? '1 Seeker Genesis Token = 1 sybil-resistant caller record on mainnet.'
            : 'Mainnet SGT lookup failed — never inferred as unverified.'}
        </Text>
        {seekerError && onRetrySeeker ? (
          <Pressable onPress={onRetrySeeker} style={styles.inlineRetry}>
            <Text style={styles.inlineRetryText}>Retry Mainnet SGT Check</Text>
          </Pressable>
        ) : null}
      </View>
    ) : null

  if (isLoading && !score) {
    return (
      <View style={styles.container}>
        {seekerCard}
        <View style={styles.centerBox}>
          <ActivityIndicator color={PALETTE.accent} size="large" />
          <Text style={styles.loadingText}>Verifying signer history & CoinGecko candles…</Text>
        </View>
      </View>
    )
  }

  if (error && !score) {
    return (
      <View style={styles.container}>
        {seekerCard}
        <View style={styles.errorBox}>
          <Text style={styles.errorTitle}>Could not score wallet</Text>
          <Text style={styles.errorBody}>{error}</Text>
          <Pressable onPress={onRefresh} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      </View>
    )
  }

  if (!score) return seekerCard

  const { summary, verdict, tokenMeta } = score
  const toneColor =
    verdict.tone === 'positive' ? PALETTE.up : verdict.tone === 'caution' ? PALETTE.amber : PALETTE.seeker

  const noSgtFootnote =
    !seeker?.isSeekerVerified && !seekerError ? (
      <Text style={styles.noSgtFootnote}>No Seeker Genesis Token on this wallet — calls still count.</Text>
    ) : null

  if (summary.totalCalls === 0 && unindexedPending.length === 0) {
    const isAudit = mode === 'audit'
    return (
      <View style={styles.container}>
        {seekerCard}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={[styles.verdictPill, { borderColor: isAudit ? PALETTE.muted : PALETTE.accent }]}>
              <Text style={[styles.verdictPillText, { color: isAudit ? PALETTE.muted : PALETTE.accent }]}>
                {isAudit ? 'NO VERIFIED CALLS' : 'READY TO PROVE IT'}
              </Text>
            </View>
            <Pressable onPress={onRefresh} style={styles.refreshBtn}>
              <Ionicons color={PALETTE.muted} name="refresh" size={16} />
            </Pressable>
          </View>
          <Text style={styles.heroHeadline}>{isAudit ? 'No verified calls yet' : 'Should you trade your gut?'}</Text>
          <Text style={styles.heroExplanation}>
            {isAudit
              ? 'No signer-verified calls from this caller yet — nothing to trust or fade.'
              : 'Make your first call — resolves in 15m–7d against CoinGecko OHLCV candles and a SOL benchmark.'}
          </Text>
          {!isAudit && onMakeCall ? (
            <Pressable onPress={onMakeCall} style={styles.makeCallBtn}>
              <Text style={styles.makeCallBtnText}>Make a call →</Text>
            </Pressable>
          ) : null}
        </View>
        {noSgtFootnote}
        <AttributionFooter asOf={score.asOf} />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {seekerCard}

      {/* Decision-First Verdict Hero */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={[styles.verdictPill, { borderColor: toneColor }]}>
            <Text style={[styles.verdictPillText, { color: toneColor }]}>{verdict.verdictLabel}</Text>
          </View>
          <Pressable onPress={onRefresh} style={styles.refreshBtn}>
            <Ionicons color={PALETTE.muted} name="refresh" size={16} />
          </Pressable>
        </View>

        <Text style={[styles.heroHeadline, TABULAR_NUMS]}>{verdict.headline}</Text>
        <Text style={styles.heroExplanation}>{verdict.explanation}</Text>
        <Text style={styles.formulaNote}>
          Formula: alpha vs SOL = sign × (token return − SOL/USDC benchmark return) over the exact same window.
        </Text>

        <View style={styles.denomRow}>
          <DenomChip label="Closed" value={String(summary.closedCalls)} />
          <DenomChip label="Open" value={String(summary.openCalls)} />
          <DenomChip label="Unscorable" value={String(summary.unscorableCalls)} warn={summary.unscorableCalls > 0} />
          <DenomChip
            label={summary.hedgedExcludedCount > 0 ? 'Hedged (Excl.)' : 'Hedged'}
            value={String(summary.hedgedCalls)}
            warn={summary.hedgedCalls > 0}
          />
          <DenomChip label="Spoof Ignored" value={String(summary.spoofedDroppedCount)} />
        </View>
      </View>

      {noSgtFootnote}

      {/* Optimistic Pending Calls */}
      {unindexedPending.length > 0 ? (
        <View style={styles.pendingWrap}>
          <Text style={styles.sectionLabel}>Pending Chain Confirmation ({unindexedPending.length})</Text>
          {unindexedPending.map((p) => (
            <View key={p.signature} style={styles.pendingRow}>
              <Text style={styles.pendingText}>
                {p.symbol} · {p.direction === 'U' ? '↑ UP' : '↓ DOWN'} · {formatHorizonLabel(p.horizonSec)}
              </Text>
              <Text style={styles.pendingTag}>Confirming…</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Filter Pills */}
      <View style={styles.filterRow}>
        {(['all', 'open', 'closed', 'flagged'] as const).map((kind) => {
          const active = filter === kind
          return (
            <Pressable
              key={kind}
              onPress={() => setFilter(kind)}
              style={[styles.filterPill, active && styles.filterPillActive]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {kind === 'all'
                  ? `All (${summary.totalCalls})`
                  : kind === 'open'
                    ? `Open (${summary.openCalls})`
                    : kind === 'closed'
                      ? `Closed (${summary.closedCalls})`
                      : 'Flagged'}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {/* Calls List */}
      {filteredCalls.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No calls match this view</Text>
          <Text style={styles.emptyBody}>
            Record a call from the Call tab or switch filter pills. Only signer-verified Memo v2 transactions count.
          </Text>
        </View>
      ) : (
        <View style={styles.listGap}>
          {filteredCalls.map((call) => (
            <CallRowCard
              call={call}
              key={call.signature}
              meta={tokenMeta[call.payload.mint]}
              onPress={handleOpenCall}
            />
          ))}
        </View>
      )}

      <AttributionFooter asOf={score.asOf} />

      {/* Evidence Detail Modal */}
      <Modal
        animationType="slide"
        onRequestClose={() => setSelectedCall(null)}
        transparent
        visible={selectedCall !== null}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {selectedCall ? (
              <CallEvidenceContent
                call={selectedCall}
                meta={tokenMeta[selectedCall.payload.mint]}
                onClose={() => setSelectedCall(null)}
              />
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  )
}

function DenomChip({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={[styles.denomChip, warn && styles.denomChipWarn]}>
      <Text style={[styles.denomVal, TABULAR_NUMS, warn && { color: PALETTE.amber }]}>{value}</Text>
      <Text style={styles.denomLbl}>{label}</Text>
    </View>
  )
}

const CallRowCard = memo(function CallRowCard({
  call,
  meta,
  onPress,
}: {
  call: ScoredCall
  meta?: TokenMetaEntry
  onPress: (c: ScoredCall) => void
}) {
  const symbol = (meta?.symbol || shortAddr(call.payload.mint)).toUpperCase()
  const isUp = call.payload.direction === 'U'
  const horizonLabel = formatHorizonLabel(call.payload.horizonSec)

  let statusLabel = 'Open'
  let statusColor: string = PALETTE.seeker
  if (call.status === 'closed') {
    const alpha = call.alphaVsSol
    statusLabel = alpha !== null ? `${formatSignedPct(alpha)} vs SOL` : formatSignedPct(call.directionalReturn)
    statusColor = call.beatSol === null ? PALETTE.secondary : call.beatSol ? PALETTE.up : PALETTE.down
  } else if (call.status === 'dead_pool') {
    statusLabel = 'Dead Pool'
    statusColor = PALETTE.amber
  } else if (call.status === 'unscorable') {
    statusLabel = 'Unscorable'
    statusColor = PALETTE.amber
  } else if (call.directionalReturn !== null) {
    statusLabel = `Live ${formatSignedPct(call.directionalReturn)}`
    statusColor = call.directionalReturn >= 0 ? PALETTE.up : PALETTE.down
  }

  return (
    <Pressable onPress={() => onPress(call)} style={styles.callCard}>
      <View style={styles.callLeft}>
        <View style={styles.callTitleRow}>
          <Text style={styles.callSymbol}>{symbol}</Text>
          <View style={[styles.dirBadge, { backgroundColor: isUp ? PALETTE.upBg : PALETTE.downBg }]}>
            <Text style={[styles.dirText, { color: isUp ? PALETTE.up : PALETTE.down }]}>
              {isUp ? '↑ UP' : '↓ DOWN'} · {horizonLabel}
            </Text>
          </View>
          {call.hedged ? (
            <View style={styles.warnBadge}>
              <Text style={styles.warnBadgeText}>HEDGED</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.callTime}>
          {new Date(call.blockTime * 1000).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          · {call.candleResolution} candles
          {call.entryStale
            ? call.status === 'open'
              ? ' · entry pending (next candle)'
              : ' · prior closed candle'
            : ''}
        </Text>
      </View>

      <View style={styles.callRight}>
        <Text style={[styles.callOutcome, TABULAR_NUMS, { color: statusColor }]}>{statusLabel}</Text>
        <Text style={styles.tapHint}>Evidence ›</Text>
      </View>
    </Pressable>
  )
})

function CallEvidenceContent({
  call,
  meta,
  onClose,
}: {
  call: ScoredCall
  meta?: TokenMetaEntry
  onClose: () => void
}) {
  const symbol = (meta?.symbol || shortAddr(call.payload.mint)).toUpperCase()
  const snap = call.payload.snapshot

  return (
    <ScrollView contentContainerStyle={styles.modalBody}>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>
          {symbol} · {call.payload.direction === 'U' ? '↑ UP' : '↓ DOWN'} ·{' '}
          {formatHorizonLabel(call.payload.horizonSec)}
        </Text>
        <Pressable onPress={onClose} style={styles.closeBtn}>
          <Ionicons color={PALETTE.text} name="close" size={20} />
        </Pressable>
      </View>

      <View style={styles.evBlock}>
        <Text style={styles.evHeading}>OHLCV Candle Proof ({call.candleResolution})</Text>
        <EvRow label="Entry Candle Open" value={formatUsdPrecise(call.entryPrice)} />
        <EvRow label="Entry Timestamp" value={call.entryTs ? new Date(call.entryTs * 1000).toUTCString() : '—'} />
        <EvRow
          label={call.status === 'open' ? 'Live Mark Price' : 'Exit Candle Close'}
          value={formatUsdPrecise(call.status === 'open' ? call.livePrice : call.exitPrice)}
        />
        <EvRow
          label="Exit Timestamp"
          value={call.exitTs ? new Date(call.exitTs * 1000).toUTCString() : 'Awaiting horizon'}
        />
        <EvRow label="Token Return (Raw)" value={formatSignedPct2(call.tokenReturn)} />
        <EvRow label="SOL Benchmark" value={formatSignedPct2(call.solReturn)} />
        <EvRow
          label={call.payload.direction === 'U' ? 'Alpha vs SOL (UP)' : 'Alpha vs SOL (DOWN)'}
          value={formatSignedPct2(call.alphaVsSol)}
        />
        {call.tokenReturn !== null && call.solReturn !== null && call.alphaVsSol !== null ? (
          <Text style={[styles.formulaNote, TABULAR_NUMS, { fontFamily: MONO_FONT, fontSize: 11 }]}>
            {`${call.payload.direction === 'U' ? '+1' : '−1'} × (${formatSignedPct2(call.tokenReturn)} − ${formatSignedPct2(call.solReturn)}) = ${formatSignedPct2(call.alphaVsSol)}`}
          </Text>
        ) : null}
        {call.solEntryTs && call.solExitTs ? (
          <EvRow label="Benchmark Window Match" value="Exact 1:1 candle window ✓" />
        ) : null}
        <EvRow
          label="Best / Worst Excursion"
          value={`${formatSignedPct2(call.bestReturn)} / ${formatSignedPct2(call.worstReturn)}`}
        />
        {call.entryStale ? (
          <Text style={styles.staleNote}>
            Prior-candle entry fallback: last closed candle was {Math.round(call.entryStaleSec / 60)}m before block
            time.
          </Text>
        ) : null}
        {call.reason ? <Text style={styles.staleNote}>Status reason: {call.reason}</Text> : null}
      </View>

      <View style={styles.evBlock}>
        <Text style={styles.evHeading}>App Snapshot Stored in Memo (ci1)</Text>
        <EvRow label="Liquidity at Call" value={formatUsd(snap.liquidityUsd)} />
        <EvRow label="Pool Age" value={formatAgeHours(snap.poolAgeHours)} />
        <EvRow label="24h Buy/Sell" value={snap.buySellRatio !== null ? `${snap.buySellRatio.toFixed(2)}x` : '—'} />
        <EvRow label="Top-10 Holders" value={snap.top10Pct !== null ? `${snap.top10Pct.toFixed(1)}%` : '—'} />
        <EvRow label="Mint/Freeze Flags" value={formatMintFreeze(snap.mintFreeze)} />
      </View>

      <View style={styles.linkGroup}>
        <Pressable
          onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${call.signature}?cluster=devnet`)}
          style={styles.extBtn}
        >
          <Text style={styles.extBtnText}>View Commitment on Solana Explorer (Devnet)</Text>
        </Pressable>
        <Pressable
          onPress={() => void Linking.openURL(`https://www.geckoterminal.com/solana/pools/${call.payload.pool}`)}
          style={styles.extBtn}
        >
          <Text style={styles.extBtnText}>View Pool Candles on GeckoTerminal</Text>
        </Pressable>
      </View>

      <AttributionFooter />
    </ScrollView>
  )
}

function EvRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.evRow}>
      <Text style={styles.evLabel}>{label}</Text>
      <Text style={[styles.evValue, TABULAR_NUMS]}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  centerBox: { paddingVertical: 44, alignItems: 'center', gap: 12 },
  loadingText: { color: PALETTE.muted, fontSize: 13 },
  errorBox: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  errorTitle: { color: PALETTE.down, fontSize: 15, fontWeight: '700' },
  errorBody: { color: PALETTE.secondary, fontSize: 13 },
  retryBtn: {
    alignSelf: 'flex-start',
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryBtnText: { color: PALETTE.text, fontWeight: '700', fontSize: 13 },
  seekerCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    gap: 4,
  },
  seekerCardVerified: {
    backgroundColor: PALETTE.seekerBg,
    borderColor: PALETTE.seekerBorder,
  },
  seekerCardStandard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
  },
  seekerTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  seekerTitle: { color: PALETTE.text, fontSize: 13, fontWeight: '700' },
  seekerAddr: { color: PALETTE.secondary, fontSize: 12 },
  seekerSub: { color: PALETTE.muted, fontSize: 11, lineHeight: 16 },
  inlineRetry: { marginTop: 4, alignSelf: 'flex-start' },
  inlineRetryText: { color: PALETTE.accent, fontSize: 12, textDecorationLine: 'underline' },
  heroCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  verdictPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  verdictPillText: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  refreshBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: PALETTE.surfaceElevated,
  },
  heroHeadline: { color: PALETTE.text, fontSize: 20, fontWeight: '800', lineHeight: 26 },
  heroExplanation: { color: PALETTE.secondary, fontSize: 13, lineHeight: 19 },
  makeCallBtn: {
    marginTop: 4,
    backgroundColor: PALETTE.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  makeCallBtnText: { color: PALETTE.bg, fontSize: 14, fontWeight: '900' },
  noSgtFootnote: { color: PALETTE.dim, fontSize: 12, textAlign: 'center', paddingHorizontal: 8 },
  formulaNote: { color: PALETTE.dim, fontSize: 12 },
  denomRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  denomChip: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  denomChipWarn: { borderColor: PALETTE.amberBorder, backgroundColor: PALETTE.amberBg },
  denomVal: { color: PALETTE.text, fontSize: 12, fontWeight: '800' },
  denomLbl: { color: PALETTE.muted, fontSize: 11 },
  pendingWrap: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.borderStrong,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  sectionLabel: { color: PALETTE.muted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  pendingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pendingText: { color: PALETTE.text, fontSize: 13, fontWeight: '600' },
  pendingTag: { color: PALETTE.amber, fontSize: 11, fontWeight: '700' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterPillActive: {
    borderColor: PALETTE.accent,
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
  },
  filterText: { color: PALETTE.muted, fontSize: 12, fontWeight: '600' },
  filterTextActive: { color: PALETTE.accent },
  emptyBox: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 20,
    gap: 6,
  },
  emptyTitle: { color: PALETTE.text, fontSize: 15, fontWeight: '700' },
  emptyBody: { color: PALETTE.muted, fontSize: 13, lineHeight: 18 },
  listGap: { gap: 8 },
  callCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  callLeft: { flex: 1, gap: 4 },
  callTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  callSymbol: { color: PALETTE.text, fontSize: 15, fontWeight: '800' },
  dirBadge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  dirText: { fontSize: 11, fontWeight: '700' },
  warnBadge: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: PALETTE.amberBg,
  },
  warnBadgeText: { color: PALETTE.amber, fontSize: 10, fontWeight: '800' },
  callTime: { color: PALETTE.dim, fontSize: 11 },
  callRight: { alignItems: 'flex-end', gap: 2 },
  callOutcome: { fontSize: 13, fontWeight: '800' },
  tapHint: { color: PALETTE.dim, fontSize: 11 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: PALETTE.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: PALETTE.borderStrong,
    maxHeight: '88%',
  },
  modalBody: { padding: 18, gap: 14 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: PALETTE.text, fontSize: 17, fontWeight: '800', flex: 1 },
  closeBtn: { padding: 6, backgroundColor: PALETTE.surfaceElevated, borderRadius: 8 },
  evBlock: {
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
    padding: 12,
    gap: 6,
  },
  evHeading: { color: PALETTE.accent, fontSize: 12, fontWeight: '700', marginBottom: 2 },
  evRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  evLabel: { color: PALETTE.muted, fontSize: 12 },
  evValue: { color: PALETTE.text, fontSize: 12, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  staleNote: { color: PALETTE.amber, fontSize: 11, marginTop: 4 },
  linkGroup: { gap: 8 },
  extBtn: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.borderStrong,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  extBtnText: { color: PALETTE.accent, fontSize: 13, fontWeight: '700' },
})
