import axios, { AxiosError } from 'axios'
import AsyncStorage from '@react-native-async-storage/async-storage'

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG
// Ganti BASE_URL sesuai environment:
//   Emulator Android  : http://10.0.2.2:4000
//   Device fisik      : http://192.168.x.x:4000  (IP komputer server)
//   Production        : https://api.domain.com
// ─────────────────────────────────────────────────────────────────────────────
export const BASE_URL = 'http://10.0.2.2:4000'

// Endpoints yang tidak boleh di-intercept untuk refresh (mencegah deadlock)
const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh']
function isAuthEndpoint(url?: string): boolean {
  return AUTH_ENDPOINTS.some((e) => url?.includes(e))
}

// ── Axios Instance ────────────────────────────────────────────────────────────
const api = axios.create({
  baseURL: `${BASE_URL}/api/v1`,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

// ── Request Interceptor — auto attach access token ────────────────────────────
api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('accessToken')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// ── Response Interceptor — auto refresh on 401 ───────────────────────────────
// Catatan: interceptor ini TIDAK berjalan untuk endpoint auth (/login, /refresh, dll.)
// untuk mencegah deadlock saat refresh token tidak valid.

let isRefreshing = false
let failedQueue: Array<{
  resolve: (token: string) => void
  reject: (err: unknown) => void
}> = []

function processQueue(error: unknown, token: string | null) {
  failedQueue.forEach((p) => {
    if (error) p.reject(error)
    else p.resolve(token!)
  })
  failedQueue = []
}

api.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const originalRequest = err.config as any

    // Jangan intercept endpoint auth — langsung lempar error ke caller
    if (isAuthEndpoint(originalRequest?.url)) {
      return Promise.reject(err)
    }

    if (err.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        // Antri request yang gagal, tunggu refresh selesai
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`
          return api(originalRequest)
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        const refreshToken = await AsyncStorage.getItem('refreshToken')
        if (!refreshToken) {
          // Tidak ada refresh token — lempar error langsung
          throw new Error('No refresh token stored')
        }

        const res = await api.post('/auth/refresh', { refreshToken })
        const newAccessToken: string = res.data.accessToken
        const newRefreshToken: string = res.data.refreshToken

        await AsyncStorage.setItem('accessToken', newAccessToken)
        if (newRefreshToken) {
          await AsyncStorage.setItem('refreshToken', newRefreshToken)
        }

        processQueue(null, newAccessToken)
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
        return api(originalRequest)
      } catch (refreshErr) {
        processQueue(refreshErr, null)
        // Hapus semua token — user perlu login ulang
        await AsyncStorage.multiRemove(['accessToken', 'refreshToken', 'user', 'device', 'captureSessionId'])
        return Promise.reject(refreshErr)
      } finally {
        isRefreshing = false
      }
    }

    return Promise.reject(err)
  }
)

// ── Auth API ──────────────────────────────────────────────────────────────────
export const authApi = {
  login: async (username: string, password: string) => {
    const res = await api.post<{ accessToken: string; refreshToken: string; user: any }>(
      '/auth/login',
      { username, password }
    )
    // Simpan kedua token ke AsyncStorage
    await AsyncStorage.setItem('accessToken', res.data.accessToken)
    if (res.data.refreshToken) {
      await AsyncStorage.setItem('refreshToken', res.data.refreshToken)
    }
    return res
  },

  me: () =>
    api.get<{ user: any }>('/auth/me'),

  logout: async () => {
    const res = await api.post('/auth/logout').catch(() => null)
    await AsyncStorage.multiRemove(['accessToken', 'refreshToken'])
    return res
  },
}

// ── Device API ────────────────────────────────────────────────────────────────
export const deviceApi = {
  register: (name: string) =>
    api.post<{ device: any }>('/devices/register', { name }),

  me: () =>
    api.get<{ device: any }>('/devices/me'),

  updateStatus: (deviceId: string, status: 'ONLINE' | 'OFFLINE') =>
    api.patch(`/devices/${deviceId}/status`, { status }),
}

// ── Consent API ───────────────────────────────────────────────────────────────
export const consentApi = {
  pending: () =>
    api.get<{ items: any[] }>('/consents/pending'),

  decide: (consentId: string, decision: 'ALLOW' | 'DENY') =>
    api.post(`/consents/${consentId}/decide`, { decision }),
}

// ── Capture / Location / File API ─────────────────────────────────────────────
export const captureApi = {
  activate: () =>
    api.post<{ captureSession: any }>('/user/capture/activate', {}),

  ingestLocation: (captureSessionId: string, lat: number, lng: number, accuracy?: number) =>
    api.post('/user/locations/ingest', { captureSessionId, lat, lng, accuracy }),

  ingestFile: (captureSessionId: string, category: string, file: {
    uri: string
    type: string
    name: string
  }) => {
    const form = new FormData()
    form.append('captureSessionId', captureSessionId)
    form.append('category', category)
    form.append('file', file as any)
    return api.post('/user/files/ingest', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    })
  },
}

export default api
