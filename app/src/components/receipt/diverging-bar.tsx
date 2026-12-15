import React, { useState } from 'react'
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Line, Rect } from 'react-native-svg'
import { PALETTE, TYPE, formatSignedPct2 } from '@/theme'

export function DivergingBar({
  symbol,
  tokenReturn,
  solReturn,
}: {
  symbol: string
  tokenReturn: number | null
  solReturn: number | null
}) {
  const [trackWidth, setTrackWidth] = useState(0)

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width)
    if (w > 0 && w !== trackWidth) setTrackWidth(w)
  }

  const tVal = tokenReturn ?? 0
  const sVal = solReturn ?? 0
  const maxAbs = Math.max(Math.abs(tVal), Math.abs(sVal), 0.0005) * 1.15

  const halfW = trackWidth > 0 ? (trackWidth - 8) / 2 : 0
  const centerX = trackWidth / 2

  function barRect(val: number) {
    const barLen = Math.max(val === 0 ? 0 : 3, (Math.abs(val) / maxAbs) * halfW)
    const x = val >= 0 ? centerX : centerX - barLen
    const fill = val >= 0 ? PALETTE.up : PALETTE.down
    return { x, width: barLen, fill }
  }

  const tokenBar = barRect(tVal)
  const solBar = barRect(sVal)

  return (
    <View style={styles.wrap}>
      <View style={styles.axisHintRow}>
        <View style={styles.labelColTop} />
        <View style={styles.trackColTop}>
          <Text style={styles.zeroHint}>0%</Text>
        </View>
        <View style={styles.valueColTop} />
      </View>

      <View style={styles.gridRow}>
        <View style={styles.labelCol}>
          <Text numberOfLines={1} style={styles.rowSymbol}>
            {symbol}
          </Text>
          <Text numberOfLines={1} style={styles.rowBench}>
            SOL
          </Text>
        </View>

        <View onLayout={onLayout} style={styles.svgHolder}>
          {trackWidth > 20 ? (
            <Svg height={50} width={trackWidth}>
              <Rect fill={PALETTE.surfaceElevated} height={7} rx={3.5} width={trackWidth - 8} x={4} y={9.5} />
              <Rect fill={PALETTE.surfaceElevated} height={7} rx={3.5} width={trackWidth - 8} x={4} y={33.5} />
              {tokenReturn !== null && tokenBar.width > 0 ? (
                <Rect fill={tokenBar.fill} height={7} rx={3.5} width={tokenBar.width} x={tokenBar.x} y={9.5} />
              ) : null}
              {solReturn !== null && solBar.width > 0 ? (
                <Rect fill={solBar.fill} height={7} rx={3.5} width={solBar.width} x={solBar.x} y={33.5} />
              ) : null}
              <Line stroke={PALETTE.borderStrong} strokeWidth={1.2} x1={centerX} x2={centerX} y1={0} y2={48} />
            </Svg>
          ) : null}
        </View>

        <View style={styles.valueCol}>
          <Text
            style={[
              styles.valText,
              {
                color: tokenReturn === null ? PALETTE.muted : tokenReturn >= 0 ? PALETTE.up : PALETTE.down,
              },
            ]}
          >
            {formatSignedPct2(tokenReturn)}
          </Text>
          <Text
            style={[
              styles.valText,
              {
                color: solReturn === null ? PALETTE.muted : solReturn >= 0 ? PALETTE.up : PALETTE.down,
              },
            ]}
          >
            {formatSignedPct2(solReturn)}
          </Text>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  axisHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 2,
  },
  labelColTop: {
    width: 60,
  },
  trackColTop: {
    flex: 1,
    alignItems: 'center',
  },
  valueColTop: {
    width: 72,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  labelCol: {
    width: 60,
    height: 50,
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  svgHolder: {
    flex: 1,
    height: 50,
    justifyContent: 'center',
  },
  valueCol: {
    width: 72,
    height: 50,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingVertical: 4,
  },
  zeroHint: {
    ...TYPE.captionTabular,
    color: PALETTE.muted,
  },
  rowSymbol: {
    ...TYPE.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
  },
  rowBench: {
    ...TYPE.bodyMedium,
    color: PALETTE.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  valText: {
    ...TYPE.rowMetric,
    fontSize: 13,
    lineHeight: 18,
  },
})
