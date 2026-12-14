import '../global.css'

import Ionicons from '@expo/vector-icons/Ionicons'
import * as Linking from 'expo-linking'
import * as Notifications from 'expo-notifications'
import { useRouter } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { useEffect, useRef } from 'react'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { PALETTE } from '@/theme'

export default function Layout() {
  return (
    <AppProviders>
      <AppTabs />
    </AppProviders>
  )
}

function AppTabs() {
  const router = useRouter()
  const handledNotifIdRef = useRef<string | null>(null)

  useEffect(() => {
    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return
      const notifId = response.notification.request.identifier
      if (handledNotifIdRef.current === notifId) return
      handledNotifIdRef.current = notifId
      const route = response.notification.request.content.data?.route
      if (route === '/record') {
        router.navigate('/record')
      }
    }

    void Linking.getInitialURL()
      .then(async (initialUrl) => {
        const isShareLaunch = Boolean(
          initialUrl && (initialUrl.includes('shareText=') || initialUrl.includes('://share'))
        )
        const lastResp = await Notifications.getLastNotificationResponseAsync()
        if (!lastResp) return
        if (typeof Notifications.clearLastNotificationResponseAsync === 'function') {
          void Notifications.clearLastNotificationResponseAsync().catch(() => {})
        }
        if (!isShareLaunch) {
          handleResponse(lastResp)
        }
      })
      .catch(() => {})

    const sub = Notifications.addNotificationResponseReceivedListener(handleResponse)
    return () => sub.remove()
  }, [router])

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: PALETTE.bg },
        tabBarActiveTintColor: PALETTE.accent,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: PALETTE.dim,
        tabBarStyle: {
          backgroundColor: PALETTE.surface,
          borderTopColor: PALETTE.border,
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen
        name="(call)"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons color={color as string} name={focused ? 'flash' : 'flash-outline'} size={size} />
          ),
          title: 'Call',
        }}
      />
      <Tabs.Screen
        name="record"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              color={color as string}
              name={focused ? 'stats-chart' : 'stats-chart-outline'}
              size={size}
            />
          ),
          title: 'Record',
        }}
      />
      <Tabs.Screen
        name="audit"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons color={color as string} name={focused ? 'qr-code' : 'qr-code-outline'} size={size} />
          ),
          title: 'Audit',
        }}
      />
      <Tabs.Screen
        name="info"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              color={color as string}
              name={focused ? 'shield-checkmark' : 'shield-checkmark-outline'}
              size={size}
            />
          ),
          title: 'Info',
        }}
      />
      <Tabs.Screen name="share" options={{ href: null }} />
    </Tabs>
  )
}
