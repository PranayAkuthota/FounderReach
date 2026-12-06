import { Router } from 'express';
import * as discoveryController from '../controllers/discovery.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';

export const founderRouter = Router();

founderRouter.use(requireAuth);

founderRouter.get('/', discoveryController.listFounders);
founderRouter.get('/search', discoveryController.listFounders);
founderRouter.get('/:id', discoveryController.getFounder);
founderRouter.post('/:id/verify-email', discoveryController.verifyFounderDomain);

