import { useRef, useCallback } from 'react'
import Geolocation from 'react-native-geolocation-service'
import { PermissionsAndroid, Platform, Alert } from 'react-native'
import { captureApi } from '../services/api'
import { getSocket, isSocketConnected } from '../services/socket'

// ─────────────────────────────────────────────────────────────────────────────
// Hook: useLocationTracking
// GPS tracking dengan kirim ke REST API + socket realtime
// ─────────────────────────────────────────────────────────────────────────────
export function useLocationTracking() {
  const watchIdRef = useRef<number | null>(null)

  // Request izin lokasi di Android
  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true

    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: 'Izin Lokasi',
        message: 'Aplikasi membutuhkan izin lokasi untuk mengirim posisi ke server.',
        buttonNeutral: 'Tanya Nanti',
        buttonNegative: 'Tolak',
        buttonPositive: 'Izinkan',
      }
    )
    return granted === PermissionsAndroid.RESULTS.GRANTED
  }, [])

  // Mulai tracking
  const startTracking = useCallback(async (
    captureSessionId: string,
    deviceId: string
  ): Promise<void> => {
    const hasPermission = await requestPermission()
    if (!hasPermission) {
      Alert.alert('Izin Ditolak', 'Izin lokasi diperlukan untuk fitur ini.')
      throw new Error('Location permission denied')
    }

    // Stop existing watch sebelum mulai baru
    if (watchIdRef.current !== null) {
      Geolocation.clearWatch(watchIdRef.current)
    }

    watchIdRef.current = Geolocation.watchPosition(
      async ({ coords }) => {
        const { latitude: lat, longitude: lng, accuracy } = coords

        try {
          // Kirim ke server via REST
          await captureApi.ingestLocation(captureSessionId, lat, lng, accuracy)
        } catch (err) {
          console.error('[location] REST ingest error:', err)
        }

        // Broadcast via socket untuk realtime map di dashboard
        const socket = getSocket()
        if (isSocketConnected()) {
          socket.emit('location:update', { deviceId, lat, lng, accuracy })
        }
      },
      (error) => {
        console.error('[location] watch error:', error.code, error.message)
      },
      {
        enableHighAccuracy: true,
        distanceFilter: 10,       // update setiap 10 meter bergerak
        interval: 10_000,         // atau setiap 10 detik
        fastestInterval: 5_000,
        forceRequestLocation: true,
        showLocationDialog: true,
      }
    )

    console.log('[location] tracking started, watchId:', watchIdRef.current)
  }, [requestPermission])

  // Stop tracking
  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      Geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
      console.log('[location] tracking stopped')
    }
  }, [])

  return { startTracking, stopTracking }
}
