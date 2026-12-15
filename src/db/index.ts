import 'dotenv/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import { createMockDb } from './mock-db.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _mockDb: NodePgDatabase<typeof schema> | undefined;
}

function resolveSslConfig(hostOrUrl: string): PoolConfig['ssl'] {
  const rawSsl = (process.env['SQL_SSL'] || '').trim().toLowerCase();
  if (rawSsl === 'false' || rawSsl === '0' || rawSsl === 'disable') return false;
  if (rawSsl === 'true' || rawSsl === '1' || rawSsl === 'require') {
    return { rejectUnauthorized: false };
  }
  const lower = hostOrUrl.toLowerCase();
  if (lower.startsWith('/') || lower.includes('localhost') || lower.includes('127.0.0.1') || lower.includes('sslmode=disable')) {
    return false;
  }
  return { rejectUnauthorized: false };
}

function buildPoolConfig(): PoolConfig | null {
  const databaseUrl = process.env['DATABASE_URL']?.trim();
  if (databaseUrl) {
    return {
      connectionString: databaseUrl,
      ssl: resolveSslConfig(databaseUrl),
      max: 10,
      connectionTimeoutMillis: 5000,
    };
  }

  const sqlHost = process.env['SQL_HOST']?.trim();
  if (!sqlHost) return null;

  const port = Number(process.env['SQL_PORT'] || 5432);
  return {
    host: sqlHost,
    port: Number.isFinite(port) && port > 0 ? port : 5432,
    user: process.env['SQL_USER']?.trim(),
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME']?.trim() || 'postgres',
    ssl: resolveSslConfig(sqlHost),
    max: 10,
    connectionTimeoutMillis: 5000,
  };
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const config = buildPoolConfig();
    if (!config) {
      throw new Error('DATABASE_URL atau SQL_HOST belum dikonfigurasi.');
    }
    global._postgresPool = new Pool({
      ...config,
      connectionTimeoutMillis: config.connectionTimeoutMillis ?? 5000,
    });
    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function getMockDb(): NodePgDatabase<typeof schema> {
  if (!global._mockDb) {
    global._mockDb = createMockDb() as unknown as NodePgDatabase<typeof schema>;
  }
  return global._mockDb;
}

const hasDatabaseConfig = Boolean(process.env['DATABASE_URL']?.trim() || process.env['SQL_HOST']?.trim());

let db: NodePgDatabase<typeof schema>;
if (hasDatabaseConfig) {
  try {
    db = drizzle(createPool(), { schema });
  } catch {
    console.warn('[DB] Gagal inisialisasi pool PostgreSQL — beralih ke mock database in-memory.');
    db = getMockDb();
  }
} else {
  console.warn('[DB] DATABASE_URL / SQL_HOST belum diatur — menggunakan mock database in-memory sementara.');
  db = getMockDb();
}

export async function verifyDatabaseConnection(): Promise<void> {
  if (!hasDatabaseConfig) return;
  try {
    const pool = createPool();
    const client = await pool.connect();
    try {
      await client.query('SELECT 1');
    } finally {
      client.release();
    }
    console.log('[DB] Terhubung permanen ke PostgreSQL / Supabase.');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[DB] Tidak dapat terhubung ke PostgreSQL/Supabase (${message}). Beralih ke mock database in-memory untuk mode preview.`,
    );
    try {
      await global._postgresPool?.end();
    } catch {
      // ignore cleanup error
    }
    global._postgresPool = undefined;
    db = getMockDb();
  }
}

export function getPostgresPool(): Pool | undefined {
  return global._postgresPool;
}

export { db };
