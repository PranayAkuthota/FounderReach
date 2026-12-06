import { Router } from 'express';
import * as discoveryController from '../controllers/discovery.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';

export const databaseRouter = Router();

databaseRouter.use(requireAuth);

databaseRouter.get('/stats', discoveryController.getDatabaseStats);

