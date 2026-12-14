import * as Clipboard from 'expo-clipboard'
import * as Linking from 'expo-linking'
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { parseTokenIntake, type ParsedTokenIntake } from '@/core/index'

export interface SharedIntakeEvent {
  rawText: string
  parsed: ParsedTokenIntake
  receivedAt: number
}

function decodeShareUrl(url: string | null): string | null {
  if (!url) return null
  try {
    const parsedUrl = new URL(url)
    const textParam = parsedUrl.searchParams.get('shareText') ?? parsedUrl.searchParams.get('text')
    if (textParam && textParam.trim().length > 0) {
      return textParam.trim()
    }
    // Also support direct deep links that embed a Solana address in path/query
    if (parseTokenIntake(url)) return url
  } catch {
    // Handle custom scheme fallback if URL constructor rejects edge strings
    const shareIdx = url.indexOf('?shareText=')
    if (shareIdx >= 0) {
      return decodeURIComponent(url.slice(shareIdx + 11))
    }
    const idx = url.indexOf('?text=')
    if (idx >= 0) {
      return decodeURIComponent(url.slice(idx + 6))
    }
  }
  return null
}

/**
 * Listens for Android Share Sheet intents (`calledit://share?text=...`)
 * and checks clipboard on foreground for pasted token links/CAs.
 */
export function useMobileIntakeSignals() {
  const [incomingShare, setIncomingShare] = useState<SharedIntakeEvent | null>(null)
  const [clipboardCandidate, setClipboardCandidate] = useState<SharedIntakeEvent | null>(null)

  useEffect(() => {
    let active = true

    const handleUrl = (url: string | null) => {
      const rawText = decodeShareUrl(url)
      if (!rawText) return
      const parsed = parseTokenIntake(rawText)
      if (parsed && active) {
        setIncomingShare({ rawText, parsed, receivedAt: Date.now() })
      }
    }

    void Linking.getInitialURL().then(handleUrl)
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url))

    const checkClipboard = async () => {
      try {
        const clip = await Clipboard.getStringAsync()
        if (!clip || clip.length > 500) {
          if (active) setClipboardCandidate(null)
          return
        }
        const parsed = parseTokenIntake(clip)
        if (active) {
          setClipboardCandidate(parsed ? { rawText: clip.trim(), parsed, receivedAt: Date.now() } : null)
        }
      } catch {
        // Ignore clipboard read denials on background states
      }
    }

    void checkClipboard()
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkClipboard()
    })

    return () => {
      active = false
      sub.remove()
      appStateSub.remove()
    }
  }, [])

  return {
    incomingShare,
    clearIncomingShare: () => setIncomingShare(null),
    clipboardCandidate,
    clearClipboardCandidate: () => setClipboardCandidate(null),
  }
}
