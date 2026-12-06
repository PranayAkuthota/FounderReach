import type { NextFunction, Response } from 'express';
import { EmailListQuerySchema } from '@founderreach/shared';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import * as emailService from '../services/email.service.js';

export async function generate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const draft = await emailService.generateEmailDraft(req.userId!, req.body);
    res.status(201).json({ draft });
  } catch (err) {
    next(err);
  }
}

export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = EmailListQuerySchema.parse(req.query);
    const drafts = await emailService.listEmailDrafts(req.userId!, query);
    res.status(200).json({ drafts });
  } catch (err) {
    next(err);
  }
}

export async function getById(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const draft = await emailService.getEmailDraftById(req.userId!, String(req.params.id ?? ''));
    res.status(200).json({ draft });
  } catch (err) {
    next(err);
  }
}

export async function update(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const draft = await emailService.updateEmailDraft(
      req.userId!,
      String(req.params.id ?? ''),
      req.body,
    );
    res.status(200).json({ draft });
  } catch (err) {
    next(err);
  }
}

export async function remove(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await emailService.deleteEmailDraft(req.userId!, String(req.params.id ?? ''));
    res.status(200).json({ deleted: true });
  } catch (err) {
    next(err);
  }
}

export async function regenerate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const draft = await emailService.regenerateEmailDraft(
      req.userId!,
      String(req.params.id ?? ''),
      req.body,
    );
    res.status(200).json({ draft });
  } catch (err) {
    next(err);
  }
}

export async function testSend(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await emailService.testSendEmailDraft(
      req.userId!,
      String(req.params.id ?? ''),
      req.body,
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

