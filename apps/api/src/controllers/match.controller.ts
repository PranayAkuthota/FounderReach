import type { NextFunction, Response } from 'express';
import { MatchQuerySchema, ToggleMatchSaveSchema } from '@founderreach/shared';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import * as matchingService from '../services/matching.service.js';

export async function listMatches(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = MatchQuerySchema.parse(req.query);
    const result = await matchingService.listUserMatches(req.userId!, query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getMatch(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = String(req.params.id ?? '');
    const match = await matchingService.getUserMatchById(req.userId!, matchId);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

export async function refreshMatches(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const count = await matchingService.recomputeMatchesForUser(req.userId!);
    res.status(200).json({ refreshedCount: count });
  } catch (err) {
    next(err);
  }
}

export async function getMatchStats(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const stats = await matchingService.getUserMatchStats(req.userId!);
    res.status(200).json({ stats });
  } catch (err) {
    next(err);
  }
}

export async function toggleMatchSave(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const matchId = String(req.params.id ?? '');
    const body = ToggleMatchSaveSchema.parse(req.body);
    const match = await matchingService.toggleMatchSaved(req.userId!, matchId, body.isSaved);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

