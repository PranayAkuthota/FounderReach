import { Router } from 'express';
import {
  GenerateEmailSchema,
  RegenerateEmailSchema,
  TestSendEmailSchema,
  UpdateEmailDraftSchema,
} from '@founderreach/shared';
import * as emailController from '../controllers/email.controller.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateRequest.js';

export const emailRouter = Router();

emailRouter.use(requireAuth);

emailRouter.post('/generate', validateBody(GenerateEmailSchema), emailController.generate);
emailRouter.get('/', emailController.list);
emailRouter.get('/:id', emailController.getById);
emailRouter.patch('/:id', validateBody(UpdateEmailDraftSchema), emailController.update);
emailRouter.delete('/:id', emailController.remove);
emailRouter.post('/:id/regenerate', validateBody(RegenerateEmailSchema), emailController.regenerate);
emailRouter.post('/:id/test-send', validateBody(TestSendEmailSchema), emailController.testSend);

