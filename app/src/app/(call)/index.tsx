import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams, useRouter } from 'expo-router'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Keyboard,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ConditionsCard } from '@/components/conditions-card'
import { WalletHeader } from '@/components/wallet-header'
import {
  ALLOWED_HORIZONS,
  buildMintFreezeFlags,
  formatHorizonLabel,
  parseTokenIntake,
  type CallDirection,
  type CallHorizonSec,
  type ParsedTokenIntake,
} from '@/core/index'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { formatError } from '@/features/wallet/util/format-error'
import { api, type TokenConditionsCard } from '@/services/api'
import { commitPredictionCall, type CommitCallResult } from '@/services/commit-call'
import { useMobileIntakeSignals } from '@/services/share-intake'
import { PALETTE, QUICK_TOKENS, shortAddr } from '@/theme'

interface TargetSelection {
  mint: string
  pool?: string
  sourceLabel?: string
}

function formatSourceName(src: string): string {
  switch (src) {
    case 'geckoterminal':
      return 'GeckoTerminal'
    case 'dexscreener':
      return 'DexScreener'
    case 'pumpfun':
      return 'pump.fun'
    case 'birdeye':
      return 'Birdeye'
    case 'solana_uri':
      return 'Solana Pay'
    default:
      return 'Solana'
  }
}

async function resolveTargetFromIntake(parsed: ParsedTokenIntake): Promise<TargetSelection> {
  if (parsed.kind === 'pool') {
    const resolved = await api.resolvePoolToToken(parsed.address)
    return { mint: resolved.mint, pool: resolved.pool, sourceLabel: parsed.source }
  }
  return { mint: parsed.address, sourceLabel: parsed.source }
}

export default function CallScreen() {
  const router = useRouter()
  const { shareText } = useLocalSearchParams<{ shareText?: string }>()
  const lastHandledShareRef = useRef<string | null>(null)
  const queryClient = useQueryClient()
  const wallet = useMobileWallet()
  const { client } = useAppCluster()
  const { account, connect } = wallet

  const { incomingShare, clearIncomingShare, clipboardCandidate, clearClipboardCandidate } =
    useMobileIntakeSignals()

  const [inputText, setInputText] = useState<string>('')
  const [target, setTarget] = useState<TargetSelection>({
    mint: QUICK_TOKENS[0].mint,
    pool: QUICK_TOKENS[0].pool,
    sourceLabel: 'quick-pick',
  })
  const [intakeBanner, setIntakeBanner] = useState<string | null>(null)
  const [resolvingInput, setResolvingInput] = useState(false)
  const [inputErr, setInputErr] = useState<string | null>(null)

  const [direction, setDirection] = useState<CallDirection>('U')
  const [horizonSec, setHorizonSec] = useState<CallHorizonSec>(3600)
  const [committing, setCommitting] = useState(false)
  const [commitResult, setCommitResult] = useState<CommitCallResult | null>(null)
  const [commitErr, setCommitErr] = useState<string | null>(null)

  useEffect(() => {
    if (!intakeBanner) return
    const timer = setTimeout(() => setIntakeBanner(null), 5000)
    return () => clearTimeout(timer)
  }, [intakeBanner])

  const loadParsedIntake = useCallback(async (parsed: ParsedTokenIntake, bannerMsg?: string) => {
    Keyboard.dismiss()
    setResolvingInput(true)
    setInputErr(null)
    setCommitResult(null)
    setCommitErr(null)
    try {
      const next = await resolveTargetFromIntake(parsed)
      setTarget(next)
      setInputText('')
      if (bannerMsg) setIntakeBanner(bannerMsg)
    } catch (e) {
      if (parsed.kind === 'wallet_or_mint') {
        try {
          const fallback = await api.resolvePoolToToken(parsed.address)
          setTarget({ mint: fallback.mint, pool: fallback.pool, sourceLabel: parsed.source })
          setInputText('')
          if (bannerMsg) setIntakeBanner(bannerMsg)
          return
        } catch {
          // surface original error below
        }
      }
      setInputErr(formatError(e))
    } finally {
      setResolvingInput(false)
    }
  }, [])

  useEffect(() => {
    const raw = typeof shareText === 'string' ? shareText.trim() : ''
    if (!raw || raw === lastHandledShareRef.current) return
    lastHandledShareRef.current = raw
    const parsed = parseTokenIntake(raw)
    if (parsed) {
      void loadParsedIntake(parsed, `via Share · ${formatSourceName(parsed.source)}`)
    } else {
      setInputErr('Shared link or address is not a valid Solana mint or pool URL.')
    }
  }, [shareText, loadParsedIntake])

  useEffect(() => {
    if (!incomingShare) return
    const share = incomingShare
    clearIncomingShare()
    const trimmed = share.rawText.trim()
    if (trimmed === lastHandledShareRef.current) return
    lastHandledShareRef.current = trimmed
    void loadParsedIntake(share.parsed, `via Share · ${formatSourceName(share.parsed.source)}`)
  }, [incomingShare, clearIncomingShare, loadParsedIntake])

  const tokenQuery = useQuery<TokenConditionsCard>({
    queryFn: () => api.getTokenConditions(target.mint, target.pool),
    queryKey: ['token-conditions', target.mint, target.pool ?? 'auto'],
    staleTime: 25_000,
  })

  async function handleSubmitInput(rawOverride?: string) {
    Keyboard.dismiss()
    const raw = (rawOverride ?? inputText).trim()
    const parsed = parseTokenIntake(raw)
    if (!parsed) {
      setInputErr('Paste a Solana token CA, GeckoTerminal, DexScreener, pump.fun, or Birdeye URL.')
      return
    }
    await loadParsedIntake(parsed, `Loaded via ${formatSourceName(parsed.source)}`)
  }

  async function handlePaste() {
    try {
      const text = await Clipboard.getStringAsync()
      if (!text.trim()) {
        setInputErr('Clipboard is empty.')
        return
      }
      setInputText(text.trim())
      await handleSubmitInput(text)
    } catch (e) {
      setInputErr(formatError(e))
    }
  }

  const card = tokenQuery.data
  const isCardReady = Boolean(card && card.mint === target.mint && !resolvingInput && !tokenQuery.isFetching)
  const commitDisabled = committing || !isCardReady || (Boolean(account) && !card?.poolAddress)

  async function handleCommit() {
    if (committing) return
    setCommitErr(null)
    setCommitResult(null)

    if (!account) {
      try {
        await connect()
      } catch (e) {
        const msg = formatError(e)
        if (!msg.toLowerCase().includes('cancel')) setCommitErr(msg)
      }
      return
    }

    if (!card || !card.poolAddress || card.mint !== target.mint || resolvingInput || tokenQuery.isFetching) {
      setCommitErr('Wait for the selected token conditions to finish loading.')
      return
    }

    setCommitting(true)
    try {
      const res = await commitPredictionCall({
        account,
        client,
        wallet,
        mint: card.mint,
        pool: card.poolAddress,
        symbol: card.symbol,
        direction,
        horizonSec,
        snapshot: {
          liquidityUsd: card.liquidityUsd,
          poolAgeHours: card.poolAgeHours,
          buySellRatio: card.buySellRatio,
          top10Pct: card.top10Pct,
          mintFreeze: buildMintFreezeFlags(
            card.mintAuthority === null ? null : card.mintAuthority === 'yes',
            card.freezeAuthority === null ? null : card.freezeAuthority === 'yes'
          ),
        },
      })
      setCommitResult(res)
      void queryClient.invalidateQueries({ queryKey: ['score'] })
    } catch (e) {
      const msg = formatError(e)
      if (!msg.toLowerCase().includes('cancel')) {
        setCommitErr(msg)
      }
    } finally {
      setCommitting(false)
    }
  }

  const showClipboardBanner =
    clipboardCandidate &&
    clipboardCandidate.parsed.address !== target.mint &&
    clipboardCandidate.parsed.address !== target.pool

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <WalletHeader
          onConnectError={(msg) => setCommitErr(msg)}
          subtitle="Prove it before you trade it"
          title="CALLED IT"
        />

        {intakeBanner || showClipboardBanner ? (
          <View style={styles.chipBannerRow}>
            {intakeBanner ? (
              <View style={styles.compactChip}>
                <Ionicons color={PALETTE.accent} name="share-social" size={13} />
                <Text style={styles.compactChipText}>{intakeBanner}</Text>
                <Pressable hitSlop={8} onPress={() => setIntakeBanner(null)}>
                  <Ionicons color={PALETTE.muted} name="close" size={14} />
                </Pressable>
              </View>
            ) : null}

            {showClipboardBanner ? (
              <Pressable
                onPress={() => {
                  const cand = clipboardCandidate
                  clearClipboardCandidate()
                  void loadParsedIntake(cand.parsed, `via Clipboard · ${formatSourceName(cand.parsed.source)}`)
                }}
                style={styles.clipPill}
              >
                <Ionicons color={PALETTE.up} name="clipboard-outline" size={14} />
                <Text numberOfLines={1} style={styles.clipText}>
                  Clipboard {formatSourceName(clipboardCandidate.parsed.source)} · Load
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Intake Box */}
        <View style={styles.intakeCard}>
          <View style={styles.intakeInputRow}>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setInputText}
              onSubmitEditing={() => void handleSubmitInput()}
              placeholder="Paste GeckoTerminal / DexScreener / pump.fun URL or CA"
              placeholderTextColor={PALETTE.dim}
              returnKeyType="go"
              style={styles.input}
              value={inputText}
            />
            <Pressable onPress={() => void handlePaste()} style={styles.iconBtn}>
              <Ionicons color={PALETTE.accent} name="clipboard-outline" size={18} />
            </Pressable>
            <Pressable
              disabled={resolvingInput}
              onPress={() => void handleSubmitInput()}
              style={styles.goBtn}
            >
              <Text style={styles.goBtnText}>{resolvingInput ? '...' : 'Go'}</Text>
            </Pressable>
          </View>

          <View style={styles.quickRow}>
            {QUICK_TOKENS.map((qt) => {
              const active = target.mint === qt.mint
              return (
                <Pressable
                  key={qt.symbol}
                  onPress={() => {
                    setIntakeBanner(null)
                    setInputErr(null)
                    setCommitResult(null)
                    setInputText('')
                    setTarget({
                      mint: qt.mint,
                      pool: 'pool' in qt ? qt.pool : undefined,
                      sourceLabel: 'quick-pick',
                    })
                  }}
                  style={[styles.quickChip, active && styles.quickChipActive]}
                >
                  <Text style={[styles.quickText, active && styles.quickTextActive]}>
                    {qt.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          {inputErr ? <Text style={styles.errText}>{inputErr}</Text> : null}
        </View>

        {/* 5-Field CoinGecko Conditions Card */}
        {tokenQuery.isLoading || resolvingInput ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={PALETTE.accent} />
            <Text style={styles.loadingText}>Fetching CoinGecko market & pool conditions…</Text>
          </View>
        ) : tokenQuery.error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errTitle}>Token lookup failed</Text>
            <Text style={styles.errText}>{formatError(tokenQuery.error)}</Text>
          </View>
        ) : tokenQuery.data ? (
          <ConditionsCard card={tokenQuery.data} />
        ) : null}

        {/* 2-Tap Call Commitment Panel */}
        <View style={styles.commitCard}>
          <Text style={styles.commitHeading}>Lock Undeletable Call on Solana</Text>

          <View style={styles.dirRow}>
            <Pressable
              onPress={() => setDirection('U')}
              style={[
                styles.dirBtn,
                direction === 'U' ? styles.dirBtnUpActive : styles.dirBtnIdle,
              ]}
            >
              <Text style={[styles.dirBtnText, direction === 'U' && { color: PALETTE.up }]}>
                ↑ UP (Outperform)
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setDirection('D')}
              style={[
                styles.dirBtn,
                direction === 'D' ? styles.dirBtnDownActive : styles.dirBtnIdle,
              ]}
            >
              <Text style={[styles.dirBtnText, direction === 'D' && { color: PALETTE.down }]}>
                ↓ DOWN (Fade)
              </Text>
            </Pressable>
          </View>

          <View style={styles.horizonRow}>
            {ALLOWED_HORIZONS.map((sec) => {
              const active = horizonSec === sec
              return (
                <Pressable
                  key={sec}
                  onPress={() => setHorizonSec(sec)}
                  style={[styles.hChip, active && styles.hChipActive]}
                >
                  <Text style={[styles.hText, active && styles.hTextActive]}>
                    {formatHorizonLabel(sec)}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          {commitErr ? (
            <View style={styles.commitErrBox}>
              <Text style={styles.errText}>{commitErr}</Text>
            </View>
          ) : null}

          {commitResult ? (
            <View style={styles.successBox}>
              <View style={styles.successTop}>
                <Ionicons color={PALETTE.up} name="checkmark-circle" size={18} />
                <Text style={styles.successTitle}>Recorded on Solana Devnet ({commitResult.mode})</Text>
              </View>
              <Text style={styles.successMeta}>
                Tx: {shortAddr(commitResult.signature)} ·{' '}
                {commitResult.notificationScheduled
                  ? 'Resolution alert scheduled'
                  : commitResult.notificationNote || 'In-app scoring active'}
              </Text>
              <View style={styles.successActions}>
                <Pressable
                  onPress={() =>
                    void Linking.openURL(
                      `https://explorer.solana.com/tx/${commitResult.signature}?cluster=devnet`
                    )
                  }
                  style={styles.secAction}
                >
                  <Text style={styles.secActionText}>Solana Explorer</Text>
                </Pressable>
                <Pressable onPress={() => router.push('/record')} style={styles.priAction}>
                  <Text style={styles.priActionText}>Open Record ›</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.stickyFooter}>
        <Pressable
          disabled={commitDisabled}
          onPress={() => void handleCommit()}
          style={[
            styles.commitBtn,
            !account && styles.commitBtnConnect,
            commitDisabled && styles.commitBtnDisabled,
          ]}
        >
          {committing ? (
            <ActivityIndicator color={PALETTE.bg} />
          ) : (
            <Text style={styles.commitBtnText}>
              {account
                ? `Record ${card ? card.symbol.trim().toUpperCase() : 'TOKEN'} ${direction === 'U' ? '↑ UP' : '↓ DOWN'} · ${formatHorizonLabel(horizonSec)}`
                : 'Connect Wallet to Record Call'}
            </Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: PALETTE.bg },
  scroll: { padding: 14, paddingBottom: 18, gap: 10 },
  chipBannerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  compactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.4)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  compactChipText: { color: PALETTE.accent, fontSize: 12, fontWeight: '700' },
  clipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PALETTE.upBg,
    borderColor: PALETTE.upBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  clipText: { color: PALETTE.up, fontSize: 12, fontWeight: '700' },
  intakeCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  intakeInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: {
    flex: 1,
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 10,
    color: PALETTE.text,
    fontSize: 13,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  iconBtn: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 9,
  },
  goBtn: {
    backgroundColor: PALETTE.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  goBtnText: { color: PALETTE.bg, fontSize: 13, fontWeight: '800' },
  quickRow: { flexDirection: 'row', gap: 8 },
  quickChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surfaceElevated,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickChipActive: {
    borderColor: PALETTE.accent,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
  },
  quickText: { color: PALETTE.muted, fontSize: 12, fontWeight: '700' },
  quickTextActive: { color: PALETTE.accent },
  loadingCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: { color: PALETTE.muted, fontSize: 13 },
  errorCard: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  errTitle: { color: PALETTE.down, fontSize: 14, fontWeight: '700' },
  errText: { color: PALETTE.down, fontSize: 12, lineHeight: 17 },
  commitCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  commitHeading: { color: PALETTE.text, fontSize: 15, fontWeight: '800' },
  commitSub: { color: PALETTE.muted, fontSize: 12, lineHeight: 17 },
  dirRow: { flexDirection: 'row', gap: 8 },
  dirBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dirBtnIdle: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.border,
  },
  dirBtnUpActive: {
    backgroundColor: PALETTE.upBg,
    borderColor: PALETTE.upBorder,
  },
  dirBtnDownActive: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
  },
  dirBtnText: { color: PALETTE.secondary, fontSize: 13, fontWeight: '800' },
  horizonRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  hChip: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surfaceElevated,
    paddingVertical: 9,
    alignItems: 'center',
  },
  hChipActive: {
    borderColor: PALETTE.accent,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
  },
  hText: { color: PALETTE.muted, fontSize: 12, fontWeight: '700' },
  hTextActive: { color: PALETTE.accent },
  stickyFooter: {
    backgroundColor: PALETTE.surface,
    borderTopWidth: 1,
    borderTopColor: PALETTE.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  commitBtn: {
    backgroundColor: PALETTE.up,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  commitBtnConnect: {
    backgroundColor: PALETTE.accent,
  },
  commitBtnDisabled: {
    opacity: 0.55,
  },
  commitBtnText: { color: PALETTE.bg, fontSize: 14, fontWeight: '900' },
  commitErrBox: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  successBox: {
    backgroundColor: PALETTE.upBg,
    borderColor: PALETTE.upBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  successTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  successTitle: { color: PALETTE.up, fontSize: 13, fontWeight: '800' },
  successMeta: { color: PALETTE.secondary, fontSize: 12 },
  successActions: { flexDirection: 'row', gap: 8 },
  secAction: {
    flex: 1,
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
  },
  secActionText: { color: PALETTE.accent, fontSize: 12, fontWeight: '700' },
  priAction: {
    flex: 1,
    backgroundColor: PALETTE.up,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
  },
  priActionText: { color: PALETTE.bg, fontSize: 12, fontWeight: '800' },
})
