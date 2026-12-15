import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams, useRouter } from 'expo-router'
import React, { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import {
  ActivityIndicator,
  Animated,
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
import {
  BrandMark,
  DashedRule,
  IconArrowDown,
  IconArrowRight,
  IconArrowUp,
  IconArrowUpRight,
  IconClipboard,
  IconClose,
  IconLink,
} from '@/components/receipt'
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
import { PALETTE, QUICK_TOKENS, TYPE, shortAddr } from '@/theme'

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

function formatUtcHhMm(ms: number): string {
  const d = new Date(ms)
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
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
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const commitControlsYRef = useRef(0)
  const queryClient = useQueryClient()
  const wallet = useMobileWallet()
  const { client } = useAppCluster()
  const { account, connect } = wallet

  const { incomingShare, clearIncomingShare, clipboardCandidate, clearClipboardCandidate } = useMobileIntakeSignals()

  const [inputText, setInputText] = useState<string>('')
  const [target, setTarget] = useState<TargetSelection>({
    mint: QUICK_TOKENS[0].mint,
    pool: QUICK_TOKENS[0].pool,
    sourceLabel: 'quick-pick',
  })
  const [intakeBanner, setIntakeBanner] = useState<string | null>(null)
  const [resolvingInput, setResolvingInput] = useState(false)
  const [inputErr, setInputErr] = useState<string | null>(null)

  const [direction, setDirection] = useState<CallDirection | null>(null)
  const [horizonSec, setHorizonSec] = useState<CallHorizonSec>(3600)
  const [commitStage, setCommitStage] = useState<'idle' | 'signing' | 'sending'>('idle')
  const [commitResult, setCommitResult] = useState<CommitCallResult | null>(null)
  const [commitErr, setCommitErr] = useState<string | null>(null)
  const [commitCancelledNote, setCommitCancelledNote] = useState<string | null>(null)

  const [stampAnim] = useState(() => new Animated.Value(0))

  useEffect(() => {
    if (!commitResult) return
    stampAnim.setValue(0.86)
    Animated.spring(stampAnim, {
      toValue: 1,
      friction: 6,
      tension: 120,
      useNativeDriver: true,
    }).start()
  }, [commitResult, stampAnim])

  const loadParsedIntake = useCallback(
    async (parsed: ParsedTokenIntake, bannerMsg?: string) => {
      Keyboard.dismiss()
      setResolvingInput(true)
      setInputErr(null)
      setDirection(null)
      setCommitResult(null)
      setCommitErr(null)
      setCommitCancelledNote(null)
      try {
        const next = await resolveTargetFromIntake(parsed)
        setTarget(next)
        void queryClient.invalidateQueries({ queryKey: ['token-conditions', next.mint] })
        setInputText(`${shortAddr(next.mint)}`)
        if (bannerMsg) setIntakeBanner(bannerMsg)
      } catch (e) {
        if (parsed.kind === 'wallet_or_mint') {
          try {
            const fallback = await api.resolvePoolToToken(parsed.address)
            setTarget({ mint: fallback.mint, pool: fallback.pool, sourceLabel: parsed.source })
            void queryClient.invalidateQueries({ queryKey: ['token-conditions', fallback.mint] })
            setInputText(`${shortAddr(fallback.mint)}`)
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
    },
    [queryClient],
  )

  useEffect(() => {
    const raw = typeof shareText === 'string' ? shareText.trim() : ''
    if (!raw || raw === lastHandledShareRef.current) return
    lastHandledShareRef.current = raw
    const parsed = parseTokenIntake(raw)
    const timer = setTimeout(() => {
      if (parsed) {
        void loadParsedIntake(parsed, `via Share · ${formatSourceName(parsed.source)}`)
      } else {
        setInputErr('Shared link or address is not a valid Solana mint or pool URL.')
      }
    }, 0)
    return () => clearTimeout(timer)
  }, [shareText, loadParsedIntake])

  useEffect(() => {
    if (!incomingShare) return
    const share = incomingShare
    const timer = setTimeout(() => {
      clearIncomingShare()
      const trimmed = share.rawText.trim()
      if (trimmed === lastHandledShareRef.current) return
      lastHandledShareRef.current = trimmed
      void loadParsedIntake(share.parsed, `via Share · ${formatSourceName(share.parsed.source)}`)
    }, 0)
    return () => clearTimeout(timer)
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
  const committing = commitStage !== 'idle'
  const isCardReady = Boolean(card && card.mint === target.mint && !resolvingInput && !tokenQuery.isFetching)
  const commitDisabled = committing || !isCardReady || (Boolean(account) && !card?.poolAddress)

  async function handleCommit() {
    if (committing) return
    setCommitErr(null)
    setCommitResult(null)
    setCommitCancelledNote(null)

    if (!account) {
      try {
        await connect()
      } catch (e) {
        const msg = formatError(e)
        if (!msg.toLowerCase().includes('cancel')) {
          setCommitErr(msg)
        } else {
          setCommitCancelledNote('Wallet connection cancelled.')
        }
      }
      return
    }

    if (direction === null) {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, commitControlsYRef.current - 12),
        animated: true,
      })
      return
    }

    if (!card || !card.poolAddress || card.mint !== target.mint || resolvingInput || tokenQuery.isFetching) {
      setCommitErr('Wait for the selected token conditions to finish loading.')
      return
    }

    setCommitStage('signing')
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
            card.freezeAuthority === null ? null : card.freezeAuthority === 'yes',
          ),
        },
        onStageChange: setCommitStage,
      })
      setCommitResult(res)
      void queryClient.invalidateQueries({ queryKey: ['score'] })
    } catch (e) {
      const msg = formatError(e)
      const lower = msg.toLowerCase()
      if (lower.includes('cancel') || lower.includes('declin')) {
        setCommitCancelledNote('Transaction cancelled in wallet — no call recorded.')
      } else {
        setCommitErr(msg)
      }
    } finally {
      setCommitStage('idle')
    }
  }

  const showClipboardBanner =
    clipboardCandidate &&
    clipboardCandidate.parsed.address !== target.mint &&
    clipboardCandidate.parsed.address !== target.pool

  const isUp = direction === 'U'
  const ctaColor = !account || direction === null ? PALETTE.pillActiveBg : isUp ? PALETTE.up : PALETTE.down
  const ctaLabel = !account
    ? 'Connect Wallet to Record'
    : direction === null
      ? 'Choose UP or DOWN'
      : commitStage === 'signing'
        ? 'Confirm in wallet…'
        : commitStage === 'sending'
          ? 'Sending to Solana…'
          : `Record ${card ? card.symbol.trim().toUpperCase() : 'TOKEN'} ${isUp ? 'UP' : 'DOWN'} · ${formatHorizonLabel(horizonSec)}`

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView ref={scrollViewRef} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <WalletHeader onConnectError={(msg) => setCommitErr(msg)} showBrandMark title="CALLED IT" />

        {/* P1: Share / Clipboard chip above visible paste row */}
        {intakeBanner || showClipboardBanner ? (
          <View style={styles.chipBannerRow}>
            {intakeBanner ? (
              <View style={styles.shareChip}>
                <IconLink color={PALETTE.secondary} size={13} />
                <Text numberOfLines={1} style={styles.shareChipText}>
                  {intakeBanner}
                </Text>
                <Pressable hitSlop={8} onPress={() => setIntakeBanner(null)}>
                  <IconClose color={PALETTE.muted} size={13} />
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
                <IconClipboard color={PALETTE.up} size={13} />
                <Text numberOfLines={1} style={styles.clipText}>
                  Load {formatSourceName(clipboardCandidate.parsed.source)} link
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* P1: Always-visible Paste / Search Bar + Quick Token Selector */}
        <View style={styles.intakeWrap}>
          <View style={styles.intakeRow}>
            <View style={styles.inputBox}>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setInputText}
                onSubmitEditing={() => void handleSubmitInput()}
                placeholder="Paste a link or contract address"
                placeholderTextColor={PALETTE.dim}
                returnKeyType="go"
                style={styles.input}
                value={inputText}
              />
              {inputText ? (
                <Pressable hitSlop={8} onPress={() => setInputText('')} style={styles.inlineIconBtn}>
                  <IconClose color={PALETTE.muted} size={14} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityLabel="Paste from clipboard"
                onPress={() => void handlePaste()}
                style={styles.inlineIconBtn}
              >
                <IconClipboard color={PALETTE.secondary} size={16} />
              </Pressable>
            </View>
            <Pressable disabled={resolvingInput} onPress={() => void handleSubmitInput()} style={styles.goBtn}>
              <Text style={styles.goBtnText}>{resolvingInput ? '…' : 'Go'}</Text>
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
                    setDirection(null)
                    setCommitResult(null)
                    setCommitCancelledNote(null)
                    setInputText('')
                    setTarget({
                      mint: qt.mint,
                      pool: 'pool' in qt ? qt.pool : undefined,
                      sourceLabel: 'quick-pick',
                    })
                  }}
                  style={[styles.quickChip, active && styles.quickChipActive]}
                >
                  <Text style={[styles.quickText, active && styles.quickTextActive]}>{qt.label}</Text>
                </Pressable>
              )
            })}
          </View>

          {inputErr ? <Text style={styles.errInline}>{inputErr}</Text> : null}
        </View>

        {/* Market Snapshot & Sparkline (with P9 Skeleton & Error States) */}
        {tokenQuery.isLoading || resolvingInput ? (
          <View style={styles.skeletonWrap}>
            <View style={styles.skelHeaderRow}>
              <View style={styles.skelCircle} />
              <View style={styles.skelCol}>
                <View style={[styles.skelBar, { width: 120, height: 18 }]} />
                <View style={[styles.skelBar, { width: 84, height: 12 }]} />
              </View>
            </View>
            <View style={[styles.skelBar, { width: 196, height: 34 }]} />
            <View style={[styles.skelBar, { width: '100%', height: 52 }]} />
            <View style={[styles.skelBar, { width: '100%', height: 110 }]} />
          </View>
        ) : tokenQuery.error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errTitle}>Token not found or unavailable</Text>
            <Text style={styles.errBody}>{formatError(tokenQuery.error)}</Text>
            <Pressable onPress={() => void tokenQuery.refetch()} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        ) : tokenQuery.data ? (
          <ConditionsCard card={tokenQuery.data} />
        ) : null}

        <DashedRule style={styles.perfRule} />

        {/* Direction + Horizon Selection */}
        <View
          onLayout={(e) => {
            commitControlsYRef.current = e.nativeEvent.layout.y
          }}
          style={styles.commitControls}
        >
          <View style={styles.dirSegment}>
            <Pressable
              onPress={() => setDirection('U')}
              style={[styles.dirBtn, direction === 'U' && styles.dirBtnUpActive]}
            >
              <IconArrowUp color={direction === 'U' ? PALETTE.up : PALETTE.muted} size={15} />
              <Text style={[styles.dirText, direction === 'U' && { color: PALETTE.up }]}>UP</Text>
            </Pressable>
            <Pressable
              onPress={() => setDirection('D')}
              style={[styles.dirBtn, direction === 'D' && styles.dirBtnDownActive]}
            >
              <IconArrowDown color={direction === 'D' ? PALETTE.down : PALETTE.muted} size={15} />
              <Text style={[styles.dirText, direction === 'D' && { color: PALETTE.down }]}>DOWN</Text>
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
                  <Text style={[styles.hText, active && styles.hTextActive]}>{formatHorizonLabel(sec)}</Text>
                </Pressable>
              )
            })}
          </View>

          {/* P9: Cancelled (neutral), Failed (+ Retry), Confirmed Stamp Card */}
          {commitCancelledNote ? (
            <View style={styles.cancelBox}>
              <Text style={styles.cancelText}>{commitCancelledNote}</Text>
            </View>
          ) : null}

          {commitErr ? (
            <View style={styles.commitErrBox}>
              <Text style={styles.errBody}>{commitErr}</Text>
              <Pressable onPress={() => void handleCommit()} style={styles.retryBtn}>
                <Text style={styles.retryBtnText}>Retry Commit</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Sticky Direction-Matched CTA or Confirmed Receipt Footer */}
      <View style={styles.stickyFooter}>
        {commitResult ? (
          <Animated.View style={[styles.footerConfirmed, { transform: [{ scale: stampAnim }] }]}>
            <View style={styles.confirmedTop}>
              <View style={styles.confirmedBrand}>
                <BrandMark color={PALETTE.up} size={15} />
                <Text style={styles.confirmedTitle}>CALL RECORDED</Text>
              </View>
              <Pressable
                hitSlop={6}
                onPress={() =>
                  void Linking.openURL(`https://explorer.solana.com/tx/${commitResult.signature}?cluster=devnet`)
                }
                style={styles.sigLinkBtn}
              >
                <Text style={styles.confirmedMeta}>sig {shortAddr(commitResult.signature)}</Text>
                <IconArrowUpRight color={PALETTE.secondary} size={12} />
              </Pressable>
            </View>
            <Text numberOfLines={1} style={styles.footerStatusLine}>
              {commitResult.mode === 'sponsored'
                ? 'Fee sponsored'
                : commitResult.mode === 'faucet-self'
                  ? 'Devnet faucet'
                  : 'Self-funded'}{' '}
              ·{' '}
              {commitResult.notificationScheduled
                ? `Alarm set for ${formatUtcHhMm(commitResult.resolvesAtMs)} UTC`
                : commitResult.notificationNote || 'Live'}
            </Text>
            <View style={styles.confirmedActions}>
              <Pressable onPress={() => router.push('/record')} style={styles.confirmedPrimaryBtn}>
                <Text style={styles.confirmedPrimaryText}>View in Record</Text>
                <IconArrowRight color={PALETTE.pillActiveText} size={13} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setCommitResult(null)
                  setDirection(null)
                  setCommitErr(null)
                  setCommitCancelledNote(null)
                }}
                style={styles.confirmedOutlineBtn}
              >
                <Text style={styles.confirmedOutlineText}>New call</Text>
              </Pressable>
            </View>
          </Animated.View>
        ) : (
          <>
            <Pressable
              disabled={commitDisabled}
              onPress={() => void handleCommit()}
              style={[styles.commitBtn, { backgroundColor: ctaColor }, commitDisabled && styles.commitBtnDisabled]}
            >
              {committing ? (
                <View style={styles.ctaInner}>
                  <ActivityIndicator color={PALETTE.pillActiveText} size="small" />
                  <Text style={styles.commitBtnText}>{ctaLabel}</Text>
                </View>
              ) : (
                <View style={styles.ctaInner}>
                  {account && direction !== null ? (
                    isUp ? (
                      <IconArrowUp color={PALETTE.pillActiveText} size={16} />
                    ) : (
                      <IconArrowDown color={PALETTE.pillActiveText} size={16} />
                    )
                  ) : null}
                  <Text style={styles.commitBtnText}>{ctaLabel}</Text>
                </View>
              )}
            </Pressable>
            <Text style={styles.footerCaption}>Permanent on Solana. No trade is placed.</Text>
          </>
        )}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: PALETTE.bg,
  },
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 12,
  },
  chipBannerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  shareChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.hairline,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  shareChipText: {
    ...TYPE.captionMedium,
    color: PALETTE.text,
    flexShrink: 1,
  },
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
  clipText: {
    ...TYPE.captionMedium,
    color: PALETTE.up,
  },
  intakeWrap: {
    gap: 10,
  },
  intakeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputBox: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    paddingLeft: 12,
    paddingRight: 6,
  },
  input: {
    flex: 1,
    ...TYPE.body,
    color: PALETTE.text,
    fontSize: 13,
    lineHeight: 18,
    paddingVertical: 10,
  },
  inlineIconBtn: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goBtn: {
    minWidth: 52,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: PALETTE.surfaceHigh,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goBtnText: {
    ...TYPE.buttonCompact,
    color: PALETTE.text,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickChip: {
    flex: 1,
    minHeight: 34,
    borderRadius: 999,
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  quickChipActive: {
    backgroundColor: PALETTE.pillActiveBg,
  },
  quickText: {
    ...TYPE.captionMedium,
    color: PALETTE.secondary,
  },
  quickTextActive: {
    color: PALETTE.pillActiveText,
  },
  errInline: {
    ...TYPE.caption,
    color: PALETTE.down,
  },
  skeletonWrap: {
    paddingVertical: 8,
    gap: 12,
  },
  skelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  skelCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: PALETTE.surfaceElevated,
  },
  skelCol: {
    gap: 6,
  },
  skelBar: {
    borderRadius: 8,
    backgroundColor: PALETTE.surfaceElevated,
  },
  errorCard: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.hairline,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  errTitle: {
    ...TYPE.bodySemiBold,
    color: PALETTE.amber,
  },
  errBody: {
    ...TYPE.caption,
    color: PALETTE.secondary,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: PALETTE.surfaceHigh,
    justifyContent: 'center',
  },
  retryBtnText: {
    ...TYPE.buttonCompact,
  },
  perfRule: {
    marginVertical: 2,
  },
  commitControls: {
    gap: 10,
  },
  dirSegment: {
    flexDirection: 'row',
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 14,
    padding: 3,
    gap: 4,
  },
  dirBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dirBtnUpActive: {
    backgroundColor: '#102920',
    borderColor: 'rgba(40, 215, 148, 0.5)',
  },
  dirBtnDownActive: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
  },
  dirText: {
    ...TYPE.bodySemiBold,
    color: PALETTE.muted,
    letterSpacing: 0.4,
  },
  horizonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  hChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hChipActive: {
    backgroundColor: PALETTE.surfaceHigh,
  },
  hText: {
    ...TYPE.captionMedium,
    color: PALETTE.muted,
  },
  hTextActive: {
    color: PALETTE.text,
  },
  cancelBox: {
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cancelText: {
    ...TYPE.caption,
    color: PALETTE.secondary,
  },
  commitErrBox: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  footerConfirmed: {
    gap: 7,
  },
  confirmedTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  confirmedBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  confirmedTitle: {
    ...TYPE.sectionHeader,
    color: PALETTE.up,
    letterSpacing: 1.0,
  },
  sigLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  confirmedMeta: {
    ...TYPE.monoSmall,
    color: PALETTE.secondary,
  },
  footerStatusLine: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  confirmedActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  confirmedOutlineBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    backgroundColor: PALETTE.bg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmedOutlineText: {
    ...TYPE.buttonCompact,
  },
  confirmedPrimaryBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: PALETTE.pillActiveBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmedPrimaryText: {
    ...TYPE.button,
    fontSize: 13,
  },
  stickyFooter: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: PALETTE.bg,
    borderTopWidth: 1,
    borderTopColor: PALETTE.hairline,
    gap: 6,
  },
  commitBtn: {
    minHeight: 50,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  commitBtnDisabled: {
    opacity: 0.55,
  },
  ctaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  commitBtnText: {
    ...TYPE.button,
    color: PALETTE.pillActiveText,
  },
  footerCaption: {
    ...TYPE.caption,
    color: PALETTE.dim,
    textAlign: 'center',
  },
})
