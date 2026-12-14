import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { createMockDb } from './mock-db.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _mockDb: NodePgDatabase<typeof schema> | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

let db: NodePgDatabase<typeof schema>;
if (process.env['SQL_HOST']) {
  try {
    const pool = createPool();
    db = drizzle(pool, { schema });
  } catch {
    console.warn('[AI Studio] Database not connected — using in-memory mock');
    if (!global._mockDb) {
      global._mockDb = createMockDb() as unknown as NodePgDatabase<typeof schema>;
    }
    db = global._mockDb;
  }
} else {
  console.warn('[AI Studio] SQL_HOST not configured — using in-memory mock database');
  if (!global._mockDb) {
    global._mockDb = createMockDb() as unknown as NodePgDatabase<typeof schema>;
  }
  db = global._mockDb;
}

export { db };
