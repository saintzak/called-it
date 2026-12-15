import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useFocusEffect, useRouter } from 'expo-router'
import React, { useCallback, useEffect } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { IconArrowRight, IconQrScan } from '@/components/receipt'
import { ScoreBoard } from '@/components/score-board'
import { WalletHeader } from '@/components/wallet-header'
import { formatError } from '@/features/wallet/util/format-error'
import { api } from '@/services/api'
import { getPendingCalls, removeConfirmedPendingCalls } from '@/services/storage'
import { PALETTE, TYPE } from '@/theme'

export default function RecordScreen() {
  const router = useRouter()
  const { account, connect } = useMobileWallet()
  const walletAddr = account?.address.toString() ?? null

  const scoreQuery = useQuery({
    enabled: Boolean(walletAddr),
    queryFn: () => api.getScore(walletAddr!, 'self'),
    queryKey: ['score', walletAddr, 'self'],
    staleTime: 15_000,
  })
  const { refetch: refetchScore } = scoreQuery

  const seekerQuery = useQuery({
    enabled: Boolean(walletAddr),
    queryFn: () => api.getSeekerProfile(walletAddr!),
    queryKey: ['seeker-profile', walletAddr],
    staleTime: 60_000,
  })

  useFocusEffect(
    useCallback(() => {
      if (walletAddr) {
        void refetchScore()
      }
    }, [walletAddr, refetchScore]),
  )

  useEffect(() => {
    if (scoreQuery.data && walletAddr) {
      const confirmed = new Set(scoreQuery.data.summary.calls.map((c) => c.signature))
      removeConfirmedPendingCalls(confirmed)
    }
  }, [scoreQuery.data, walletAddr])

  const confirmedSigs = new Set((scoreQuery.data?.summary.calls ?? []).map((c) => c.signature))
  const pendingCalls = walletAddr ? getPendingCalls(walletAddr).filter((p) => !confirmedSigs.has(p.signature)) : []

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <WalletHeader title="Record" />

        {!walletAddr ? (
          <View style={styles.emptyHero}>
            <Text style={styles.eyebrow}>SIGNER-VERIFIED RECORD · DEVNET</Text>
            <Text style={styles.connectTitle}>Should you trust your gut?</Text>
            <Text style={styles.connectBody}>
              Connect your Solana wallet (0 SOL needed) to audit every call you signed on-chain, scored against
              CoinGecko OHLCV candles and a SOL benchmark.
            </Text>
            <Pressable onPress={() => void connect().catch(() => {})} style={styles.connectBtn}>
              <Text style={styles.connectBtnText}>Connect Wallet (0 SOL)</Text>
              <IconArrowRight color={PALETTE.pillActiveText} size={15} />
            </Pressable>
            <Pressable onPress={() => router.push('/audit')} style={styles.altBtn}>
              <IconQrScan color={PALETTE.text} size={15} />
              <Text style={styles.altBtnText}>Scan Any Caller in Audit</Text>
            </Pressable>
          </View>
        ) : (
          <ScoreBoard
            error={scoreQuery.error ? formatError(scoreQuery.error) : null}
            isLoading={scoreQuery.isLoading || scoreQuery.isFetching}
            onMakeCall={() => router.navigate('/')}
            onRefresh={() => void scoreQuery.refetch()}
            onRetrySeeker={() => void seekerQuery.refetch()}
            pendingCalls={pendingCalls}
            score={scoreQuery.data}
            seeker={seekerQuery.data}
            seekerError={seekerQuery.error ? formatError(seekerQuery.error) : null}
          />
        )}
      </ScrollView>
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
    gap: 12,
  },
  emptyHero: {
    paddingTop: 8,
    gap: 12,
  },
  eyebrow: {
    ...TYPE.sectionHeader,
  },
  connectTitle: {
    ...TYPE.screenTitle,
    fontSize: 24,
    lineHeight: 30,
  },
  connectBody: {
    ...TYPE.body,
  },
  connectBtn: {
    marginTop: 6,
    minHeight: 50,
    backgroundColor: PALETTE.pillActiveBg,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  connectBtnText: {
    ...TYPE.button,
  },
  altBtn: {
    minHeight: 48,
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.hairline,
    borderWidth: 1,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  altBtnText: {
    ...TYPE.buttonCompact,
  },
})
