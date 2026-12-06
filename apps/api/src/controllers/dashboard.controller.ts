import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import * as dashboardService from '../services/dashboard.service.js';

export async function summary(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await dashboardService.getDashboardSummary(req.userId!);
    res.status(200).json({ summary: data });
  } catch (err) {
    next(err);
  }
}

