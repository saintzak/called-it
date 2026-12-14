import { getBase64Decoder } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AttributionFooter } from '@/components/attribution-footer'
import { WalletHeader } from '@/components/wallet-header'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { executeWalletSignIn } from '@/features/wallet/util/execute-wallet-sign-in'
import { executeWalletSignMessage } from '@/features/wallet/util/execute-wallet-sign-message'
import { formatError } from '@/features/wallet/util/format-error'
import { API_BASE, api } from '@/services/api'
import { MONO_FONT, PALETTE, TABULAR_NUMS, shortAddr } from '@/theme'

export default function InfoScreen() {
  const wallet = useMobileWallet()
  const { account, connect } = wallet
  const { cluster } = useAppCluster()

  const [busy, setBusy] = useState(false)
  const [proofTitle, setProofTitle] = useState<string | null>(null)
  const [proofDetail, setProofDetail] = useState<string | null>(null)
  const [proofOk, setProofOk] = useState(true)

  const healthQuery = useQuery({
    queryFn: () => api.getHealth(),
    queryKey: ['proxy-health-info'],
    staleTime: 30_000,
  })

  async function runSignMessage() {
    setBusy(true)
    try {
      const sigB64 = await executeWalletSignMessage({
        signMessages: wallet.signMessages,
        text: `Called It MWA verification (${new Date().toISOString()})`,
      })
      setProofOk(true)
      setProofTitle('0-SOL Sign Message Verified')
      setProofDetail(`Signature: ${sigB64.slice(0, 32)}…`)
    } catch (e) {
      setProofOk(false)
      setProofTitle('Sign Message Failed')
      setProofDetail(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  async function runSignIn() {
    if (!account) return
    setBusy(true)
    try {
      const res = await executeWalletSignIn({
        account,
        cluster: cluster.id,
        session: createSignInSession(),
        signIn: wallet.signIn,
        statement: 'Verify caller identity on Called It (0 SOL)',
      })
      const sigB64 = getBase64Decoder().decode(res.signature)
      setProofOk(true)
      setProofTitle('0-SOL Sign-In With Solana (SIWS) Verified')
      setProofDetail(`${shortAddr(res.account.address.toString())} · sig ${sigB64.slice(0, 22)}…`)
    } catch (e) {
      setProofOk(false)
      setProofTitle('Sign-In Failed')
      setProofDetail(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  async function runFaucet() {
    if (!account) return
    setBusy(true)
    try {
      const res = await api.requestFaucet(account.address.toString())
      setProofOk(res.funded)
      setProofTitle(res.funded ? `Sent ${res.amountSol} Devnet SOL` : 'Faucet Skipped')
      setProofDetail(res.signature ? `Tx: ${res.signature}` : res.reason || 'Sufficient balance')
    } catch (e) {
      setProofOk(false)
      setProofTitle('Devnet Faucet Note')
      setProofDetail(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  const h = healthQuery.data

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <WalletHeader subtitle="MWA proof, backend proxy & integrity rules" title="Trust & Info" />

        {/* 0-SOL MWA Proof Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Mobile Wallet Adapter · 0-SOL Verification</Text>
          <Text style={styles.cardBody}>
            No SOL needed: verify your wallet with Sign-In With Solana (SIWS) or off-chain message signing.
          </Text>
          {!account ? (
            <Pressable onPress={() => void connect().catch(() => {})} style={styles.priBtn}>
              <Text style={styles.priBtnText}>Connect Wallet via MWA</Text>
            </Pressable>
          ) : (
            <View style={styles.btnStack}>
              <Pressable disabled={busy} onPress={() => void runSignIn()} style={styles.priBtn}>
                <Text style={styles.priBtnText}>Sign-In With Solana (0 SOL)</Text>
              </Pressable>
              <Pressable disabled={busy} onPress={() => void runSignMessage()} style={styles.secBtn}>
                <Text style={styles.secBtnText}>Sign Message (0 SOL)</Text>
              </Pressable>
              <Pressable disabled={busy} onPress={() => void runFaucet()} style={styles.secBtn}>
                <Text style={styles.secBtnText}>Request Devnet Faucet (0.003 SOL)</Text>
              </Pressable>
            </View>
          )}

          {proofTitle ? (
            <View style={[styles.resultBox, proofOk ? styles.resultOk : styles.resultWarn]}>
              <Text style={[styles.resultTitle, { color: proofOk ? PALETTE.up : PALETTE.amber }]}>
                {proofTitle}
              </Text>
              {proofDetail ? <Text style={styles.resultDetail}>{proofDetail}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Backend Proxy Status Card */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Backend Proxy & Key Isolation</Text>
            <Pressable onPress={() => void healthQuery.refetch()}>
              <Text style={styles.linkText}>Refresh</Text>
            </Pressable>
          </View>
          <Text style={[styles.monoLine, { fontFamily: MONO_FONT }]}>{API_BASE}</Text>
          {h?.ok ? (
            <View style={styles.kvList}>
              <KvRow
                label="CoinGecko Rate Limit"
                value={`${h.coingecko?.rate_limit_request_per_minute ?? '?'} rpm`}
              />
              <KvRow
                label="Monthly Credits Left"
                value={
                  h.coingecko?.current_remaining_monthly_calls?.toLocaleString() ?? '—'
                }
              />
              <KvRow label="Cluster" value={h.cluster} />
              <KvRow
                label="Sponsor Fee Wallet"
                value={h.sponsorAddress ? shortAddr(h.sponsorAddress) : '—'}
              />
              <KvRow
                label="Sponsor Balance"
                value={
                  h.sponsorBalanceError
                    ? `Check failed (${h.sponsorBalanceError})`
                    : h.sponsorDevnetSol !== null && h.sponsorDevnetSol !== undefined
                      ? h.sponsorDevnetSol === 0
                        ? '0 SOL · Fee sponsor empty (commits paused)'
                        : h.sponsorDevnetSol < 0.05
                          ? `${h.sponsorDevnetSol} SOL (Low reserve)`
                          : `${h.sponsorDevnetSol} SOL`
                      : '—'
                }
                warn={
                  Boolean(h.sponsorBalanceError) ||
                  (h.sponsorDevnetSol !== null &&
                    h.sponsorDevnetSol !== undefined &&
                    h.sponsorDevnetSol < 0.05)
                }
              />
            </View>
          ) : (
            <Text style={styles.cardBody}>
              {healthQuery.error ? formatError(healthQuery.error) : 'Checking proxy health…'}
            </Text>
          )}
          <Text style={styles.noteText}>
            Zero CoinGecko API keys are bundled in this APK. All market & OHLCV calls route through the server proxy with strict route allowlisting.
          </Text>
        </View>

        {/* Scoring Integrity Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Anti-Cheat & Scoring Rules</Text>
          <Text style={styles.bullet}>
            • No-lookahead entry: uses the open of the first CoinGecko OHLCV candle starting at or after tx blockTime. If no trade follows your tx, uses the last fully-closed candle before block time.
          </Text>
          <Text style={styles.bullet}>
            • Benchmark alpha: Alpha vs SOL = sign × (token return − SOL return) over the same candle window (+1 UP, −1 DOWN).
          </Text>
          <Text style={styles.bullet}>
            • Signer-verified history: only Memo v2 `ci1` transactions where the target wallet is a true transaction signer count (prevents non-signer spoofing).
          </Text>
          <Text style={styles.bullet}>
            • Honest denominator: dead pools, unscorable calls, and overlapping opposite-direction hedges are always surfaced and never dropped.
          </Text>
          <Text style={styles.bullet}>
            • Seeker anti-sybil: Seeker Genesis Token (Token-2022) ownership + .skr domains are verified on Solana mainnet-beta.
          </Text>
          <AttributionFooter asOf={h?.coingecko?.asOf} stale={h?.coingecko?.stale} />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

function KvRow({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvVal, TABULAR_NUMS, warn && { color: PALETTE.amber }]}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: PALETTE.bg },
  scroll: { padding: 16, paddingBottom: 32, gap: 14 },
  card: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: PALETTE.text, fontSize: 15, fontWeight: '800' },
  cardBody: { color: PALETTE.secondary, fontSize: 13, lineHeight: 18 },
  linkText: { color: PALETTE.accent, fontSize: 12, fontWeight: '700' },
  btnStack: { gap: 8 },
  priBtn: {
    backgroundColor: PALETTE.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  priBtnText: { color: PALETTE.bg, fontSize: 13, fontWeight: '800' },
  secBtn: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.borderStrong,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  secBtnText: { color: PALETTE.text, fontSize: 13, fontWeight: '700' },
  resultBox: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 4 },
  resultOk: { backgroundColor: PALETTE.upBg, borderColor: PALETTE.upBorder },
  resultWarn: { backgroundColor: PALETTE.amberBg, borderColor: PALETTE.amberBorder },
  resultTitle: { fontSize: 13, fontWeight: '800' },
  resultDetail: { color: PALETTE.secondary, fontSize: 12 },
  monoLine: { color: PALETTE.accent, fontSize: 12 },
  kvList: { gap: 6 },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  kvLabel: { color: PALETTE.muted, fontSize: 12 },
  kvVal: { color: PALETTE.text, fontSize: 12, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  noteText: { color: PALETTE.dim, fontSize: 11, lineHeight: 16 },
  bullet: { color: PALETTE.secondary, fontSize: 12, lineHeight: 18 },
})
