import { useQuery } from '@tanstack/react-query'
import React, { useMemo, useState } from 'react'
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Circle, Line, Path } from 'react-native-svg'
import { api } from '@/services/api'
import { FONT, PALETTE, TABULAR_NUMS, TYPE, formatSignedPct } from '@/theme'

export function Sparkline({
  pool,
  mint,
  height = 52,
  showCaption = true,
  compact = false,
}: {
  pool: string | null | undefined
  mint: string
  height?: number
  showCaption?: boolean
  compact?: boolean
}) {
  const [measuredWidth, setMeasuredWidth] = useState(0)

  const ohlcvQuery = useQuery({
    enabled: Boolean(pool),
    queryFn: () => api.getOhlcv(pool!, mint, 'hour', 24),
    queryKey: ['cg-ohlcv-24h', pool, mint],
    retry: 1,
    staleTime: 60_000,
  })

  const series = useMemo(() => {
    const raw = ohlcvQuery.data?.candles ?? []
    if (raw.length < 2) return null
    const sorted = [...raw].sort((a, b) => a[0] - b[0])
    const closes = sorted.map((c) => c[4]).filter((v) => Number.isFinite(v) && v > 0)
    if (closes.length < 2) return null
    const first = closes[0]
    const last = closes[closes.length - 1]
    const min = Math.min(...closes)
    const max = Math.max(...closes)
    const pctChange = first > 0 ? (last - first) / first : 0
    return { closes, first, last, min, max, isPositive: last >= first, pctChange }
  }, [ohlcvQuery.data])

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width)
    if (w > 0 && w !== measuredWidth) setMeasuredWidth(w)
  }

  const geometry = useMemo(() => {
    if (!series || measuredWidth <= 12) return null
    const padX = 4
    const padY = 6
    const w = measuredWidth - padX * 2
    const h = height - padY * 2
    const span = series.max - series.min
    const coords = series.closes.map((v, i) => {
      const x = padX + (i / (series.closes.length - 1)) * w
      const norm = span > 0 ? (v - series.min) / span : 0.5
      const y = padY + (1 - norm) * h
      return { x, y }
    })
    const linePath = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    const baselineY = span > 0 ? padY + (1 - (series.first - series.min) / span) * h : padY + h * 0.5
    const lastPt = coords[coords.length - 1]
    return { linePath, baselineY, lastPt }
  }, [series, measuredWidth, height])

  const strokeColor = series ? (series.isPositive ? PALETTE.up : PALETTE.down) : PALETTE.dim

  return (
    <View style={styles.wrap}>
      <View onLayout={onLayout} style={[styles.canvasWrap, { height }]}>
        {ohlcvQuery.isLoading && !series ? (
          <View style={[styles.skeleton, { height: Math.max(24, height - 10) }]} />
        ) : geometry ? (
          <Svg height={height} width={measuredWidth}>
            <Line
              stroke={PALETTE.hairline}
              strokeDasharray="3 5"
              strokeWidth={1}
              x1={4}
              x2={measuredWidth - 4}
              y1={geometry.baselineY}
              y2={geometry.baselineY}
            />
            <Path
              d={geometry.linePath}
              fill="none"
              stroke={strokeColor}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.2}
            />
            <Circle cx={geometry.lastPt.x} cy={geometry.lastPt.y} fill={strokeColor} r={3.2} />
          </Svg>
        ) : measuredWidth > 12 ? (
          <View style={[styles.unavailableWrap, { height }]}>
            <Svg height={4} width={measuredWidth}>
              <Line
                stroke={PALETTE.dashedRule}
                strokeDasharray="3 5"
                strokeWidth={1}
                x1={2}
                x2={measuredWidth - 2}
                y1={2}
                y2={2}
              />
            </Svg>
            {!compact ? <Text style={styles.unavailableText}>Chart unavailable</Text> : null}
          </View>
        ) : null}
      </View>

      {showCaption ? (
        <View style={styles.captionRow}>
          <Text numberOfLines={1} style={styles.captionText}>
            {compact ? '24h closes' : '24h · hourly closes'}
          </Text>
          {series ? (
            <Text style={[styles.deltaText, { color: strokeColor }]}>{formatSignedPct(series.pctChange)}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 4,
  },
  canvasWrap: {
    width: '100%',
    justifyContent: 'center',
  },
  skeleton: {
    width: '100%',
    borderRadius: 8,
    backgroundColor: PALETTE.surfaceElevated,
  },
  unavailableWrap: {
    justifyContent: 'center',
    gap: 4,
  },
  unavailableText: {
    ...TYPE.caption,
    color: PALETTE.dim,
  },
  captionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  captionText: {
    ...TYPE.captionTabular,
    color: PALETTE.dim,
    flexShrink: 1,
  },
  deltaText: {
    ...TABULAR_NUMS,
    fontFamily: FONT.uiSemiBold,
    fontSize: 11,
    lineHeight: 15,
    includeFontPadding: false,
  },
})
