import { NextResponse } from 'next/server';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { ColumnMappingSchema, parseUploadedFile } from '@/lib/validation/sales-import';
import { executeSalesImport } from '@/lib/validation/import-service';
import { getCompanyPlanAndUsage } from '@/lib/audit';

export async function POST(request: Request) {
  try {
    const ctx = await requirePermission('sales:import');

    const rl = checkRateLimit(`import-commit:${ctx.company.id}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many import requests. Please wait a minute and try again.' },
        { status: 429 },
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const rawMapping = formData.get('mapping');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing file in upload request.' }, { status: 400 });
    }
    if (typeof rawMapping !== 'string') {
      return NextResponse.json({ error: 'Missing column mapping configuration.' }, { status: 400 });
    }

    let mappingJson: unknown;
    try {
      mappingJson = JSON.parse(rawMapping);
    } catch {
      return NextResponse.json({ error: 'Malformed column mapping JSON.' }, { status: 400 });
    }

    const mappingParsed = ColumnMappingSchema.safeParse(mappingJson);
    if (!mappingParsed.success) {
      return NextResponse.json(
        { error: mappingParsed.error.issues[0]?.message || 'Invalid column mapping.' },
        { status: 400 },
      );
    }

    const dataset = await parseUploadedFile(file);

    // Check monthly plan quota before committing
    const planUsage = await getCompanyPlanAndUsage(ctx.company.id);
    if (
      planUsage.usage.uploadedRecordsCount + dataset.rows.length >
      planUsage.limits.maxSalesRecordsPerMonth
    ) {
      return NextResponse.json(
        {
          error: `Monthly upload quota exceeded for the ${planUsage.limits.name} plan (${planUsage.usage.uploadedRecordsCount}/${planUsage.limits.maxSalesRecordsPerMonth} records used this month).`,
        },
        { status: 403 },
      );
    }

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;

    const summary = await executeSalesImport({
      companyId: ctx.company.id,
      userId: ctx.user.id,
      dataset,
      mapping: mappingParsed.data,
      ipAddress,
    });

    return NextResponse.json(summary, { status: 201 });
  } catch (err) {
    if (err instanceof Error && !('status' in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
