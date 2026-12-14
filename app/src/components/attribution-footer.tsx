import React from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { PALETTE } from '@/theme'

export function AttributionFooter({
  asOf,
  stale = false,
  compact = false,
}: {
  asOf?: string
  stale?: boolean
  compact?: boolean
}) {
  const timeLabel = asOf
    ? new Date(asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.row}>
        <Text
          accessibilityRole="link"
          onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')}
          style={styles.link}
        >
          Data provided by CoinGecko
        </Text>
        <Text style={styles.sep}>·</Text>
        <Text
          accessibilityRole="link"
          onPress={() => void Linking.openURL('https://www.geckoterminal.com')}
          style={styles.link}
        >
          On-chain data by GeckoTerminal
        </Text>
      </View>
      {timeLabel ? (
        <Text style={[styles.meta, stale && styles.stale]}>
          {stale ? `As of ${timeLabel} · cached fallback` : `Updated ${timeLabel}`}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    paddingTop: 6,
    gap: 3,
  },
  wrapCompact: {
    paddingTop: 2,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  link: {
    color: PALETTE.accent,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  sep: {
    color: PALETTE.dim,
    fontSize: 12,
  },
  meta: {
    color: PALETTE.dim,
    fontSize: 11,
  },
  stale: {
    color: PALETTE.amber,
  },
})
