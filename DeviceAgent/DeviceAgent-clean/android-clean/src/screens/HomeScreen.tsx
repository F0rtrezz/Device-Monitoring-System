import React, { useEffect, useState, useCallback } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
} from 'react-native'
import { useAppStore } from '../store/appStore'
import { authApi, captureApi, deviceApi } from '../services/api'
import { connectSocket, disconnectSocket } from '../services/socket'
import { useLocationTracking } from '../hooks/useLocationTracking'
import { useConsentListener } from '../hooks/useConsentListener'

// ─────────────────────────────────────────────────────────────────────────────
// HomeScreen (Dashboard)
// ─────────────────────────────────────────────────────────────────────────────
export default function HomeScreen({ navigation }: any) {
  const {
    user, device, accessToken,
    captureSessionId, setCaptureSessionId,
    logout, setConnected, isConnected,
  } = useAppStore()

  const [locationEnabled, setLocationEnabled] = useState(false)
  const { startTracking, stopTracking } = useLocationTracking()
  const { pendingConsents } = useConsentListener()

  // ── Socket connection ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!accessToken || !device?.id) return

    const socket = connectSocket(accessToken, device.id)
    socket.on('connect', () => setConnected(true))
    socket.on('disconnect', () => setConnected(false))

    // Set status awal berdasarkan koneksi saat ini
    setConnected(socket.connected)

    return () => {
      disconnectSocket()
      setConnected(false)
    }
  }, [accessToken, device?.id])

  // ── Device status online/offline ────────────────────────────────────────────
  useEffect(() => {
    if (!device?.id) return

    deviceApi.updateStatus(device.id, 'ONLINE').catch(console.warn)

    return () => {
      deviceApi.updateStatus(device.id!, 'OFFLINE').catch(console.warn)
    }
  }, [device?.id])

  // ── Toggle lokasi ───────────────────────────────────────────────────────────
  const toggleLocation = useCallback(async (value: boolean) => {
    if (value) {
      try {
        let sessionId = captureSessionId
        if (!sessionId) {
          const { data } = await captureApi.activate()
          sessionId = data.captureSession.id
          setCaptureSessionId(sessionId)
        }
        await startTracking(sessionId!, device?.id ?? '')
        setLocationEnabled(true)
      } catch (err: any) {
        Alert.alert('Error', err?.message ?? 'Gagal mengaktifkan lokasi.')
      }
    } else {
      stopTracking()
      setLocationEnabled(false)
    }
  }, [captureSessionId, device?.id, startTracking, stopTracking, setCaptureSessionId])

  // ── Logout ──────────────────────────────────────────────────────────────────
  const handleLogout = useCallback(() => {
    Alert.alert('Logout', 'Yakin ingin logout?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          if (device?.id) {
            await deviceApi.updateStatus(device.id, 'OFFLINE').catch(console.warn)
          }
          stopTracking()
          disconnectSocket()
          await authApi.logout().catch(console.warn)
          await logout()
        },
      },
    ])
  }, [device?.id, stopTracking, logout])

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Halo, {user?.username} 👋</Text>
          <Text style={styles.subGreeting}>Device Agent aktif</Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      {/* Status cards */}
      <View style={styles.statusRow}>
        <StatusCard
          icon={isConnected ? '🟢' : '🔴'}
          label="Server"
          value={isConnected ? 'Terhubung' : 'Terputus'}
          color={isConnected ? '#10b981' : '#ef4444'}
        />
        <StatusCard
          icon="📱"
          label="Device"
          value={device?.name?.split('(')[0].trim() ?? '-'}
          color="#6366f1"
        />
      </View>

      {/* Alert: ada consent pending */}
      {pendingConsents.length > 0 && (
        <TouchableOpacity
          style={styles.alertCard}
          onPress={() => navigation.navigate('Consent')}
          activeOpacity={0.8}
        >
          <Text style={styles.alertIcon}>🔔</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.alertTitle}>Ada Permintaan Akses!</Text>
            <Text style={styles.alertSub}>
              {pendingConsents.length} permintaan menunggu persetujuan
            </Text>
          </View>
          <Text style={styles.alertChevron}>›</Text>
        </TouchableOpacity>
      )}

      <Text style={styles.sectionLabel}>FITUR</Text>

      {/* Lokasi */}
      <View style={styles.featureCard}>
        <View style={styles.featureRow}>
          <View style={styles.featureLeft}>
            <Text style={styles.featureIcon}>📍</Text>
            <View>
              <Text style={styles.featureTitle}>Pelacakan Lokasi</Text>
              <Text style={styles.featureSub}>
                {locationEnabled ? 'Lokasi sedang dikirim ke server' : 'Kirim lokasi secara realtime'}
              </Text>
            </View>
          </View>
          <Switch
            value={locationEnabled}
            onValueChange={toggleLocation}
            trackColor={{ false: '#334155', true: '#4f46e5' }}
            thumbColor="#fff"
          />
        </View>
      </View>

      {/* Upload File */}
      <TouchableOpacity
        style={styles.featureCard}
        onPress={() => navigation.navigate('FileUpload')}
        activeOpacity={0.8}
      >
        <View style={styles.featureRow}>
          <View style={styles.featureLeft}>
            <Text style={styles.featureIcon}>📁</Text>
            <View>
              <Text style={styles.featureTitle}>Upload File</Text>
              <Text style={styles.featureSub}>Upload foto, video, dan dokumen</Text>
            </View>
          </View>
          <Text style={styles.chevron}>›</Text>
        </View>
      </TouchableOpacity>

      {/* Consent */}
      <TouchableOpacity
        style={styles.featureCard}
        onPress={() => navigation.navigate('Consent')}
        activeOpacity={0.8}
      >
        <View style={styles.featureRow}>
          <View style={styles.featureLeft}>
            <Text style={styles.featureIcon}>✋</Text>
            <View>
              <Text style={styles.featureTitle}>Permintaan Akses</Text>
              <Text style={styles.featureSub}>
                {pendingConsents.length > 0
                  ? `${pendingConsents.length} permintaan menunggu`
                  : 'Kelola izin akses dari admin'}
              </Text>
            </View>
          </View>
          <Text style={styles.chevron}>›</Text>
        </View>
      </TouchableOpacity>

      {/* Screen Share */}
      <TouchableOpacity
        style={styles.featureCard}
        onPress={() => navigation.navigate('ScreenShare')}
        activeOpacity={0.8}
      >
        <View style={styles.featureRow}>
          <View style={styles.featureLeft}>
            <Text style={styles.featureIcon}>🖥️</Text>
            <View>
              <Text style={styles.featureTitle}>Screen Share</Text>
              <Text style={styles.featureSub}>Berbagi layar dengan admin</Text>
            </View>
          </View>
          <Text style={styles.chevron}>›</Text>
        </View>
      </TouchableOpacity>

      {/* Info privasi */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>🛡️ Informasi Privasi</Text>
        <Text style={styles.infoText}>
          Perangkat ini dikelola oleh sistem manajemen perusahaan. Seluruh aktivitas monitoring memerlukan persetujuan eksplisit dari Anda. Admin tidak dapat mengakses data Anda tanpa izin.
        </Text>
      </View>

    </ScrollView>
  )
}

// ── Status Card Component ─────────────────────────────────────────────────────
function StatusCard({ icon, label, value, color }: {
  icon: string
  label: string
  value: string
  color: string
}) {
  return (
    <View style={[statusStyles.card, { borderColor: color + '40' }]}>
      <Text style={statusStyles.icon}>{icon}</Text>
      <Text style={statusStyles.label}>{label}</Text>
      <Text style={[statusStyles.value, { color }]}>{value}</Text>
    </View>
  )
}

const statusStyles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: '#1e293b',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  icon: { fontSize: 20 },
  label: { fontSize: 11, color: '#64748b' },
  value: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
})

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  content: { padding: 20, paddingBottom: 40, gap: 12 },

  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  greeting: { fontSize: 20, fontWeight: '700', color: '#f1f5f9' },
  subGreeting: { fontSize: 13, color: '#64748b', marginTop: 2 },
  logoutBtn: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  logoutText: { color: '#94a3b8', fontSize: 13 },

  // Status row
  statusRow: { flexDirection: 'row', gap: 12 },

  // Alert
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#422006',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#92400e',
    gap: 12,
  },
  alertIcon: { fontSize: 24 },
  alertTitle: { color: '#fbbf24', fontWeight: '600', fontSize: 14 },
  alertSub: { color: '#d97706', fontSize: 12, marginTop: 2 },
  alertChevron: { color: '#fbbf24', fontSize: 22 },

  // Section label
  sectionLabel: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 4,
  },

  // Feature cards
  featureCard: {
    backgroundColor: '#1e293b',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  featureLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  featureIcon: { fontSize: 24 },
  featureTitle: { color: '#f1f5f9', fontWeight: '600', fontSize: 14 },
  featureSub: { color: '#64748b', fontSize: 12, marginTop: 2 },
  chevron: { color: '#475569', fontSize: 22 },

  // Info
  infoCard: {
    backgroundColor: '#0c1a2e',
    borderRadius: 14,
    padding: 16,
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#1e3a5f',
  },
  infoTitle: { color: '#60a5fa', fontWeight: '600', fontSize: 13, marginBottom: 8 },
  infoText: { color: '#475569', fontSize: 12, lineHeight: 18 },
})
