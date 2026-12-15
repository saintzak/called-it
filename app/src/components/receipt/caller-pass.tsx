import * as Clipboard from 'expo-clipboard'
import React, { useMemo, useState } from 'react'
import { Pressable, Share, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import { QrMatrix } from '@/components/qr-matrix'
import { FONT, PALETTE, TABULAR_NUMS, TYPE, shortAddr } from '@/theme'
import { DashedRule } from './dashed-rule'
import { BrandMark, IconCheckCircle, IconCopy, IconShare, IconShield } from './icons'

export function CallerPass({
  address,
  totalCalls,
  beatSolCount,
  wilsonN,
  ciLow,
  ciHigh,
  isStatsReady,
  seekerVerified = false,
  memberNumber,
  skrDomain,
}: {
  address: string
  totalCalls: number
  beatSolCount: number
  wilsonN: number
  ciLow: number
  ciHigh: number
  isStatsReady: boolean
  seekerVerified?: boolean
  memberNumber?: string
  skrDomain?: string | null
}) {
  const [cardSize, setCardSize] = useState({ width: 0, height: 0 })
  const [notchY, setNotchY] = useState(0)
  const [copied, setCopied] = useState(false)
  const [copiedAddr, setCopiedAddr] = useState(false)

  const qrUrl = `calledit:///audit?addr=${address}`

  function onCardLayout(e: LayoutChangeEvent) {
    const w = Math.round(e.nativeEvent.layout.width)
    const h = Math.round(e.nativeEvent.layout.height)
    if (w > 0 && h > 0 && (w !== cardSize.width || h !== cardSize.height)) {
      setCardSize({ width: w, height: h })
    }
  }

  function onPerfLayout(e: LayoutChangeEvent) {
    const y = Math.round(e.nativeEvent.layout.y + 1)
    if (y > 40 && y !== notchY) setNotchY(y)
  }

  const ticketPath = useMemo(() => {
    const w = cardSize.width
    const h = cardSize.height
    if (w < 40 || h < 80) return ''
    const r = 18
    const nR = 8
    const ny = notchY > 60 && notchY < h - 40 ? notchY : h - 86
    return [
      `M${r},0.6`,
      `H${w - r}`,
      `Q${w - 0.6},0.6 ${w - 0.6},${r}`,
      `V${ny - nR}`,
      `A${nR},${nR} 0 0 0 ${w - 0.6},${ny + nR}`,
      `V${h - r}`,
      `Q${w - 0.6},${h - 0.6} ${w - r},${h - 0.6}`,
      `H${r}`,
      `Q0.6,${h - 0.6} 0.6,${h - r}`,
      `V${ny + nR}`,
      `A${nR},${nR} 0 0 0 0.6,${ny - nR}`,
      `V${r}`,
      `Q0.6,0.6 ${r},0.6Z`,
    ].join(' ')
  }, [cardSize, notchY])

  const patternPaths = useMemo(() => {
    const w = cardSize.width
    if (w < 40) return []
    const lines: string[] = []
    for (let i = 0; i < 8; i += 1) {
      const yBase = 110 + i * 16
      lines.push(`M-10,${yBase} C${w * 0.25},${yBase - 30} ${w * 0.55},${yBase + 60} ${w + 10},${yBase - 12}`)
    }
    return lines
  }, [cardSize.width])

  const qrSize = cardSize.width > 0 ? Math.min(228, Math.max(220, cardSize.width - 96)) : 220
  const hasResolved = isStatsReady && wilsonN > 0

  return (
    <View style={styles.wrap}>
      <View onLayout={onCardLayout} style={styles.ticketContainer}>
        {ticketPath ? (
          <Svg height={cardSize.height} pointerEvents="none" style={StyleSheet.absoluteFill} width={cardSize.width}>
            <Defs>
              <LinearGradient id="passFoil" x1="0%" x2="90%" y1="0%" y2="100%">
                <Stop offset="0%" stopColor="#262C36" />
                <Stop offset="55%" stopColor="#171B22" />
                <Stop offset="100%" stopColor="#101318" />
              </LinearGradient>
            </Defs>
            <Path d={ticketPath} fill="url(#passFoil)" stroke={PALETTE.borderStrong} strokeWidth={1.1} />
            {patternPaths.map((d, idx) => (
              <Path d={d} fill="none" key={idx} opacity={0.1} stroke={PALETTE.secondary} strokeWidth={0.8} />
            ))}
          </Svg>
        ) : null}

        <View style={styles.ticketHeader}>
          <View style={styles.brandRow}>
            <BrandMark color={PALETTE.text} size={17} />
            <Text style={styles.brandText}>CALLED IT</Text>
          </View>
          <Text style={styles.passLabel}>CALLER PASS</Text>
        </View>

        <View style={styles.qrArea}>
          <QrMatrix size={qrSize} value={qrUrl} />

          <Pressable
            onPress={async () => {
              await Clipboard.setStringAsync(address)
              setCopiedAddr(true)
              setTimeout(() => setCopiedAddr(false), 1600)
            }}
            style={styles.addrRow}
          >
            <Text style={styles.addrText}>{copiedAddr ? 'Address copied' : shortAddr(address)}</Text>
            {copiedAddr ? (
              <IconCheckCircle color={PALETTE.up} size={13} />
            ) : (
              <IconCopy color={PALETTE.muted} size={13} />
            )}
          </Pressable>

          {seekerVerified || skrDomain ? (
            <View style={styles.seekerPill}>
              <IconShield color={PALETTE.seeker} size={13} />
              <Text style={styles.seekerText}>
                {seekerVerified ? `Seeker Genesis #${memberNumber ?? '—'}` : 'Seeker Domain'}
                {skrDomain ? ` · ${skrDomain}` : ''}
              </Text>
            </View>
          ) : (
            <Text style={styles.standardLabel}>No Seeker Genesis Token</Text>
          )}
        </View>

        <View onLayout={onPerfLayout} style={styles.perfRow}>
          <DashedRule color={PALETTE.dashedRule} />
        </View>

        <View style={styles.stubRow}>
          <View style={styles.stubCell}>
            <Text style={styles.stubVal}>{isStatsReady ? String(totalCalls) : '—'}</Text>
            <Text style={styles.stubLbl}>{totalCalls === 1 ? 'Call' : 'Calls'}</Text>
          </View>
          <View style={styles.stubDivider} />
          <View style={styles.stubCell}>
            <Text style={styles.stubVal}>{hasResolved ? `${beatSolCount} / ${wilsonN}` : '—'}</Text>
            <Text style={styles.stubLbl}>Beat SOL</Text>
          </View>
          <View style={styles.stubDivider} />
          <View style={styles.stubCell}>
            <Text style={styles.stubVal}>
              {hasResolved ? `${Math.round(ciLow * 100)}–${Math.round(ciHigh * 100)}%` : '—'}
            </Text>
            <Text style={styles.stubLbl}>95% CI</Text>
          </View>
        </View>
      </View>

      <View style={styles.statusLine}>
        <View style={[styles.statusDot, { backgroundColor: totalCalls > 0 ? PALETTE.up : PALETTE.amber }]} />
        <Text style={styles.statusText}>
          {totalCalls > 0 ? 'Devnet Record Active' : 'Devnet Record Ready (No calls yet)'}
        </Text>
      </View>

      <View style={styles.actionsRow}>
        <Pressable
          onPress={() =>
            void Share.share({
              message: `Audit my signer-verified Solana market calls on Called It: ${qrUrl}`,
            })
          }
          style={styles.shareBtn}
        >
          <IconShare color={PALETTE.pillActiveText} size={15} />
          <Text style={styles.shareBtnText}>Share Pass</Text>
        </Pressable>

        <Pressable
          onPress={async () => {
            await Clipboard.setStringAsync(qrUrl)
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
          }}
          style={styles.copyBtn}
        >
          {copied ? <IconCheckCircle color={PALETTE.up} size={15} /> : <IconCopy color={PALETTE.text} size={15} />}
          <Text style={[styles.copyBtnText, copied && { color: PALETTE.up }]}>{copied ? 'Copied' : 'Copy Link'}</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 14,
  },
  ticketContainer: {
    width: '100%',
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
    gap: 14,
  },
  ticketHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandText: {
    ...TYPE.tokenSymbol,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  passLabel: {
    ...TYPE.sectionHeader,
    letterSpacing: 1.4,
    color: PALETTE.secondary,
  },
  qrArea: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  addrText: {
    ...TYPE.mono,
    color: PALETTE.text,
    fontSize: 13,
    lineHeight: 18,
  },
  seekerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: PALETTE.seekerBg,
    borderWidth: 1,
    borderColor: PALETTE.seekerBorder,
  },
  seekerText: {
    ...TYPE.captionMedium,
    color: PALETTE.seeker,
  },
  standardLabel: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  perfRow: {
    paddingVertical: 2,
  },
  stubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  stubCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  stubDivider: {
    width: 1,
    height: 30,
    backgroundColor: PALETTE.hairline,
  },
  stubVal: {
    ...TABULAR_NUMS,
    fontFamily: FONT.uiBold,
    fontSize: 18,
    lineHeight: 22,
    includeFontPadding: false,
    color: PALETTE.text,
  },
  stubLbl: {
    ...TYPE.caption,
    color: PALETTE.muted,
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    ...TYPE.captionMedium,
    color: PALETTE.secondary,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  shareBtn: {
    flex: 1.2,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: PALETTE.pillActiveBg,
  },
  shareBtnText: {
    ...TYPE.button,
    fontSize: 14,
  },
  copyBtn: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 14,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.hairline,
  },
  copyBtnText: {
    ...TYPE.buttonCompact,
  },
})
