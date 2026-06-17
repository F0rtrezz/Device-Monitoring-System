import type { Server, Socket } from 'socket.io'

// Maps: userId/deviceId -> socketId
const deviceSockets = new Map<string, string>()
const adminSockets  = new Map<string, string>()

// ── Targeted emit helpers (exported for use in routes) ────────────────────────

export function emitToDevice(io: Server, deviceId: string, event: string, data: any): boolean {
  const sid = deviceSockets.get(deviceId)
  if (sid) {
    io.to(sid).emit(event, data)
    return true
  }
  console.warn(`[signaling] device not connected: ${deviceId}`)
  return false
}

export function emitToAdmin(io: Server, adminId: string, event: string, data: any): boolean {
  const sid = adminSockets.get(adminId)
  if (sid) {
    io.to(sid).emit(event, data)
    return true
  }
  console.warn(`[signaling] admin not connected: ${adminId}`)
  return false
}

function broadcastToAdmins(io: Server, event: string, data: any) {
  for (const [, sid] of adminSockets) {
    io.to(sid).emit(event, data)
  }
}

export function setupSignaling(io: Server) {
  io.on('connection', (socket: Socket) => {
    console.log(`[socket] connected: ${socket.id}`)

    // ── Registration ────────────────────────────────────────────────────────
    socket.on('device:register', ({ deviceId }: { deviceId: string }) => {
      deviceSockets.set(deviceId, socket.id)
      console.log(`[socket] device registered: ${deviceId}`)
      broadcastToAdmins(io, 'device:online', { deviceId })
    })

    socket.on('admin:register', ({ adminId }: { adminId: string }) => {
      adminSockets.set(adminId, socket.id)
      console.log(`[socket] admin registered: ${adminId}`)
    })

    // ── Screen Share ────────────────────────────────────────────────────────
    socket.on('screen:stopped', ({ adminId }: any) => {
      console.log(`[screen] stopped → admin=${adminId}`)
      emitToAdmin(io, adminId, 'screen:stopped', {})
    })

    // ── WebRTC Signaling ────────────────────────────────────────────────────
    socket.on('webrtc:offer', ({ adminId, offer, deviceId }: any) => {
      console.log(`[webrtc] offer: device=${deviceId} → admin=${adminId}`)
      emitToAdmin(io, adminId, 'webrtc:offer', { offer, deviceId })
    })

    socket.on('webrtc:answer', ({ deviceId, answer }: any) => {
      console.log(`[webrtc] answer → device=${deviceId}`)
      emitToDevice(io, deviceId, 'webrtc:answer', { answer })
    })

    socket.on('webrtc:ice:device', ({ adminId, candidate }: any) => {
      emitToAdmin(io, adminId, 'webrtc:ice', { candidate })
    })

    socket.on('webrtc:ice:admin', ({ deviceId, candidate }: any) => {
      emitToDevice(io, deviceId, 'webrtc:ice', { candidate })
    })

    // Admin memberi tahu device bahwa RTCPeerConnection sudah siap menerima offer
    socket.on('webrtc:ready', ({ deviceId }: any) => {
      console.log(`[webrtc] admin ready → device=${deviceId}`)
      emitToDevice(io, deviceId, 'webrtc:ready', {})
    })

    // Device memberi tahu admin bahwa stream sudah siap
    socket.on('screen:device-ready', ({ adminId, deviceId }: any) => {
      console.log(`[webrtc] device ready → admin=${adminId}`)
      emitToAdmin(io, adminId, 'screen:device-ready', { deviceId })
    })

    // ── Camera ──────────────────────────────────────────────────────────────
    socket.on('camera:frame', ({ adminId, frame }: any) => {
      emitToAdmin(io, adminId, 'camera:frame', { frame })
    })

    socket.on('camera:stopped', ({ adminId }: any) => {
      emitToAdmin(io, adminId, 'camera:stopped', {})
    })

    // ── Location ────────────────────────────────────────────────────────────
    socket.on('location:update', ({ deviceId, lat, lng, accuracy }: any) => {
      broadcastToAdmins(io, 'location:update', { deviceId, lat, lng, accuracy, ts: Date.now() })
    })

    // ── Cleanup ─────────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      for (const [id, sid] of deviceSockets) {
        if (sid === socket.id) {
          deviceSockets.delete(id)
          console.log(`[socket] device disconnected: ${id}`)
          broadcastToAdmins(io, 'device:offline', { deviceId: id })
        }
      }
      for (const [id, sid] of adminSockets) {
        if (sid === socket.id) {
          adminSockets.delete(id)
          console.log(`[socket] admin disconnected: ${id}`)
        }
      }
    })
  })
}
