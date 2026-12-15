import type { Address } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { BrandMark, IconShield, IconWallet } from '@/components/receipt'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { formatError } from '@/features/wallet/util/format-error'
import { FONT, PALETTE, TYPE, shortAddr } from '@/theme'

function ConnectedWalletPill({ address, onPress }: { address: Address; onPress: () => void }) {
  const { data: skrDomain } = useGetPrimarySkrDomain(address)
  const { data: hasSgt } = useHasSeekerGenesisToken(address)

  return (
    <Pressable onPress={onPress} style={[styles.walletPill, styles.walletConnected]}>
      {hasSgt ? <IconShield color={PALETTE.seeker} size={14} /> : <IconWallet color={PALETTE.secondary} size={14} />}
      <Text numberOfLines={1} style={styles.walletText}>
        {skrDomain || shortAddr(address.toString())}
      </Text>
    </Pressable>
  )
}

export function WalletHeader({
  title,
  subtitle,
  showBrandMark = false,
  onConnectError,
}: {
  title: string
  subtitle?: string
  showBrandMark?: boolean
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
        <View style={styles.titleRow}>
          {showBrandMark ? <BrandMark color={PALETTE.text} size={20} /> : null}
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
        </View>
        {subtitle ? (
          <Text numberOfLines={1} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {account ? (
        <ConnectedWalletPill address={account.address} onPress={() => void handlePress()} />
      ) : (
        <Pressable onPress={() => void handlePress()} style={[styles.walletPill, styles.walletDisconnected]}>
          <IconWallet color={PALETTE.pillActiveText} size={14} />
          <Text style={styles.walletTextDark}>Connect</Text>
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
  brandCol: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    ...TYPE.screenTitle,
  },
  subtitle: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  walletPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 999,
    minHeight: 36,
    paddingHorizontal: 13,
    paddingVertical: 7,
    maxWidth: 168,
  },
  walletConnected: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.hairline,
    borderWidth: 1,
  },
  walletDisconnected: {
    backgroundColor: PALETTE.pillActiveBg,
  },
  walletText: {
    ...TYPE.mono,
    color: PALETTE.text,
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
  },
  walletTextDark: {
    fontFamily: FONT.uiSemiBold,
    fontSize: 12,
    lineHeight: 16,
    includeFontPadding: false,
    color: PALETTE.pillActiveText,
  },
})
