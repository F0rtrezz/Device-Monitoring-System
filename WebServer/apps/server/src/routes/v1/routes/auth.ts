import { Router, Request, Response } from 'express'
import bcrypt from 'bcrypt'
import { z } from 'zod'
import { prisma } from '../../../db/prisma.js'
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../../lib/jwt.js'
import { HttpError } from '../../../lib/httpError.js'
import { requireAuth } from '../../../lib/authMiddleware.js'

export const authRouter = Router()

// ── Schemas ──────────────────────────────────────────────────────────────────

const registerSchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(6),
  role: z.enum(['ADMIN', 'USER']).default('USER')
})

const loginSchema = z.object({
  username: z.string(),
  password: z.string()
})

// ── Helpers ───────────────────────────────────────────────────────────────────

function setRefreshCookie(res: Response, token: string) {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
  })
}

// ── Routes ────────────────────────────────────────────────────────────────────

// POST /api/v1/auth/register
authRouter.post('/register', async (req: Request, res: Response) => {
  try {
    const body = registerSchema.safeParse(req.body)
    if (!body.success) {
      return res.status(400).json({ message: 'Invalid input', errors: body.error.flatten() })
    }

    const { username, password, role } = body.data

    const existing = await prisma.user.findUnique({ where: { username } })
    if (existing) {
      return res.status(409).json({ message: 'Username already taken' })
    }

    const passwordHash = await bcrypt.hash(password, 12)

    const user = await prisma.user.create({
      data: { username, passwordHash, role },
      select: { id: true, username: true, role: true, createdAt: true }
    })

    const payload = { sub: user.id, role: user.role }
    const accessToken = signAccessToken(payload)
    const refreshToken = signRefreshToken(payload)

    setRefreshCookie(res, refreshToken)

    return res.status(201).json({ accessToken, refreshToken, user })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// POST /api/v1/auth/login
authRouter.post('/login', async (req: Request, res: Response) => {
  try {
    const body = loginSchema.safeParse(req.body)
    if (!body.success) {
      return res.status(400).json({ message: 'Invalid input' })
    }

    const { username, password } = body.data

    const user = await prisma.user.findUnique({ where: { username } })
    if (!user) {
      return res.status(401).json({ message: 'Invalid username or password' })
    }

    const valid = await bcrypt.compare(password, user.passwordHash)
    if (!valid) {
      return res.status(401).json({ message: 'Invalid username or password' })
    }

    const payload = { sub: user.id, role: user.role }
    const accessToken = signAccessToken(payload)
    const refreshToken = signRefreshToken(payload)

    setRefreshCookie(res, refreshToken)

    return res.json({
      accessToken,
      refreshToken, // also return in body so React Native can store it in AsyncStorage
      user: { id: user.id, username: user.username, role: user.role }
    })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// POST /api/v1/auth/refresh
// Accepts refresh token from: httpOnly cookie (browsers) OR request body (React Native)
authRouter.post('/refresh', (req: Request, res: Response) => {
  try {
    const token = req.cookies?.refreshToken ?? req.body?.refreshToken
    if (!token) {
      return res.status(401).json({ message: 'No refresh token' })
    }

    const payload = verifyRefreshToken(token)
    const newAccessToken = signAccessToken({ sub: payload.sub, role: payload.role })
    const newRefreshToken = signRefreshToken({ sub: payload.sub, role: payload.role })

    setRefreshCookie(res, newRefreshToken)

    return res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken })
  } catch {
    return res.status(401).json({ message: 'Invalid or expired refresh token' })
  }
})

// POST /api/v1/auth/logout
authRouter.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('refreshToken')
  return res.json({ ok: true })
})

// GET /api/v1/auth/me
authRouter.get('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: { id: true, username: true, role: true, createdAt: true }
    })
    if (!user) return res.status(404).json({ message: 'User not found' })
    return res.json({ user })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// GET /api/v1/auth/ping
authRouter.get('/ping', (_req, res) => res.json({ ok: true, service: 'auth' }))
