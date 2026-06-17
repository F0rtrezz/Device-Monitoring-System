import { io, Socket } from 'socket.io-client'
import { BASE_URL } from './api'

// ─────────────────────────────────────────────────────────────────────────────
// Singleton socket — satu koneksi untuk seluruh app
// ─────────────────────────────────────────────────────────────────────────────
let socket: Socket | null = null
let registeredDeviceId: string | null = null

export function getSocket(): Socket {
  if (!socket) {
    socket = io(BASE_URL, {
      transports: ['websocket'],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
    })

    socket.on('connect', () => {
      console.log('[socket] connected:', socket?.id)
      // Re-register device setelah reconnect
      if (registeredDeviceId) {
        socket?.emit('device:register', { deviceId: registeredDeviceId })
        console.log('[socket] re-registered device:', registeredDeviceId)
      }
    })

    socket.on('disconnect', (reason) => {
      console.log('[socket] disconnected:', reason)
    })

    socket.on('connect_error', (err) => {
      console.log('[socket] connect_error:', err.message)
    })
  }

  return socket
}

export function connectSocket(token: string, deviceId: string): Socket {
  const s = getSocket()

  // Simpan deviceId untuk auto re-register setelah reconnect
  registeredDeviceId = deviceId
  // Update auth token setiap kali connectSocket dipanggil
  s.auth = { token }

  if (!s.connected) {
    s.connect()
  } else {
    // Sudah connect, langsung register device
    s.emit('device:register', { deviceId })
  }

  return s
}

export function updateSocketToken(token: string): void {
  if (socket) {
    socket.auth = { token }
    // Reconnect agar server pakai token terbaru
    if (socket.connected) {
      socket.disconnect()
      socket.connect()
    }
  }
}

export function disconnectSocket(): void {
  if (socket?.connected) {
    socket.disconnect()
  }
  registeredDeviceId = null
}

export function isSocketConnected(): boolean {
  return socket?.connected ?? false
}
