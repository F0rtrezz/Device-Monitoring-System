import { Router, Request, Response } from 'express'
import { z } from 'zod'
import fs from 'fs'
import { prisma } from '../../../db/prisma.js'
import { requireAuth, requireRole } from '../../../lib/authMiddleware.js'
import { io } from '../../../index.js'
import { emitToDevice } from '../../../socket/signaling.js'

export const adminRouter = Router()

// GET /api/v1/admin/stats
adminRouter.get('/stats', requireAuth, requireRole(['ADMIN']), async (_req, res) => {
  try {
    const [totalUsers, totalDevices, onlineDevices, pendingConsents, recentLogs] = await Promise.all([
      prisma.user.count({ where: { role: 'USER' } }),
      prisma.device.count(),
      prisma.device.count({ where: { status: 'ONLINE' } }),
      prisma.consent.count({ where: { decision: 'PENDING' } }),
      prisma.adminAuditLog.count()
    ])
    return res.json({ totalUsers, totalDevices, onlineDevices, pendingConsents, recentLogs })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// GET /api/v1/admin/users
adminRouter.get('/users', requireAuth, requireRole(['ADMIN']), async (_req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: { id: true, username: true, role: true, createdAt: true },
      orderBy: { createdAt: 'desc' }, take: 100
    })
    return res.json({ items: users })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// GET /api/v1/admin/audit-logs
adminRouter.get('/audit-logs', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  try {
    const page = Number(req.query.page ?? 1)
    const logs = await prisma.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 50, take: 50,
      include: { adminUser: { select: { username: true } }, device: { select: { name: true } } }
    })
    return res.json({ items: logs })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// GET /api/v1/admin/users/:userId/files
adminRouter.get('/users/:userId/files', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  try {
    const { userId } = req.params
    const rawCategory = typeof req.query.category === 'string' ? req.query.category : undefined
    const validCategories = ['VIDEO', 'GAMBAR', 'DOKUMEN'] as const
    const category = validCategories.includes(rawCategory as any) ? (rawCategory as typeof validCategories[number]) : undefined
    const page = Number(req.query.page ?? 1)
    const limit = 50

    const latest = await prisma.userCaptureSession.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } })
    if (!latest) return res.json({ items: [], total: 0 })

    const [items, total] = await Promise.all([
      prisma.userFile.findMany({
        where: { captureSessionId: latest.id, ...(category && { category }) },
        select: { id: true, category: true, filename: true, mimeType: true, size: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit, take: limit
      }),
      prisma.userFile.count({ where: { captureSessionId: latest.id, ...(category && { category }) } })
    ])
    return res.json({ items, total, captureSessionId: latest.id })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// GET /api/v1/admin/users/:userId/files/:fileId/download
adminRouter.get('/users/:userId/files/:fileId/download', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  try {
    const { userId, fileId } = req.params
    const file = await prisma.userFile.findUnique({
      where: { id: fileId },
      select: { id: true, userId: true, storagePath: true, filename: true, mimeType: true }
    })
    if (!file || file.userId !== userId) return res.status(404).json({ message: 'File not found' })

    const device = await prisma.device.findFirst({ where: { ownerUserId: userId } })
    if (device) {
      await prisma.adminAuditLog.create({
        data: { adminUserId: req.auth!.userId, deviceId: device.id, action: 'NOTIFICATION_SENT', meta: { action: 'FILE_DOWNLOADED', fileId, filename: file.filename } }
      })
    }

    res.setHeader('Content-Type', file.mimeType ?? 'application/octet-stream')
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`)
    return res.sendFile(file.storagePath, { root: '.' })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// DELETE /api/v1/admin/files/:fileId
adminRouter.delete('/files/:fileId', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  try {
    const file = await prisma.userFile.findUnique({ where: { id: req.params.fileId } })
    if (!file) return res.status(404).json({ message: 'File not found' })

    // Delete from storage
    try { if (fs.existsSync(file.storagePath)) fs.unlinkSync(file.storagePath) } catch {}

    await prisma.userFile.delete({ where: { id: req.params.fileId } })

    const device = await prisma.device.findFirst({ where: { ownerUserId: file.userId } })
    if (device) {
      await prisma.adminAuditLog.create({
        data: { adminUserId: req.auth!.userId, deviceId: device.id, action: 'NOTIFICATION_SENT', meta: { action: 'FILE_DELETED', fileId: file.id } }
      })
    }
    return res.json({ ok: true })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// DELETE /api/v1/admin/devices/:deviceId
adminRouter.delete('/devices/:deviceId', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  try {
    const device = await prisma.device.findUnique({ where: { id: req.params.deviceId } })
    if (!device) return res.status(404).json({ message: 'Device not found' })

    // Notify device to disconnect via socket
    emitToDevice(io, device.id, 'device:force-disconnect', { deviceId: device.id })

    await prisma.device.delete({ where: { id: req.params.deviceId } })
    return res.json({ ok: true })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// GET /api/v1/admin/users/:userId/locations
adminRouter.get('/users/:userId/locations', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  try {
    const { userId } = req.params
    const latest = await prisma.userCaptureSession.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } })
    if (!latest) return res.json({ items: [] })

    const items = await prisma.userLocation.findMany({
      where: { captureSessionId: latest.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, lat: true, lng: true, accuracy: true, createdAt: true },
      take: 500
    })
    return res.json({ items, captureSessionId: latest.id })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})

// GET /api/v1/admin/settings/retention
adminRouter.get('/settings/retention', requireAuth, requireRole(['ADMIN']), async (_req, res) => {
  return res.json({ retentionMinutes: Number(process.env.LOG_RETENTION_MINUTES ?? 50) })
})

// POST /api/v1/admin/settings/retention
adminRouter.post('/settings/retention', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  const { minutes } = z.object({ minutes: z.number().min(1).max(10080) }).parse(req.body)
  process.env.LOG_RETENTION_MINUTES = String(minutes)
  return res.json({ ok: true, retentionMinutes: minutes })
})

// POST /api/v1/admin/camera/request
adminRouter.post('/camera/request', requireAuth, requireRole(['ADMIN']), async (req, res) => {
  try {
    const { deviceId } = z.object({ deviceId: z.string() }).parse(req.body)
    emitToDevice(io, deviceId, 'camera:request', { deviceId, adminId: req.auth!.userId })
    return res.json({ ok: true })
  } catch (err) { console.error(err); return res.status(500).json({ message: 'Internal server error' }) }
})
