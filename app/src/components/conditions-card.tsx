import React from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import type { TokenConditionsCard } from '@/services/api'
import { PALETTE, TABULAR_NUMS, formatAgeHours, formatUsd, shortAddr } from '@/theme'
import { AttributionFooter } from './attribution-footer'

export function ConditionsCard({ card }: { card: TokenConditionsCard }) {
  const displaySymbol = card.symbol.trim().toUpperCase()
  const showName =
    Boolean(card.name.trim()) &&
    card.name.trim().toLowerCase() !== displaySymbol.toLowerCase()

  const mintStatus =
    card.mintAuthority === 'yes'
      ? 'Mint active ⚠'
      : card.mintAuthority === 'no'
        ? 'Mint renounced ✓'
        : 'Mint —'
  const freezeStatus =
    card.freezeAuthority === 'yes'
      ? 'Freeze active ⚠'
      : card.freezeAuthority === 'no'
        ? 'Freeze renounced ✓'
        : 'Freeze —'
  const authWarn = card.mintAuthority === 'yes' || card.freezeAuthority === 'yes'
  const authSafe = card.mintAuthority === 'no' && card.freezeAuthority === 'no'

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {card.imageUrl ? (
          <Image source={{ uri: card.imageUrl }} style={styles.icon} />
        ) : (
          <View style={[styles.icon, styles.iconPlaceholder]}>
            <Text style={styles.iconFallback}>{displaySymbol.slice(0, 2)}</Text>
          </View>
        )}
        <View style={styles.titleCol}>
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={styles.symbol}>
              {displaySymbol}
            </Text>
            {showName ? (
              <Text numberOfLines={1} style={styles.name}>
                {card.name}
              </Text>
            ) : null}
          </View>
          <Text numberOfLines={1} style={styles.poolText}>
            Pool: {card.poolName || (card.poolAddress ? shortAddr(card.poolAddress) : '—')}
          </Text>
        </View>
        <View style={styles.priceCol}>
          <Text style={[styles.price, TABULAR_NUMS]}>{formatUsd(card.priceUsd)}</Text>
        </View>
      </View>

      <View style={styles.grid}>
        <MetricTile label="Liquidity" source="CoinGecko" value={formatUsd(card.liquidityUsd)} />
        <MetricTile label="Pool Age" source="CoinGecko" value={formatAgeHours(card.poolAgeHours)} />
        <MetricTile
          label="24h Buy / Sell"
          source="CoinGecko"
          value={
            card.buySellRatio !== null
              ? `${card.buySellRatio.toFixed(2)}x (${card.buys24h ?? 0}/${card.sells24h ?? 0})`
              : '—'
          }
          warn={card.buySellRatio !== null && card.buySellRatio < 0.8}
        />
        <MetricTile
          label="Top-10 Holders"
          source="Holders"
          value={card.top10Pct !== null ? `${card.top10Pct.toFixed(1)}%` : '—'}
          warn={card.top10Pct !== null && card.top10Pct >= 60}
        />
        <MetricTile
          label="Authorities"
          source="On-chain"
          value={`${mintStatus} · ${freezeStatus}`}
          warn={authWarn}
          good={authSafe}
          wide
        />
      </View>

      <AttributionFooter asOf={card.asOf} compact stale={card.stale} />
    </View>
  )
}

function MetricTile({
  label,
  value,
  source,
  warn = false,
  good = false,
  wide = false,
}: {
  label: string
  value: string
  source: string
  warn?: boolean
  good?: boolean
  wide?: boolean
}) {
  return (
    <View style={[styles.tile, wide && styles.tileWide, warn && styles.tileWarn]}>
      <View style={styles.tileTop}>
        <Text style={styles.tileLabel}>{label}</Text>
        <Text style={styles.tileSrc}>{source}</Text>
      </View>
      <Text
        adjustsFontSizeToFit
        minimumFontScale={0.72}
        numberOfLines={1}
        style={[
          styles.tileVal,
          wide && styles.tileValWide,
          TABULAR_NUMS,
          good && !warn && styles.tileValGood,
          warn && styles.tileValWarn,
        ]}
      >
        {value}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: PALETTE.surface,
    borderColor: PALETTE.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: PALETTE.surfaceElevated,
  },
  iconPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  iconFallback: {
    color: PALETTE.text,
    fontWeight: '700',
    fontSize: 13,
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  symbol: {
    color: PALETTE.text,
    fontSize: 16,
    fontWeight: '800',
  },
  name: {
    color: PALETTE.muted,
    fontSize: 13,
    flexShrink: 1,
  },
  poolText: {
    color: PALETTE.dim,
    fontSize: 12,
  },
  priceCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  price: {
    color: PALETTE.text,
    fontSize: 20,
    fontWeight: '800',
  },
  sourceTag: {
    color: PALETTE.dim,
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    width: '48.6%',
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PALETTE.border,
    padding: 10,
    gap: 3,
  },
  tileWide: {
    width: '100%',
  },
  tileWarn: {
    borderColor: PALETTE.amberBorder,
    backgroundColor: PALETTE.amberBg,
  },
  tileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tileLabel: {
    color: PALETTE.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  tileSrc: {
    color: PALETTE.dim,
    fontSize: 11,
  },
  tileVal: {
    color: PALETTE.text,
    fontSize: 18,
    fontWeight: '800',
  },
  tileValWide: {
    fontSize: 14,
  },
  tileValGood: {
    color: PALETTE.up,
  },
  tileValWarn: {
    color: PALETTE.amber,
  },
})
