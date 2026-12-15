import React from 'react'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { PALETTE } from '@/theme'

interface IconProps {
  color?: string
  size?: number
}

export function BrandMark({ color = PALETTE.text, size = 22 }: IconProps) {
  const height = Math.round((size * 26) / 28)
  return (
    <Svg fill="none" height={height} viewBox="0 0 28 26" width={size}>
      <Path d="M2 0H22L16 6H7V20H16L22 26H2Q0 26 0 24V18Q5 13 0 8V2Q0 0 2 0Z" fill={color} />
      <Path d="M13 10H28L22 16H13Z" fill={color} />
    </Svg>
  )
}

export function IconArrowUp({ color = PALETTE.up, size = 14 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M8 13V3M3.5 7.5L8 3L12.5 7.5"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
      />
    </Svg>
  )
}

export function IconArrowDown({ color = PALETTE.down, size = 14 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M8 3V13M3.5 8.5L8 13L12.5 8.5"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
      />
    </Svg>
  )
}

export function IconArrowUpRight({ color = PALETTE.text, size = 14 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M4.5 11.5L11.5 4.5M5.5 4.5H11.5V10.5"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
      />
    </Svg>
  )
}

export function IconArrowRight({ color = PALETTE.text, size = 14 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M3 8H13M8.5 3.5L13 8L8.5 12.5"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.7}
      />
    </Svg>
  )
}

export function IconCheckCircle({ color = PALETTE.text, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Circle cx={8} cy={8} r={6.25} stroke={color} strokeWidth={1.4} />
      <Path
        d="M5.4 8.1L7.2 9.9L10.8 6.1"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
      />
    </Svg>
  )
}

export function IconAlertTriangle({ color = PALETTE.amber, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path d="M8 2.4L14.2 13.2H1.8L8 2.4Z" stroke={color} strokeLinejoin="round" strokeWidth={1.4} />
      <Path d="M8 6.4V9.5M8 11.4V11.5" stroke={color} strokeLinecap="round" strokeWidth={1.5} />
    </Svg>
  )
}

export function IconClose({ color = PALETTE.text, size = 16 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path d="M4 4L12 12M12 4L4 12" stroke={color} strokeLinecap="round" strokeWidth={1.7} />
    </Svg>
  )
}

export function IconChevronRight({ color = PALETTE.muted, size = 14 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path d="M6 3.5L10.5 8L6 12.5" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} />
    </Svg>
  )
}

export function IconChevronDown({ color = PALETTE.muted, size = 14 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path d="M3.5 6L8 10.5L12.5 6" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} />
    </Svg>
  )
}

export function IconClipboard({ color = PALETTE.secondary, size = 16 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 18 18" width={size}>
      <Rect height={12} rx={2.2} stroke={color} strokeWidth={1.4} width={10.5} x={3.75} y={4} />
      <Path d="M6.75 4V3C6.75 2.45 7.2 2 7.75 2H10.25C10.8 2 11.25 2.45 11.25 3V4" stroke={color} strokeWidth={1.4} />
    </Svg>
  )
}

export function IconLink({ color = PALETTE.text, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M6.8 9.2L9.2 6.8M5.8 6.4L4.4 7.8C3.2 9 3.2 10.8 4.4 12C5.6 13.2 7.4 13.2 8.6 12L10 10.6M10.2 9.6L11.6 8.2C12.8 7 12.8 5.2 11.6 4C10.4 2.8 8.6 2.8 7.4 4L6 5.4"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
      />
    </Svg>
  )
}

export function IconWallet({ color = PALETTE.secondary, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 18 16" width={size}>
      <Rect height={11.5} rx={2.5} stroke={color} strokeWidth={1.35} width={14.5} x={1.2} y={2.2} />
      <Rect
        fill={PALETTE.surfaceElevated}
        height={4.5}
        rx={1.4}
        stroke={color}
        strokeWidth={1.35}
        width={6.5}
        x={9.8}
        y={5.7}
      />
    </Svg>
  )
}

export function IconShield({ color = PALETTE.seeker, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 16 16" width={size}>
      <Path
        d="M8 1.8L13 3.8V7.6C13 10.8 10.9 13.2 8 14.3C5.1 13.2 3 10.8 3 7.6V3.8L8 1.8Z"
        stroke={color}
        strokeLinejoin="round"
        strokeWidth={1.4}
      />
      <Path d="M5.8 8L7.3 9.5L10.3 6.4" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.4} />
    </Svg>
  )
}

export function IconQrScan({ color = PALETTE.text, size = 17 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 18 18" width={size}>
      <Path
        d="M2.5 6V3.7C2.5 3 3 2.5 3.7 2.5H6M12 2.5H14.3C15 2.5 15.5 3 15.5 3.7V6M15.5 12V14.3C15.5 15 15 15.5 14.3 15.5H12M6 15.5H3.7C3 15.5 2.5 15 2.5 14.3V12"
        stroke={color}
        strokeLinecap="round"
        strokeWidth={1.6}
      />
      <Path d="M4.5 9H13.5" stroke={color} strokeLinecap="round" strokeWidth={1.5} />
    </Svg>
  )
}

export function IconShare({ color = PALETTE.pillActiveText, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 18 18" width={size}>
      <Circle cx={13} cy={4} r={2.1} stroke={color} strokeWidth={1.6} />
      <Circle cx={4.5} cy={9} r={2.1} stroke={color} strokeWidth={1.6} />
      <Circle cx={13} cy={14} r={2.1} stroke={color} strokeWidth={1.6} />
      <Path d="M6.4 7.9L11.1 5.1M6.4 10.1L11.1 12.9" stroke={color} strokeLinecap="round" strokeWidth={1.6} />
    </Svg>
  )
}

export function IconCopy({ color = PALETTE.text, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 18 18" width={size}>
      <Rect height={9.5} rx={2} stroke={color} strokeWidth={1.5} width={9.5} x={6} y={6} />
      <Path
        d="M4 11.5H3.5C2.7 11.5 2 10.8 2 10V3.5C2 2.7 2.7 2 3.5 2H10C10.8 2 11.5 2.7 11.5 3.5V4"
        stroke={color}
        strokeLinecap="round"
        strokeWidth={1.5}
      />
    </Svg>
  )
}

export function IconRefresh({ color = PALETTE.muted, size = 15 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 18 18" width={size}>
      <Path
        d="M14.5 9A5.5 5.5 0 1 1 12.9 5.1M14.5 3V6.3H11.2"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
      />
    </Svg>
  )
}

export function IconTabCall({ color = PALETTE.muted, size = 20 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 22 20" width={size}>
      <Path
        d="M2 16V4.5C2 3.4 2.9 2.5 4 2.5H10.5M4.5 13L10.2 7.5L13.5 10.8L19.5 4.8M15.2 4.8H19.5V9.1"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.7}
      />
    </Svg>
  )
}

export function IconTabRecord({ color = PALETTE.muted, size = 20 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 20 20" width={size}>
      <Path
        d="M4.5 3H15.5V17L12.8 15.2L10 17L7.2 15.2L4.5 17V3Z"
        stroke={color}
        strokeLinejoin="round"
        strokeWidth={1.6}
      />
      <Path d="M7.5 7.5H12.5M7.5 11H11" stroke={color} strokeLinecap="round" strokeWidth={1.6} />
    </Svg>
  )
}

export function IconTabAudit({ color = PALETTE.muted, size = 20 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 20 20" width={size}>
      <Path
        d="M3 7V4.3C3 3.6 3.6 3 4.3 3H7M13 3H15.7C16.4 3 17 3.6 17 4.3V7M17 13V15.7C17 16.4 16.4 17 15.7 17H13M7 17H4.3C3.6 17 3 16.4 3 15.7V13"
        stroke={color}
        strokeLinecap="round"
        strokeWidth={1.7}
      />
      <Path d="M6.5 10H13.5" stroke={color} strokeLinecap="round" strokeWidth={1.6} />
    </Svg>
  )
}

export function IconTabTrust({ color = PALETTE.muted, size = 20 }: IconProps) {
  return (
    <Svg fill="none" height={size} viewBox="0 0 20 20" width={size}>
      <Path
        d="M10 2.5L16.2 4.9V9.6C16.2 13.5 13.6 16.4 10 17.6C6.4 16.4 3.8 13.5 3.8 9.6V4.9L10 2.5Z"
        stroke={color}
        strokeLinejoin="round"
        strokeWidth={1.6}
      />
      <Path
        d="M7.3 10.1L9.2 12L12.9 8.2"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
      />
    </Svg>
  )
}
