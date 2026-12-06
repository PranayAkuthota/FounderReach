import { Router } from 'express';
import type { HealthResponse } from '@founderreach/shared';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  let dbConnected = false;
  let dbMessage: string | undefined;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch (err) {
    dbConnected = false;
    dbMessage = err instanceof Error ? err.message : 'Database connection failed';
  }

  const payload: HealthResponse = {
    status: dbConnected ? 'ok' : 'degraded',
    service: 'founderreach-api',
    timestamp: new Date().toISOString(),
    database: {
      connected: dbConnected,
      ...(dbMessage ? { message: dbMessage } : {}),
    },
    capabilities: {
      safeTestSendOnly: env.SAFE_TEST_SEND_ONLY,
      smtpConfigured: Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS),
      ollamaConfigured: Boolean(env.OLLAMA_BASE_URL),
    },
  };

  res.status(dbConnected ? 200 : 503).json(payload);
});

