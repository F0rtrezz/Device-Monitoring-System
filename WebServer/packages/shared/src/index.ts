export type Role = 'ADMIN' | 'USER'

export type ConsentType = 'SCREEN_SHARE' | 'REMOTE_ASSISTANCE'

export type ConsentDecision = 'ALLOW' | 'DENY'

export type WebRtcSignalingMessageType = 'OFFER' | 'ANSWER' | 'ICE_CANDIDATE'

export type WebRtcSignalingMessage = {
  sessionId: string
  type: WebRtcSignalingMessageType
  sdp?: any
  iceCandidate?: any
}

