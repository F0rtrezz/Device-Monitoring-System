import 'dotenv/config'
import express from 'express'
import http from 'http'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { Server as SocketIOServer } from 'socket.io'
import { rootRouter } from './routes/index.js'
import { env } from './env.js'
import { setupSignaling } from './socket/signaling.js'
import { startCleanupJob } from './jobs/cleanup.js'

const app = express()
const server = http.createServer(app)

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: false,
}))
app.use(express.json({ limit: '10mb' }))
app.use(cookieParser())

// Allow semua origin agar Android (ngrok/emulator/device fisik) bisa connect
app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'ngrok-skip-browser-warning'],
}))

// Handle preflight
app.options('*', cors({ origin: true, credentials: true }))

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api', rootRouter)

// Root route — health check sederhana
app.get('/', (_req, res) => {
  res.json({ ok: true, service: 'Device Management API', version: '1.0.0' })
})

// ── Socket.IO ─────────────────────────────────────────────────────────────────
export const io = new SocketIOServer(server, {
  cors: {
    origin: true, // allow semua origin
    credentials: true,
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 5e6, // 5MB untuk camera frames
  transports: ['websocket', 'polling'], // support keduanya
})

setupSignaling(io)
startCleanupJob()

// ── Start ─────────────────────────────────────────────────────────────────────
server.listen(env.port, '0.0.0.0', () => {
  console.log(`✅ Server listening on :${env.port}`)
  console.log(`   API: http://localhost:${env.port}/api/v1`)
  console.log(`   Health: http://localhost:${env.port}/api/health`)
})
