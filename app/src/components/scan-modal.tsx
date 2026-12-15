import { CameraView, type BarcodeScanningResult } from 'expo-camera'
import React, { useEffect, useRef, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { IconClose } from '@/components/receipt'
import { parseProfileInput } from '@/core/index'
import { PALETTE, TYPE } from '@/theme'

export function ScanModal({
  visible,
  onClose,
  onScannedAddress,
}: {
  visible: boolean
  onClose: () => void
  onScannedAddress: (addrOrDomain: string) => void
}) {
  const lockRef = useRef(false)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (visible) {
      lockRef.current = false
    }
  }, [visible])

  function handleClose() {
    setToast(null)
    onClose()
  }

  function handleBarcode(result: BarcodeScanningResult) {
    if (lockRef.current) return
    const parsed = parseProfileInput(result.data)
    if (!parsed) {
      lockRef.current = true
      setToast('QR is not a Called It pass or Solana address')
      setTimeout(() => {
        lockRef.current = false
        setToast(null)
      }, 1600)
      return
    }
    lockRef.current = true
    Vibration.vibrate(40)
    onScannedAddress(parsed.addressOrDomain)
  }

  return (
    <Modal
      animationType="slide"
      onRequestClose={handleClose}
      presentationStyle="fullScreen"
      statusBarTranslucent
      visible={visible}
    >
      <View style={styles.root}>
        {visible ? (
          <CameraView
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            facing="back"
            onBarcodeScanned={handleBarcode}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        <View pointerEvents="none" style={styles.topScrim}>
          <Svg height="100%" width="100%">
            <Defs>
              <LinearGradient id="scanTopScrim" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor="#090B0E" stopOpacity="0.72" />
                <Stop offset="0.65" stopColor="#090B0E" stopOpacity="0.45" />
                <Stop offset="1" stopColor="#090B0E" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect fill="url(#scanTopScrim)" height="100%" width="100%" x="0" y="0" />
          </Svg>
        </View>

        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.overlay}>
          <View style={styles.topBar}>
            <Pressable accessibilityLabel="Close QR scanner" onPress={handleClose} style={styles.closeBtn}>
              <IconClose color={PALETTE.text} size={18} />
            </Pressable>
            <Text style={styles.title}>Scan a Caller Pass</Text>
            <View style={styles.spacer} />
          </View>

          <View style={styles.centerArea}>
            <View style={styles.reticle}>
              <View style={[styles.corner, styles.tl]} />
              <View style={[styles.corner, styles.tr]} />
              <View style={[styles.corner, styles.bl]} />
              <View style={[styles.corner, styles.br]} />
            </View>
            <Text style={styles.hint}>Point camera at a Called It QR or Solana address</Text>
            {toast ? (
              <View style={styles.toastBox}>
                <Text style={styles.toastText}>{toast}</Text>
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 132,
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  closeBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(9, 11, 14, 0.72)',
    borderWidth: 1,
    borderColor: PALETTE.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...TYPE.cardTitle,
    color: PALETTE.text,
  },
  spacer: {
    width: 48,
  },
  centerArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  reticle: {
    width: 240,
    height: 240,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: PALETTE.text,
  },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 },
  hint: {
    ...TYPE.captionMedium,
    color: PALETTE.text,
    backgroundColor: 'rgba(9, 11, 14, 0.75)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  toastBox: {
    backgroundColor: PALETTE.downBg,
    borderColor: PALETTE.downBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  toastText: {
    ...TYPE.captionMedium,
    color: PALETTE.down,
  },
})
