import { NextResponse } from 'next/server';
import { getCompanyAnalytics, DatePreset } from '@/lib/analytics/queries';
import { handleApiError, requirePermission } from '@/lib/permissions';

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission('analytics:read');
    const { searchParams } = new URL(request.url);
    const presetParam = (searchParams.get('preset') || 'all') as DatePreset;
    const validPresets: DatePreset[] = ['today', '7d', '30d', '90d', '12m', 'custom', 'all'];
    const preset: DatePreset = validPresets.includes(presetParam) ? presetParam : 'all';

    const data = await getCompanyAnalytics(ctx.company.id, {
      preset,
      startDate: searchParams.get('startDate') || undefined,
      endDate: searchParams.get('endDate') || undefined,
      category: searchParams.get('category') || undefined,
      region: searchParams.get('region') || undefined,
    });

    return NextResponse.json({
      company: {
        id: ctx.company.id,
        name: ctx.company.name,
        currency: ctx.company.currency,
      },
      ...data,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
