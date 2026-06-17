import { Router } from 'express'
import { authRouter } from './routes/auth.js'
import { deviceRouter } from './routes/devices.js'
import { consentRouter } from './routes/consents.js'
import { adminRouter } from './routes/admin.js'
import { userRouter } from './routes/user.js'

export const v1Router = Router()

v1Router.use('/auth', authRouter)
v1Router.use('/devices', deviceRouter)
v1Router.use('/consents', consentRouter)
v1Router.use('/admin', adminRouter)
v1Router.use('/user', userRouter)
