import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import * as settingsService from '../services/settings.service.js';

export async function getSettings(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const settings = await settingsService.getSettings(req.userId!);
    res.status(200).json({ settings });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const settings = await settingsService.updateSettings(req.userId!, req.body);
    res.status(200).json({ settings });
  } catch (err) {
    next(err);
  }
}

