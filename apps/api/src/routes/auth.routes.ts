import { Router } from 'express';
import { LoginSchema, RegisterSchema, VerifyEmailSchema } from '@founderreach/shared';
import * as authController from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateRequest.js';

export const authRouter = Router();

authRouter.post('/register', validateBody(RegisterSchema), authController.register);
authRouter.post('/login', validateBody(LoginSchema), authController.login);
authRouter.get('/me', requireAuth, authController.me);
authRouter.post('/send-verification', requireAuth, authController.sendVerification);
authRouter.post('/verify-email', validateBody(VerifyEmailSchema), authController.verifyEmail);

