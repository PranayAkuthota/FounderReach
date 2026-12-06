import { Router } from 'express';
import { UpdateSettingsSchema } from '@founderreach/shared';
import * as settingsController from '../controllers/settings.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateRequest.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/', settingsController.getSettings);
settingsRouter.patch('/', validateBody(UpdateSettingsSchema), settingsController.updateSettings);

