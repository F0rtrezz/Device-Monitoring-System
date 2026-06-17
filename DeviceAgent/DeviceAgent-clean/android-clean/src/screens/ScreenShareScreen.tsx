import React, { useEffect, useRef, useState, useCallback } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Platform,
  PermissionsAndroid,
  ScrollView,
} from 'react-native'
import {
  RTCPeerConnection,
  RTCSessionDescription,
  RTCIceCandidate,
  mediaDevices,
  type MediaStream,
} from 'react-native-webrtc'
import { getSocket } from '../services/socket'
import { useAppStore } from '../store/appStore'

// ─────────────────────────────────────────────────────────────────────────────
// Config WebRTC
// ─────────────────────────────────────────────────────────────────────────────
const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
}

type ShareStatus = 'idle' | 'sharing' | 'stopped'

// ─────────────────────────────────────────────────────────────────────────────
// ScreenShareScreen
// ─────────────────────────────────────────────────────────────────────────────
export default function ScreenShareScreen() {
  const { device } = useAppStore()

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const adminIdRef = useRef<string | null>(null)

  const [status, setStatus] = useState<ShareStatus>('idle')
  const [logs, setLogs] = useState<string[]>([])

  // Tambah log dengan timestamp
  const log = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString('id-ID')
    const entry = `[${time}] ${message}`
    console.log('[screen-share]', message)
    setLogs((prev) => [entry, ...prev.slice(0, 14)])
  }, [])

  // ── Request permissions ────────────────────────────────────────────────────
  async function requestPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') return true

    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.CAMERA,
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    ])

    const cameraOk = result[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED
    const audioOk = result[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED

    return cameraOk && audioOk
  }

  // ── Mulai screen share ─────────────────────────────────────────────────────
  async function startSharing(targetAdminId: string) {
    const hasPermission = await requestPermissions()
    if (!hasPermission) {
      Alert.alert('Izin Diperlukan', 'Izin kamera dan mikrofon dibutuhkan untuk screen share.')
      return
    }

    log('Memulai screen capture...')
    adminIdRef.current = targetAdminId

    try {
      // Coba getDisplayMedia (Android 10+), fallback ke kamera
      let stream: MediaStream
      try {
        stream = await mediaDevices.getDisplayMedia({
          video: { frameRate: 15 },
          audio: false,
        }) as MediaStream
        log('getDisplayMedia berhasil (screen capture)')
      } catch {
        log('getDisplayMedia gagal, fallback ke kamera...')
        stream = await mediaDevices.getUserMedia({
          video: { facingMode: 'environment', frameRate: 15, width: 1280, height: 720 },
          audio: false,
        }) as MediaStream
        log('Fallback kamera berhasil')
      }

      streamRef.current = stream
      setStatus('sharing')

      // Buat RTCPeerConnection
      const pc = new RTCPeerConnection(ICE_SERVERS)
      pcRef.current = pc

      // Tambahkan tracks
      stream.getTracks().forEach((track: any) => {
        pc.addTrack(track, stream)
        log(`Track ditambahkan: ${track.kind}`)
      })

      const socket = getSocket()

      // ICE candidates → kirim ke admin
      pc.addEventListener('icecandidate', (event: any) => {
        if (event.candidate) {
          socket.emit('webrtc:ice:device', {
            adminId: targetAdminId,
            candidate: event.candidate,
          })
        }
      })

      // Monitor ICE & connection state
      pc.addEventListener('iceconnectionstatechange', () => {
        const state = (pc as any).iceConnectionState
        log(`ICE state: ${state}`)
        if (state === 'failed') {
          log('ICE failed, mencoba restart...')
          ;(pc as any).restartIce?.()
        }
      })

      pc.addEventListener('connectionstatechange', () => {
        log(`Connection state: ${(pc as any).connectionState}`)
      })

      // Buat dan kirim offer ke admin
      const offer = await pc.createOffer({
        offerToReceiveAudio: false,
        offerToReceiveVideo: false,
      })
      await pc.setLocalDescription(offer)
      log('Offer dibuat, mengirim ke admin...')

      socket.emit('webrtc:offer', {
        adminId: targetAdminId,
        deviceId: device?.id,
        offer,
      })
      log('Offer terkirim. Menunggu answer dari admin...')

    } catch (err: any) {
      log(`Error: ${err?.message ?? String(err)}`)
      setStatus('idle')
      Alert.alert('Error', `Gagal memulai screen share: ${err?.message}`)
    }
  }

  // ── Stop screen share ──────────────────────────────────────────────────────
  const stopSharing = useCallback(() => {
    log('Menghentikan screen share...')

    streamRef.current?.getTracks().forEach((t: any) => t.stop())
    pcRef.current?.close()
    streamRef.current = null
    pcRef.current = null

    if (adminIdRef.current) {
      getSocket().emit('screen:stopped', { adminId: adminIdRef.current })
      adminIdRef.current = null
    }

    setStatus('stopped')
    log('Screen share dihentikan.')
  }, [log])

  // ── Socket event listeners ─────────────────────────────────────────────────
  useEffect(() => {
    const socket = getSocket()

    // Admin menyetujui consent → mulai sharing
    const onApproved = ({ adminId, consentId }: any) => {
      log(`Consent disetujui oleh admin. ConsentID: ${consentId?.slice(0, 8)}`)
      Alert.alert(
        'Permintaan Disetujui',
        'Admin telah menyetujui. Memulai screen share...',
        [{ text: 'OK', onPress: () => startSharing(adminId) }]
      )
    }

    // Admin mengirim WebRTC answer
    const onAnswer = async ({ answer }: any) => {
      log('Menerima answer dari admin...')
      try {
        await pcRef.current?.setRemoteDescription(new RTCSessionDescription(answer))
        log('Remote description berhasil di-set. Stream aktif!')
      } catch (err: any) {
        log(`setRemoteDescription error: ${err?.message}`)
      }
    }

    // ICE candidate dari admin
    const onIce = async ({ candidate }: any) => {
      try {
        await pcRef.current?.addIceCandidate(new RTCIceCandidate(candidate))
      } catch {
        // ICE candidate errors are common and usually harmless
      }
    }

    // Admin menghentikan session
    const onStopped = () => {
      log('Admin menghentikan session.')
      stopSharing()
      Alert.alert('Session Selesai', 'Admin telah mengakhiri sesi screen share.')
    }

    socket.on('screen:approved', onApproved)
    socket.on('webrtc:answer', onAnswer)
    socket.on('webrtc:ice', onIce)
    socket.on('screen:stopped', onStopped)

    return () => {
      socket.off('screen:approved', onApproved)
      socket.off('webrtc:answer', onAnswer)
      socket.off('webrtc:ice', onIce)
      socket.off('screen:stopped', onStopped)
    }
  }, [device?.id, stopSharing])

  // ── Status text & icon ─────────────────────────────────────────────────────
  const statusConfig = {
    idle: { icon: '🖥️', title: 'Screen Share', desc: 'Menunggu permintaan dari admin.\nGo to tab Consent untuk menyetujui request.' },
    sharing: { icon: '📡', title: 'Sedang Berbagi Layar', desc: 'Admin dapat melihat layar Anda saat ini.' },
    stopped: { icon: '⏹️', title: 'Session Selesai', desc: 'Screen share telah dihentikan.' },
  }[status]

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>

      {/* Status card */}
      <View style={styles.card}>
        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: status === 'sharing' ? '#ef4444' : '#334155' }]} />
          <Text style={styles.statusLabel}>
            {status === 'idle' && 'Standby'}
            {status === 'sharing' && '🔴 LIVE — Screen Share Aktif'}
            {status === 'stopped' && 'Session selesai'}
          </Text>
        </View>

        <Text style={styles.mainIcon}>{statusConfig.icon}</Text>
        <Text style={styles.title}>{statusConfig.title}</Text>
        <Text style={styles.desc}>{statusConfig.desc}</Text>

        {status === 'sharing' && (
          <TouchableOpacity style={styles.stopBtn} onPress={stopSharing} activeOpacity={0.8}>
            <Text style={styles.stopBtnText}>⏹  Stop Screen Share</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Cara kerja */}
      <View style={styles.stepsCard}>
        <Text style={styles.stepsTitle}>CARA KERJA</Text>
        {[
          'Admin mengirim permintaan screen share',
          'Notifikasi muncul di tab Consent',
          'Anda menyetujui permintaan',
          'Screen sharing dimulai otomatis',
          'Anda bisa stop kapan saja',
        ].map((step, i) => (
          <View key={i} style={styles.stepRow}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepNum}>{i + 1}</Text>
            </View>
            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}
      </View>

      {/* Debug log */}
      {logs.length > 0 && (
        <View style={styles.logCard}>
          <Text style={styles.logTitle}>DEBUG LOG</Text>
          {logs.map((entry, i) => (
            <Text key={i} style={styles.logEntry}>{entry}</Text>
          ))}
        </View>
      )}

    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  content: { padding: 16, gap: 14, paddingBottom: 32 },

  // Status card
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'stretch',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusLabel: { color: '#94a3b8', fontSize: 13 },
  mainIcon: { fontSize: 48, marginTop: 8 },
  title: { color: '#f1f5f9', fontSize: 20, fontWeight: '700' },
  desc: {
    color: '#64748b',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  stopBtn: {
    backgroundColor: '#7f1d1d',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderWidth: 1,
    borderColor: '#ef444430',
    marginTop: 4,
  },
  stopBtnText: { color: '#fca5a5', fontWeight: '700', fontSize: 15 },

  // Steps
  stepsCard: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  stepsTitle: {
    color: '#475569',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 2,
  },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#312e81',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: { color: '#a5b4fc', fontSize: 12, fontWeight: '700' },
  stepText: { color: '#64748b', fontSize: 13, flex: 1 },

  // Debug log
  logCard: {
    backgroundColor: '#020617',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1e3a5f',
    gap: 4,
  },
  logTitle: {
    color: '#334155',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4,
  },
  logEntry: {
    color: '#475569',
    fontSize: 11,
    fontFamily: Platform.OS === 'android' ? 'monospace' : 'Courier',
    lineHeight: 16,
  },
})
