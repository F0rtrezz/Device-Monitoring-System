import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../../../db/prisma.js'
import { requireAuth, requireRole } from '../../../lib/authMiddleware.js'

export const deviceRouter = Router()

// POST /api/v1/devices/register
deviceRouter.post('/register', requireAuth, async (req: Request, res: Response) => {
  try {
    const body = z.object({ name: z.string().min(1).max(64) }).safeParse(req.body)
    if (!body.success) return res.status(400).json({ message: 'Invalid input' })

    const existing = await prisma.device.findFirst({ where: { ownerUserId: req.auth!.userId } })
    if (existing) return res.json({ device: existing })

    const device = await prisma.device.create({
      data: { ownerUserId: req.auth!.userId, name: body.data.name, status: 'ONLINE' }
    })
    return res.status(201).json({ device })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// GET /api/v1/devices/me
deviceRouter.get('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const device = await prisma.device.findFirst({ where: { ownerUserId: req.auth!.userId } })
    if (!device) return res.status(404).json({ message: 'Device not found' })
    return res.json({ device })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// GET /api/v1/devices - Admin: list all devices
deviceRouter.get('/', requireAuth, requireRole(['ADMIN']), async (_req: Request, res: Response) => {
  try {
    const devices = await prisma.device.findMany({
      include: { ownerUser: { select: { id: true, username: true, role: true } } },
      orderBy: { updatedAt: 'desc' }
    })
    return res.json({ devices })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})

// PATCH /api/v1/devices/:id/status
deviceRouter.patch('/:id/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const { status } = req.body
    if (!['ONLINE', 'OFFLINE'].includes(status)) return res.status(400).json({ message: 'Invalid status' })
    const device = await prisma.device.update({
      where: { id: req.params.id },
      data: { status, lastSeenAt: new Date() }
    })
    return res.json({ device })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ message: 'Internal server error' })
  }
})
