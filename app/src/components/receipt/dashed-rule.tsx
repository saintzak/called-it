import React, { useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Line } from 'react-native-svg'
import { PALETTE } from '@/theme'

export function DashedRule({ color = PALETTE.dashedRule, style }: { color?: string; style?: StyleProp<ViewStyle> }) {
  const [width, setWidth] = useState(0)

  function handleLayout(e: LayoutChangeEvent) {
    const next = Math.round(e.nativeEvent.layout.width)
    if (next > 0 && next !== width) {
      setWidth(next)
    }
  }

  return (
    <View onLayout={handleLayout} style={[styles.wrap, style]}>
      {width > 0 ? (
        <Svg height={2} width={width}>
          <Line
            stroke={color}
            strokeDasharray="3 5"
            strokeLinecap="round"
            strokeWidth={1}
            x1={0}
            x2={width}
            y1={1}
            y2={1}
          />
        </Svg>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    height: 2,
    justifyContent: 'center',
  },
})
