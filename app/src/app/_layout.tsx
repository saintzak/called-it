import '../global.css'

import * as Linking from 'expo-linking'
import * as Notifications from 'expo-notifications'
import { useRouter } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { IconTabAudit, IconTabCall, IconTabRecord, IconTabTrust } from '@/components/receipt'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { FONT, PALETTE } from '@/theme'

export default function Layout() {
  return (
    <AppProviders>
      <AppTabs />
    </AppProviders>
  )
}

function TabIconWrap({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  return <View style={[styles.iconPill, focused && styles.iconPillActive]}>{children}</View>
}

function AppTabs() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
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
          initialUrl && (initialUrl.includes('shareText=') || initialUrl.includes('://share')),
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
        tabBarActiveTintColor: PALETTE.text,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: PALETTE.muted,
        tabBarLabelStyle: {
          fontFamily: FONT.uiMedium,
          fontSize: 11,
          lineHeight: 14,
          includeFontPadding: false,
        },
        tabBarStyle: {
          backgroundColor: PALETTE.tabBarBg,
          borderTopColor: PALETTE.hairline,
          borderTopWidth: 1,
          height: 56 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(6, insets.bottom),
        },
      }}
    >
      <Tabs.Screen
        name="(call)"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <TabIconWrap focused={focused}>
              <IconTabCall color={color as string} size={19} />
            </TabIconWrap>
          ),
          title: 'Call',
        }}
      />
      <Tabs.Screen
        name="record"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <TabIconWrap focused={focused}>
              <IconTabRecord color={color as string} size={19} />
            </TabIconWrap>
          ),
          title: 'Record',
        }}
      />
      <Tabs.Screen
        name="audit"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <TabIconWrap focused={focused}>
              <IconTabAudit color={color as string} size={19} />
            </TabIconWrap>
          ),
          title: 'Audit',
        }}
      />
      <Tabs.Screen
        name="info"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <TabIconWrap focused={focused}>
              <IconTabTrust color={color as string} size={19} />
            </TabIconWrap>
          ),
          title: 'Trust',
        }}
      />
      <Tabs.Screen name="share" options={{ href: null }} />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: PALETTE.tabActivePill,
  },
})
