import React, { useMemo, useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { FONT, PALETTE, cleanTokenImageUrl } from '@/theme'

const AVATAR_TONES = [
  { bg: '#1D332C', fg: '#7AEAC0' },
  { bg: '#2B253A', fg: '#C9B8FF' },
  { bg: '#322619', fg: '#F8C66D' },
  { bg: '#1B2D3D', fg: '#7DD3FC' },
  { bg: '#381F25', fg: '#FF9492' },
  { bg: '#232B35', fg: '#E2E8F0' },
] as const

function hashString(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function TokenAvatar({
  symbol,
  mint,
  imageUrl,
  size = 36,
}: {
  symbol: string
  mint: string
  imageUrl?: string | null
  size?: number
}) {
  const safeUrl = useMemo(() => cleanTokenImageUrl(imageUrl), [imageUrl])
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const failed = failedUrl !== null && failedUrl === safeUrl

  const tone = useMemo(() => {
    const idx = hashString(mint || symbol) % AVATAR_TONES.length
    return AVATAR_TONES[idx]
  }, [mint, symbol])

  const label =
    (symbol || 'TK')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || 'TK'
  const radius = Math.round(size / 2)

  if (safeUrl && !failed) {
    return (
      <Image
        onError={() => setFailedUrl(safeUrl)}
        source={{ uri: safeUrl }}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: '#15191E',
          borderWidth: 1,
          borderColor: PALETTE.hairline,
        }}
      />
    )
  }

  return (
    <View
      style={[
        styles.monogram,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: tone.bg,
        },
      ]}
    >
      <Text
        maxFontSizeMultiplier={1.15}
        style={[
          styles.letter,
          {
            color: tone.fg,
            fontSize: Math.max(11, Math.round(size * 0.36)),
            lineHeight: Math.round(size * 0.44),
          },
        ]}
      >
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  monogram: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairline,
  },
  letter: {
    fontFamily: FONT.uiSemiBold,
    includeFontPadding: false,
    textAlign: 'center',
  },
})
