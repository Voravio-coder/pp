import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const databaseUrl = process.env['DATABASE_URL']?.trim();
const sqlHost = process.env['SQL_HOST']?.trim();
const sqlDbName = process.env['SQL_DB_NAME']?.trim() || 'postgres';
const user = process.env['SQL_ADMIN_USER']?.trim() || process.env['SQL_USER']?.trim();
const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];
const port = Number(process.env['SQL_PORT'] || 5432);

const rawSsl = (process.env['SQL_SSL'] || '').trim().toLowerCase();
const isLocalOrSocket =
  Boolean(sqlHost && (sqlHost.startsWith('/') || sqlHost.includes('localhost') || sqlHost.includes('127.0.0.1')));
const sslConfig =
  rawSsl === 'false' || rawSsl === '0' || rawSsl === 'disable'
    ? false
    : rawSsl === 'true' || rawSsl === '1' || rawSsl === 'require' || !isLocalOrSocket
      ? 'require'
      : false;

if (!databaseUrl && (!sqlHost || !user || !password)) {
  throw new Error(
    'Atur DATABASE_URL (dari Supabase) atau SQL_HOST, SQL_USER, dan SQL_PASSWORD sebelum menjalankan drizzle-kit.',
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? {
        url: databaseUrl,
        ssl: sslConfig,
      }
    : {
        host: sqlHost!,
        port: Number.isFinite(port) && port > 0 ? port : 5432,
        user: user!,
        password: password!,
        database: sqlDbName,
        ssl: sslConfig,
      },
  verbose: true,
});
