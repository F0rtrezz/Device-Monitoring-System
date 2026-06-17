import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../../../db/prisma.js'
import { requireAuth, requireRole } from '../../../lib/authMiddleware.js'
import { io } from '../../../index.js'
import { emitToDevice, emitToAdmin } from '../../../socket/signaling.js'

export const consentRouter = Router()

// POST /api/v1/consents/request — Admin request consent from device
consentRouter.post('/request', requireAuth, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const body = z.object({
      deviceId: z.string(),
      type: z.enum(['SCREEN_SHARE', 'REMOTE_ASSISTANCE'])
    }).safeParse(req.body)
    if (!body.success) return res.status(400).json({ message: 'Invalid input' })

    const consent = await prisma.consent.create({
      data: {
        deviceId: body.data.deviceId,
        adminUserId: req.auth!.userId,
        type: body.data.type,
        decision: 'PENDING',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000)
      }
    })

    await prisma.adminAuditLog.create({
      data: {
        adminUserId: req.auth!.userId,
        deviceId: body.data.deviceId,
        action: 'CONSENT_REQUESTED',
        meta: { consentId: consent.id, type: body.data.type }
      }
    })

    // Kirim HANYA ke device target (bukan broadcast ke semua)
    emitToDevice(io, body.data.deviceId, 'screen:request', {
      adminId: req.auth!.userId,
      consentId: consent.id,
    })

    return res.status(201).json({ consent })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// POST /api/v1/consents/:id/decide — User decide consent (ALLOW / DENY)
consentRouter.post('/:id/decide', requireAuth, async (req: Request, res: Response) => {
  try {
    const { decision } = req.body
    if (!['ALLOW', 'DENY'].includes(decision)) return res.status(400).json({ message: 'Invalid decision' })

    const consent = await prisma.consent.update({
      where: { id: req.params.id },
      data: { decision, decisionAt: new Date() }
    })

    await prisma.adminAuditLog.create({
      data: {
        adminUserId: consent.adminUserId,
        deviceId: consent.deviceId,
        action: 'CONSENT_DECIDED',
        meta: { consentId: consent.id, decision }
      }
    })

    if (decision === 'ALLOW') {
      // Kirim ke admin → mulai setup WebRTC di sisi admin
      emitToAdmin(io, consent.adminUserId, 'screen:approved', {
        adminId: consent.adminUserId,
        deviceId: consent.deviceId,
        consentId: consent.id,
      })
      // Kirim ke device → device tahu consent disetujui, siap menerima webrtc:ready
      emitToDevice(io, consent.deviceId, 'screen:start', {
        adminId: consent.adminUserId,
        consentId: consent.id,
      })
    } else {
      // Kirim HANYA ke admin bahwa request ditolak
      emitToAdmin(io, consent.adminUserId, 'screen:denied', {
        adminId: consent.adminUserId,
        consentId: consent.id,
      })
    }

    return res.json({ consent })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// GET /api/v1/consents/pending — User: ambil consent yang masih pending
consentRouter.get('/pending', requireAuth, async (req: Request, res: Response) => {
  try {
    const device = await prisma.device.findFirst({ where: { ownerUserId: req.auth!.userId } })
    if (!device) return res.json({ items: [] })

    const items = await prisma.consent.findMany({
      where: { deviceId: device.id, decision: 'PENDING', expiresAt: { gt: new Date() } },
      include: { adminUser: { select: { username: true } } }
    })
    return res.json({ items })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// GET /api/v1/consents — Admin: list semua consent
consentRouter.get('/', requireAuth, requireRole(['ADMIN']), async (_req: Request, res: Response) => {
  try {
    const items = await prisma.consent.findMany({
      orderBy: { requestedAt: 'desc' },
      take: 100,
      include: {
        device: { select: { id: true, name: true } },
        adminUser: { select: { username: true } }
      }
    })
    return res.json({ items })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})
