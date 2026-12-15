import QRCode from 'qrcode'
import React, { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'

export function QrMatrix({ value, size = 220 }: { value: string; size?: number }) {
  const { count, pathData } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' })
    const n = qr.modules.size
    const pad = 4
    const parts: string[] = []
    for (let r = 0; r < n; r += 1) {
      let c = 0
      while (c < n) {
        if (qr.modules.get(r, c)) {
          const start = c
          while (c < n && qr.modules.get(r, c)) {
            c += 1
          }
          const runWidth = c - start
          parts.push(`M${start + pad},${r + pad}h${runWidth}v1h-${runWidth}z`)
        } else {
          c += 1
        }
      }
    }
    return { count: n + pad * 2, pathData: parts.join('') }
  }, [value])

  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <Svg height={size} viewBox={`0 0 ${count} ${count}`} width={size}>
        <Rect fill="#FFFFFF" height={count} width={count} x={0} y={0} />
        {pathData ? <Path d={pathData} fill="#000000" /> : null}
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
