import { NextResponse } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { salesImportErrors, salesImports } from '@/lib/db/schema';
import { handleApiError, requirePermission } from '@/lib/permissions';

export async function GET(
  request: Request,
  context: { params: { id: string } },
) {
  try {
    const ctx = await requirePermission('analytics:read');
    const { id } = context.params;
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'json';

    const [importRecord] = await db
      .select()
      .from(salesImports)
      .where(and(eq(salesImports.id, id), eq(salesImports.companyId, ctx.company.id)))
      .limit(1);

    if (!importRecord) {
      return NextResponse.json({ error: 'Import record not found.' }, { status: 404 });
    }

    const errors = await db
      .select()
      .from(salesImportErrors)
      .where(
        and(
          eq(salesImportErrors.importId, id),
          eq(salesImportErrors.companyId, ctx.company.id),
        ),
      )
      .orderBy(asc(salesImportErrors.rowNumber));

    if (format === 'csv') {
      const escape = (v: unknown) => {
        const s = String(v ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [
        ['Row Number', 'Error Type', 'Field', 'Message', 'Raw Data'].join(','),
        ...errors.map((e) =>
          [
            e.rowNumber,
            escape(e.errorType),
            escape(e.field || ''),
            escape(e.message),
            escape(JSON.stringify(e.rawData ?? {})),
          ].join(','),
        ),
      ];
      return new NextResponse(lines.join('\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="import-errors-${id.slice(0, 8)}.csv"`,
        },
      });
    }

    return NextResponse.json({ importRecord, errors });
  } catch (err) {
    return handleApiError(err);
  }
}
