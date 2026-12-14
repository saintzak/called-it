import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useFocusEffect, useRouter } from 'expo-router'
import React, { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ScoreBoard } from '@/components/score-board'
import { WalletHeader } from '@/components/wallet-header'
import { formatError } from '@/features/wallet/util/format-error'
import { api } from '@/services/api'
import { getPendingCalls, removeConfirmedPendingCalls, type PendingCallItem } from '@/services/storage'
import { PALETTE } from '@/theme'

export default function RecordScreen() {
  const router = useRouter()
  const { account, connect } = useMobileWallet()
  const walletAddr = account?.address.toString() ?? null
  const [pendingCalls, setPendingCalls] = useState<PendingCallItem[]>([])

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
        setPendingCalls(getPendingCalls(walletAddr))
        void refetchScore()
      } else {
        setPendingCalls([])
      }
    }, [walletAddr, refetchScore])
  )

  useEffect(() => {
    if (scoreQuery.data && walletAddr) {
      const confirmed = new Set(scoreQuery.data.summary.calls.map((c) => c.signature))
      removeConfirmedPendingCalls(confirmed)
      setPendingCalls(getPendingCalls(walletAddr))
    }
  }, [scoreQuery.data, walletAddr])

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <WalletHeader subtitle="Your signer-verified record vs SOL" title="Your Record" />

        {!walletAddr ? (
          <View style={styles.connectCard}>
            <Text style={styles.connectTitle}>Should you put real money on your gut?</Text>
            <Text style={styles.connectBody}>
              Connect your Solana wallet (0 SOL needed) to audit every call you signed on-chain, scored against CoinGecko OHLCV candles and a SOL benchmark.
            </Text>
            <Pressable onPress={() => void connect().catch(() => {})} style={styles.connectBtn}>
              <Text style={styles.connectBtnText}>Connect Wallet (0 SOL)</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/audit')} style={styles.altBtn}>
              <Text style={styles.altBtnText}>Or Scan Any Caller in Audit ›</Text>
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
  safe: { flex: 1, backgroundColor: PALETTE.bg },
  scroll: { padding: 16, paddingBottom: 32, gap: 14 },
  connectCard: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  connectTitle: { color: PALETTE.text, fontSize: 17, fontWeight: '800' },
  connectBody: { color: PALETTE.secondary, fontSize: 13, lineHeight: 19 },
  connectBtn: {
    backgroundColor: PALETTE.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  connectBtnText: { color: PALETTE.bg, fontSize: 14, fontWeight: '900' },
  altBtn: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.borderStrong,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  altBtnText: { color: PALETTE.accent, fontSize: 13, fontWeight: '700' },
})
