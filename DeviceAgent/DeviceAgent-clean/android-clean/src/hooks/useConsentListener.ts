import { useEffect, useState, useCallback, useRef } from 'react'
import { consentApi } from '../services/api'
import { getSocket } from '../services/socket'
import type { Consent } from '../types'

// ─────────────────────────────────────────────────────────────────────────────
// Hook: useConsentListener
// Mendengarkan permintaan consent dari admin via socket + polling fallback
// ─────────────────────────────────────────────────────────────────────────────
export function useConsentListener() {
  const [pendingConsents, setPendingConsents] = useState<Consent[]>([])
  const [loading, setLoading] = useState(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const res = await consentApi.pending()
      setPendingConsents(res.data.items ?? [])
    } catch (err) {
      console.error('[consent] fetch error:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Initial fetch
    refresh()

    // Listen via socket untuk permintaan baru
    const socket = getSocket()
    socket.on('screen:request', () => {
      console.log('[consent] new request received via socket')
      refresh()
    })

    // Polling setiap 10 detik sebagai fallback
    intervalRef.current = setInterval(refresh, 10_000)

    return () => {
      socket.off('screen:request')
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [refresh])

  return { pendingConsents, refresh, loading }
}
