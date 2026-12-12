import express, { type Express } from 'express';
import cors from 'cors';
import type { Config } from './config.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

export function createApp(config: Config): Express {
  const app = express();
  app.use(cors({ origin: config.CORS_ORIGIN }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
