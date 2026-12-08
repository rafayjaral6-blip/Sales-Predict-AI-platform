import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const dbConfigured = isDatabaseConfigured();
  let dbConnected = false;

  if (dbConfigured) {
    try {
      await db.execute(sql`SELECT 1`);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  }

  return NextResponse.json({
    status: dbConnected ? 'healthy' : 'degraded',
    databaseConfigured: dbConfigured,
    databaseConnected: dbConnected,
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY?.trim()),
    mlWorkerConfigured: Boolean(process.env.ML_WORKER_URL?.trim()),
    timestamp: new Date().toISOString(),
  });
}
