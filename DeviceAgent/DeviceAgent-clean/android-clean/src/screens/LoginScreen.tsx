import React, { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native'
import DeviceInfo from 'react-native-device-info'
import { authApi, deviceApi, BASE_URL } from '../services/api'
import { useAppStore } from '../store/appStore'

// ─────────────────────────────────────────────────────────────────────────────
// LoginScreen
// - Login ke server
// - Auto register device setelah login berhasil
// ─────────────────────────────────────────────────────────────────────────────
export default function LoginScreen() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const { setUser, setAccessToken, setDevice } = useAppStore()

  async function handleLogin() {
    const trimmedUser = username.trim()
    const trimmedPass = password.trim()

    if (!trimmedUser || !trimmedPass) {
      Alert.alert('Peringatan', 'Username dan password wajib diisi.')
      return
    }

    setLoading(true)
    try {
      // 1. Login
      const { data } = await authApi.login(trimmedUser, trimmedPass)
      setAccessToken(data.accessToken)
      setUser(data.user)

      // 2. Auto register device (atau ambil device yang sudah ada)
      const deviceName = await buildDeviceName()
      await registerOrFetchDevice(deviceName)

    } catch (err: any) {
      let message: string
      if (err?.response?.data?.message) {
        // Server merespons dengan pesan error
        message = err.response.data.message
      } else if (err?.code === 'ECONNABORTED' || err?.message?.includes('timeout')) {
        message = 'Koneksi timeout. Pastikan server sedang berjalan.'
      } else if (!err?.response) {
        message = `Tidak dapat terhubung ke server.\nPastikan device terhubung ke jaringan yang sama dengan server.\n(URL: ${BASE_URL})`
      } else {
        message = 'Terjadi kesalahan. Silakan coba lagi.'
      }
      Alert.alert('Login Gagal', message)
    } finally {
      setLoading(false)
    }
  }

  async function buildDeviceName(): Promise<string> {
    try {
      const name = await DeviceInfo.getDeviceName()
      const model = await DeviceInfo.getModel()
      return `${name} (${model})`
    } catch {
      return 'Android Device'
    }
  }

  async function registerOrFetchDevice(name: string) {
    try {
      const { data } = await deviceApi.register(name)
      setDevice(data.device)
    } catch {
      // Device mungkin sudah terdaftar, ambil yang sudah ada
      try {
        const { data } = await deviceApi.me()
        setDevice(data.device)
      } catch (err) {
        console.warn('[login] could not fetch device:', err)
      }
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.iconBg}>
              <Text style={styles.iconEmoji}>🛡️</Text>
            </View>
            <Text style={styles.title}>Device Agent</Text>
            <Text style={styles.subtitle}>Company Device Management</Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Username</Text>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={setUsername}
                placeholder="Masukkan username"
                placeholderTextColor="#475569"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Masukkan password"
                placeholderTextColor="#475569"
                secureTextEntry
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
            </View>

            <TouchableOpacity
              style={[styles.loginBtn, loading && styles.loginBtnDisabled]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.loginBtnText}>Masuk</Text>
              }
            </TouchableOpacity>
          </View>

          {/* Info */}
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>
              🔒 Perangkat ini dikelola oleh perusahaan. Seluruh aktivitas monitoring memerlukan persetujuan Anda.
            </Text>
          </View>

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 20,
    padding: 28,
    borderWidth: 1,
    borderColor: '#334155',
  },

  // Header
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  iconBg: {
    width: 68,
    height: 68,
    borderRadius: 18,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  iconEmoji: { fontSize: 34 },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    color: '#64748b',
  },

  // Form
  form: { gap: 16 },
  field: { gap: 6 },
  label: {
    fontSize: 13,
    color: '#94a3b8',
    fontWeight: '500',
  },
  input: {
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 15,
    color: '#f1f5f9',
  },
  loginBtn: {
    backgroundColor: '#4f46e5',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  loginBtnDisabled: { opacity: 0.6 },
  loginBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },

  // Info
  infoBox: {
    marginTop: 24,
    padding: 14,
    backgroundColor: '#0f172a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e3a5f',
  },
  infoText: {
    fontSize: 12,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 18,
  },
})
