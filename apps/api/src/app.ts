import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { profileRouter } from './routes/profile.routes.js';
import { startupRouter } from './routes/startup.routes.js';
import { founderRouter } from './routes/founder.routes.js';
import { databaseRouter } from './routes/database.routes.js';
import { matchRouter } from './routes/match.routes.js';
import { emailRouter } from './routes/email.routes.js';
import { outreachRouter } from './routes/outreach.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { settingsRouter } from './routes/settings.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/startups', startupRouter);
  app.use('/api/founders', founderRouter);
  app.use('/api/database', databaseRouter);
  app.use('/api/matches', matchRouter);
  app.use('/api/emails', emailRouter);
  app.use('/api/outreach', outreachRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/settings', settingsRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use(errorHandler);

  return app;
}
