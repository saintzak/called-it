import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams } from 'expo-router'
import React, { useEffect, useMemo, useState } from 'react'
import { Keyboard, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CallerPass, IconCheckCircle, IconClipboard, IconClose, IconQrScan } from '@/components/receipt'
import { ScanModal } from '@/components/scan-modal'
import { ScoreBoard } from '@/components/score-board'
import { WalletHeader } from '@/components/wallet-header'
import { isValidSolanaAddress, parseProfileInput } from '@/core/index'
import { formatError } from '@/features/wallet/util/format-error'
import { api } from '@/services/api'
import { getRecentAudits, saveRecentAudit } from '@/services/storage'
import { PALETTE, TYPE, shortAddr } from '@/theme'

type AuditTabMode = 'lookup' | 'my-qr'

export default function AuditScreen() {
  const { account, connect } = useMobileWallet()
  const myAddr = account?.address.toString() ?? null
  const { addr: deepAddr } = useLocalSearchParams<{ addr?: string }>()
  const rawDeep = typeof deepAddr === 'string' ? deepAddr.trim() : ''
  const parsedDeep = useMemo(() => (rawDeep ? parseProfileInput(rawDeep) : null), [rawDeep])

  const [tabState, setTabState] = useState<{ deepRaw: string; mode: AuditTabMode }>({
    deepRaw: rawDeep,
    mode: 'lookup',
  })
  const effectiveTabMode: AuditTabMode =
    tabState.deepRaw === rawDeep ? tabState.mode : parsedDeep ? 'lookup' : tabState.mode

  const [queryText, setQueryText] = useState('')
  const [editingLookup, setEditingLookup] = useState(false)
  const [customLookup, setCustomLookup] = useState<{ deepRaw: string; val: string } | null>(null)
  const effectiveLookup =
    customLookup && customLookup.deepRaw === rawDeep ? customLookup.val : (parsedDeep?.addressOrDomain ?? myAddr ?? '')

  const [inputErr, setInputErr] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [camPerm, requestCamPerm] = useCameraPermissions()

  const seekerQuery = useQuery({
    enabled: Boolean(effectiveLookup),
    queryFn: () => api.getSeekerProfile(effectiveLookup),
    queryKey: ['audit-seeker', effectiveLookup],
    retry: 1,
    staleTime: 60_000,
  })

  const directAddr = isValidSolanaAddress(effectiveLookup) ? effectiveLookup : null
  const resolvedAddr = directAddr ?? seekerQuery.data?.address ?? null

  const scoreQuery = useQuery({
    enabled: Boolean(resolvedAddr),
    queryFn: () => api.getScore(resolvedAddr!, 'audit'),
    queryKey: ['score', resolvedAddr, 'audit'],
    retry: 1,
    staleTime: 15_000,
  })

  const myScoreQuery = useQuery({
    enabled: Boolean(myAddr) && effectiveTabMode === 'my-qr',
    queryFn: () => api.getScore(myAddr!, 'self'),
    queryKey: ['score', myAddr, 'self'],
    retry: 1,
    staleTime: 15_000,
  })

  const mySeekerQuery = useQuery({
    enabled: Boolean(myAddr) && effectiveTabMode === 'my-qr',
    queryFn: () => api.getSeekerProfile(myAddr!),
    queryKey: ['audit-seeker', myAddr],
    retry: 1,
    staleTime: 60_000,
  })

  useEffect(() => {
    const s = seekerQuery.data
    if (s?.found && s.address) {
      saveRecentAudit({
        address: s.address,
        label: s.skrDomain || shortAddr(s.address),
        isSeekerVerified: s.isSeekerVerified,
        checkedAt: Date.now(),
      })
    }
  }, [seekerQuery.data])

  const recent = getRecentAudits()

  function submitLookup(raw: string) {
    Keyboard.dismiss()
    const parsed = parseProfileInput(raw)
    if (!parsed) {
      setInputErr('Enter a Solana address, .skr domain, or Called It link.')
      return
    }
    setInputErr(null)
    setQueryText(parsed.addressOrDomain)
    setCustomLookup({ deepRaw: rawDeep, val: parsed.addressOrDomain })
    setEditingLookup(false)
  }

  async function handlePasteLookup() {
    try {
      const clip = await Clipboard.getStringAsync()
      if (!clip.trim()) {
        setInputErr('Clipboard is empty.')
        return
      }
      submitLookup(clip.trim())
    } catch (e) {
      setInputErr(formatError(e))
    }
  }

  async function openCameraScanner() {
    Keyboard.dismiss()
    setInputErr(null)
    if (!camPerm?.granted) {
      const granted = await requestCamPerm()
      if (!granted.granted) {
        setInputErr(
          granted.canAskAgain === false
            ? 'Camera permission denied. Enable Camera in Android App Settings.'
            : 'Camera permission is required to scan caller QR codes.',
        )
        return
      }
    }
    setScannerOpen(true)
  }

  const showResolvedChip = Boolean(resolvedAddr) && !editingLookup
  const showMyChip = Boolean(myAddr && !(showResolvedChip && resolvedAddr === myAddr))
  const visibleRecentChips = recent
    .filter((r) => r.address !== myAddr && !(showResolvedChip && resolvedAddr === r.address))
    .slice(0, 3)

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <WalletHeader title="Audit" />

        {/* Segmented Mode Switch */}
        <View style={styles.modeTrack}>
          <Pressable
            onPress={() => setTabState({ deepRaw: rawDeep, mode: 'lookup' })}
            style={[styles.modeBtn, effectiveTabMode === 'lookup' && styles.modeBtnActive]}
          >
            <Text style={[styles.modeText, effectiveTabMode === 'lookup' && styles.modeTextActive]}>Scan / Lookup</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setScannerOpen(false)
              setTabState({ deepRaw: rawDeep, mode: 'my-qr' })
            }}
            style={[styles.modeBtn, effectiveTabMode === 'my-qr' && styles.modeBtnActive]}
          >
            <Text style={[styles.modeText, effectiveTabMode === 'my-qr' && styles.modeTextActive]}>Caller Pass</Text>
          </Pressable>
        </View>

        {effectiveTabMode === 'lookup' ? (
          <>
            {/* Search / Resolved Chip + Dedicated 48dp Scan Button */}
            <View style={styles.searchSection}>
              <View style={styles.searchRow}>
                {showResolvedChip ? (
                  <Pressable
                    onPress={() => {
                      setQueryText(effectiveLookup)
                      setEditingLookup(true)
                    }}
                    style={styles.resolvedChipBox}
                  >
                    <View style={styles.resolvedLeft}>
                      <IconCheckCircle color={PALETTE.up} size={15} />
                      <Text numberOfLines={1} style={styles.resolvedLabel}>
                        {seekerQuery.data?.skrDomain || shortAddr(resolvedAddr!)}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel="Edit wallet address"
                      hitSlop={8}
                      onPress={() => {
                        setQueryText('')
                        setEditingLookup(true)
                      }}
                      style={styles.chipCloseBtn}
                    >
                      <IconClose color={PALETTE.muted} size={14} />
                    </Pressable>
                  </Pressable>
                ) : (
                  <View style={styles.inputBox}>
                    <TextInput
                      autoCapitalize="none"
                      autoCorrect={false}
                      onChangeText={setQueryText}
                      onSubmitEditing={() => submitLookup(queryText)}
                      placeholder="Address, .skr, or Called It link"
                      placeholderTextColor={PALETTE.dim}
                      returnKeyType="search"
                      style={styles.input}
                      value={queryText}
                    />
                    <Pressable
                      accessibilityLabel="Paste address from clipboard"
                      hitSlop={6}
                      onPress={() => void handlePasteLookup()}
                      style={styles.inlinePasteBtn}
                    >
                      <IconClipboard color={PALETTE.secondary} size={16} />
                    </Pressable>
                  </View>
                )}

                <Pressable
                  accessibilityLabel="Open QR Camera"
                  onPress={() => void openCameraScanner()}
                  style={styles.scanSquareBtn}
                >
                  <IconQrScan color={PALETTE.text} size={19} />
                </Pressable>

                {!showResolvedChip ? (
                  <Pressable onPress={() => submitLookup(queryText)} style={styles.goBtn}>
                    <Text style={styles.goText}>Audit</Text>
                  </Pressable>
                ) : null}
              </View>

              {showMyChip || visibleRecentChips.length > 0 ? (
                <View style={styles.chipRow}>
                  {showMyChip && myAddr ? (
                    <Pressable
                      onPress={() => submitLookup(myAddr)}
                      style={[styles.chip, effectiveLookup === myAddr && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, effectiveLookup === myAddr && styles.chipTextActive]}>
                        My Wallet
                      </Text>
                    </Pressable>
                  ) : null}
                  {visibleRecentChips.map((r) => {
                    const active = effectiveLookup === r.address
                    return (
                      <Pressable
                        key={r.address}
                        onPress={() => submitLookup(r.address)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{r.label}</Text>
                      </Pressable>
                    )
                  })}
                </View>
              ) : null}

              {inputErr ? (
                <View style={styles.errRow}>
                  <Text style={styles.errText}>{inputErr}</Text>
                  {camPerm && !camPerm.granted && camPerm.canAskAgain === false ? (
                    <Pressable onPress={() => void Linking.openSettings()}>
                      <Text style={styles.settingsLink}>Open Settings</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>

            {!effectiveLookup ? (
              <View style={styles.promptBox}>
                <Text style={styles.promptTitle}>Verify a caller before copying a trade</Text>
                <Text style={styles.promptBody}>
                  Scan a Caller Pass QR or enter any Solana address or .skr domain to audit signer-verified devnet
                  calls.
                </Text>
              </View>
            ) : !directAddr && seekerQuery.data && !seekerQuery.data.found ? (
              <View style={styles.notFoundBox}>
                <Text style={styles.notFoundTitle}>Domain not found on mainnet</Text>
                <Text style={styles.notFoundBody}>
                  {effectiveLookup} is not registered or expired in AllDomains .skr.
                </Text>
              </View>
            ) : !directAddr && seekerQuery.error ? (
              <View style={styles.notFoundBox}>
                <Text style={styles.notFoundTitle}>Seeker Lookup Unavailable (503)</Text>
                <Text style={styles.notFoundBody}>{formatError(seekerQuery.error)}</Text>
                <Pressable onPress={() => void seekerQuery.refetch()} style={styles.retryBtn}>
                  <Text style={styles.retryText}>Retry Lookup</Text>
                </Pressable>
              </View>
            ) : resolvedAddr ? (
              <ScoreBoard
                error={scoreQuery.error ? formatError(scoreQuery.error) : null}
                isLoading={scoreQuery.isLoading || (!directAddr && seekerQuery.isLoading)}
                mode="audit"
                onRefresh={() => {
                  void seekerQuery.refetch()
                  void scoreQuery.refetch()
                }}
                onRetrySeeker={() => void seekerQuery.refetch()}
                score={scoreQuery.data}
                seeker={seekerQuery.data}
                seekerError={seekerQuery.error ? formatError(seekerQuery.error) : null}
              />
            ) : null}
          </>
        ) : !myAddr ? (
          <View style={styles.connectBox}>
            <Text style={styles.promptTitle}>Connect wallet to mint your Caller Pass</Text>
            <Text style={styles.promptBody}>
              Anyone scanning your QR verifies your signer-verified devnet call record and Seeker Genesis Token badge.
            </Text>
            <Pressable onPress={() => void connect().catch(() => {})} style={styles.connectBtn}>
              <Text style={styles.connectText}>Connect Wallet (0 SOL)</Text>
            </Pressable>
          </View>
        ) : (
          <CallerPass
            address={myAddr}
            beatSolCount={myScoreQuery.data?.summary.beatSolCount ?? 0}
            ciHigh={myScoreQuery.data?.summary.wilsonVsSol.high ?? 1}
            ciLow={myScoreQuery.data?.summary.wilsonVsSol.low ?? 0}
            isStatsReady={Boolean(myScoreQuery.data)}
            memberNumber={mySeekerQuery.data?.memberNumbers[0]}
            seekerVerified={Boolean(mySeekerQuery.data?.isSeekerVerified)}
            skrDomain={mySeekerQuery.data?.skrDomain}
            totalCalls={myScoreQuery.data?.summary.totalCalls ?? 0}
            wilsonN={myScoreQuery.data?.summary.wilsonVsSol.n ?? 0}
          />
        )}
      </ScrollView>

      <ScanModal
        onClose={() => setScannerOpen(false)}
        onScannedAddress={(addrOrDomain) => {
          setScannerOpen(false)
          setTabState({ deepRaw: rawDeep, mode: 'lookup' })
          submitLookup(addrOrDomain)
        }}
        visible={scannerOpen}
      />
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
    paddingBottom: 28,
    gap: 14,
  },
  modeTrack: {
    flexDirection: 'row',
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 14,
    padding: 3,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  modeBtnActive: {
    backgroundColor: '#2B313B',
  },
  modeText: {
    ...TYPE.bodyMedium,
    color: PALETTE.muted,
    fontSize: 13,
  },
  modeTextActive: {
    color: PALETTE.text,
  },
  searchSection: {
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resolvedChipBox: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    paddingHorizontal: 13,
  },
  resolvedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  resolvedLabel: {
    ...TYPE.mono,
    color: PALETTE.text,
    fontSize: 13,
    flexShrink: 1,
  },
  chipCloseBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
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
  inlinePasteBtn: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanSquareBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goBtn: {
    minWidth: 64,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: PALETTE.pillActiveBg,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: {
    ...TYPE.button,
    fontSize: 13,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 32,
    borderRadius: 999,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: PALETTE.pillActiveBg,
    borderColor: PALETTE.pillActiveBg,
  },
  chipText: {
    ...TYPE.captionMedium,
    color: PALETTE.secondary,
  },
  chipTextActive: {
    color: PALETTE.pillActiveText,
  },
  errRow: {
    gap: 4,
  },
  errText: {
    ...TYPE.caption,
    color: PALETTE.down,
  },
  settingsLink: {
    ...TYPE.captionMedium,
    color: PALETTE.text,
    textDecorationLine: 'underline',
  },
  promptBox: {
    paddingVertical: 14,
    gap: 6,
  },
  promptTitle: {
    ...TYPE.cardTitle,
  },
  promptBody: {
    ...TYPE.body,
    color: PALETTE.muted,
  },
  notFoundBox: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.amberBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 15,
    gap: 8,
  },
  notFoundTitle: {
    ...TYPE.bodySemiBold,
    color: PALETTE.amber,
  },
  notFoundBody: {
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
  retryText: {
    ...TYPE.buttonCompact,
  },
  connectBox: {
    paddingTop: 12,
    gap: 12,
  },
  connectBtn: {
    minHeight: 50,
    backgroundColor: PALETTE.pillActiveBg,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectText: {
    ...TYPE.button,
  },
})
