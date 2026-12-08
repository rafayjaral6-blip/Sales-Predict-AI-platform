import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { salesImports } from '@/lib/db/schema';
import { handleApiError, requirePermission } from '@/lib/permissions';

export async function GET() {
  try {
    const ctx = await requirePermission('analytics:read');
    const imports = await db
      .select()
      .from(salesImports)
      .where(eq(salesImports.companyId, ctx.company.id))
      .orderBy(desc(salesImports.createdAt))
      .limit(50);

    return NextResponse.json({ imports });
  } catch (err) {
    return handleApiError(err);
  }
}
