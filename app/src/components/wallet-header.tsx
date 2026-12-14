import Ionicons from '@expo/vector-icons/Ionicons'
import type { Address } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { formatError } from '@/features/wallet/util/format-error'
import { PALETTE, shortAddr } from '@/theme'

function ConnectedWalletPill({
  address,
  onPress,
}: {
  address: Address
  onPress: () => void
}) {
  const { data: skrDomain } = useGetPrimarySkrDomain(address)
  const { data: hasSgt } = useHasSeekerGenesisToken(address)

  return (
    <Pressable onPress={onPress} style={[styles.walletPill, styles.walletConnected]}>
      <Ionicons
        color={hasSgt ? PALETTE.seeker : PALETTE.up}
        name={hasSgt ? 'shield-checkmark' : 'wallet'}
        size={14}
      />
      <Text style={styles.walletText}>{skrDomain || shortAddr(address.toString())}</Text>
    </Pressable>
  )
}

export function WalletHeader({
  title,
  subtitle,
  onConnectError,
}: {
  title: string
  subtitle?: string
  onConnectError?: (msg: string) => void
}) {
  const { account, connect, disconnect } = useMobileWallet()

  async function handlePress() {
    try {
      if (account) {
        await disconnect()
      } else {
        await connect()
      }
    } catch (e) {
      const msg = formatError(e)
      if (!msg.toLowerCase().includes('cancel')) {
        onConnectError?.(msg)
      }
    }
  }

  return (
    <View style={styles.bar}>
      <View style={styles.brandCol}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>

      {account ? (
        <ConnectedWalletPill address={account.address} onPress={() => void handlePress()} />
      ) : (
        <Pressable
          onPress={() => void handlePress()}
          style={[styles.walletPill, styles.walletDisconnected]}
        >
          <Ionicons color={PALETTE.bg} name="flash" size={14} />
          <Text style={[styles.walletText, styles.walletTextDark]}>Connect Wallet</Text>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 6,
  },
  brandCol: { flex: 1, gap: 1 },
  title: {
    color: PALETTE.text,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  subtitle: {
    color: PALETTE.muted,
    fontSize: 12,
  },
  walletPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  walletConnected: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.borderStrong,
    borderWidth: 1,
  },
  walletDisconnected: {
    backgroundColor: PALETTE.accent,
  },
  walletText: {
    color: PALETTE.text,
    fontSize: 12,
    fontWeight: '700',
  },
  walletTextDark: {
    color: PALETTE.bg,
  },
})
