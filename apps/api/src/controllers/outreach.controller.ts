import type { NextFunction, Response } from 'express';
import { OutreachQuerySchema } from '@founderreach/shared';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import * as outreachService from '../services/outreach.service.js';

export async function list(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = OutreachQuerySchema.parse(req.query);
    const result = await outreachService.listOutreachItems(req.userId!, query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getByFounder(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const item = await outreachService.getOutreachItem(
      req.userId!,
      String(req.params.founderId ?? ''),
    );
    res.status(200).json({ item });
  } catch (err) {
    next(err);
  }
}

export async function upsert(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const item = await outreachService.upsertOutreachItem(req.userId!, req.body);
    res.status(201).json({ item });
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
    const item = await outreachService.updateOutreachItem(
      req.userId!,
      String(req.params.founderId ?? ''),
      req.body,
    );
    res.status(200).json({ item });
  } catch (err) {
    next(err);
  }
}

