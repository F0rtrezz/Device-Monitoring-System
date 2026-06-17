import React, { useEffect, useState } from 'react'
import { StatusBar, View, ActivityIndicator, StyleSheet } from 'react-native'
import { NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import Toast from 'react-native-toast-message'

import { useAppStore } from './src/store/appStore'
import { useConsentListener } from './src/hooks/useConsentListener'

import LoginScreen from './src/screens/LoginScreen'
import HomeScreen from './src/screens/HomeScreen'
import ConsentScreen from './src/screens/ConsentScreen'
import FileUploadScreen from './src/screens/FileUploadScreen'
import ScreenShareScreen from './src/screens/ScreenShareScreen'

// ─────────────────────────────────────────────────────────────────────────────
// Navigators
// ─────────────────────────────────────────────────────────────────────────────
const Stack = createNativeStackNavigator()
const Tab = createBottomTabNavigator()

// Tab icon mapping
const TAB_ICONS: Record<string, { active: string; inactive: string }> = {
  Home:        { active: '🏡', inactive: '🏠' },
  Consent:     { active: '🤚', inactive: '✋' },
  FileUpload:  { active: '📂', inactive: '📁' },
  ScreenShare: { active: '💻', inactive: '🖥️' },
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Tabs (setelah login)
// ─────────────────────────────────────────────────────────────────────────────
function MainTabs() {
  const { pendingConsents } = useConsentListener()
  const badgeCount = pendingConsents.length

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        // Header style
        headerStyle: { backgroundColor: '#0f172a' },
        headerTintColor: '#f1f5f9',
        headerTitleStyle: { fontWeight: '700', fontSize: 16 },
        headerShadowVisible: false,

        // Tab bar style
        tabBarStyle: {
          backgroundColor: '#1e293b',
          borderTopColor: '#334155',
          borderTopWidth: 1,
          paddingBottom: 8,
          paddingTop: 4,
          height: 62,
        },
        tabBarActiveTintColor: '#6366f1',
        tabBarInactiveTintColor: '#475569',
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600', marginTop: 2 },

        // Tab icon
        // eslint-disable-next-line react/no-unstable-nested-components
        tabBarIcon: ({ focused }) => {
          const { Text } = require('react-native')
          const icons = TAB_ICONS[route.name]
          return (
            <Text style={{ fontSize: 20 }}>
              {focused ? icons?.active : icons?.inactive}
            </Text>
          )
        },
      })}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{ title: 'Dashboard', tabBarLabel: 'Home' }}
      />

      <Tab.Screen
        name="Consent"
        component={ConsentScreen}
        options={{
          title: 'Permintaan Akses',
          tabBarLabel: 'Consent',
          tabBarBadge: badgeCount > 0 ? badgeCount : undefined,
          tabBarBadgeStyle: { backgroundColor: '#ef4444', fontSize: 10 },
        }}
      />

      <Tab.Screen
        name="FileUpload"
        component={FileUploadScreen}
        options={{ title: 'Upload File', tabBarLabel: 'Files' }}
      />

      <Tab.Screen
        name="ScreenShare"
        component={ScreenShareScreen}
        options={{ title: 'Screen Share', tabBarLabel: 'Screen' }}
      />
    </Tab.Navigator>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Loading Screen
// ─────────────────────────────────────────────────────────────────────────────
function LoadingScreen() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color="#6366f1" />
    </View>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Root App
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const { user, loadFromStorage } = useAppStore()
  const [isReady, setIsReady] = useState(false)

  // Load persisted state dari AsyncStorage
  useEffect(() => {
    loadFromStorage().finally(() => setIsReady(true))
  }, [])

  if (!isReady) {
    return <LoadingScreen />
  }

  return (
    <NavigationContainer>
      <StatusBar
        barStyle="light-content"
        backgroundColor="#0f172a"
        translucent={false}
      />

      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {user ? (
          // Authenticated → show main tabs
          <Stack.Screen name="Main" component={MainTabs} />
        ) : (
          // Not authenticated → show login
          <Stack.Screen name="Login" component={LoginScreen} />
        )}
      </Stack.Navigator>

      <Toast />
    </NavigationContainer>
  )
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
