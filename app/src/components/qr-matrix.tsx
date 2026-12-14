import QRCode from 'qrcode'
import React, { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Rect } from 'react-native-svg'

export function QrMatrix({ value, size = 200 }: { value: string; size?: number }) {
  const modules = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' })
    const count = qr.modules.size
    const cells: Array<{ x: number; y: number }> = []
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (qr.modules.get(r, c)) {
          cells.push({ x: c, y: r })
        }
      }
    }
    return { count, cells }
  }, [value])

  const pad = 2
  const viewSize = modules.count + pad * 2

  return (
    <View style={[styles.box, { width: size + 24, height: size + 24 }]}>
      <Svg height={size} viewBox={`0 0 ${viewSize} ${viewSize}`} width={size}>
        <Rect fill="#FFFFFF" height={viewSize} width={viewSize} x={0} y={0} />
        {modules.cells.map((cell) => (
          <Rect
            fill="#0A0D12"
            height={1}
            key={`${cell.x}-${cell.y}`}
            width={1}
            x={cell.x + pad}
            y={cell.y + pad}
          />
        ))}
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
