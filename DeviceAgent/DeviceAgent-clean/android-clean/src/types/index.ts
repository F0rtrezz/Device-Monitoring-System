// ── Shared Types ──────────────────────────────────────────────────────────────

export type User = {
  id: string
  username: string
  role: 'ADMIN' | 'USER'
}

export type Device = {
  id: string
  name: string
  status: 'ONLINE' | 'OFFLINE'
  lastSeenAt: string | null
}

export type Consent = {
  id: string
  type: 'SCREEN_SHARE' | 'REMOTE_ASSISTANCE'
  decision: 'PENDING' | 'ALLOW' | 'DENY'
  requestedAt: string
  expiresAt: string
  adminUser: {
    username: string
  }
}

export type ConsentDecision = 'ALLOW' | 'DENY'

export type CaptureSession = {
  id: string
  status: string
  createdAt: string
}

export type LocationData = {
  lat: number
  lng: number
  accuracy?: number
}
