import { prisma } from '../db/prisma.js'

// Default retention: 50 minutes (configurable via env)
const RETENTION_MINUTES = Number(process.env.LOG_RETENTION_MINUTES ?? 50)

export async function runCleanup() {
  const cutoff = new Date(Date.now() - RETENTION_MINUTES * 60 * 1000)
  console.log(`[cleanup] running, cutoff=${cutoff.toISOString()}`)

  const [locations, logs] = await Promise.all([
    // Delete old locations
    prisma.userLocation.deleteMany({
      where: { createdAt: { lt: cutoff } }
    }),
    // Delete old audit logs
    prisma.adminAuditLog.deleteMany({
      where: { createdAt: { lt: cutoff } }
    }),
  ])

  console.log(`[cleanup] deleted ${locations.count} locations, ${logs.count} audit logs`)
}

export function startCleanupJob() {
  // Run every 10 minutes
  const INTERVAL_MS = 10 * 60 * 1000
  console.log(`[cleanup] job started, retention=${RETENTION_MINUTES}min, interval=10min`)
  runCleanup() // run immediately on start
  setInterval(runCleanup, INTERVAL_MS)
}
