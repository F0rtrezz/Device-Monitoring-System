import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { User, Device } from '../types'

// ── State Interface ───────────────────────────────────────────────────────────
interface AppState {
  // Data
  user: User | null
  device: Device | null
  accessToken: string | null
  captureSessionId: string | null

  // UI
  isConnected: boolean

  // Actions
  setUser: (user: User | null) => void
  setDevice: (device: Device | null) => void
  setAccessToken: (token: string | null) => void
  setCaptureSessionId: (id: string | null) => void
  setConnected: (connected: boolean) => void

  // Async actions
  logout: () => Promise<void>
  loadFromStorage: () => Promise<void>
}

// ── Store ─────────────────────────────────────────────────────────────────────
export const useAppStore = create<AppState>((set) => ({
  user: null,
  device: null,
  accessToken: null,
  captureSessionId: null,
  isConnected: false,

  setUser: (user) => {
    set({ user })
    if (user) AsyncStorage.setItem('user', JSON.stringify(user))
    else AsyncStorage.removeItem('user')
  },

  setDevice: (device) => {
    set({ device })
    if (device) AsyncStorage.setItem('device', JSON.stringify(device))
    else AsyncStorage.removeItem('device')
  },

  setAccessToken: (token) => {
    set({ accessToken: token })
    if (token) AsyncStorage.setItem('accessToken', token)
    else AsyncStorage.removeItem('accessToken')
  },

  setCaptureSessionId: (id) => {
    set({ captureSessionId: id })
    if (id) AsyncStorage.setItem('captureSessionId', id)
    else AsyncStorage.removeItem('captureSessionId')
  },

  setConnected: (connected) => set({ isConnected: connected }),

  logout: async () => {
    await AsyncStorage.multiRemove([
      'accessToken',
      'refreshToken',
      'user',
      'device',
      'captureSessionId',
    ])
    set({
      user: null,
      device: null,
      accessToken: null,
      captureSessionId: null,
      isConnected: false,
    })
  },

  loadFromStorage: async () => {
    const [token, userStr, deviceStr, sessionId] = await Promise.all([
      AsyncStorage.getItem('accessToken'),
      AsyncStorage.getItem('user'),
      AsyncStorage.getItem('device'),
      AsyncStorage.getItem('captureSessionId'),
    ])

    set({
      accessToken: token,
      user: userStr ? JSON.parse(userStr) : null,
      device: deviceStr ? JSON.parse(deviceStr) : null,
      captureSessionId: sessionId,
    })
  },
}))
