import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyDatabaseConnection } from '../src/db/index.ts';
import { createApiApp } from '../src/server/app.ts';

const app = createApiApp();
let initPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = verifyDatabaseConnection();
  }
  return initPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ensureInitialized();
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  return app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
}
