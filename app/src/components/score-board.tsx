import React, { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  BrandMark,
  CiTrack,
  DashedRule,
  DivergingBar,
  IconAlertTriangle,
  IconArrowDown,
  IconArrowRight,
  IconArrowUp,
  IconArrowUpRight,
  IconCheckCircle,
  IconChevronRight,
  IconClose,
  IconRefresh,
  IconShield,
  TokenAvatar,
} from '@/components/receipt'
import { formatHorizonLabel, type ScoredCall } from '@/core/index'
import type { ScoreResponse, SeekerProfileResponse, TokenMetaEntry } from '@/services/api'
import type { PendingCallItem } from '@/services/storage'
import {
  FONT,
  PALETTE,
  TABULAR_NUMS,
  TYPE,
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
      return 'Mint & Freeze renounced'
    case '10':
      return 'Mint active · Freeze renounced'
    case '01':
      return 'Mint renounced · Freeze active'
    case '11':
      return 'Mint active · Freeze active'
    default:
      return 'Unavailable'
  }
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

function formatUtcTimestamp(tsSec: number | null | undefined): string {
  if (!tsSec || !Number.isFinite(tsSec)) return '—'
  const d = new Date(tsSec * 1000)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`
}

function formatUtcTimestampSec(tsSec: number | null | undefined): string {
  if (!tsSec || !Number.isFinite(tsSec)) return '—'
  const d = new Date(tsSec * 1000)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} UTC`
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
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000))
  const openCallsCount = score?.summary.openCalls ?? 0

  useEffect(() => {
    if (openCallsCount <= 0) return
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 15_000)
    return () => clearInterval(id)
  }, [openCallsCount])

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

  const seekerLine = (
    <View style={styles.seekerRow}>
      {seeker?.isSeekerVerified ? (
        <>
          <IconShield color={PALETTE.seeker} size={14} />
          <Text numberOfLines={1} style={styles.seekerTextVerified}>
            Seeker Genesis #{seeker.memberNumbers[0] ?? '—'}
            {seeker.skrDomain ? ` · ${seeker.skrDomain}` : ''}
          </Text>
        </>
      ) : seekerError ? (
        <>
          <IconAlertTriangle color={PALETTE.amber} size={14} />
          <Text numberOfLines={1} style={styles.seekerTextWarn}>
            Seeker check unavailable
          </Text>
          {onRetrySeeker ? (
            <Pressable hitSlop={8} onPress={onRetrySeeker}>
              <Text style={styles.seekerRetry}>Retry</Text>
            </Pressable>
          ) : null}
        </>
      ) : seeker?.skrDomain ? (
        <>
          <IconShield color={PALETTE.secondary} size={14} />
          <Text numberOfLines={1} style={styles.seekerTextMuted}>
            {seeker.skrDomain} · No Seeker Genesis Token
          </Text>
        </>
      ) : (
        <>
          <IconShield color={PALETTE.dim} size={14} />
          <Text numberOfLines={1} style={styles.seekerTextMuted}>
            No Seeker Genesis Token — calls still count
          </Text>
        </>
      )}
    </View>
  )

  if (isLoading && !score) {
    return (
      <View style={styles.container}>
        {seekerLine}
        <View style={styles.centerBox}>
          <ActivityIndicator color={PALETTE.text} size="large" />
          <Text style={styles.loadingText}>Verifying signer history & CoinGecko candles…</Text>
        </View>
      </View>
    )
  }

  if (error && !score) {
    return (
      <View style={styles.container}>
        {seekerLine}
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

  if (!score) return seekerLine

  const { summary, verdict, tokenMeta } = score
  const wilson = summary.wilsonVsSol
  const winPct = wilson.n > 0 ? `${Math.round((summary.beatSolCount / wilson.n) * 100)}%` : '—'

  const heroNumColor =
    wilson.n >= 20
      ? verdict.tone === 'positive'
        ? PALETTE.up
        : verdict.tone === 'caution'
          ? PALETTE.amber
          : PALETTE.text
      : PALETTE.text

  const pillBg =
    verdict.tone === 'positive' ? PALETTE.upBg : verdict.tone === 'caution' ? PALETTE.amberBg : PALETTE.surfaceElevated
  const pillBorder =
    verdict.tone === 'positive' ? PALETTE.upBorder : verdict.tone === 'caution' ? PALETTE.amberBorder : PALETTE.hairline
  const pillTextCol =
    verdict.tone === 'positive' ? PALETTE.up : verdict.tone === 'caution' ? PALETTE.amber : PALETTE.secondary

  if (summary.totalCalls === 0 && unindexedPending.length === 0) {
    const isAudit = mode === 'audit'
    return (
      <View style={styles.container}>
        {seekerLine}
        <View style={styles.emptyHero}>
          <View style={styles.heroTop}>
            <Text style={styles.eyebrow}>{isAudit ? 'AUDIT RECORD · DEVNET' : 'BEAT-SOL RATE · DEVNET'}</Text>
            <Pressable hitSlop={8} onPress={onRefresh} style={styles.refreshBtn}>
              <IconRefresh color={PALETTE.muted} size={15} />
            </Pressable>
          </View>
          <Text style={styles.emptyHeroTitle}>{isAudit ? 'No verified calls yet' : 'Should you trust your gut?'}</Text>
          <Text style={styles.heroExplanation}>
            {isAudit
              ? 'No signer-verified Memo v2 calls from this wallet on Devnet yet.'
              : 'Make your first call — resolves against CoinGecko OHLCV candles and a SOL benchmark.'}
          </Text>
          {!isAudit && onMakeCall ? (
            <Pressable onPress={onMakeCall} style={styles.makeCallBtn}>
              <Text style={styles.makeCallBtnText}>Make a call</Text>
              <IconArrowRight color={PALETTE.pillActiveText} size={15} />
            </Pressable>
          ) : null}
        </View>
        <AttributionFooter asOf={score.asOf} />
      </View>
    )
  }

  const flaggedTotal = summary.unscorableCalls + summary.hedgedCalls
  const ciRangeLabel = wilson.n > 0 ? `${Math.round(wilson.low * 100)}–${Math.round(wilson.high * 100)}%` : 'Pending'
  const soonestOpenCall = [...summary.calls]
    .filter((c) => c.status === 'open')
    .sort((a, b) => a.blockTime + a.payload.horizonSec - (b.blockTime + b.payload.horizonSec))[0]
  const soonestOpenSymbol = soonestOpenCall
    ? (tokenMeta[soonestOpenCall.payload.mint]?.symbol || shortAddr(soonestOpenCall.payload.mint)).toUpperCase()
    : null

  let heroZeroClosedExplanation = verdict.explanation
  if (soonestOpenCall && soonestOpenSymbol) {
    const remainingSec = soonestOpenCall.blockTime + soonestOpenCall.payload.horizonSec - nowSec
    if (remainingSec < 60) {
      heroZeroClosedExplanation = `Your ${soonestOpenSymbol} call is closing now. We'll notify you.`
    } else if (remainingSec < 3600) {
      heroZeroClosedExplanation = `Your ${soonestOpenSymbol} call closes in ${Math.ceil(remainingSec / 60)}m. We'll notify you.`
    } else if (remainingSec < 86400) {
      const hrs = Math.floor(remainingSec / 3600)
      const mins = Math.ceil((remainingSec % 3600) / 60)
      heroZeroClosedExplanation =
        mins > 0 && mins < 60
          ? `Your ${soonestOpenSymbol} call closes in ${hrs}h ${mins}m. We'll notify you.`
          : `Your ${soonestOpenSymbol} call closes in ${Math.ceil(remainingSec / 3600)}h. We'll notify you.`
    } else {
      heroZeroClosedExplanation = `Your ${soonestOpenSymbol} call closes in ${Math.ceil(remainingSec / 86400)}d. We'll notify you.`
    }
  }

  return (
    <View style={styles.container}>
      {seekerLine}

      {/* Hero Scorecard (no outer box, editorial hairline structure) */}
      <View style={styles.heroBlock}>
        <View style={styles.heroTop}>
          <Text style={styles.eyebrow}>
            {wilson.n > 0 ? `BEAT-SOL RATE · ${wilson.n} CLOSED, NON-HEDGED` : 'BEAT-SOL RATE'}
          </Text>
          <Pressable hitSlop={8} onPress={onRefresh} style={styles.refreshBtn}>
            <IconRefresh color={PALETTE.muted} size={15} />
          </Pressable>
        </View>

        <View style={styles.heroStatRow}>
          <Text
            maxFontSizeMultiplier={1.2}
            style={[wilson.n > 0 ? styles.heroStatNum : styles.heroStatEmptyNum, { color: heroNumColor }]}
          >
            {wilson.n > 0 ? winPct : '0 closed'}
          </Text>
          <View style={styles.heroStatRight}>
            <View style={[styles.verdictPill, { backgroundColor: pillBg, borderColor: pillBorder }]}>
              <Text style={[styles.verdictPillText, { color: pillTextCol }]}>
                {wilson.n === 0 && summary.openCalls > 0 ? `${summary.openCalls} OPEN` : verdict.verdictLabel}
              </Text>
            </View>
            {wilson.n > 0 ? (
              <Text style={styles.beatRatioText}>{`${summary.beatSolCount} / ${wilson.n} beat SOL`}</Text>
            ) : null}
          </View>
        </View>

        <Text style={styles.heroExplanation}>{wilson.n > 0 ? verdict.explanation : heroZeroClosedExplanation}</Text>

        <View style={styles.hairline} />

        <View style={styles.ciSection}>
          <View style={styles.rowBetween}>
            <Text style={styles.ciLabel}>Wilson 95% confidence interval</Text>
            <Text style={styles.ciRangeText}>{ciRangeLabel}</Text>
          </View>
          <CiTrack
            estimate={wilson.n > 0 ? summary.beatSolCount / wilson.n : 0.5}
            high={wilson.high}
            low={wilson.low}
            n={wilson.n}
          />
        </View>

        {/* P4: Single inline status summary, always includes Unscorable; amber + tappable to Flagged */}
        <View style={styles.inlineCountsRow}>
          <Text style={styles.countText}>{summary.closedCalls} closed</Text>
          <Text style={styles.countDot}>·</Text>
          <Text style={styles.countText}>{summary.openCalls} open</Text>
          <Text style={styles.countDot}>·</Text>
          <Pressable disabled={summary.unscorableCalls === 0} hitSlop={6} onPress={() => setFilter('flagged')}>
            <Text style={[styles.countText, summary.unscorableCalls > 0 && styles.countWarn]}>
              {summary.unscorableCalls} unscorable
            </Text>
          </Pressable>
          <Text style={styles.countDot}>·</Text>
          <Pressable disabled={summary.hedgedCalls === 0} hitSlop={6} onPress={() => setFilter('flagged')}>
            <Text style={[styles.countText, summary.hedgedCalls > 0 && styles.countWarn]}>
              {summary.hedgedCalls} hedged
            </Text>
          </Pressable>
          {summary.spoofedDroppedCount > 0 ? (
            <>
              <Text style={styles.countDot}>·</Text>
              <Text style={[styles.countText, styles.countWarn]}>{summary.spoofedDroppedCount} spoof</Text>
            </>
          ) : null}
        </View>
      </View>

      <DashedRule />

      {/* Optimistic Pending Calls */}
      {unindexedPending.length > 0 ? (
        <View style={styles.pendingWrap}>
          <Text style={styles.eyebrow}>Pending confirmation ({unindexedPending.length})</Text>
          {unindexedPending.map((p) => (
            <View key={p.signature} style={styles.pendingRow}>
              <Text style={styles.pendingText}>
                {p.symbol.toUpperCase()} · {p.direction === 'U' ? 'UP' : 'DOWN'} · {formatHorizonLabel(p.horizonSec)}
              </Text>
              <Text style={styles.pendingTag}>Confirming…</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Underlined Filter Tabs */}
      <View style={styles.filterTabs}>
        {(['all', 'open', 'closed', 'flagged'] as const).map((kind) => {
          const active = filter === kind
          const label =
            kind === 'all'
              ? `All (${summary.totalCalls})`
              : kind === 'open'
                ? `Open (${summary.openCalls})`
                : kind === 'closed'
                  ? `Closed (${summary.closedCalls})`
                  : flaggedTotal > 0
                    ? `Flagged (${flaggedTotal})`
                    : 'Flagged'
          return (
            <Pressable
              key={kind}
              onPress={() => setFilter(kind)}
              style={[styles.filterTab, active && styles.filterTabActive]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>

      {/* P3: Flat Hairline Rows */}
      {filteredCalls.length === 0 ? (
        <View style={styles.emptyListBox}>
          <Text style={styles.emptyTitle}>No calls in this filter</Text>
          <Text style={styles.emptyBody}>Only signer-verified Memo v2 calls appear here.</Text>
        </View>
      ) : (
        <View>
          {filteredCalls.map((call, idx) => (
            <React.Fragment key={call.signature}>
              {idx > 0 ? <View style={styles.rowHairline} /> : null}
              <CallRowCard call={call} meta={tokenMeta[call.payload.mint]} onPress={handleOpenCall} />
            </React.Fragment>
          ))}
        </View>
      )}

      <AttributionFooter asOf={score.asOf} />

      {/* P5: CALL RECEIPT Evidence Bottom Sheet */}
      <Modal
        animationType="slide"
        onRequestClose={() => setSelectedCall(null)}
        transparent
        visible={selectedCall !== null}
      >
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <View style={styles.modalBackdrop}>
            {selectedCall ? (
              <EvidenceModalContainer
                call={selectedCall}
                meta={tokenMeta[selectedCall.payload.mint]}
                onClose={() => setSelectedCall(null)}
              />
            ) : null}
          </View>
        </SafeAreaProvider>
      </Modal>
    </View>
  )
}

function EvidenceModalContainer({
  call,
  meta,
  onClose,
}: {
  call: ScoredCall
  meta?: TokenMetaEntry
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  return (
    <View style={styles.modalSheet}>
      <View style={styles.grabber} />
      <CallEvidenceContent call={call} meta={meta} modalBottomInset={insets.bottom} onClose={onClose} />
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

  let primaryMetric = 'Open'
  let subMetric = 'live'
  let metricColor: string = PALETTE.secondary

  if (call.status === 'closed') {
    const alpha = call.alphaVsSol
    primaryMetric = alpha !== null ? formatSignedPct(alpha) : formatSignedPct(call.directionalReturn)
    subMetric = 'vs SOL'
    metricColor = call.beatSol === null ? PALETTE.secondary : call.beatSol ? PALETTE.up : PALETTE.down
  } else if (call.status === 'dead_pool') {
    primaryMetric = 'Unscorable'
    subMetric = 'No candles in window'
    metricColor = PALETTE.amber
  } else if (call.status === 'unscorable') {
    primaryMetric = 'Unscorable'
    subMetric = 'Missing candles'
    metricColor = PALETTE.amber
  } else if (call.directionalReturn !== null) {
    primaryMetric = formatSignedPct(call.directionalReturn)
    subMetric = 'live'
    metricColor = PALETTE.secondary
  }

  return (
    <Pressable onPress={() => onPress(call)} style={styles.callRow}>
      <View style={styles.callLeft}>
        <TokenAvatar imageUrl={meta?.imageUrl} mint={call.payload.mint} size={32} symbol={symbol} />
        <View style={styles.callTextCol}>
          <View style={styles.callTopLine}>
            <Text style={styles.callSymbol}>{symbol}</Text>
            {/* P3: Neutral grey arrow + horizon in Record rows */}
            <View style={styles.dirInline}>
              {isUp ? (
                <IconArrowUp color={PALETTE.muted} size={12} />
              ) : (
                <IconArrowDown color={PALETTE.muted} size={12} />
              )}
              <Text style={styles.horizonInline}>{horizonLabel}</Text>
            </View>
            {call.hedged ? (
              <View style={styles.warnBadge}>
                <Text style={styles.warnBadgeText}>HEDGED</Text>
              </View>
            ) : null}
          </View>
          {call.entryStale ? (
            <Text numberOfLines={1} style={styles.callSubMeta}>
              {call.status === 'open' ? 'Entry pending next candle' : 'Prior closed candle'}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.callRight}>
        <View style={styles.outcomeGroup}>
          <Text style={[styles.callOutcome, { color: metricColor }]}>{primaryMetric}</Text>
          <Text style={styles.outcomeSub}>{subMetric}</Text>
        </View>
        <IconChevronRight color={PALETTE.dim} size={14} />
      </View>
    </Pressable>
  )
})

function CallEvidenceContent({
  call,
  meta,
  modalBottomInset,
  onClose,
}: {
  call: ScoredCall
  meta?: TokenMetaEntry
  modalBottomInset: number
  onClose: () => void
}) {
  const symbol = (meta?.symbol || shortAddr(call.payload.mint)).toUpperCase()
  const snap = call.payload.snapshot
  const isUp = call.payload.direction === 'U'
  const dirWord = isUp ? 'UP' : 'DOWN'
  const rawInCalledDir = call.tokenReturn !== null && (isUp ? call.tokenReturn > 0 : call.tokenReturn < 0)
  const exitCloseTs = call.exitTs ? call.exitTs + (call.candleResolution === '1m' ? 60 : 3600) : null
  const hasActiveAuth = snap.mintFreeze === '10' || snap.mintFreeze === '01' || snap.mintFreeze === '11'
  const authRenounced = snap.mintFreeze === '00'

  const alphaColor =
    call.status === 'closed'
      ? call.beatSol === true
        ? PALETTE.up
        : call.beatSol === false
          ? PALETTE.down
          : PALETTE.text
      : PALETTE.text

  const outcomeSentence =
    call.status === 'closed'
      ? call.beatSol === true
        ? `${symbol} ${isUp ? 'outperformed' : 'fell more than'} SOL. Your ${dirWord} call ${rawInCalledDir ? 'won' : 'beat SOL'}.`
        : call.beatSol === false
          ? `${symbol} missed the ${dirWord} SOL benchmark.`
          : 'Benchmark data unavailable for this call.'
      : call.reason || 'Call resolution pending.'

  const bigMetric =
    call.status === 'closed'
      ? formatSignedPct2(call.alphaVsSol)
      : call.status === 'open'
        ? formatSignedPct2(call.directionalReturn)
        : 'Unscorable'

  return (
    <ScrollView contentContainerStyle={[styles.modalBody, { paddingBottom: Math.max(20, modalBottomInset + 14) }]}>
      {/* Sheet Header: CALL RECEIPT · DEVNET */}
      <View style={styles.receiptHeader}>
        <View style={styles.receiptBrand}>
          <BrandMark color={PALETTE.text} size={16} />
          <Text style={styles.receiptEyebrow}>CALL RECEIPT</Text>
        </View>
        <View style={styles.receiptRight}>
          <Text style={styles.devnetTag}>DEVNET</Text>
          <Pressable accessibilityLabel="Close evidence sheet" hitSlop={8} onPress={onClose} style={styles.closeBtn}>
            <IconClose color={PALETTE.text} size={16} />
          </Pressable>
        </View>
      </View>

      {/* Token Header Row */}
      <View style={styles.sheetTokenRow}>
        <View style={styles.sheetTokenLeft}>
          <TokenAvatar imageUrl={meta?.imageUrl} mint={call.payload.mint} size={30} symbol={symbol} />
          <Text style={styles.sheetSymbol}>{symbol}</Text>
          <View style={styles.dirInline}>
            {isUp ? <IconArrowUp color={PALETTE.up} size={13} /> : <IconArrowDown color={PALETTE.down} size={13} />}
            <Text style={[styles.sheetDirText, { color: isUp ? PALETTE.up : PALETTE.down }]}>{dirWord}</Text>
          </View>
        </View>
        <Text style={styles.sheetHorizon}>{formatHorizonLabel(call.payload.horizonSec)}</Text>
      </View>

      <DashedRule />

      {/* Big Alpha Result + Plain Explanation */}
      <View style={styles.alphaHeroRow}>
        <Text style={[styles.alphaHeroNum, { color: alphaColor }]}>{bigMetric}</Text>
        <Text style={styles.alphaHeroLabel}>{call.status === 'closed' ? 'Alpha vs SOL' : 'Live Return'}</Text>
      </View>
      <Text style={styles.outcomeSentence}>{outcomeSentence}</Text>

      {/* P5: Centered 0% Diverging Comparison Bar */}
      <DivergingBar solReturn={call.solReturn} symbol={symbol} tokenReturn={call.tokenReturn} />

      <View style={styles.windowMatchRow}>
        <IconCheckCircle color={call.solEntryTs && call.solExitTs ? PALETTE.text : PALETTE.muted} size={14} />
        <Text style={styles.windowMatchText}>
          {call.solEntryTs && call.solExitTs
            ? `Exact 1:1 candle window · ${call.candleResolution} candles`
            : `${call.candleResolution} candles`}
        </Text>
      </View>

      {call.tokenReturn !== null && call.solReturn !== null && call.alphaVsSol !== null ? (
        <Text style={styles.formulaLine}>
          {`${isUp ? '+1' : '−1'} × (${formatSignedPct2(call.tokenReturn)} − ${formatSignedPct2(call.solReturn)}) = ${formatSignedPct2(call.alphaVsSol)}`}
        </Text>
      ) : null}

      <View style={styles.evRow}>
        <Text style={styles.evLabel}>Best / Worst excursion</Text>
        <Text style={styles.evMono}>
          {`${formatSignedPct2(call.bestReturn)} / ${formatSignedPct2(call.worstReturn)}`}
        </Text>
      </View>

      {call.entryStale ? (
        <Text style={styles.staleNote}>
          Prior-candle entry fallback: last closed candle was {Math.round(call.entryStaleSec / 60)}m before block time.
        </Text>
      ) : null}
      {call.reason ? <Text style={styles.staleNote}>Status note: {call.reason}</Text> : null}

      <DashedRule />

      {/* Real Full UTC Called / Entry / Exit Timestamps */}
      <View style={styles.entryExitGroup}>
        <View style={styles.evRow}>
          <Text style={styles.evLabelWide}>Called at</Text>
          <Text style={styles.evTimestamp}>{formatUtcTimestampSec(call.blockTime)}</Text>
        </View>
        <View style={styles.evCandleRow}>
          <Text style={styles.evLabelWide}>Entry candle open</Text>
          <View style={styles.evRightCol}>
            <Text style={styles.evUsd}>{formatUsdPrecise(call.entryPrice)}</Text>
            <Text style={styles.evTimestamp}>{formatUtcTimestamp(call.entryTs)}</Text>
          </View>
        </View>
        <View style={styles.evCandleRow}>
          <Text style={styles.evLabelWide}>Exit candle close</Text>
          <View style={styles.evRightCol}>
            <Text style={styles.evUsd}>
              {formatUsdPrecise(call.status === 'open' ? call.livePrice : call.exitPrice)}
            </Text>
            <Text style={styles.evTimestamp}>{exitCloseTs ? formatUtcTimestamp(exitCloseTs) : 'Awaiting close'}</Text>
          </View>
        </View>
      </View>

      <View style={styles.rowHairline} />

      {/* AT CALL TIME Memo Snapshot */}
      <View style={styles.snapGroup}>
        <Text style={styles.eyebrowPlain}>AT CALL TIME · MEMO (ci1)</Text>
        <View style={styles.snapTwoCol}>
          <View style={styles.snapCol}>
            <View style={styles.evRow}>
              <Text style={styles.evLabel}>Liquidity</Text>
              <Text style={styles.evSnapVal}>{formatUsd(snap.liquidityUsd)}</Text>
            </View>
            <View style={styles.evRow}>
              <Text style={styles.evLabel}>Buy / sell</Text>
              <Text style={styles.evSnapVal}>
                {snap.buySellRatio !== null ? `${snap.buySellRatio.toFixed(2)}x` : '—'}
              </Text>
            </View>
          </View>
          <View style={styles.snapCol}>
            <View style={styles.evRow}>
              <Text style={styles.evLabel}>Pool age</Text>
              <Text style={styles.evSnapVal}>{formatAgeHours(snap.poolAgeHours)}</Text>
            </View>
            <View style={styles.evRow}>
              <Text style={styles.evLabel}>Top 10</Text>
              <Text style={styles.evSnapVal}>{snap.top10Pct !== null ? `${snap.top10Pct.toFixed(1)}%` : '—'}</Text>
            </View>
          </View>
        </View>
        <View style={styles.authSnapRow}>
          {hasActiveAuth ? (
            <IconAlertTriangle color={PALETTE.amber} size={14} />
          ) : (
            <IconCheckCircle color={authRenounced ? PALETTE.up : PALETTE.muted} size={14} />
          )}
          <Text style={[styles.authSnapLine, hasActiveAuth && { color: PALETTE.amber }]}>
            {formatMintFreeze(snap.mintFreeze)}
          </Text>
        </View>
      </View>

      {/* External Links */}
      <View style={styles.linkGroup}>
        <Pressable
          onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${call.signature}?cluster=devnet`)}
          style={styles.extPriBtn}
        >
          <Text style={styles.extPriText}>Solana Explorer</Text>
          <IconArrowUpRight color={PALETTE.pillActiveText} size={14} />
        </Pressable>
        <Pressable
          onPress={() => void Linking.openURL(`https://www.geckoterminal.com/solana/pools/${call.payload.pool}`)}
          style={styles.extSecBtn}
        >
          <Text style={styles.extSecText}>GeckoTerminal</Text>
          <IconArrowUpRight color={PALETTE.text} size={14} />
        </Pressable>
      </View>

      <AttributionFooter compact />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  seekerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingBottom: 2,
  },
  seekerTextVerified: {
    ...TYPE.captionMedium,
    color: PALETTE.seeker,
    flexShrink: 1,
  },
  seekerTextWarn: {
    ...TYPE.captionMedium,
    color: PALETTE.amber,
    flexShrink: 1,
  },
  seekerTextMuted: {
    ...TYPE.caption,
    color: PALETTE.muted,
    flexShrink: 1,
  },
  seekerRetry: {
    ...TYPE.captionMedium,
    color: PALETTE.text,
    textDecorationLine: 'underline',
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  errorBox: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  errorTitle: {
    ...TYPE.bodySemiBold,
    color: PALETTE.down,
  },
  errorBody: {
    ...TYPE.caption,
    color: PALETTE.secondary,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    minHeight: 38,
    backgroundColor: PALETTE.surfaceHigh,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  retryBtnText: {
    ...TYPE.buttonCompact,
  },
  emptyHero: {
    gap: 10,
    paddingTop: 4,
  },
  emptyHeroTitle: {
    ...TYPE.screenTitle,
    fontSize: 22,
    lineHeight: 28,
  },
  makeCallBtn: {
    marginTop: 6,
    minHeight: 48,
    backgroundColor: PALETTE.pillActiveBg,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  makeCallBtnText: {
    ...TYPE.button,
  },
  heroBlock: {
    gap: 10,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eyebrow: {
    ...TYPE.sectionHeader,
    flexShrink: 1,
  },
  eyebrowPlain: {
    ...TYPE.sectionHeaderPlain,
    flexShrink: 1,
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroStatNum: {
    ...TYPE.heroStat,
  },
  heroStatEmptyNum: {
    ...TYPE.heroStatEmpty,
  },
  heroStatRight: {
    alignItems: 'flex-end',
    gap: 6,
    flexShrink: 1,
  },
  verdictPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  verdictPillText: {
    ...TYPE.sectionHeader,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.9,
  },
  beatRatioText: {
    ...TYPE.bodySemiBold,
    fontSize: 15,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
  heroExplanation: {
    ...TYPE.body,
    color: PALETTE.secondary,
  },
  hairline: {
    height: 1,
    width: '100%',
    backgroundColor: PALETTE.hairline,
  },
  rowHairline: {
    height: 1,
    width: '100%',
    backgroundColor: PALETTE.hairline,
  },
  ciSection: {
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  ciLabel: {
    ...TYPE.caption,
    color: PALETTE.secondary,
  },
  ciRangeText: {
    ...TYPE.bodySemiBold,
    ...TABULAR_NUMS,
    color: PALETTE.text,
  },
  inlineCountsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
  },
  countText: {
    ...TYPE.caption,
    color: PALETTE.secondary,
    fontVariant: ['tabular-nums'],
  },
  countDot: {
    ...TYPE.caption,
    color: PALETTE.dim,
  },
  countWarn: {
    color: PALETTE.amber,
    textDecorationLine: 'underline',
  },
  pendingWrap: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.hairline,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  pendingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pendingText: {
    ...TYPE.bodyMedium,
    fontSize: 13,
  },
  pendingTag: {
    ...TYPE.captionMedium,
    color: PALETTE.amber,
  },
  filterTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.hairline,
  },
  filterTab: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  filterTabActive: {
    borderBottomColor: PALETTE.text,
  },
  filterText: {
    ...TYPE.captionMedium,
    color: PALETTE.muted,
    fontSize: 12,
  },
  filterTextActive: {
    fontFamily: FONT.uiSemiBold,
    color: PALETTE.text,
  },
  emptyListBox: {
    paddingVertical: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    ...TYPE.cardTitle,
  },
  emptyBody: {
    ...TYPE.caption,
    color: PALETTE.muted,
    textAlign: 'center',
  },
  callRow: {
    minHeight: 54,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  callLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  callTextCol: {
    flex: 1,
    gap: 2,
  },
  callTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  callSymbol: {
    ...TYPE.bodySemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: PALETTE.text,
  },
  dirInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  horizonInline: {
    ...TYPE.captionTabular,
    color: PALETTE.muted,
    fontSize: 12,
    lineHeight: 16,
  },
  warnBadge: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: PALETTE.amberBg,
  },
  warnBadgeText: {
    ...TYPE.sectionHeader,
    fontSize: 9,
    lineHeight: 12,
    color: PALETTE.amber,
  },
  callSubMeta: {
    ...TYPE.caption,
    fontSize: 11,
    color: PALETTE.amber,
  },
  callRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  outcomeGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  callOutcome: {
    ...TYPE.rowMetric,
    fontSize: 14,
  },
  outcomeSub: {
    ...TYPE.caption,
    color: PALETTE.muted,
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: PALETTE.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: PALETTE.borderStrong,
    maxHeight: '90%',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: PALETTE.borderStrong,
    marginTop: 10,
    marginBottom: 4,
  },
  modalBody: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 24,
    gap: 12,
  },
  receiptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  receiptEyebrow: {
    ...TYPE.sectionHeader,
    color: PALETTE.secondary,
    letterSpacing: 1.4,
  },
  receiptRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  devnetTag: {
    ...TYPE.monoSmall,
    color: PALETTE.muted,
    letterSpacing: 0.8,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sheetTokenLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sheetSymbol: {
    ...TYPE.tokenSymbol,
  },
  sheetDirText: {
    ...TYPE.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
  },
  sheetHorizon: {
    ...TYPE.bodyMedium,
    ...TABULAR_NUMS,
    color: PALETTE.secondary,
    fontSize: 14,
  },
  alphaHeroRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  alphaHeroNum: {
    ...TYPE.sheetHeroAlpha,
  },
  alphaHeroLabel: {
    ...TYPE.bodyMedium,
    color: PALETTE.secondary,
  },
  outcomeSentence: {
    ...TYPE.body,
    color: PALETTE.secondary,
  },
  windowMatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingTop: 2,
  },
  windowMatchText: {
    ...TYPE.captionMedium,
    color: PALETTE.secondary,
  },
  formulaLine: {
    ...TYPE.monoSmall,
    color: PALETTE.muted,
  },
  staleNote: {
    ...TYPE.caption,
    color: PALETTE.amber,
  },
  entryExitGroup: {
    gap: 8,
  },
  evCandleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  evLabelWide: {
    ...TYPE.caption,
    color: PALETTE.muted,
    paddingTop: 2,
  },
  evRightCol: {
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 1,
  },
  evTimestamp: {
    ...TYPE.monoSmall,
    color: PALETTE.muted,
  },
  evRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  evLabel: {
    ...TYPE.caption,
    color: PALETTE.muted,
    minWidth: 40,
  },
  evMono: {
    ...TYPE.mono,
    color: PALETTE.secondary,
    flexShrink: 1,
  },
  evSnapVal: {
    ...TYPE.rowMetric,
    fontSize: 13,
    lineHeight: 18,
    color: PALETTE.text,
  },
  evUsd: {
    ...TYPE.rowMetric,
    color: PALETTE.text,
    textAlign: 'right',
  },
  snapGroup: {
    gap: 8,
  },
  snapTwoCol: {
    flexDirection: 'row',
    gap: 16,
  },
  snapCol: {
    flex: 1,
    gap: 6,
  },
  authSnapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 2,
  },
  authSnapLine: {
    ...TYPE.captionMedium,
    color: PALETTE.secondary,
  },
  linkGroup: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  extPriBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: PALETTE.pillActiveBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  extPriText: {
    ...TYPE.button,
    fontSize: 13,
  },
  extSecBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  extSecText: {
    ...TYPE.buttonCompact,
  },
})
