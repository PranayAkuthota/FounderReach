import { Router } from 'express';
import { LoginSchema, RegisterSchema } from '@founderreach/shared';
import * as authController from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateRequest.js';

export const authRouter = Router();

authRouter.post('/register', validateBody(RegisterSchema), authController.register);
authRouter.post('/login', validateBody(LoginSchema), authController.login);
authRouter.get('/me', requireAuth, authController.me);

