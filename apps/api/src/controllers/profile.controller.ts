import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { AppError } from '../middleware/errorHandler.js';
import * as profileService from '../services/profile.service.js';
import * as resumeService from '../services/resume.service.js';

export async function getProfile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profile = await profileService.getCandidateProfile(req.userId!);
    const latestResume = await resumeService.getLatestResume(req.userId!);
    res.status(200).json({ profile, latestResume });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profile = await profileService.updateCandidateProfile(req.userId!, req.body);
    res.status(200).json({ profile });
  } catch (err) {
    next(err);
  }
}

export async function uploadResume(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError('Please attach a PDF resume file under the "resume" field', 400, 'FILE_REQUIRED');
    }
    const result = await resumeService.processAndStoreResume(req.userId!, req.file);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

