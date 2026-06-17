import { Router, Request, Response } from 'express'
import multer from 'multer'
import type { Request as ExpressRequest } from 'express'

import { z } from 'zod'
import fs from 'fs'
import path from 'path'

import { prisma } from '../../../db/prisma.js'
import { requireAuth, requireRole } from '../../../lib/authMiddleware.js'

export const userRouter = Router()

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads')
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true })
}

const storage = multer.diskStorage({
    destination: (_req: ExpressRequest, _file: Express.Multer.File, cb: (err: Error | null, destination: string) => void) => cb(null, UPLOAD_DIR),
    filename: (_req: ExpressRequest, file: Express.Multer.File, cb: (err: Error | null, filename: string) => void) => {
        const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')
        cb(null, `${Date.now()}_${safe}`)
    }
})


const upload = multer({
    storage,
    limits: {
        fileSize: 100 * 1024 * 1024 // 100MB
    }
})

userRouter.post('/capture/activate', requireAuth, requireRole(['USER']), async (req: Request, res: Response) => {

    const bodySchema = z.object({
        // optional: deviceId if you want to connect capture to device later
        deviceId: z.string().optional()
    })

    const body = bodySchema.safeParse(req.body)
    if (!body.success) return res.status(400).json({ message: 'Invalid input', errors: body.error.flatten() })

    const userId = req.auth!.userId

    // Create a fresh capture session.
    const capture = await prisma.userCaptureSession.create({
        data: {
            userId,
            status: 'PENDING'
        },
        select: { id: true, status: true, createdAt: true }
    })

    return res.status(201).json({
        captureSession: capture
    })
})

userRouter.post('/locations/ingest', requireAuth, requireRole(['USER']), async (req: Request, res: Response) => {
    const bodySchema = z.object({
        captureSessionId: z.string(),
        lat: z.number(),
        lng: z.number(),
        accuracy: z.number().optional()
    })

    const body = bodySchema.safeParse(req.body)
    if (!body.success) return res.status(400).json({ message: 'Invalid input', errors: body.error.flatten() })

    const { captureSessionId, lat, lng, accuracy } = body.data
    const userId = req.auth!.userId

    // Ensure session belongs to this user.
    const session = await prisma.userCaptureSession.findUnique({
        where: { id: captureSessionId },
        select: { id: true, userId: true }
    })
    if (!session || session.userId !== userId) return res.status(403).json({ message: 'Forbidden' })

    await prisma.userLocation.create({
        data: {
            userId,
            captureSessionId,
            lat,
            lng,
            accuracy
        }
    })

    return res.json({ ok: true })
})

userRouter.post(
    '/files/ingest',
    requireAuth,
    requireRole(['USER']),
    upload.single('file'),
    async (req: Request, res: Response) => {
        const bodySchema = z.object({
            captureSessionId: z.string(),
            category: z.enum(['VIDEO', 'GAMBAR', 'DOKUMEN'])
        })

        const body = bodySchema.safeParse(req.body)
        if (!body.success) return res.status(400).json({ message: 'Invalid input', errors: body.error.flatten() })
        if (!req.file) return res.status(400).json({ message: 'Missing file' })

        const { captureSessionId, category } = body.data
        const userId = req.auth!.userId



        const session = await prisma.userCaptureSession.findUnique({
            where: { id: captureSessionId },
            select: { id: true, userId: true }
        })
        if (!session || session.userId !== userId) return res.status(403).json({ message: 'Forbidden' })

        const storagePath = path.join('uploads', req.file.filename)

        const file = await prisma.userFile.create({
            data: {
                userId,
                captureSessionId,
                category,
                filename: req.file.originalname,
                mimeType: req.file.mimetype,
                size: req.file.size,
                storagePath
            },
            select: { id: true, category: true, filename: true, createdAt: true }
        })

        return res.status(201).json({ file })
    }
)

// Keep old ping
userRouter.get('/ping', (_req: Request, res: Response) => res.json({ ok: true, service: 'user' }))


