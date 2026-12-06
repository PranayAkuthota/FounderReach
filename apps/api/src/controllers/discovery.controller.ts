import type { NextFunction, Request, Response } from 'express';
import { FounderQuerySchema, StartupQuerySchema } from '@founderreach/shared';
import * as discoveryService from '../services/discovery.service.js';
import * as emailVerificationService from '../services/emailVerification.service.js';

export async function listStartups(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = StartupQuerySchema.parse(req.query);
    const result = await discoveryService.listStartups(query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getStartup(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const idOrSlug = String(req.params.id ?? '');
    const startup = await discoveryService.getStartupByIdOrSlug(idOrSlug);
    res.status(200).json({ startup });
  } catch (err) {
    next(err);
  }
}

export async function listFounders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = FounderQuerySchema.parse(req.query);
    const result = await discoveryService.listFounders(query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getFounder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = String(req.params.id ?? '');
    const founder = await discoveryService.getFounderById(id);
    res.status(200).json({ founder });
  } catch (err) {
    next(err);
  }
}

export async function verifyFounderDomain(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = String(req.params.id ?? '');
    const contact = await emailVerificationService.verifyFounderContactDomain(id);
    res.status(200).json({ contact });
  } catch (err) {
    next(err);
  }
}

export async function getDatabaseStats(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const stats = await discoveryService.getDatabaseStats();
    res.status(200).json({ stats });
  } catch (err) {
    next(err);
  }
}

