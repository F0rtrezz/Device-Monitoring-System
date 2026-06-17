import { NextFunction, Request, Response } from 'express'
import { verifyAccessToken } from './jwt.js'

import type { Multer } from 'multer'

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; role: 'ADMIN' | 'USER' }
      file?: Multer.File
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ message: 'Missing token' })
  try {
    const token = header.slice('Bearer '.length)
    const payload = verifyAccessToken(token)
    req.auth = { userId: payload.sub, role: payload.role }
    return next()
  } catch {
    return res.status(401).json({ message: 'Invalid token' })
  }
}

export function requireRole(roles: Array<'ADMIN' | 'USER'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ message: 'Missing auth' })
    if (!roles.includes(req.auth.role)) return res.status(403).json({ message: 'Forbidden' })
    return next()
  }
}
