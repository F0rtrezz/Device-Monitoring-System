import { useEffect, useState, useCallback } from 'react'
import axios from 'axios'
import { io, Socket } from 'socket.io-client'
import { Shield, Wifi, WifiOff, MapPin, Bell, CheckCircle, XCircle, LogOut, Monitor } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

const token = () => localStorage.getItem('token') ?? ''
const api = axios.create({ baseURL: '/api/v1', headers: { get Authorization() { return `Bearer ${token()}` } } })

type Consent = { id: string; type: string; adminUser: { username: string }; requestedAt: string }
type Device = { id: string; name: string; status: string }

export default function UserDashboardPage() {
  const nav = useNavigate()
  const [device, setDevice] = useState<Device | null>(null)
  const [consents, setConsents] = useState<Consent[]>([])
  const [socket, setSocket] = useState<Socket | null>(null)
  const [screenActive, setScreenActive] = useState(false)
  const [locationWatchId, setLocationWatchId] = useState<number | null>(null)
  const [captureSessionId, setCaptureSessionId] = useState<string | null>(null)
  const [locationEnabled, setLocationEnabled] = useState(false)

  const userId = (() => { try { return JSON.parse(atob(token().split('.')[1])).sub } catch { return '' } })()

  const fetchConsents = useCallback(async () => {
    try {
      const res = await api.get('/consents/pending')
      setConsents(res.data.items)
    } catch {}
  }, [])

  // ── Init device & socket ────────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      try {
        const res = await api.get('/devices/me')
        setDevice(res.data.device)
      } catch {
        // Device belum terdaftar, register otomatis
        try {
          const res = await api.post('/devices/register', { name: `Device-${userId.slice(0, 6)}` })
          setDevice(res.data.device)
        } catch {}
      }
    }
    init()
    fetchConsents()
    const interval = setInterval(fetchConsents, 5000)
    return () => clearInterval(interval)
  }, [fetchConsents, userId])

  useEffect(() => {
    if (!device) return
    const s = io({ auth: { token: token() } })
    s.emit('device:register', { deviceId: device.id })
    setSocket(s)

    s.on('screen:request', ({ adminId, consentId }: any) => {
      console.log('screen:request received', adminId, consentId)
      fetchConsents()
    })

    return () => { s.disconnect() }
  }, [device, fetchConsents])

  // ── Consent decision ────────────────────────────────────────────────────────
  const decide = async (consentId: string, decision: 'ALLOW' | 'DENY') => {
    await api.post(`/consents/${consentId}/decide`, { decision })
    if (decision === 'ALLOW') setScreenActive(true)
    fetchConsents()
  }

  // ── Location tracking ───────────────────────────────────────────────────────
  const startLocation = async () => {
    try {
      let sid = captureSessionId
      if (!sid) {
        const res = await api.post('/user/capture/activate', {})
        sid = res.data.captureSession.id
        setCaptureSessionId(sid)
      }

      const watchId = navigator.geolocation.watchPosition(
        async (pos) => {
          const { latitude: lat, longitude: lng, accuracy } = pos.coords
          await api.post('/user/locations/ingest', { captureSessionId: sid, lat, lng, accuracy })
          if (socket && device) socket.emit('location:update', { deviceId: device.id, lat, lng, accuracy })
        },
        (err) => console.error('GPS error:', err),
        { enableHighAccuracy: true, maximumAge: 5000 }
      )
      setLocationWatchId(watchId)
      setLocationEnabled(true)
    } catch (err) {
      console.error(err)
    }
  }

  const stopLocation = () => {
    if (locationWatchId !== null) navigator.geolocation.clearWatch(locationWatchId)
    setLocationWatchId(null)
    setLocationEnabled(false)
  }

  const logout = () => {
    stopLocation()
    localStorage.removeItem('token')
    nav('/login')
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Navbar */}
      <nav className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-2">
            <Shield size={18} className="text-indigo-600" />
            <span className="font-semibold text-sm">Device Agent</span>
            {screenActive && (
              <span className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-900/40 dark:text-red-300">
                <Monitor size={10} /> Screen Sharing Aktif
              </span>
            )}
          </div>
          <button onClick={logout} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">
            <LogOut size={14} /> Logout
          </button>
        </div>
      </nav>

      <div className="mx-auto max-w-2xl px-6 py-6 space-y-4">
        {/* Device Status */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold mb-3 flex items-center gap-2"><Monitor size={16} /> Status Perangkat</h2>
          {device ? (
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">{device.name}</div>
                <div className="text-xs text-slate-500 mt-0.5">ID: {device.id.slice(0, 12)}...</div>
              </div>
              <div className="flex items-center gap-1.5 text-sm text-emerald-600">
                <Wifi size={14} /> Online
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-sm text-slate-400">
              <WifiOff size={14} /> Menghubungkan...
            </div>
          )}
        </div>

        {/* Location Tracking */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold mb-3 flex items-center gap-2"><MapPin size={16} /> Pelacakan Lokasi</h2>
          <p className="text-sm text-slate-500 mb-3">
            {locationEnabled ? 'Lokasi sedang dikirim ke server secara realtime.' : 'Aktifkan untuk mengirim lokasi ke sistem manajemen.'}
          </p>
          {locationEnabled ? (
            <button onClick={stopLocation} className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm text-white">
              <XCircle size={14} /> Stop Tracking
            </button>
          ) : (
            <button onClick={startLocation} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm text-white">
              <MapPin size={14} /> Aktifkan Lokasi
            </button>
          )}
        </div>

        {/* Consent Requests */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold mb-3 flex items-center gap-2">
            <Bell size={16} /> Permintaan Akses
            {consents.length > 0 && (
              <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-xs text-white">{consents.length}</span>
            )}
          </h2>

          {consents.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">Tidak ada permintaan akses saat ini.</p>
          ) : (
            <div className="space-y-3">
              {consents.map(c => (
                <div key={c.id} className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-900/20">
                  <div className="text-sm font-medium text-amber-800 dark:text-amber-300">
                    {c.type === 'SCREEN_SHARE' ? '🖥️ Permintaan Screen Share' : '🔧 Permintaan Remote Assistance'}
                  </div>
                  <div className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                    Dari admin: @{c.adminUser?.username} · {new Date(c.requestedAt).toLocaleString()}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => decide(c.id, 'ALLOW')}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-700">
                      <CheckCircle size={13} /> Izinkan
                    </button>
                    <button onClick={() => decide(c.id, 'DENY')}
                      className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-sm text-white hover:bg-rose-700">
                      <XCircle size={13} /> Tolak
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Info */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold mb-2 flex items-center gap-2"><Shield size={16} /> Informasi</h2>
          <p className="text-sm text-slate-500 leading-relaxed">
            Perangkat ini dikelola oleh sistem manajemen perusahaan. Seluruh aktivitas monitoring memerlukan persetujuan Anda terlebih dahulu.
            Admin tidak dapat mengakses layar Anda tanpa izin eksplisit dari Anda.
          </p>
        </div>
      </div>
    </div>
  )
}
