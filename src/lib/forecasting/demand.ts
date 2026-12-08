import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { products, saleItems, sales } from '@/lib/db/schema';
import { ForecastHorizon, runForecastPipeline } from './engine';

export interface ProductDemandPrediction {
  productId: string;
  externalProductId: string;
  productName: string;
  category: string;
  historicalQuantity: number;
  historicalRevenue: number;
  predictedQuantity: number;
  forecastHorizonDays: ForecastHorizon;
  dailyRunRate: number;
  projectedDailyRate: number;
  changePct: number;
  trendDirection: 'increasing' | 'declining' | 'stable';
  seasonalityStrength: number;
  mae: number;
  rmse: number;
  modelName: string;
  inventoryInsight: string;
  series: Array<{ date: string; actual?: number; predicted?: number }>;
}

export async function generateProductDemandPredictions(
  companyId: string,
  horizonDays: ForecastHorizon = 30,
): Promise<{
  hasData: boolean;
  predictions: ProductDemandPrediction[];
  summary: {
    totalProductsAnalyzed: number;
    increasingCount: number;
    decliningCount: number;
    stableCount: number;
    totalPredictedUnits: number;
  };
  disclaimer: string;
}> {
  const [companyProducts, companySales, companyItems] = await Promise.all([
    db.select().from(products).where(eq(products.companyId, companyId)),
    db
      .select({ id: sales.id, orderDate: sales.orderDate })
      .from(sales)
      .where(eq(sales.companyId, companyId)),
    db
      .select({
        saleId: saleItems.saleId,
        productId: saleItems.productId,
        quantity: saleItems.quantity,
        revenue: saleItems.revenue,
      })
      .from(saleItems)
      .where(eq(saleItems.companyId, companyId)),
  ]);

  if (companyProducts.length === 0 || companySales.length === 0) {
    return {
      hasData: false,
      predictions: [],
      summary: {
        totalProductsAnalyzed: 0,
        increasingCount: 0,
        decliningCount: 0,
        stableCount: 0,
        totalPredictedUnits: 0,
      },
      disclaimer:
        'Product demand predictions are analytical estimates for inventory planning only and do not trigger automatic purchasing.',
    };
  }

  const saleDateMap = new Map(
    companySales.map((s) => [s.id, s.orderDate.toISOString().slice(0, 10)]),
  );

  // Group daily quantity per product
  const productDaily = new Map<
    string,
    { totalQty: number; totalRev: number; byDate: Map<string, number> }
  >();

  for (const item of companyItems) {
    const day = saleDateMap.get(item.saleId);
    if (!day) continue;
    const entry = productDaily.get(item.productId) ?? {
      totalQty: 0,
      totalRev: 0,
      byDate: new Map<string, number>(),
    };
    entry.totalQty += item.quantity;
    entry.totalRev += Number(item.revenue);
    entry.byDate.set(day, (entry.byDate.get(day) ?? 0) + item.quantity);
    productDaily.set(item.productId, entry);
  }

  // Analyze top 25 products by historical quantity
  const sortedProducts = companyProducts
    .map((p) => ({
      product: p,
      stats: productDaily.get(p.id),
    }))
    .filter((x) => x.stats && x.stats.totalQty > 0)
    .sort((a, b) => (b.stats?.totalQty ?? 0) - (a.stats?.totalQty ?? 0))
    .slice(0, 25);

  const results: ProductDemandPrediction[] = [];

  for (const { product, stats } of sortedProducts) {
    if (!stats) continue;
    const rawPoints = Array.from(stats.byDate.entries()).map(([date, value]) => ({
      date,
      value,
    }));

    const uniqueDays = rawPoints.length;
    if (uniqueDays < 3) {
      const avgDaily = stats.totalQty / Math.max(1, uniqueDays);
      const predictedQty = Math.round(avgDaily * horizonDays);
      results.push({
        productId: product.id,
        externalProductId: product.externalProductId,
        productName: product.name,
        category: product.category,
        historicalQuantity: stats.totalQty,
        historicalRevenue: Number(stats.totalRev.toFixed(2)),
        predictedQuantity: predictedQty,
        forecastHorizonDays: horizonDays,
        dailyRunRate: Number(avgDaily.toFixed(2)),
        projectedDailyRate: Number(avgDaily.toFixed(2)),
        changePct: 0,
        trendDirection: 'stable',
        seasonalityStrength: 0,
        mae: 0,
        rmse: 0,
        modelName: 'Historical Average Baseline (Limited History)',
        inventoryInsight:
          'Limited sales history (< 3 distinct days). Collect more order dates before adjusting safety stock.',
        series: rawPoints.map((p) => ({ date: p.date, actual: p.value })),
      });
      continue;
    }

    const pipeline = await runForecastPipeline({
      rawPoints,
      targetMetric: 'quantity',
      horizonDays,
    });

    const predictedQuantity = Math.max(
      0,
      Math.round(pipeline.predictions.reduce((s, p) => s + p.predictedValue, 0)),
    );
    const spanDays = Math.max(1, pipeline.historicalSeries.length);
    const dailyRunRate = stats.totalQty / spanDays;
    const projectedDailyRate = predictedQuantity / horizonDays;
    const changePct =
      dailyRunRate > 0.01
        ? Number((((projectedDailyRate - dailyRunRate) / dailyRunRate) * 100).toFixed(1))
        : 0;

    const trendDirection: 'increasing' | 'declining' | 'stable' =
      changePct >= 8 ? 'increasing' : changePct <= -8 ? 'declining' : 'stable';

    let inventoryInsight = 'Demand is tracking steadily; maintain standard reorder cadence.';
    if (trendDirection === 'increasing') {
      inventoryInsight = `Projected demand is rising (+${changePct}% vs historical daily pace). Review safety stock and supplier lead times for the next ${horizonDays} days.`;
    } else if (trendDirection === 'declining') {
      inventoryInsight = `Projected demand is softening (${changePct}% vs historical daily pace). Avoid over-ordering and monitor sell-through velocity.`;
    }

    const combinedSeries = [
      ...pipeline.historicalSeries.slice(-30).map((p) => ({
        date: p.date,
        actual: p.value,
      })),
      ...pipeline.predictions.slice(0, 30).map((p) => ({
        date: p.date,
        predicted: p.predictedValue,
      })),
    ];

    results.push({
      productId: product.id,
      externalProductId: product.externalProductId,
      productName: product.name,
      category: product.category,
      historicalQuantity: stats.totalQty,
      historicalRevenue: Number(stats.totalRev.toFixed(2)),
      predictedQuantity,
      forecastHorizonDays: horizonDays,
      dailyRunRate: Number(dailyRunRate.toFixed(2)),
      projectedDailyRate: Number(projectedDailyRate.toFixed(2)),
      changePct,
      trendDirection,
      seasonalityStrength: pipeline.seasonalityStrength,
      mae: Number(pipeline.metrics.mae.toFixed(2)),
      rmse: Number(pipeline.metrics.rmse.toFixed(2)),
      modelName: pipeline.modelName,
      inventoryInsight,
      series: combinedSeries,
    });
  }

  return {
    hasData: results.length > 0,
    predictions: results,
    summary: {
      totalProductsAnalyzed: results.length,
      increasingCount: results.filter((r) => r.trendDirection === 'increasing').length,
      decliningCount: results.filter((r) => r.trendDirection === 'declining').length,
      stableCount: results.filter((r) => r.trendDirection === 'stable').length,
      totalPredictedUnits: results.reduce((s, r) => s + r.predictedQuantity, 0),
    },
    disclaimer:
      'Demand forecasts are analytical estimates derived from historical sales and are intended to support human inventory planning—not automated purchasing.',
  };
}
