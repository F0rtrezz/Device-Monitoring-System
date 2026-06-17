import { Router } from 'express'
import { healthRouter } from './health.js'
import { v1Router } from './v1/index.js'

export const rootRouter = Router()

rootRouter.use('/health', healthRouter)
rootRouter.use('/v1', v1Router)
