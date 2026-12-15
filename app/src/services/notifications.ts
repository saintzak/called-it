import {
  AndroidImportance,
  SchedulableTriggerInputTypes,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications'
import { Platform } from 'react-native'
import { formatHorizonLabel, type CallDirection, type CallHorizonSec } from '@/core/index'

const CHANNEL_ID = 'called-it-resolutions'

setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

export async function ensureNotificationSetup(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      await setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Call Resolutions',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 180, 100, 180],
        lightColor: '#10B981',
      })
    }
    const existing = await getPermissionsAsync()
    if (existing.status === 'granted') return true
    const req = await requestPermissionsAsync()
    return req.status === 'granted'
  } catch {
    return false
  }
}

export async function scheduleCallResolutionNotification(params: {
  signature: string
  symbol: string
  direction: CallDirection
  horizonSec: CallHorizonSec
  blockTimeSec: number
}): Promise<{ scheduled: boolean; id?: string; fireAtMs: number; reason?: string }> {
  const fireAtMs = (params.blockTimeSec + params.horizonSec) * 1000
  if (fireAtMs <= Date.now() + 2000) {
    return { scheduled: false, fireAtMs, reason: 'Horizon already elapsed' }
  }

  const granted = await ensureNotificationSetup()
  if (!granted) {
    return { scheduled: false, fireAtMs, reason: 'Notification permission not granted' }
  }

  try {
    const arrow = params.direction === 'U' ? '↑ UP' : '↓ DOWN'
    const label = formatHorizonLabel(params.horizonSec)
    const id = await scheduleNotificationAsync({
      content: {
        title: `${params.symbol} ${label} call resolved`,
        body: `Your ${arrow} call window finished. Tap to check CoinGecko OHLCV score vs SOL.`,
        data: {
          signature: params.signature,
          route: '/record',
        },
        sound: 'default',
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: new Date(fireAtMs),
        channelId: CHANNEL_ID,
      },
    })
    return { scheduled: true, id, fireAtMs }
  } catch (err) {
    return {
      scheduled: false,
      fireAtMs,
      reason: err instanceof Error ? err.message : 'Alarm scheduling unavailable',
    }
  }
}
