import type { Address } from '@solana/kit'
import { getBase64Encoder } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import React, { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AttributionFooter } from '@/components/attribution-footer'
import {
  DashedRule,
  IconCheckCircle,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconRefresh,
  IconShield,
  IconWallet,
} from '@/components/receipt'
import { WalletHeader } from '@/components/wallet-header'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { executeWalletSignIn } from '@/features/wallet/util/execute-wallet-sign-in'
import { executeWalletSignMessage } from '@/features/wallet/util/execute-wallet-sign-message'
import { formatError } from '@/features/wallet/util/format-error'
import { API_BASE, api } from '@/services/api'
import { PALETTE, TYPE, encodeBase58, shortAddr } from '@/theme'

type ProofKind = 'siws' | 'msg' | 'faucet'

interface ProofState {
  ok: boolean
  title: string
  detail: string
}

export default function TrustScreen() {
  const wallet = useMobileWallet()
  const { account, connect, disconnect } = wallet
  const { cluster } = useAppCluster()
  const addrStr = account?.address.toString() ?? null

  const [busyKind, setBusyKind] = useState<ProofKind | null>(null)
  const [proofs, setProofs] = useState<Partial<Record<ProofKind, ProofState>>>({})
  const [copiedAddr, setCopiedAddr] = useState(false)
  const [serviceOpen, setServiceOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)

  const healthQuery = useQuery({
    queryFn: () => api.getHealth(),
    queryKey: ['proxy-health-info'],
    staleTime: 30_000,
  })

  async function runSignIn() {
    if (!account || busyKind) return
    setBusyKind('siws')
    try {
      const res = await executeWalletSignIn({
        account,
        cluster: cluster.id,
        session: createSignInSession(),
        signIn: wallet.signIn,
        statement: 'Verify caller identity on Called It (0 SOL)',
      })
      const sigB58 = encodeBase58(new Uint8Array(res.signature))
      setProofs((prev) => ({
        ...prev,
        siws: {
          ok: true,
          title: 'Verified',
          detail: `sig ${shortAddr(sigB58)}`,
        },
      }))
    } catch (e) {
      const msg = formatError(e)
      if (!msg.toLowerCase().includes('cancel')) {
        setProofs((prev) => ({
          ...prev,
          siws: { ok: false, title: 'Sign-In failed', detail: msg },
        }))
      }
    } finally {
      setBusyKind(null)
    }
  }

  async function runSignMessage() {
    if (!account || busyKind) return
    setBusyKind('msg')
    try {
      const sigB64 = await executeWalletSignMessage({
        signMessages: wallet.signMessages,
        text: `Called It MWA verification (${new Date().toISOString()})`,
      })
      const sigB58 = encodeBase58(new Uint8Array(getBase64Encoder().encode(sigB64)))
      setProofs((prev) => ({
        ...prev,
        msg: {
          ok: true,
          title: 'Verified',
          detail: `sig ${shortAddr(sigB58)}`,
        },
      }))
    } catch (e) {
      const msg = formatError(e)
      if (!msg.toLowerCase().includes('cancel')) {
        setProofs((prev) => ({
          ...prev,
          msg: { ok: false, title: 'Sign message failed', detail: msg },
        }))
      }
    } finally {
      setBusyKind(null)
    }
  }

  async function runFaucet() {
    if (!account || busyKind) return
    setBusyKind('faucet')
    try {
      const res = await api.requestFaucet(account.address.toString())
      setProofs((prev) => ({
        ...prev,
        faucet: {
          ok: res.funded,
          title: res.funded ? `Sent ${res.amountSol} Devnet SOL` : 'Faucet skipped',
          detail: res.signature ? `Tx ${shortAddr(res.signature)}` : res.reason || 'Sufficient balance',
        },
      }))
    } catch (e) {
      setProofs((prev) => ({
        ...prev,
        faucet: { ok: false, title: 'Faucet unavailable', detail: formatError(e) },
      }))
    } finally {
      setBusyKind(null)
    }
  }

  const h = healthQuery.data
  const isHealthy = Boolean(
    h?.ok &&
    !h.sponsorBalanceError &&
    (h.sponsorDevnetSol === null || h.sponsorDevnetSol === undefined || h.sponsorDevnetSol >= 0.05),
  )

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <WalletHeader title="Trust" />

        {/* Wallet Identity Section */}
        <View style={styles.sectionBlock}>
          <Text style={styles.eyebrow}>WALLET CONNECTION</Text>

          {account && addrStr ? (
            <ConnectedWalletSummary
              addrStr={addrStr}
              address={account.address}
              copiedAddr={copiedAddr}
              onCopyAddr={async () => {
                await Clipboard.setStringAsync(addrStr)
                setCopiedAddr(true)
                setTimeout(() => setCopiedAddr(false), 1600)
              }}
              onDisconnect={() => void disconnect().catch(() => {})}
            />
          ) : (
            <View style={styles.walletGroup}>
              <Text style={styles.walletSub}>No wallet connected. Connect with MWA or Fake Wallet to sign calls.</Text>
              <Pressable onPress={() => void connect().catch(() => {})} style={styles.connectBtn}>
                <Text style={styles.connectText}>Connect Wallet (0 SOL)</Text>
              </Pressable>
            </View>
          )}
        </View>

        <View style={styles.hairline} />

        {/* Prove Your Wallet — 3 Clean Settings List Rows */}
        <View style={styles.sectionBlock}>
          <Text style={styles.eyebrow}>PROVE YOUR WALLET · NO SOL</Text>

          <SettingsProofRow
            busy={busyKind === 'siws'}
            disabled={!account || busyKind !== null}
            onPress={() => void runSignIn()}
            proof={proofs.siws}
            subtitle="Off-chain Sign-In With Solana authorization"
            title="Sign in with Solana"
          />
          <View style={styles.hairline} />

          <SettingsProofRow
            busy={busyKind === 'msg'}
            disabled={!account || busyKind !== null}
            onPress={() => void runSignMessage()}
            proof={proofs.msg}
            subtitle="Cryptographic ownership check without a transaction"
            title="Sign a message"
          />
          <View style={styles.hairline} />

          <SettingsProofRow
            busy={busyKind === 'faucet'}
            disabled={!account || busyKind !== null}
            onPress={() => void runFaucet()}
            proof={proofs.faucet}
            subtitle="Only if fee sponsorship is unavailable"
            title="Get devnet SOL (0.003)"
          />
        </View>

        <DashedRule />

        {/* Collapsible Service Status */}
        <View style={styles.sectionBlock}>
          <Pressable onPress={() => setServiceOpen((v) => !v)} style={styles.accordionHeader}>
            <View style={styles.statusLeft}>
              <View style={[styles.statusDot, { backgroundColor: isHealthy ? PALETTE.up : PALETTE.amber }]} />
              <Text style={styles.accordionTitle}>
                {healthQuery.isLoading
                  ? 'Checking service status…'
                  : isHealthy
                    ? 'All systems normal'
                    : 'Service check degraded'}
              </Text>
            </View>
            <View style={styles.statusRight}>
              <View style={serviceOpen ? styles.chevronOpen : undefined}>
                <IconChevronDown color={PALETTE.muted} size={15} />
              </View>
            </View>
          </Pressable>

          {serviceOpen ? (
            <View style={styles.accordionBody}>
              <KvRow label="Proxy endpoint" value={API_BASE.replace('https://', '')} />
              <KvRow
                label="CoinGecko rate limit"
                value={
                  h?.coingecko?.rate_limit_request_per_minute ? `${h.coingecko.rate_limit_request_per_minute} rpm` : '—'
                }
              />
              <KvRow
                label="Monthly credits left"
                value={h?.coingecko?.current_remaining_monthly_calls?.toLocaleString() ?? '—'}
              />
              <KvRow label="Cluster" value={h?.cluster ?? 'devnet'} />
              <KvRow label="Sponsor wallet" value={h?.sponsorAddress ? shortAddr(h.sponsorAddress) : '—'} />
              <KvRow
                label="Sponsor balance"
                value={
                  h?.sponsorBalanceError
                    ? 'Unavailable'
                    : h?.sponsorDevnetSol !== null && h?.sponsorDevnetSol !== undefined
                      ? `${h.sponsorDevnetSol} SOL`
                      : '—'
                }
                warn={Boolean(
                  h?.sponsorBalanceError ||
                  (h?.sponsorDevnetSol !== null && h?.sponsorDevnetSol !== undefined && h.sponsorDevnetSol < 0.05),
                )}
              />
              <Pressable onPress={() => void healthQuery.refetch()} style={styles.refreshRowBtn}>
                <IconRefresh color={PALETTE.secondary} size={14} />
                <Text style={styles.refreshRowText}>Refresh status</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.hairline} />

        {/* Collapsible Scoring Integrity Rules */}
        <View style={styles.sectionBlock}>
          <Pressable onPress={() => setRulesOpen((v) => !v)} style={styles.accordionHeader}>
            <Text style={styles.accordionTitle}>How scoring stays honest</Text>
            <View style={rulesOpen ? styles.chevronOpen : undefined}>
              <IconChevronDown color={PALETTE.muted} size={15} />
            </View>
          </Pressable>

          {rulesOpen ? (
            <View style={styles.accordionBody}>
              <Text style={styles.ruleItem}>
                1. No-lookahead entry: anchors on the open of the first CoinGecko OHLCV candle at or after tx blockTime
                (or last closed candle if no post-tx trade exists yet).
              </Text>
              <Text style={styles.ruleItem}>
                2. SOL benchmark: Alpha vs SOL = sign × (token return − SOL return) over an identical 1:1 candle window.
              </Text>
              <Text style={styles.ruleItem}>
                3. Signer-only verification: only Memo v2 transactions co-signed by the target wallet count.
              </Text>
              <Text style={styles.ruleItem}>
                4. Honest denominators: unscorable pools stay visible and overlapping opposite-direction hedges are
                excluded from win rate and Wilson CI.
              </Text>
              <Text style={styles.ruleItem}>
                5. Seeker identity: Seeker Genesis Token (Token-2022) and .skr domains resolve against Solana
                mainnet-beta.
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.footerBlock}>
          <AttributionFooter asOf={h?.coingecko?.asOf} stale={h?.coingecko?.stale} />
          <Text style={styles.versionNote}>Called It v1.1.0 · Devnet · Zero CoinGecko keys in APK</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

function ConnectedWalletSummary({
  address,
  addrStr,
  copiedAddr,
  onCopyAddr,
  onDisconnect,
}: {
  address: Address
  addrStr: string
  copiedAddr: boolean
  onCopyAddr: () => void
  onDisconnect: () => void
}) {
  const { data: skrDomain } = useGetPrimarySkrDomain(address)
  const { data: hasSgt } = useHasSeekerGenesisToken(address)

  return (
    <View style={styles.walletGroup}>
      <View style={styles.walletTopRow}>
        <View style={styles.walletLeft}>
          {hasSgt ? <IconShield color={PALETTE.seeker} size={18} /> : <IconWallet color={PALETTE.text} size={18} />}
          <View style={styles.walletMeta}>
            <Pressable onPress={onCopyAddr} style={styles.addrCopyRow}>
              <Text style={styles.addrMono}>{shortAddr(addrStr)}</Text>
              {copiedAddr ? (
                <IconCheckCircle color={PALETTE.up} size={13} />
              ) : (
                <IconCopy color={PALETTE.muted} size={13} />
              )}
            </Pressable>
            <Text style={styles.walletSub}>
              Connected via Mobile Wallet Adapter
              {hasSgt ? ' · Seeker Genesis verified' : ''}
              {skrDomain ? ` · ${skrDomain}` : ''}
            </Text>
          </View>
        </View>

        <Pressable onPress={onDisconnect} style={styles.disconnectBtn}>
          <Text style={styles.disconnectText}>Disconnect</Text>
        </Pressable>
      </View>
    </View>
  )
}

function SettingsProofRow({
  title,
  subtitle,
  onPress,
  disabled,
  busy,
  proof,
}: {
  title: string
  subtitle: string
  onPress: () => void
  disabled: boolean
  busy: boolean
  proof?: ProofState
}) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.actionRow, disabled && !busy && styles.rowMuted]}>
      <View style={styles.actionRowMain}>
        <View style={styles.actionTextCol}>
          <Text style={styles.actionTitle}>{title}</Text>
          <Text style={styles.actionSub}>{subtitle}</Text>
        </View>
        {busy ? (
          <ActivityIndicator color={PALETTE.text} size="small" />
        ) : (
          <IconChevronRight color={PALETTE.muted} size={16} />
        )}
      </View>

      {proof ? (
        <View style={styles.inlineProof}>
          {proof.ok ? <IconCheckCircle color={PALETTE.up} size={14} /> : null}
          <Text style={[styles.inlineProofText, { color: proof.ok ? PALETTE.up : PALETTE.amber }]}>
            {proof.title} · {proof.detail}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}

function KvRow({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvVal, warn && { color: PALETTE.amber }]}>{value}</Text>
    </View>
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
    paddingBottom: 32,
    gap: 14,
  },
  sectionBlock: {
    gap: 8,
  },
  eyebrow: {
    ...TYPE.sectionHeader,
  },
  walletGroup: {
    paddingVertical: 4,
    gap: 10,
  },
  walletTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  walletLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  walletMeta: {
    flex: 1,
    gap: 2,
  },
  addrCopyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addrMono: {
    ...TYPE.mono,
    color: PALETTE.text,
    fontSize: 14,
  },
  walletSub: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  disconnectBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    justifyContent: 'center',
  },
  disconnectText: {
    ...TYPE.buttonCompact,
    fontSize: 12,
  },
  connectBtn: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: PALETTE.pillActiveBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectText: {
    ...TYPE.button,
  },
  hairline: {
    height: 1,
    width: '100%',
    backgroundColor: PALETTE.hairline,
  },
  actionRow: {
    paddingVertical: 8,
    gap: 6,
  },
  rowMuted: {
    opacity: 0.55,
  },
  actionRowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 44,
  },
  actionTextCol: {
    flex: 1,
    gap: 2,
  },
  actionTitle: {
    ...TYPE.bodySemiBold,
    fontSize: 15,
    color: PALETTE.text,
  },
  actionSub: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  inlineProof: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 2,
  },
  inlineProofText: {
    ...TYPE.monoSmall,
    flexShrink: 1,
  },
  accordionHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  accordionTitle: {
    ...TYPE.bodySemiBold,
    fontSize: 15,
    color: PALETTE.text,
  },
  statusRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chevronOpen: {
    transform: [{ rotate: '180deg' }],
  },
  accordionBody: {
    paddingTop: 4,
    paddingBottom: 6,
    gap: 8,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  kvLabel: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  kvVal: {
    ...TYPE.mono,
    color: PALETTE.text,
    textAlign: 'right',
    flexShrink: 1,
  },
  refreshRowBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  refreshRowText: {
    ...TYPE.captionMedium,
    color: PALETTE.secondary,
    textDecorationLine: 'underline',
  },
  ruleItem: {
    ...TYPE.caption,
    color: PALETTE.secondary,
    lineHeight: 18,
  },
  footerBlock: {
    paddingTop: 6,
    gap: 6,
  },
  versionNote: {
    ...TYPE.monoSmall,
    color: PALETTE.dim,
  },
})
