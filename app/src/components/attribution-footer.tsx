import React, { useEffect, useState } from 'react'
import { Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { FONT, PALETTE, TYPE, formatRelativeTime } from '@/theme'

export function AttributionFooter({
  asOf,
  stale = false,
  compact = false,
}: {
  asOf?: string
  stale?: boolean
  compact?: boolean
}) {
  const { width } = useWindowDimensions()
  const isNarrow = width < 400
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  const rel = formatRelativeTime(asOf, nowMs)
  const ageSec = asOf ? Math.max(0, Math.round((nowMs - Date.parse(asOf)) / 1000)) : 0
  const isAmber = stale || ageSec > 300

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      {isNarrow ? (
        <View style={styles.narrowStack}>
          <Text
            accessibilityRole="link"
            onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')}
            style={styles.link}
          >
            Data provided by CoinGecko
          </Text>
          <Text
            accessibilityRole="link"
            onPress={() => void Linking.openURL('https://www.geckoterminal.com')}
            style={styles.link}
          >
            On-chain data by GeckoTerminal
          </Text>
        </View>
      ) : (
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
      )}
      {rel ? (
        <Text style={[styles.meta, isAmber && styles.stale]}>{isAmber ? `Cached ${rel}` : `Updated ${rel}`}</Text>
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
  narrowStack: {
    gap: 4,
    alignItems: 'flex-start',
  },
  link: {
    fontFamily: FONT.uiMedium,
    fontSize: 12,
    lineHeight: 17,
    includeFontPadding: false,
    color: PALETTE.secondary,
    textDecorationLine: 'underline',
  },
  sep: {
    ...TYPE.caption,
    color: PALETTE.dim,
  },
  meta: {
    ...TYPE.captionTabular,
    color: PALETTE.dim,
  },
  stale: {
    color: PALETTE.amber,
  },
})
