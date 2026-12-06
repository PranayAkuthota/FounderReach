import { Router } from 'express';
import { ToggleMatchSaveSchema } from '@founderreach/shared';
import * as matchController from '../controllers/match.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateRequest.js';

export const matchRouter = Router();

matchRouter.use(requireAuth);

matchRouter.get('/', matchController.listMatches);
matchRouter.get('/stats', matchController.getMatchStats);
matchRouter.post('/refresh', matchController.refreshMatches);
matchRouter.get('/:id', matchController.getMatch);
matchRouter.patch('/:id/save', validateBody(ToggleMatchSaveSchema), matchController.toggleMatchSave);

