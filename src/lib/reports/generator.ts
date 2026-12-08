import { desc, eq } from 'drizzle-orm';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { db } from '@/lib/db';
import { forecastingModels, forecasts, reports } from '@/lib/db/schema';
import { getCompanyAnalytics } from '@/lib/analytics/queries';
import { computeAndPersistRfmSegments } from '@/lib/customers/rfm';
import { incrementUsage, recordAuditLog } from '@/lib/audit';

export type ReportType =
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_revenue'
  | 'product_performance'
  | 'customer_segmentation'
  | 'sales_forecast';

export interface GeneratedReportPayload {
  reportId: string;
  title: string;
  reportType: ReportType;
  generatedAt: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  summary: Record<string, string | number>;
}

const REPORT_LABELS: Record<ReportType, string> = {
  daily_sales: 'Daily Sales Report',
  weekly_sales: 'Weekly Sales Report',
  monthly_revenue: 'Monthly Revenue Report',
  product_performance: 'Product Performance Report',
  customer_segmentation: 'Customer Segmentation (RFM) Report',
  sales_forecast: 'Sales Forecast Report',
};

function getIsoWeekKey(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export async function buildAndSaveReport(params: {
  companyId: string;
  companyName: string;
  userId: string;
  reportType: ReportType;
  startDate?: string;
  endDate?: string;
  format?: 'pdf' | 'csv' | 'json';
}): Promise<GeneratedReportPayload> {
  const { companyId, userId, reportType, startDate, endDate, format = 'json' } = params;
  const analytics = await getCompanyAnalytics(companyId, {
    preset: startDate || endDate ? 'custom' : 'all',
    startDate,
    endDate,
  });

  let columns: string[] = [];
  let rows: Array<Array<string | number>> = [];
  let summary: Record<string, string | number> = {};

  if (reportType === 'daily_sales') {
    columns = ['Date', 'Orders', 'Units Sold', 'Revenue ($)'];
    rows = analytics.dailySales.map((d) => [d.date, d.orders, d.units, d.revenue.toFixed(2)]);
    summary = {
      TotalRevenue: analytics.kpis.totalRevenue,
      TotalOrders: analytics.kpis.totalOrders,
      DaysCovered: analytics.dailySales.length,
    };
  } else if (reportType === 'weekly_sales') {
    const weekly = new Map<string, { orders: number; units: number; revenue: number }>();
    for (const d of analytics.dailySales) {
      const wk = getIsoWeekKey(d.date);
      const prev = weekly.get(wk) ?? { orders: 0, units: 0, revenue: 0 };
      prev.orders += d.orders;
      prev.units += d.units;
      prev.revenue += d.revenue;
      weekly.set(wk, prev);
    }
    columns = ['ISO Week', 'Orders', 'Units Sold', 'Revenue ($)'];
    rows = Array.from(weekly.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([wk, v]) => [wk, v.orders, v.units, v.revenue.toFixed(2)]);
    summary = {
      TotalRevenue: analytics.kpis.totalRevenue,
      WeeksCovered: rows.length,
    };
  } else if (reportType === 'monthly_revenue') {
    columns = ['Month', 'Orders', 'Units Sold', 'Revenue ($)'];
    rows = analytics.monthlyRevenue.map((m) => [m.month, m.orders, m.units, m.revenue.toFixed(2)]);
    summary = {
      TotalRevenue: analytics.kpis.totalRevenue,
      AverageOrderValue: analytics.kpis.averageOrderValue,
      MonthsCovered: rows.length,
    };
  } else if (reportType === 'product_performance') {
    columns = ['Product Name', 'Category', 'Units Sold', 'Revenue ($)'];
    rows = analytics.bestSellingProducts.map((p) => [
      p.name,
      p.category,
      p.quantity,
      p.revenue.toFixed(2),
    ]);
    summary = {
      TopProductsCount: rows.length,
      TotalProductsSold: analytics.kpis.totalProductsSold,
      TotalRevenue: analytics.kpis.totalRevenue,
    };
  } else if (reportType === 'customer_segmentation') {
    const rfm = await computeAndPersistRfmSegments(companyId);
    columns = [
      'Segment',
      'Customers',
      'Total Revenue ($)',
      'Avg Revenue ($)',
      'Avg Frequency',
      'Avg Recency (Days)',
    ];
    rows = rfm.segments.map((s) => [
      s.name,
      s.customerCount,
      s.totalRevenue.toFixed(2),
      s.avgRevenue.toFixed(2),
      s.avgFrequency.toFixed(1),
      s.avgRecencyDays.toFixed(1),
    ]);
    summary = {
      TotalSegments: rfm.segments.length,
      TotalSegmentedCustomers: rfm.members.length,
    };
  } else if (reportType === 'sales_forecast') {
    const [latestModel] = await db
      .select()
      .from(forecastingModels)
      .where(eq(forecastingModels.companyId, companyId))
      .orderBy(desc(forecastingModels.createdAt))
      .limit(1);

    if (latestModel) {
      const pts = await db
        .select()
        .from(forecasts)
        .where(eq(forecasts.modelId, latestModel.id));
      const futurePts = pts
        .filter((p) => p.isActual === 0)
        .sort((a, b) => a.forecastDate.getTime() - b.forecastDate.getTime());

      columns = ['Forecast Date', 'Predicted Value', 'Lower Bound (95%)', 'Upper Bound (95%)'];
      rows = futurePts.map((p) => [
        p.forecastDate.toISOString().slice(0, 10),
        Number(p.predictedValue).toFixed(2),
        Number(p.lowerBound ?? 0).toFixed(2),
        Number(p.upperBound ?? 0).toFixed(2),
      ]);
      const projectedSum = futurePts.reduce((s, p) => s + Number(p.predictedValue), 0);
      summary = {
        Model: latestModel.name,
        Target: latestModel.targetMetric,
        HorizonDays: latestModel.horizonDays,
        ProjectedTotal: Number(projectedSum.toFixed(2)),
      };
    } else {
      columns = ['Forecast Date', 'Predicted Value', 'Lower Bound (95%)', 'Upper Bound (95%)'];
      rows = [];
      summary = { Note: 'No forecast generated yet. Run a forecast first.' };
    }
  }

  const title = REPORT_LABELS[reportType];
  const [saved] = await db
    .insert(reports)
    .values({
      companyId,
      createdBy: userId,
      title,
      reportType,
      format,
      dateRangeStart: startDate ? new Date(`${startDate}T00:00:00.000Z`) : null,
      dateRangeEnd: endDate ? new Date(`${endDate}T23:59:59.999Z`) : null,
      summary,
    })
    .returning();

  await incrementUsage(companyId, 'reportsGeneratedCount', 1);
  await recordAuditLog({
    companyId,
    userId,
    action: 'report.generate',
    resourceType: 'report',
    resourceId: saved.id,
    status: 'success',
    metadata: { reportType, format, rowCount: rows.length },
  });

  return {
    reportId: saved.id,
    title,
    reportType,
    generatedAt: saved.createdAt.toISOString(),
    columns,
    rows,
    summary,
  };
}

export function renderReportCsv(payload: GeneratedReportPayload): string {
  const escape = (cell: string | number) => {
    const s = String(cell);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headerLine = payload.columns.map(escape).join(',');
  const bodyLines = payload.rows.map((r) => r.map(escape).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

export function renderReportPdfBuffer(
  payload: GeneratedReportPayload,
  companyName: string,
): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  // Navy header banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595.28, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('SalesPredict AI', 40, 36);
  doc.setFontSize(11);
  doc.setTextColor(147, 197, 253);
  doc.text(`${payload.title}  |  ${companyName}`, 40, 58);

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(9);
  doc.text(`Generated: ${new Date(payload.generatedAt).toUTCString()}`, 40, 108);

  const summaryEntries = Object.entries(payload.summary);
  let yOffset = 126;
  if (summaryEntries.length > 0) {
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const summaryText = summaryEntries.map(([k, v]) => `${k}: ${v}`).join('   |   ');
    doc.text(summaryText, 40, yOffset, { maxWidth: 515 });
    yOffset += 22;
  }

  autoTable(doc, {
    startY: yOffset,
    head: [payload.columns],
    body: payload.rows.map((r) => r.map((c) => String(c))),
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 40, right: 40 },
  });

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
