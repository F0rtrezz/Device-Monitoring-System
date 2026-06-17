import { useEffect, useRef, useState, useCallback } from 'react'
import axios from 'axios'
import { io, Socket } from 'socket.io-client'
import {
  Monitor, Users, Wifi, WifiOff, MapPin, FileText,
  Activity, LogOut, Shield, Eye, RefreshCw, Download,
  Clock, CheckCircle, XCircle, AlertCircle, Image, Video,
  File, Trash2, Camera, Settings
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

type Device = { id: string; name: string; status: string; lastSeenAt: string | null; ownerUser: { id: string; username: string } }
type AuditLog = { id: string; action: string; createdAt: string; adminUser: { username: string }; device: { name: string }; meta: any }
type UserFile = { id: string; category: string; filename: string; mimeType: string | null; size: number | null; createdAt: string }
type Location = { id: string; lat: number; lng: number; accuracy: number | null; createdAt: string }
type Stats = { totalUsers: number; totalDevices: number; onlineDevices: number; pendingConsents: number; recentLogs: number }
type Tab = 'overview' | 'devices' | 'screen' | 'camera' | 'files' | 'locations' | 'logs' | 'settings'

const token = () => localStorage.getItem('token') ?? ''
const api = axios.create({ baseURL: '/api/v1', headers: { get Authorization() { return `Bearer ${token()}` } } })

function StatCard({ icon: Icon, label, value, color }: { icon: any; label: string; value: number | string; color: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className={`inline-flex rounded-xl p-2 ${color}`}><Icon size={20} className="text-white" /></div>
      <div className="mt-3 text-2xl font-bold">{value}</div>
      <div className="text-sm text-slate-500">{label}</div>
    </div>
  )
}

function Badge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ONLINE: 'bg-emerald-100 text-emerald-700',
    OFFLINE: 'bg-slate-100 text-slate-500',
    PENDING: 'bg-amber-100 text-amber-700',
    ALLOW: 'bg-emerald-100 text-emerald-700',
    DENY: 'bg-rose-100 text-rose-700',
  }
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${map[status] ?? 'bg-slate-100 text-slate-600'}`}>{status}</span>
}

// ── Screen Viewer ─────────────────────────────────────────────────────────────
// TURN server diperlukan agar WebRTC bisa bekerja melewati NAT (emulator virtual network)
const ADMIN_ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    {
      urls: [
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turn:openrelay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
}

function ScreenViewer({ device, adminId, socket }: { device: Device; adminId: string; socket: Socket | null }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const targetDeviceIdRef = useRef<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'requesting' | 'waiting' | 'streaming' | 'denied'>('idle')
  const [log, setLog] = useState<string[]>([])

  const addLog = (msg: string) => setLog(p => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...p.slice(0, 14)])

  const requestScreen = useCallback(async () => {
    setStatus('requesting')
    addLog('Sending screen share request...')
    try {
      const { data } = await api.post('/consents/request', { deviceId: device.id, type: 'SCREEN_SHARE' })
      setStatus('waiting')
      addLog(`Consent sent: ${data.consent.id.slice(0, 8)}`)
    } catch (e: any) {
      setStatus('idle')
      addLog(`Error: ${e?.response?.data?.message ?? e.message}`)
    }
  }, [device.id])

  const stopScreen = useCallback(() => {
    pcRef.current?.close()
    pcRef.current = null
    targetDeviceIdRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    if (socket) socket.emit('screen:stopped', { adminId })
    setStatus('idle')
    addLog('Session stopped')
  }, [socket, adminId])

  useEffect(() => {
    if (!socket) return

    const onApproved = ({ deviceId }: any) => {
      if (deviceId !== device.id) return
      // Tutup PC lama jika ada (guard double-fire)
      if (pcRef.current) { pcRef.current.close(); pcRef.current = null }

      addLog('Consent approved, setting up WebRTC...')
      setStatus('streaming')

      const pc = new RTCPeerConnection(ADMIN_ICE_SERVERS)
      pcRef.current = pc
      targetDeviceIdRef.current = deviceId

      pc.ontrack = (e) => {
        addLog(`Track received! (${e.track.kind})`)
        if (videoRef.current) videoRef.current.srcObject = e.streams[0]
      }

      pc.oniceconnectionstatechange = () => addLog(`ICE: ${pc.iceConnectionState}`)
      pc.onconnectionstatechange = () => {
        addLog(`Connection: ${pc.connectionState}`)
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          addLog('Connection lost, resetting...')
          pcRef.current?.close()
          pcRef.current = null
          targetDeviceIdRef.current = null
          setStatus('idle')
          if (videoRef.current) videoRef.current.srcObject = null
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) socket.emit('webrtc:ice:admin', { deviceId, candidate: e.candidate })
      }

      addLog('PC ready, signaling device to send offer...')
      socket.emit('webrtc:ready', { deviceId })
    }

    // webrtc:offer — didaftarkan sekali di sini (BUKAN di dalam onApproved)
    const onOffer = async ({ offer, deviceId }: any) => {
      const pc = pcRef.current
      if (!pc || deviceId !== targetDeviceIdRef.current) return
      // Guard: hanya proses jika state masih "have-remote-offer" belum diproses
      if (pc.signalingState !== 'stable') {
        addLog(`Offer diabaikan (state: ${pc.signalingState})`)
        return
      }
      try {
        addLog('Offer received, creating answer...')
        await pc.setRemoteDescription(offer)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        socket.emit('webrtc:answer', { deviceId, answer })
        addLog('Answer sent')
      } catch (err: any) {
        addLog(`Answer error: ${err?.message}`)
      }
    }

    const onIce = ({ candidate }: any) => {
      pcRef.current?.addIceCandidate(candidate).catch(() => {})
    }

    // Device memberi tahu stream siap — kirim webrtc:ready lagi sebagai konfirmasi
    const onDeviceReady = ({ deviceId: dId }: any) => {
      if (dId !== device.id) return
      addLog('Device stream ready, confirming webrtc:ready...')
      if (pcRef.current) socket.emit('webrtc:ready', { deviceId: dId })
    }

    const onDenied = () => { setStatus('denied'); addLog('Request denied by user') }
    const onStopped = () => { stopScreen(); addLog('Device stopped sharing') }

    socket.on('screen:approved',   onApproved)
    socket.on('screen:denied',     onDenied)
    socket.on('screen:stopped',    onStopped)
    socket.on('screen:device-ready', onDeviceReady)
    socket.on('webrtc:offer',      onOffer)
    socket.on('webrtc:ice',        onIce)

    return () => {
      socket.off('screen:approved',   onApproved)
      socket.off('screen:denied',     onDenied)
      socket.off('screen:stopped',    onStopped)
      socket.off('screen:device-ready', onDeviceReady)
      socket.off('webrtc:offer',      onOffer)
      socket.off('webrtc:ice',        onIce)
    }
  }, [socket, device.id, stopScreen])

  return (
    <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 p-4">
        <div className="flex items-center gap-2">
          <Monitor size={16} /><span className="font-medium">{device.name}</span><Badge status={device.status} />
        </div>
        <div className="flex gap-2">
          {(status === 'idle' || status === 'denied') && (
            <button onClick={requestScreen} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700">
              <Eye size={14} /> Request Screen
            </button>
          )}
          {status === 'streaming' && (
            <button onClick={stopScreen} className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-sm text-white">
              <XCircle size={14} /> Stop
            </button>
          )}
        </div>
      </div>
      <div className="aspect-video bg-slate-950 flex items-center justify-center">
        {status === 'streaming'
          ? <video ref={videoRef} autoPlay playsInline className="h-full w-full object-contain" />
          : <div className="text-center text-slate-500">
              {status === 'idle' && <><Monitor size={40} className="mx-auto mb-2 opacity-30" /><p className="text-sm">Klik "Request Screen"</p></>}
              {status === 'requesting' && <><RefreshCw size={40} className="mx-auto mb-2 animate-spin opacity-50" /><p className="text-sm">Mengirim...</p></>}
              {status === 'waiting' && <><AlertCircle size={40} className="mx-auto mb-2 text-amber-400" /><p className="text-sm">Menunggu persetujuan...</p></>}
              {status === 'denied' && <><XCircle size={40} className="mx-auto mb-2 text-rose-400" /><p className="text-sm text-rose-400">Ditolak</p></>}
            </div>
        }
      </div>
      {log.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
          <p className="text-xs font-mono text-slate-400 mb-1">Debug Log</p>
          {log.map((l, i) => <p key={i} className="text-xs font-mono text-slate-500">{l}</p>)}
        </div>
      )}
    </div>
  )
}

// ── Camera Viewer ─────────────────────────────────────────────────────────────
function CameraViewer({ device, adminId, socket }: { device: Device; adminId: string; socket: Socket | null }) {
  const imgRef = useRef<HTMLImageElement>(null)
  const [active, setActive] = useState(false)
  const [lastFrame, setLastFrame] = useState<string | null>(null)

  const requestCamera = useCallback(async () => {
    try {
      await api.post('/admin/camera/request', { deviceId: device.id })
      setActive(true)
    } catch (e) { console.error(e) }
  }, [device.id])

  const stopCamera = useCallback(() => {
    if (socket) socket.emit('camera:stopped', { adminId })
    setActive(false)
    setLastFrame(null)
  }, [socket, adminId])

  useEffect(() => {
    if (!socket) return
    const onFrame = ({ frame }: { frame: string }) => {
      setLastFrame(frame)
      if (imgRef.current) imgRef.current.src = `data:image/jpeg;base64,${frame}`
    }
    const onStopped = () => { setActive(false); setLastFrame(null) }
    socket.on('camera:frame', onFrame)
    socket.on('camera:stopped', onStopped)
    return () => { socket.off('camera:frame', onFrame); socket.off('camera:stopped', onStopped) }
  }, [socket])

  return (
    <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 p-4">
        <div className="flex items-center gap-2"><Camera size={16} /><span className="font-medium">{device.name} — Camera</span></div>
        {!active
          ? <button onClick={requestCamera} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-sm text-white"><Camera size={14} /> Start Camera</button>
          : <button onClick={stopCamera} className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-sm text-white"><XCircle size={14} /> Stop</button>
        }
      </div>
      <div className="aspect-video bg-slate-950 flex items-center justify-center">
        {lastFrame
          ? <img ref={imgRef} className="h-full w-full object-contain" alt="camera feed" />
          : <div className="text-center text-slate-500"><Camera size={40} className="mx-auto mb-2 opacity-30" /><p className="text-sm">{active ? 'Menunggu frame...' : 'Klik "Start Camera"'}</p></div>
        }
      </div>
    </div>
  )
}

// ── Delete Confirm Modal ──────────────────────────────────────────────────────
function ConfirmModal({ title, message, onConfirm, onCancel }: { title: string; message: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="mx-4 w-full max-w-sm rounded-2xl bg-white p-6 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <h3 className="font-semibold text-lg mb-2">{title}</h3>
        <p className="text-sm text-slate-500 mb-6">{message}</p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-sm">Batal</button>
          <button onClick={onConfirm} className="flex-1 rounded-xl bg-rose-600 py-2 text-sm text-white">Hapus</button>
        </div>
      </div>
    </div>
  )
}

// ── Location Map ──────────────────────────────────────────────────────────────
function LocationMap({ locations }: { locations: Location[] }) {
  if (!locations.length) return (
    <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
      <div className="text-center text-slate-400"><MapPin size={32} className="mx-auto mb-2 opacity-40" /><p className="text-sm">Belum ada data lokasi</p></div>
    </div>
  )
  const latest = locations[0]
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
      <div className="border-b border-slate-200 dark:border-slate-800 p-3 text-sm flex justify-between">
        <span className="font-medium flex items-center gap-1.5"><MapPin size={14} /> Live Location</span>
        <span className="text-slate-500">{latest.lat.toFixed(5)}, {latest.lng.toFixed(5)}</span>
      </div>
      <iframe src={`https://maps.google.com/maps?q=${latest.lat},${latest.lng}&z=15&output=embed`} className="h-72 w-full" loading="lazy" title="Map" />
      <div className="p-3"><p className="text-xs text-slate-500">Total: {locations.length} titik</p></div>
    </div>
  )
}

// ── Main Dashboard ────────────────────────────────────────────────────────────
export default function AdminDashboardPage() {
  const nav = useNavigate()
  const [tab, setTab] = useState<Tab>('overview')
  const [stats, setStats] = useState<Stats | null>(null)
  const [devices, setDevices] = useState<Device[]>([])
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [selectedDevice, setSelectedDevice] = useState<Device | null>(null)
  const [files, setFiles] = useState<UserFile[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [socket, setSocket] = useState<Socket | null>(null)
  const [deleteModal, setDeleteModal] = useState<{ type: 'file' | 'device'; id: string; name: string } | null>(null)
  const [retention, setRetention] = useState(50)
  const [adminId] = useState(() => { try { return JSON.parse(atob(token().split('.')[1])).sub } catch { return '' } })

  useEffect(() => {
    const s = io({ auth: { token: token() } })
    s.emit('admin:register', { adminId })
    setSocket(s)

    s.on('device:online', ({ deviceId }: any) => setDevices(d => d.map(x => x.id === deviceId ? { ...x, status: 'ONLINE' } : x)))
    s.on('device:offline', ({ deviceId }: any) => setDevices(d => d.map(x => x.id === deviceId ? { ...x, status: 'OFFLINE' } : x)))
    s.on('location:update', ({ deviceId, lat, lng, accuracy }: any) => {
      setSelectedDevice(prev => {
        if (prev?.id === deviceId) {
          setLocations(locs => [{ id: Date.now().toString(), lat, lng, accuracy, createdAt: new Date().toISOString() }, ...locs.slice(0, 99)])
        }
        return prev
      })
    })
    return () => { s.disconnect() }
  }, [adminId])

  const fetchAll = useCallback(async () => {
    const [s, d, l] = await Promise.all([api.get('/admin/stats'), api.get('/devices'), api.get('/admin/audit-logs')])
    setStats(s.data); setDevices(d.data.devices); setLogs(l.data.items)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  useEffect(() => {
    api.get('/admin/settings/retention').then(r => setRetention(r.data.retentionMinutes)).catch(() => {})
  }, [])

  const selectDevice = useCallback(async (device: Device) => {
    setSelectedDevice(device)
    const uid = device.ownerUser.id
    const [f, l] = await Promise.all([api.get(`/admin/users/${uid}/files`), api.get(`/admin/users/${uid}/locations`)])
    setFiles(f.data.items); setLocations(l.data.items)
  }, [])

  const deleteFile = async (fileId: string) => {
    await api.delete(`/admin/files/${fileId}`)
    setFiles(prev => prev.filter(f => f.id !== fileId))
    setDeleteModal(null)
  }

  const deleteDevice = async (deviceId: string) => {
    await api.delete(`/admin/devices/${deviceId}`)
    setDevices(prev => prev.filter(d => d.id !== deviceId))
    if (selectedDevice?.id === deviceId) setSelectedDevice(null)
    setDeleteModal(null)
    fetchAll()
  }

  const saveRetention = async () => {
    await api.post('/admin/settings/retention', { minutes: retention })
    alert('Tersimpan!')
  }

  const logout = () => { localStorage.removeItem('token'); nav('/login') }

  const TABS: { id: Tab; label: string; icon: any }[] = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'devices', label: 'Devices', icon: Monitor },
    { id: 'screen', label: 'Screen', icon: Eye },
    { id: 'camera', label: 'Camera', icon: Camera },
    { id: 'files', label: 'Files', icon: FileText },
    { id: 'locations', label: 'Lokasi', icon: MapPin },
    { id: 'logs', label: 'Audit Logs', icon: Shield },
    { id: 'settings', label: 'Settings', icon: Settings },
  ]

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {deleteModal && (
        <ConfirmModal
          title={`Hapus ${deleteModal.type === 'file' ? 'File' : 'Device'}?`}
          message={`"${deleteModal.name}" akan dihapus permanen.`}
          onConfirm={() => deleteModal.type === 'file' ? deleteFile(deleteModal.id) : deleteDevice(deleteModal.id)}
          onCancel={() => setDeleteModal(null)}
        />
      )}

      <nav className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-2"><Shield size={20} className="text-indigo-600" /><span className="font-semibold">Device Management</span><span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700">ADMIN</span></div>
          <button onClick={logout} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"><LogOut size={14} /> Logout</button>
        </div>
      </nav>

      <div className="mx-auto max-w-7xl px-6 py-6">
        <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${tab === t.id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'}`}>
              <t.icon size={14} />{t.label}
            </button>
          ))}
        </div>

        {/* Overview */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard icon={Users} label="Total Users" value={stats?.totalUsers ?? '-'} color="bg-blue-500" />
              <StatCard icon={Monitor} label="Total Devices" value={stats?.totalDevices ?? '-'} color="bg-indigo-500" />
              <StatCard icon={Wifi} label="Online" value={stats?.onlineDevices ?? '-'} color="bg-emerald-500" />
              <StatCard icon={AlertCircle} label="Pending Consents" value={stats?.pendingConsents ?? '-'} color="bg-amber-500" />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">Device Status</h2>
                <button onClick={fetchAll} className="text-sm text-indigo-600 flex items-center gap-1"><RefreshCw size={12} /> Refresh</button>
              </div>
              {devices.map(d => (
                <div key={d.id} onClick={() => { selectDevice(d); setTab('devices') }}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 mb-2 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <div className="flex items-center gap-3">
                    {d.status === 'ONLINE' ? <Wifi size={16} className="text-emerald-500" /> : <WifiOff size={16} className="text-slate-400" />}
                    <div><div className="text-sm font-medium">{d.name}</div><div className="text-xs text-slate-500">@{d.ownerUser.username}</div></div>
                  </div>
                  <Badge status={d.status} />
                </div>
              ))}
              {!devices.length && <p className="text-sm text-slate-400 py-4 text-center">Belum ada device terdaftar</p>}
            </div>
          </div>
        )}

        {/* Devices */}
        {tab === 'devices' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 dark:border-slate-800 p-4 font-semibold">Daftar Device</div>
              {devices.map(d => (
                <div key={d.id} className={`flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 ${selectedDevice?.id === d.id ? 'bg-indigo-50 dark:bg-indigo-900/20' : ''}`}
                  onClick={() => selectDevice(d)}>
                  <div><div className="text-sm font-medium">{d.name}</div><div className="text-xs text-slate-500">@{d.ownerUser.username}</div></div>
                  <div className="flex items-center gap-2">
                    <Badge status={d.status} />
                    <button onClick={e => { e.stopPropagation(); setDeleteModal({ type: 'device', id: d.id, name: d.name }) }}
                      className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-900/20 text-slate-400 hover:text-rose-500">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {selectedDevice ? (
              <div className="col-span-2 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="font-semibold mb-3">Detail Device</h3>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><span className="text-slate-500">Name:</span> <span className="font-medium">{selectedDevice.name}</span></div>
                    <div><span className="text-slate-500">Status:</span> <Badge status={selectedDevice.status} /></div>
                    <div><span className="text-slate-500">Owner:</span> <span>@{selectedDevice.ownerUser.username}</span></div>
                    <div><span className="text-slate-500">Last seen:</span> <span>{selectedDevice.lastSeenAt ? new Date(selectedDevice.lastSeenAt).toLocaleString() : '-'}</span></div>
                  </div>
                  <div className="mt-4 flex gap-2 flex-wrap">
                    <button onClick={() => setTab('screen')} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-sm text-white"><Eye size={14} /> Screen</button>
                    <button onClick={() => setTab('camera')} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-sm text-white"><Camera size={14} /> Camera</button>
                    <button onClick={() => setTab('locations')} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm dark:border-slate-700"><MapPin size={14} /> Lokasi</button>
                    <button onClick={() => setTab('files')} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm dark:border-slate-700"><FileText size={14} /> Files</button>
                  </div>
                </div>
                <LocationMap locations={locations} />
              </div>
            ) : (
              <div className="col-span-2 flex items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12">
                <div className="text-center text-slate-400"><Monitor size={40} className="mx-auto mb-2 opacity-30" /><p>Pilih device</p></div>
              </div>
            )}
          </div>
        )}

        {/* Screen Share */}
        {tab === 'screen' && (
          <div className="space-y-4">
            {devices.filter(d => d.status === 'ONLINE').map(d => <ScreenViewer key={d.id} device={d} adminId={adminId} socket={socket} />)}
            {!devices.filter(d => d.status === 'ONLINE').length && (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-slate-400">
                <WifiOff size={40} className="mx-auto mb-2 opacity-30" /><p>Tidak ada device online</p>
              </div>
            )}
          </div>
        )}

        {/* Camera */}
        {tab === 'camera' && (
          <div className="space-y-4">
            {devices.filter(d => d.status === 'ONLINE').map(d => <CameraViewer key={d.id} device={d} adminId={adminId} socket={socket} />)}
            {!devices.filter(d => d.status === 'ONLINE').length && (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-slate-400">
                <Camera size={40} className="mx-auto mb-2 opacity-30" /><p>Tidak ada device online</p>
              </div>
            )}
          </div>
        )}

        {/* Files */}
        {tab === 'files' && (
          <div className="space-y-4">
            <div className="flex gap-2 overflow-x-auto">
              {devices.map(d => (
                <button key={d.id} onClick={() => selectDevice(d)}
                  className={`rounded-xl px-3 py-1.5 text-sm font-medium whitespace-nowrap border ${selectedDevice?.id === d.id ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700'}`}>
                  {d.name}
                </button>
              ))}
            </div>
            {selectedDevice ? (
              <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-200 dark:border-slate-800 p-4 font-semibold">Files — {selectedDevice.name} ({files.length})</div>
                {!files.length ? (
                  <div className="p-8 text-center text-slate-400"><FileText size={32} className="mx-auto mb-2 opacity-30" /><p className="text-sm">Belum ada file</p></div>
                ) : files.map(f => (
                  <div key={f.id} className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                      {f.category === 'GAMBAR' ? <Image size={16} className="text-blue-500" /> : f.category === 'VIDEO' ? <Video size={16} className="text-purple-500" /> : <File size={16} className="text-orange-500" />}
                      <div>
                        <div className="text-sm font-medium">{f.filename}</div>
                        <div className="text-xs text-slate-500">{f.category} · {f.size ? `${(f.size / 1024).toFixed(1)} KB` : '-'} · {new Date(f.createdAt).toLocaleString()}</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => { const uid = selectedDevice.ownerUser.id; api.get(`/admin/users/${uid}/files/${f.id}/download`, { responseType: 'blob' }).then(r => { const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href = url; a.download = f.filename; a.click(); URL.revokeObjectURL(url) }) }}
                        className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 hover:bg-slate-50"><Download size={12} /></button>
                      <button onClick={() => setDeleteModal({ type: 'file', id: f.id, name: f.filename })}
                        className="flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-xs text-rose-500 hover:bg-rose-50"><Trash2 size={12} /></button>
                    </div>
                  </div>
                ))}
              </div>
            ) : <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-slate-400"><p>Pilih device di atas</p></div>}
          </div>
        )}

        {/* Locations */}
        {tab === 'locations' && (
          <div className="space-y-4">
            <div className="flex gap-2 overflow-x-auto">
              {devices.map(d => (
                <button key={d.id} onClick={() => selectDevice(d)}
                  className={`rounded-xl px-3 py-1.5 text-sm font-medium whitespace-nowrap border ${selectedDevice?.id === d.id ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700'}`}>
                  {d.name}
                </button>
              ))}
            </div>
            {selectedDevice ? (
              <>
                <LocationMap locations={locations} />
                <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-200 dark:border-slate-800 p-4 font-semibold">History ({locations.length})</div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {locations.map(l => (
                      <div key={l.id} className="flex items-center justify-between px-4 py-2 text-sm">
                        <div className="flex items-center gap-2"><MapPin size={12} className="text-indigo-500" />{l.lat.toFixed(5)}, {l.lng.toFixed(5)}</div>
                        <span className="text-xs text-slate-500"><Clock size={10} className="inline mr-1" />{new Date(l.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-slate-400"><p>Pilih device di atas</p></div>}
          </div>
        )}

        {/* Audit Logs */}
        {tab === 'logs' && (
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 dark:border-slate-800 p-4 font-semibold flex items-center gap-2"><Shield size={16} /> Audit Logs</div>
            {logs.map(l => (
              <div key={l.id} className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {l.action.includes('STARTED') ? <CheckCircle size={14} className="text-emerald-500" /> : l.action.includes('STOPPED') ? <XCircle size={14} className="text-rose-500" /> : <AlertCircle size={14} className="text-amber-500" />}
                    <span className="text-sm font-medium">{l.action}</span>
                  </div>
                  <span className="text-xs text-slate-500">{new Date(l.createdAt).toLocaleString()}</span>
                </div>
                <div className="mt-1 text-xs text-slate-500">Admin: @{l.adminUser?.username} · Device: {l.device?.name}</div>
              </div>
            ))}
            {!logs.length && <p className="p-8 text-center text-sm text-slate-400">Belum ada log</p>}
          </div>
        )}

        {/* Settings */}
        {tab === 'settings' && (
          <div className="space-y-4 max-w-lg">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-semibold mb-4 flex items-center gap-2"><Settings size={16} /> Log Retention</h2>
              <p className="text-sm text-slate-500 mb-4">Logs lebih dari waktu ini akan otomatis dihapus setiap 10 menit.</p>
              <div className="flex items-center gap-3">
                <input type="number" value={retention} onChange={e => setRetention(Number(e.target.value))} min={1} max={10080}
                  className="w-32 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm" />
                <span className="text-sm text-slate-500">menit</span>
                <button onClick={saveRetention} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm text-white">Simpan</button>
              </div>
              <p className="text-xs text-slate-400 mt-2">Default: 50 menit · Max: 10080 menit (7 hari)</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}