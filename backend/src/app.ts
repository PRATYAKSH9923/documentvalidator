import express, { type Express } from 'express';
import cors from 'cors';
import { LoginLimiter, TokenStore } from './auth/tokenStore.js';
import type { Config } from './config.js';
import type { Repositories } from './db/repositories.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import type { Supervisor } from './orchestrator/supervisor.js';
import { authRouter } from './routes/auth.js';
import { casesRouter } from './routes/cases.js';
import { runsRouter } from './routes/runs.js';
import { uploadsRouter } from './routes/uploads.js';
import { UploadService } from './uploads/uploadService.js';

export interface AppDeps {
  config: Config;
  repos: Repositories;
  supervisor: Supervisor;
  tokens?: TokenStore;
  loginLimiter?: LoginLimiter;
  uploads?: UploadService;
}

export function createApp(deps: AppDeps): Express {
  const { config, repos, supervisor } = deps;
  const tokens = deps.tokens ?? new TokenStore(config.TOKEN_TTL_MINUTES * 60_000);
  const loginLimiter = deps.loginLimiter ?? new LoginLimiter();

  const app = express();
  app.use(cors({ origin: config.CORS_ORIGIN }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', authRouter(repos, tokens, loginLimiter));
  app.use('/api', casesRouter(repos, supervisor, tokens));
  app.use('/api', runsRouter(repos, supervisor, tokens));
  app.use('/api', uploadsRouter(deps.uploads ?? new UploadService(repos, config), tokens, config));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
