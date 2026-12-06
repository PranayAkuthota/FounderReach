import { Router } from 'express';
import * as discoveryController from '../controllers/discovery.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';

export const startupRouter = Router();

startupRouter.use(requireAuth);

startupRouter.get('/', discoveryController.listStartups);
startupRouter.get('/:id', discoveryController.getStartup);

