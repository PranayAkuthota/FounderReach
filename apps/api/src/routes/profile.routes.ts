import { Router } from 'express';
import { UpdateCandidateProfileSchema } from '@founderreach/shared';
import * as profileController from '../controllers/profile.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { uploadResumeMiddleware } from '../middleware/uploadMiddleware.js';
import { validateBody } from '../middleware/validateRequest.js';

export const profileRouter = Router();

profileRouter.use(requireAuth);

profileRouter.get('/', profileController.getProfile);
profileRouter.put('/', validateBody(UpdateCandidateProfileSchema), profileController.updateProfile);
profileRouter.post('/resume', uploadResumeMiddleware, profileController.uploadResume);

