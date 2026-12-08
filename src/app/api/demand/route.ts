import { NextResponse } from 'next/server';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { generateProductDemandPredictions } from '@/lib/forecasting/demand';
import { ForecastHorizon } from '@/lib/forecasting/engine';

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission('demand:read');
    const { searchParams } = new URL(request.url);
    const rawH = Number(searchParams.get('horizonDays') || 30);
    const horizon: ForecastHorizon =
      rawH === 7 || rawH === 30 || rawH === 60 || rawH === 90 ? rawH : 30;

    const data = await generateProductDemandPredictions(ctx.company.id, horizon);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
