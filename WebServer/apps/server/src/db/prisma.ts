import { PrismaClient } from '@prisma/client'

// One PrismaClient per process (avoid exhausting connections in dev)
export const prisma = new PrismaClient()

