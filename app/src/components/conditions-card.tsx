import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { IconAlertTriangle, IconCheckCircle, Sparkline, TokenAvatar } from '@/components/receipt'
import type { TokenConditionsCard } from '@/services/api'
import { PALETTE, TYPE, formatAgeHours, formatRelativeTime, formatUsd, shortAddr } from '@/theme'
import { AttributionFooter } from './attribution-footer'

export function ConditionsCard({ card }: { card: TokenConditionsCard }) {
  const { width: windowWidth } = useWindowDimensions()
  const isWide = windowWidth >= 400
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [])

  const displaySymbol = card.symbol.trim().toUpperCase()
  const pairLabel = card.poolName || (card.poolAddress ? shortAddr(card.poolAddress) : 'Solana Pool')

  const rel = formatRelativeTime(card.asOf, nowMs)
  const ageSec = card.asOf ? Math.max(0, Math.round((nowMs - Date.parse(card.asOf)) / 1000)) : 0
  const isStaleOrOld = card.stale || ageSec > 300
  const freshnessText = rel ? (isStaleOrOld ? `Cached ${rel}` : `Updated ${rel}`) : null

  const buys = card.buys24h ?? 0
  const sells = card.sells24h ?? 0
  const totalTrades = buys + sells
  const buyPct = totalTrades > 0 ? Math.max(0.06, Math.min(0.94, buys / totalTrades)) : null
  const sellPct = buyPct !== null ? 1 - buyPct : null

  const top10Pct = card.top10Pct
  const top10Clamped = top10Pct !== null ? Math.max(0, Math.min(100, top10Pct)) : 0
  const top10Warn = top10Pct !== null && top10Pct >= 60

  const mintKnown = card.mintAuthority !== null
  const freezeKnown = card.freezeAuthority !== null
  const authWarn = card.mintAuthority === 'yes' || card.freezeAuthority === 'yes'
  const authSafe = card.mintAuthority === 'no' && card.freezeAuthority === 'no'

  const authSummary = authSafe
    ? 'Mint & Freeze renounced'
    : !mintKnown && !freezeKnown
      ? 'Authority status unavailable'
      : [
          card.mintAuthority === 'yes' ? 'Mint active' : card.mintAuthority === 'no' ? 'Mint renounced' : 'Mint N/A',
          card.freezeAuthority === 'yes'
            ? 'Freeze active'
            : card.freezeAuthority === 'no'
              ? 'Freeze renounced'
              : 'Freeze N/A',
        ].join(' · ')

  return (
    <View style={styles.wrap}>
      {/* Hero Token + Freshness */}
      <View style={styles.heroHeader}>
        <TokenAvatar imageUrl={card.imageUrl} mint={card.mint} size={36} symbol={displaySymbol} />
        <View style={styles.heroTitleCol}>
          <View style={styles.symbolLine}>
            <Text numberOfLines={1} style={styles.symbolText}>
              {displaySymbol}
            </Text>
            <Text numberOfLines={1} style={styles.pairText}>
              · {pairLabel}
            </Text>
          </View>
          {freshnessText ? (
            <Text style={[styles.freshnessText, isStaleOrOld && { color: PALETTE.amber }]}>{freshnessText}</Text>
          ) : null}
        </View>
      </View>

      {/* Price + CoinGecko 24h Sparkline (stacked below 400dp, side-by-side >= 400dp) */}
      {isWide ? (
        <View style={styles.priceRowWide}>
          <View style={styles.priceColWide}>
            <Text
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
              minimumFontScale={0.75}
              numberOfLines={1}
              style={styles.heroPrice}
            >
              {formatUsd(card.priceUsd)}
            </Text>
          </View>
          <View style={styles.sparkColWide}>
            <Sparkline compact height={44} mint={card.mint} pool={card.poolAddress} showCaption />
          </View>
        </View>
      ) : (
        <View style={styles.priceColNarrow}>
          <Text
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.2}
            minimumFontScale={0.75}
            numberOfLines={1}
            style={styles.heroPrice}
          >
            {formatUsd(card.priceUsd)}
          </Text>
          <Sparkline height={52} mint={card.mint} pool={card.poolAddress} showCaption />
        </View>
      )}

      <View style={styles.hairline} />

      {/* Row 1: Liquidity | Pool Age */}
      <View style={styles.splitRow}>
        <View style={styles.splitHalf}>
          <Text style={styles.metricLabel}>Liquidity</Text>
          <Text style={styles.metricValue}>{formatUsd(card.liquidityUsd)}</Text>
        </View>
        <View style={styles.vertHairline} />
        <View style={styles.splitHalf}>
          <Text style={styles.metricLabel}>Pool age</Text>
          <Text style={styles.metricValue}>{formatAgeHours(card.poolAgeHours)}</Text>
        </View>
      </View>

      <View style={styles.hairline} />

      {/* Row 2: 24h Buy / Sell + 2-color pressure bar */}
      <View style={styles.metricBlock}>
        <View style={styles.rowBetween}>
          <Text style={styles.metricLabel}>24h buy / sell</Text>
          <Text
            style={[
              styles.metricValue,
              card.buySellRatio !== null && card.buySellRatio < 0.8 && { color: PALETTE.amber },
            ]}
          >
            {card.buySellRatio !== null ? `${card.buySellRatio.toFixed(2)}x` : '—'}
          </Text>
        </View>

        {buyPct !== null && sellPct !== null ? (
          <View style={styles.pressureTrack}>
            <View style={[styles.pressureBuy, { flex: buyPct }]} />
            <View style={styles.pressureGap} />
            <View style={[styles.pressureSell, { flex: sellPct }]} />
          </View>
        ) : (
          <View style={styles.pressureTrackIdle} />
        )}

        <View style={styles.rowBetween}>
          <Text style={styles.tradeSub}>{card.buys24h !== null ? `${buys.toLocaleString()} buys` : 'Buys —'}</Text>
          <Text style={styles.tradeSub}>{card.sells24h !== null ? `${sells.toLocaleString()} sells` : 'Sells —'}</Text>
        </View>
      </View>

      <View style={styles.hairline} />

      {/* Row 3: Top-10 Holders */}
      <View style={styles.inlineMetricRow}>
        <Text style={styles.metricLabel}>Top-10 holders</Text>
        <View style={styles.holderRight}>
          <View style={styles.holderTrack}>
            <View
              style={[
                styles.holderFill,
                {
                  width: `${top10Clamped}%`,
                  backgroundColor: top10Warn ? PALETTE.amber : '#D6D9DE',
                },
              ]}
            />
          </View>
          <Text style={[styles.metricValue, styles.holderVal, top10Warn && { color: PALETTE.amber }]}>
            {top10Pct !== null ? `${top10Pct.toFixed(1)}%` : 'N/A'}
          </Text>
        </View>
      </View>

      <View style={styles.hairline} />

      {/* Row 4: Authorities */}
      <View style={styles.inlineMetricRow}>
        <Text style={styles.metricLabel}>Authorities</Text>
        <View style={styles.authRight}>
          {authWarn ? (
            <IconAlertTriangle color={PALETTE.amber} size={15} />
          ) : (
            <IconCheckCircle color={authSafe ? PALETTE.up : PALETTE.muted} size={15} />
          )}
          <Text
            numberOfLines={1}
            style={[styles.authText, authWarn && { color: PALETTE.amber }, authSafe && { color: PALETTE.text }]}
          >
            {authSummary}
          </Text>
        </View>
      </View>

      <View style={styles.hairline} />

      <AttributionFooter compact stale={card.stale} />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    gap: 11,
    paddingTop: 2,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  heroTitleCol: {
    flex: 1,
    gap: 2,
  },
  symbolLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 7,
  },
  symbolText: {
    ...TYPE.tokenSymbol,
  },
  pairText: {
    ...TYPE.body,
    color: PALETTE.muted,
    flexShrink: 1,
  },
  freshnessText: {
    ...TYPE.captionTabular,
    color: PALETTE.dim,
  },
  priceRowWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  priceColWide: {
    flex: 1.15,
    justifyContent: 'center',
  },
  sparkColWide: {
    flex: 0.95,
  },
  priceColNarrow: {
    gap: 6,
  },
  heroPrice: {
    ...TYPE.heroPrice,
  },
  hairline: {
    height: 1,
    width: '100%',
    backgroundColor: PALETTE.hairline,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  splitHalf: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  vertHairline: {
    width: 1,
    height: 20,
    backgroundColor: PALETTE.hairline,
  },
  metricBlock: {
    gap: 7,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metricLabel: {
    ...TYPE.body,
    color: PALETTE.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
  metricValue: {
    ...TYPE.rowMetric,
    color: PALETTE.text,
  },
  pressureTrack: {
    flexDirection: 'row',
    height: 4,
    width: '100%',
    borderRadius: 2,
    overflow: 'hidden',
  },
  pressureTrackIdle: {
    height: 4,
    width: '100%',
    borderRadius: 2,
    backgroundColor: PALETTE.surfaceHigh,
  },
  pressureBuy: {
    backgroundColor: PALETTE.up,
    borderRadius: 2,
  },
  pressureGap: {
    width: 3,
    backgroundColor: PALETTE.bg,
  },
  pressureSell: {
    backgroundColor: PALETTE.down,
    borderRadius: 2,
  },
  tradeSub: {
    ...TYPE.caption,
    color: PALETTE.muted,
    fontVariant: ['tabular-nums'],
  },
  inlineMetricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  holderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  holderTrack: {
    width: 96,
    height: 4,
    borderRadius: 2,
    backgroundColor: PALETTE.surfaceHigh,
    overflow: 'hidden',
  },
  holderFill: {
    height: 4,
    borderRadius: 2,
  },
  holderVal: {
    minWidth: 48,
    textAlign: 'right',
  },
  authRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  authText: {
    ...TYPE.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    color: PALETTE.secondary,
    flexShrink: 1,
  },
})
