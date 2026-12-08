import { NextResponse } from 'next/server';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  forecastingModels,
  forecasts,
  modelEvaluations,
  products,
  saleItems,
  sales,
} from '@/lib/db/schema';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getCompanyPlanAndUsage, incrementUsage, recordAuditLog } from '@/lib/audit';
import { ForecastHorizon, ForecastTarget, runForecastPipeline } from '@/lib/forecasting/engine';

const RunForecastSchema = z.object({
  targetMetric: z.enum(['revenue', 'quantity', 'orders']).default('revenue'),
  horizonDays: z.union([z.literal(7), z.literal(30), z.literal(60), z.literal(90)]).default(30),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  productId: z.string().optional(),
  category: z.string().optional(),
  region: z.string().optional(),
});

export async function GET() {
  try {
    const ctx = await requirePermission('analytics:read');

    const models = await db
      .select()
      .from(forecastingModels)
      .where(eq(forecastingModels.companyId, ctx.company.id))
      .orderBy(desc(forecastingModels.createdAt))
      .limit(15);

    if (models.length === 0) {
      return NextResponse.json({
        hasForecasts: false,
        models: [],
        latest: null,
      });
    }

    const latestModel = models[0];
    const [evalRows, pointRows, allEvals] = await Promise.all([
      db
        .select()
        .from(modelEvaluations)
        .where(eq(modelEvaluations.modelId, latestModel.id))
        .limit(1),
      db
        .select()
        .from(forecasts)
        .where(eq(forecasts.modelId, latestModel.id)),
      db
        .select()
        .from(modelEvaluations)
        .where(eq(modelEvaluations.companyId, ctx.company.id)),
    ]);

    const evalByModel = new Map(allEvals.map((e) => [e.modelId, e]));
    const sortedPoints = pointRows.sort(
      (a, b) => a.forecastDate.getTime() - b.forecastDate.getTime(),
    );

    return NextResponse.json({
      hasForecasts: true,
      models: models.map((m) => ({
        ...m,
        evaluation: evalByModel.get(m.id) ?? null,
      })),
      latest: {
        model: latestModel,
        evaluation: evalRows[0] ?? null,
        points: sortedPoints.map((p) => ({
          date: p.forecastDate.toISOString().slice(0, 10),
          value: Number(p.predictedValue),
          lowerBound: p.lowerBound !== null ? Number(p.lowerBound) : null,
          upperBound: p.upperBound !== null ? Number(p.upperBound) : null,
          isActual: p.isActual === 1,
        })),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requirePermission('forecast:run');

    const rl = checkRateLimit(`forecast:${ctx.company.id}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many forecast requests. Please wait a minute.' },
        { status: 429 },
      );
    }

    const body = await request.json();
    const parsed = RunForecastSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid forecast parameters.' },
        { status: 400 },
      );
    }

    const { targetMetric, horizonDays, startDate, endDate, productId, category, region } =
      parsed.data;

    const planUsage = await getCompanyPlanAndUsage(ctx.company.id);
    if (
      planUsage.usage.forecastGenerationsCount >= planUsage.limits.maxForecastsPerMonth
    ) {
      return NextResponse.json(
        {
          error: `Monthly forecast quota reached for the ${planUsage.limits.name} plan (${planUsage.usage.forecastGenerationsCount}/${planUsage.limits.maxForecastsPerMonth}).`,
        },
        { status: 403 },
      );
    }

    // Step 1: Retrieve historical sales from PostgreSQL
    const conditions = [eq(sales.companyId, ctx.company.id)];
    if (startDate) {
      const s = new Date(`${startDate}T00:00:00.000Z`);
      if (!Number.isNaN(s.getTime())) conditions.push(gte(sales.orderDate, s));
    }
    if (endDate) {
      const e = new Date(`${endDate}T23:59:59.999Z`);
      if (!Number.isNaN(e.getTime())) conditions.push(lte(sales.orderDate, e));
    }
    if (region && region !== 'all') {
      conditions.push(eq(sales.region, region));
    }

    const filteredSales = await db
      .select()
      .from(sales)
      .where(and(...conditions));

    if (filteredSales.length === 0) {
      return NextResponse.json(
        { error: 'No historical sales match the selected filters. Import data or adjust filters.' },
        { status: 400 },
      );
    }

    const dailyAgg = new Map<string, number>();

    if ((productId && productId !== 'all') || (category && category !== 'all')) {
      const [allProds, allItems] = await Promise.all([
        db.select().from(products).where(eq(products.companyId, ctx.company.id)),
        db.select().from(saleItems).where(eq(saleItems.companyId, ctx.company.id)),
      ]);
      const prodCategoryMap = new Map(allProds.map((p) => [p.id, p.category]));
      const saleMap = new Map(filteredSales.map((s) => [s.id, s]));
      const seenOrdersPerDay = new Map<string, Set<string>>();

      for (const item of allItems) {
        const sale = saleMap.get(item.saleId);
        if (!sale) continue;
        if (productId && productId !== 'all' && item.productId !== productId) continue;
        if (category && category !== 'all' && prodCategoryMap.get(item.productId) !== category) {
          continue;
        }
        const day = sale.orderDate.toISOString().slice(0, 10);
        if (targetMetric === 'revenue') {
          dailyAgg.set(day, (dailyAgg.get(day) ?? 0) + Number(item.revenue));
        } else if (targetMetric === 'quantity') {
          dailyAgg.set(day, (dailyAgg.get(day) ?? 0) + item.quantity);
        } else {
          const orderSet = seenOrdersPerDay.get(day) ?? new Set<string>();
          orderSet.add(sale.id);
          seenOrdersPerDay.set(day, orderSet);
          dailyAgg.set(day, orderSet.size);
        }
      }
    } else {
      for (const s of filteredSales) {
        const day = s.orderDate.toISOString().slice(0, 10);
        const addVal =
          targetMetric === 'revenue'
            ? Number(s.totalRevenue)
            : targetMetric === 'quantity'
              ? s.totalQuantity
              : 1;
        dailyAgg.set(day, (dailyAgg.get(day) ?? 0) + addVal);
      }
    }

    const rawPoints = Array.from(dailyAgg.entries()).map(([date, value]) => ({
      date,
      value,
    }));

    const result = await runForecastPipeline({
      rawPoints,
      targetMetric: targetMetric as ForecastTarget,
      horizonDays: horizonDays as ForecastHorizon,
    });

    // Step 8: Persist model, evaluation, and predictions in PostgreSQL
    let modelId = '';
    await db.transaction(async (tx) => {
      const [modelRow] = await tx
        .insert(forecastingModels)
        .values({
          companyId: ctx.company.id,
          name: result.modelName,
          algorithm: result.algorithm,
          targetMetric: result.targetMetric,
          horizonDays: result.horizonDays,
          filters: {
            productId: productId && productId !== 'all' ? productId : undefined,
            category: category && category !== 'all' ? category : undefined,
            region: region && region !== 'all' ? region : undefined,
            startDate,
            endDate,
          },
          hyperparameters: {
            trendDirection: result.trendDirection,
            seasonalityStrength: result.seasonalityStrength,
          },
          status: 'completed',
          createdBy: ctx.user.id,
        })
        .returning();

      modelId = modelRow.id;

      await tx.insert(modelEvaluations).values({
        companyId: ctx.company.id,
        modelId,
        mae: result.metrics.mae.toFixed(4),
        rmse: result.metrics.rmse.toFixed(4),
        mape: result.metrics.mape !== null ? result.metrics.mape.toFixed(4) : null,
        trainSize: result.metrics.trainSize,
        testSize: result.metrics.testSize,
        r2Score: result.metrics.r2Score !== null ? result.metrics.r2Score.toFixed(4) : null,
        notes: result.metrics.notes,
      });

      const histSubset = result.historicalSeries.slice(-120);
      const rowsToInsert = [
        ...histSubset.map((pt) => ({
          companyId: ctx.company.id,
          modelId,
          productId: productId && productId !== 'all' ? productId : null,
          category: category && category !== 'all' ? category : null,
          region: region && region !== 'all' ? region : null,
          forecastDate: new Date(`${pt.date}T00:00:00.000Z`),
          predictedValue: pt.value.toFixed(2),
          lowerBound: null,
          upperBound: null,
          isActual: 1,
        })),
        ...result.predictions.map((pt) => ({
          companyId: ctx.company.id,
          modelId,
          productId: productId && productId !== 'all' ? productId : null,
          category: category && category !== 'all' ? category : null,
          region: region && region !== 'all' ? region : null,
          forecastDate: new Date(`${pt.date}T00:00:00.000Z`),
          predictedValue: pt.predictedValue.toFixed(2),
          lowerBound: pt.lowerBound.toFixed(2),
          upperBound: pt.upperBound.toFixed(2),
          isActual: 0,
        })),
      ];

      for (let i = 0; i < rowsToInsert.length; i += 300) {
        await tx.insert(forecasts).values(rowsToInsert.slice(i, i + 300));
      }
    });

    await incrementUsage(ctx.company.id, 'forecastGenerationsCount', 1);
    await recordAuditLog({
      companyId: ctx.company.id,
      userId: ctx.user.id,
      action: 'forecast.create',
      resourceType: 'forecasting_model',
      resourceId: modelId,
      metadata: {
        algorithm: result.algorithm,
        targetMetric,
        horizonDays,
        rmse: result.metrics.rmse,
      },
    });

    return NextResponse.json({
      modelId,
      ...result,
    });
  } catch (err) {
    if (err instanceof Error && !('status' in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
