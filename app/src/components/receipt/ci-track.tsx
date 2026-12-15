import React, { useState } from 'react'
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Circle, Line, Rect } from 'react-native-svg'
import { PALETTE, TYPE } from '@/theme'

export function CiTrack({ low, high, estimate, n }: { low: number; high: number; estimate: number; n: number }) {
  const [width, setWidth] = useState(0)

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width)
    if (w > 0 && w !== width) setWidth(w)
  }

  const clampedLow = Math.max(0, Math.min(1, low))
  const clampedHigh = Math.max(clampedLow, Math.min(1, high))
  const clampedEst = Math.max(0, Math.min(1, estimate))

  const padX = 7
  const trackW = Math.max(0, width - padX * 2)
  const lowX = padX + clampedLow * trackW
  const highX = padX + clampedHigh * trackW
  const estX = padX + clampedEst * trackW
  const midX = padX + 0.5 * trackW

  return (
    <View style={styles.wrap}>
      <View onLayout={onLayout} style={styles.svgBox}>
        {width > 24 ? (
          <Svg height={28} width={width}>
            <Line
              stroke={PALETTE.hairline}
              strokeLinecap="round"
              strokeWidth={4}
              x1={padX}
              x2={padX + trackW}
              y1={14}
              y2={14}
            />
            <Line
              stroke={PALETTE.dashedRule}
              strokeDasharray="2 3"
              strokeWidth={1.2}
              x1={midX}
              x2={midX}
              y1={2}
              y2={26}
            />
            {n > 0 ? (
              <>
                <Rect fill="#CBD5E1" height={5} rx={2.5} width={Math.max(4, highX - lowX)} x={lowX} y={11.5} />
                <Line stroke={PALETTE.text} strokeWidth={2} x1={lowX} x2={lowX} y1={9} y2={19} />
                <Line stroke={PALETTE.text} strokeWidth={2} x1={highX} x2={highX} y1={9} y2={19} />
                <Circle cx={estX} cy={14} fill={PALETTE.text} r={6} stroke={PALETTE.bg} strokeWidth={2} />
              </>
            ) : null}
          </Svg>
        ) : null}
      </View>
      <View style={styles.ticksRow}>
        <Text style={styles.tick}>0%</Text>
        <Text style={styles.tickCenter}>50% SOL parity</Text>
        <Text style={styles.tick}>100%</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 2,
  },
  svgBox: {
    width: '100%',
    height: 28,
    justifyContent: 'center',
  },
  ticksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tick: {
    ...TYPE.captionTabular,
    color: PALETTE.dim,
  },
  tickCenter: {
    ...TYPE.captionTabular,
    color: PALETTE.muted,
  },
})
