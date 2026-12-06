import { Router } from 'express';
import { CreateOutreachSchema, UpdateOutreachSchema } from '@founderreach/shared';
import * as outreachController from '../controllers/outreach.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateRequest.js';

export const outreachRouter = Router();

outreachRouter.use(requireAuth);

outreachRouter.get('/', outreachController.list);
outreachRouter.post('/', validateBody(CreateOutreachSchema), outreachController.upsert);
outreachRouter.get('/:founderId', outreachController.getByFounder);
outreachRouter.patch('/:founderId', validateBody(UpdateOutreachSchema), outreachController.update);

