import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { verifyDatabaseConnection } from './src/db/index.ts';
import { createApiApp } from './src/server/app.ts';

async function startServer() {
  await verifyDatabaseConnection();
  const app = createApiApp();
  const port = Number(process.env['PORT'] || 3000);

  if (process.env['NODE_ENV'] === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/src/assets', express.static(path.resolve(process.cwd(), 'src/assets')));
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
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
