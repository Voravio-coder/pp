import express from 'express';
import { agendaFinanceRouter } from './routes/agenda-finance.ts';
import { authRouter } from './routes/auth.ts';
import { coreRouter } from './routes/core.ts';
import { operationsRouter } from './routes/operations.ts';
import { orgRouter } from './routes/org.ts';
import { createRateLimiter, securityHeadersMiddleware } from './security.ts';
import { ensureInitialOrgData } from './seed.ts';

export function createApiApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '2mb' }));

  const globalApiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 240,
    message: 'Batas permintaan API tercapai. Silakan coba lagi sebentar.',
  });

  app.use('/api', globalApiLimiter);
  app.use('/api', async (_req, _res, next) => {
    try {
      await ensureInitialOrgData();
      next();
    } catch (err) {
      next(err);
    }
  });
  app.use('/api/auth', authRouter);
  app.use('/api', coreRouter);
  app.use('/api', agendaFinanceRouter);
  app.use('/api', orgRouter);
  app.use('/api', operationsRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server API.';
    res.status(500).json({ error: message });
  });

  return app;
}
