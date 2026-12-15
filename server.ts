import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { agendaFinanceRouter } from './src/server/routes/agenda-finance.ts';
import { authRouter } from './src/server/routes/auth.ts';
import { coreRouter } from './src/server/routes/core.ts';
import { operationsRouter } from './src/server/routes/operations.ts';
import { orgRouter } from './src/server/routes/org.ts';
import { verifyDatabaseConnection } from './src/db/index.ts';
import { ensureInitialOrgData } from './src/server/seed.ts';
import { createRateLimiter, securityHeadersMiddleware } from './src/server/security.ts';

async function startServer() {
  await verifyDatabaseConnection();
  const app = express();
  const port = 3000;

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

  if (process.env['NODE_ENV'] === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/src/assets', express.static(path.resolve(process.cwd(), 'src/assets')));
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Kumpulan Remaja server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
