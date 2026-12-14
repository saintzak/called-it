import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams } from 'expo-router'
import React, { useEffect, useRef, useState } from 'react'
import {
  Keyboard,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { QrMatrix } from '@/components/qr-matrix'
import { ScoreBoard } from '@/components/score-board'
import { WalletHeader } from '@/components/wallet-header'
import { isValidSolanaAddress, parseProfileInput } from '@/core/index'
import { formatError } from '@/features/wallet/util/format-error'
import { api } from '@/services/api'
import { getRecentAudits, saveRecentAudit, type RecentAuditItem } from '@/services/storage'
import { PALETTE, TABULAR_NUMS, shortAddr } from '@/theme'

type AuditTabMode = 'lookup' | 'my-qr'

export default function AuditScreen() {
  const { account, connect } = useMobileWallet()
  const myAddr = account?.address.toString() ?? null
  const { addr: deepAddr } = useLocalSearchParams<{ addr?: string }>()
  const handledDeepAddrRef = useRef<string | null>(null)

  const [tabMode, setTabMode] = useState<AuditTabMode>('lookup')
  const [queryText, setQueryText] = useState('')
  const [activeLookup, setActiveLookup] = useState<string>('')
  const [inputErr, setInputErr] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const scanLockRef = useRef(false)
  const [copiedQr, setCopiedQr] = useState(false)
  const [recent, setRecent] = useState<RecentAuditItem[]>(() => getRecentAudits())

  const [camPerm, requestCamPerm] = useCameraPermissions()

  useEffect(() => {
    const raw = typeof deepAddr === 'string' ? deepAddr.trim() : ''
    if (raw && raw !== handledDeepAddrRef.current) {
      const parsed = parseProfileInput(raw)
      if (parsed) {
        handledDeepAddrRef.current = raw
        setTabMode('lookup')
        setInputErr(null)
        setQueryText(parsed.addressOrDomain)
        setActiveLookup(parsed.addressOrDomain)
        return
      }
    }
    if (!activeLookup && myAddr) {
      setActiveLookup(myAddr)
    }
  }, [deepAddr, myAddr, activeLookup])

  const seekerQuery = useQuery({
    enabled: Boolean(activeLookup),
    queryFn: () => api.getSeekerProfile(activeLookup),
    queryKey: ['audit-seeker', activeLookup],
    retry: 1,
    staleTime: 60_000,
  })

  const directAddr = isValidSolanaAddress(activeLookup) ? activeLookup : null
  const resolvedAddr = directAddr ?? (seekerQuery.data?.address ?? null)

  const scoreQuery = useQuery({
    enabled: Boolean(resolvedAddr),
    queryFn: () => api.getScore(resolvedAddr!, 'audit'),
    queryKey: ['score', resolvedAddr, 'audit'],
    retry: 1,
    staleTime: 15_000,
  })

  const myScoreQuery = useQuery({
    enabled: Boolean(myAddr) && tabMode === 'my-qr',
    queryFn: () => api.getScore(myAddr!, 'self'),
    queryKey: ['score', myAddr, 'self'],
    retry: 1,
    staleTime: 15_000,
  })

  const mySeekerQuery = useQuery({
    enabled: Boolean(myAddr) && tabMode === 'my-qr',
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
      setRecent(getRecentAudits())
    }
  }, [seekerQuery.data])

  function submitLookup(raw: string) {
    Keyboard.dismiss()
    const parsed = parseProfileInput(raw)
    if (!parsed) {
      setInputErr('Enter a Solana address, .skr domain, or scan a Caller QR.')
      return
    }
    setInputErr(null)
    setQueryText(parsed.addressOrDomain)
    setActiveLookup(parsed.addressOrDomain)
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
            : 'Camera permission is required to scan caller QR codes.'
        )
        return
      }
    }
    scanLockRef.current = false
    setScannerOpen(true)
  }

  function handleBarcodeScanned(result: BarcodeScanningResult) {
    if (scanLockRef.current) return
    const parsed = parseProfileInput(result.data)
    if (!parsed) {
      scanLockRef.current = true
      setInputErr('QR code does not contain a Solana address or Called It profile link.')
      setTimeout(() => {
        scanLockRef.current = false
      }, 1500)
      return
    }
    scanLockRef.current = true
    setScannerOpen(false)
    setTabMode('lookup')
    submitLookup(parsed.addressOrDomain)
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <WalletHeader subtitle="Scan a caller QR or .skr before following" title="Audit Caller" />

        {/* Mode Toggle */}
        <View style={styles.modeRow}>
          <Pressable
            onPress={() => setTabMode('lookup')}
            style={[styles.modeBtn, tabMode === 'lookup' && styles.modeBtnActive]}
          >
            <Ionicons
              color={tabMode === 'lookup' ? PALETTE.bg : PALETTE.muted}
              name="scan-outline"
              size={15}
            />
            <Text style={[styles.modeText, tabMode === 'lookup' && styles.modeTextActive]}>
              Scan / Lookup
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setScannerOpen(false)
              setTabMode('my-qr')
            }}
            style={[styles.modeBtn, tabMode === 'my-qr' && styles.modeBtnActive]}
          >
            <Ionicons
              color={tabMode === 'my-qr' ? PALETTE.bg : PALETTE.muted}
              name="qr-code-outline"
              size={15}
            />
            <Text style={[styles.modeText, tabMode === 'my-qr' && styles.modeTextActive]}>
              My Profile QR
            </Text>
          </Pressable>
        </View>

        {tabMode === 'lookup' ? (
          <>
            {scannerOpen ? (
              <View style={styles.scannerBox}>
                <CameraView
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={handleBarcodeScanned}
                  style={styles.camera}
                />
                <View pointerEvents="none" style={styles.reticleWrap}>
                  <View style={styles.reticleFrame}>
                    <View style={[styles.corner, styles.cornerTL]} />
                    <View style={[styles.corner, styles.cornerTR]} />
                    <View style={[styles.corner, styles.cornerBL]} />
                    <View style={[styles.corner, styles.cornerBR]} />
                  </View>
                  <Text style={styles.reticleLabel}>Scanning QR…</Text>
                </View>
                <View style={styles.scannerOverlay}>
                  <Text style={styles.scannerHint}>Point camera at a Called It / Solana QR</Text>
                  <Pressable onPress={() => setScannerOpen(false)} style={styles.closeCamBtn}>
                    <Text style={styles.closeCamText}>Close Camera</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <View style={styles.searchCard}>
              <View style={styles.searchRow}>
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={setQueryText}
                  onSubmitEditing={() => submitLookup(queryText)}
                  placeholder="Enter Solana address or .skr domain"
                  placeholderTextColor={PALETTE.dim}
                  returnKeyType="search"
                  style={styles.input}
                  value={queryText}
                />
                <Pressable
                  accessibilityLabel="Open QR Camera"
                  onPress={() => void openCameraScanner()}
                  style={styles.camBtn}
                >
                  <Ionicons color={PALETTE.accent} name="camera-outline" size={18} />
                </Pressable>
                <Pressable onPress={() => submitLookup(queryText)} style={styles.goBtn}>
                  <Text style={styles.goText}>Audit</Text>
                </Pressable>
              </View>

              {(myAddr || recent.length > 0) ? (
                <View style={styles.chipRow}>
                  {myAddr ? (
                    <Pressable
                      onPress={() => submitLookup(myAddr)}
                      style={[styles.chip, activeLookup === myAddr && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, activeLookup === myAddr && styles.chipTextActive]}>
                        My Wallet
                      </Text>
                    </Pressable>
                  ) : null}
                  {recent
                    .filter((r) => r.address !== myAddr)
                    .slice(0, 3)
                    .map((r) => (
                      <Pressable
                        key={r.address}
                        onPress={() => submitLookup(r.address)}
                        style={[styles.chip, activeLookup === r.address && styles.chipActive]}
                      >
                        <Text
                          style={[styles.chipText, activeLookup === r.address && styles.chipTextActive]}
                        >
                          {r.label}
                        </Text>
                      </Pressable>
                    ))}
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

            {!activeLookup ? (
              <View style={styles.promptCard}>
                <Text style={styles.promptTitle}>Verify any Solana caller before copying</Text>
                <Text style={styles.promptBody}>
                  Scan a caller QR or enter any Solana address or .skr domain to audit signer-verified devnet calls and mainnet Seeker Genesis Token ownership.
                </Text>
              </View>
            ) : !directAddr && seekerQuery.data && !seekerQuery.data.found ? (
              <View style={styles.notFoundCard}>
                <Text style={styles.notFoundTitle}>Domain not found on mainnet</Text>
                <Text style={styles.notFoundBody}>
                  {activeLookup} is not registered or expired in AllDomains .skr.
                </Text>
              </View>
            ) : !directAddr && seekerQuery.error ? (
              <View style={styles.notFoundCard}>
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
        ) : (
          <View style={styles.qrCard}>
            {!myAddr ? (
              <>
                <Text style={styles.qrTitle}>Connect wallet to generate your Profile QR</Text>
                <Text style={styles.qrSub}>
                  Anyone scanning your QR verifies your signer-verified devnet call record and Seeker Genesis Token badge.
                </Text>
                <Pressable onPress={() => void connect().catch(() => {})} style={styles.connectBtn}>
                  <Text style={styles.connectText}>Connect Wallet (0 SOL)</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.qrTitle}>Your Caller Profile QR</Text>
                <Text style={styles.qrSub}>
                  Scan with Called It or Android Camera to audit this wallet&apos;s verified hit rate before trusting a call.
                </Text>
                <QrMatrix value={`calledit:///audit?addr=${myAddr}`} size={208} />
                <Text selectable style={styles.qrAddr}>
                  {myAddr}
                </Text>
                <View style={styles.qrActions}>
                  <Pressable
                    onPress={async () => {
                      await Clipboard.setStringAsync(`calledit:///audit?addr=${myAddr}`)
                      setCopiedQr(true)
                      setTimeout(() => setCopiedQr(false), 1800)
                    }}
                    style={styles.qrSecBtn}
                  >
                    <Text style={styles.qrSecText}>{copiedQr ? 'Copied!' : 'Copy QR Link'}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      void Share.share({
                        message: `Verify my on-chain call record on Called It: calledit:///audit?addr=${myAddr}`,
                      })
                    }
                    style={styles.qrPriBtn}
                  >
                    <Text style={styles.qrPriText}>Share Profile</Text>
                  </Pressable>
                </View>

                <View style={styles.qrStatsCard}>
                  <Text style={[styles.qrStatsLine, TABULAR_NUMS]}>
                    {myScoreQuery.data
                      ? `n=${myScoreQuery.data.summary.totalCalls} calls · beat SOL ${myScoreQuery.data.summary.beatSolCount}/${myScoreQuery.data.summary.wilsonVsSol.n} · 95% CI ${Math.round(myScoreQuery.data.summary.wilsonVsSol.low * 100)}–${Math.round(myScoreQuery.data.summary.wilsonVsSol.high * 100)}%`
                      : 'Loading verified call stats…'}
                  </Text>
                  <Text
                    style={[
                      styles.qrSgtLine,
                      mySeekerQuery.data?.isSeekerVerified && { color: PALETTE.seeker },
                    ]}
                  >
                    {mySeekerQuery.data?.isSeekerVerified
                      ? `Seeker-Verified Caller · SGT #${mySeekerQuery.data.memberNumbers[0] ?? '—'}`
                      : 'Standard Solana wallet · devnet call record active'}
                  </Text>
                </View>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: PALETTE.bg },
  scroll: { padding: 16, paddingBottom: 32, gap: 14 },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: PALETTE.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9,
  },
  modeBtnActive: { backgroundColor: PALETTE.accent },
  modeText: { color: PALETTE.muted, fontSize: 13, fontWeight: '700' },
  modeTextActive: { color: PALETTE.bg },
  scannerBox: {
    height: 290,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: PALETTE.accent,
    backgroundColor: '#000',
  },
  camera: { flex: 1 },
  reticleWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  reticleFrame: {
    width: 156,
    height: 156,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: PALETTE.accent,
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 6 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 6 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 6 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 6 },
  reticleLabel: {
    color: PALETTE.accent,
    backgroundColor: 'rgba(10,13,18,0.75)',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  scannerOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(10,13,18,0.85)',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scannerHint: { color: PALETTE.text, fontSize: 12, fontWeight: '600', flex: 1 },
  closeCamBtn: {
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  closeCamText: { color: PALETTE.accent, fontSize: 12, fontWeight: '700' },
  searchCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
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
  camBtn: {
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
  goText: { color: PALETTE.bg, fontSize: 13, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surfaceElevated,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  chipActive: {
    borderColor: PALETTE.accent,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
  },
  chipText: { color: PALETTE.muted, fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: PALETTE.accent },
  errRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  errText: { color: PALETTE.down, fontSize: 12, flex: 1 },
  settingsLink: { color: PALETTE.accent, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  promptCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 8,
  },
  promptTitle: { color: PALETTE.text, fontSize: 16, fontWeight: '800' },
  promptBody: { color: PALETTE.secondary, fontSize: 13, lineHeight: 19 },
  notFoundCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.amberBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  notFoundTitle: { color: PALETTE.amber, fontSize: 14, fontWeight: '800' },
  notFoundBody: { color: PALETTE.secondary, fontSize: 13 },
  retryBtn: {
    alignSelf: 'flex-start',
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  retryText: { color: PALETTE.accent, fontSize: 12, fontWeight: '700' },
  qrCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 14,
  },
  qrTitle: { color: PALETTE.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  qrSub: { color: PALETTE.muted, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  qrAddr: { color: PALETTE.secondary, fontSize: 11, textAlign: 'center' },
  qrActions: { flexDirection: 'row', gap: 10, width: '100%' },
  qrSecBtn: {
    flex: 1,
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.borderStrong,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  qrSecText: { color: PALETTE.accent, fontSize: 13, fontWeight: '700' },
  qrPriBtn: {
    flex: 1,
    backgroundColor: PALETTE.accent,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  qrPriText: { color: PALETTE.bg, fontSize: 13, fontWeight: '800' },
  connectBtn: {
    width: '100%',
    backgroundColor: PALETTE.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  connectText: { color: PALETTE.bg, fontSize: 14, fontWeight: '900' },
  qrStatsCard: {
    width: '100%',
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  qrStatsLine: { color: PALETTE.text, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  qrSgtLine: { color: PALETTE.muted, fontSize: 12, textAlign: 'center' },
})
