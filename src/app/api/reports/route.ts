import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { reports } from '@/lib/db/schema';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { getCompanyPlanAndUsage } from '@/lib/audit';
import {
  buildAndSaveReport,
  renderReportCsv,
  renderReportPdfBuffer,
  ReportType,
} from '@/lib/reports/generator';

export async function GET() {
  try {
    const ctx = await requirePermission('reports:read');
    const history = await db
      .select()
      .from(reports)
      .where(eq(reports.companyId, ctx.company.id))
      .orderBy(desc(reports.createdAt))
      .limit(40);

    return NextResponse.json({ reports: history });
  } catch (err) {
    return handleApiError(err);
  }
}

const ReportRequestSchema = z.object({
  reportType: z.enum([
    'daily_sales',
    'weekly_sales',
    'monthly_revenue',
    'product_performance',
    'customer_segmentation',
    'sales_forecast',
  ]),
  format: z.enum(['json', 'csv', 'pdf']).default('json'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requirePermission('reports:create');

    const body = await request.json();
    const parsed = ReportRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid report configuration.' },
        { status: 400 },
      );
    }

    const planUsage = await getCompanyPlanAndUsage(ctx.company.id);
    if (
      planUsage.usage.reportsGeneratedCount >= planUsage.limits.maxReportsPerMonth
    ) {
      return NextResponse.json(
        {
          error: `Monthly report quota reached for ${planUsage.limits.name} (${planUsage.usage.reportsGeneratedCount}/${planUsage.limits.maxReportsPerMonth}).`,
        },
        { status: 403 },
      );
    }

    const payload = await buildAndSaveReport({
      companyId: ctx.company.id,
      companyName: ctx.company.name,
      userId: ctx.user.id,
      reportType: parsed.data.reportType as ReportType,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      format: parsed.data.format,
    });

    if (parsed.data.format === 'csv') {
      const csv = renderReportCsv(payload);
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${parsed.data.reportType}-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    if (parsed.data.format === 'pdf') {
      const pdfBytes = renderReportPdfBuffer(payload, ctx.company.name);
      return new NextResponse(new Uint8Array(pdfBytes), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${parsed.data.reportType}-${new Date().toISOString().slice(0, 10)}.pdf"`,
        },
      });
    }

    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
