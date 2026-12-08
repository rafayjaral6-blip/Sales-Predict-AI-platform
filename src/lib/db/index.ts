import { Pool } from 'pg';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  __pgPool?: Pool;
};

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    // Allow Next.js build / static pages to load without crashing at module import time.
    // Any actual query execution without DATABASE_URL will fail with a clear message.
    return new Pool({
      connectionString: 'postgresql://unconfigured:unconfigured@localhost:5432/unconfigured',
      max: 1,
    });
  }

  const requiresSsl =
    connectionString.includes('neon.tech') ||
    connectionString.includes('sslmode=require') ||
    process.env.NODE_ENV === 'production';

  return new Pool({
    connectionString,
    max: process.env.NODE_ENV === 'production' ? 5 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
  });
}

export function getPool(): Pool {
  if (!globalForDb.__pgPool) {
    globalForDb.__pgPool = createPool();
  }
  return globalForDb.__pgPool;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function assertDatabaseConfigured(): void {
  if (!isDatabaseConfigured()) {
    throw new Error(
      'DATABASE_URL is not configured. Connect a Neon PostgreSQL database via Vercel Marketplace or set DATABASE_URL in .env.local.',
    );
  }
}

export const pool = getPool();

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export type Database = typeof db;
