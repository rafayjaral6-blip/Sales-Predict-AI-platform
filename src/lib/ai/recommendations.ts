import OpenAI from 'openai';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  forecastingModels,
  forecasts,
  recommendations,
} from '@/lib/db/schema';
import { getCompanyAnalytics } from '@/lib/analytics/queries';
import { generateProductDemandPredictions } from '@/lib/forecasting/demand';
import { computeAndPersistRfmSegments } from '@/lib/customers/rfm';
import { incrementUsage, recordAuditLog } from '@/lib/audit';

export interface RecommendationCandidate {
  title: string;
  category: 'growth' | 'risk' | 'inventory' | 'customer' | 'seasonal' | 'regional';
  priority: 'high' | 'medium' | 'low';
  explanation: string;
  supportingData: Record<string, unknown>;
  suggestedAction: string;
}

const OpenAIRecommendationSchema = z.object({
  recommendations: z
    .array(
      z.object({
        title: z.string().min(4).max(160),
        category: z.enum(['growth', 'risk', 'inventory', 'customer', 'seasonal', 'regional']),
        priority: z.enum(['high', 'medium', 'low']),
        explanation: z.string().min(10).max(900),
        suggestedAction: z.string().min(10).max(600),
        supportingFactKey: z.string(),
      }),
    )
    .min(1)
    .max(8),
});

export async function generateBusinessRecommendations(params: {
  companyId: string;
  userId: string;
  companyName: string;
  currency: string;
}) {
  const { companyId, userId, companyName, currency } = params;

  const [analytics, demand, rfm, latestModels] = await Promise.all([
    getCompanyAnalytics(companyId, { preset: 'all' }),
    generateProductDemandPredictions(companyId, 30),
    computeAndPersistRfmSegments(companyId),
    db
      .select()
      .from(forecastingModels)
      .where(eq(forecastingModels.companyId, companyId))
      .orderBy(desc(forecastingModels.createdAt))
      .limit(1),
  ]);

  if (!analytics.hasData) {
    throw new Error('Import sales data first so recommendations can be grounded in real business metrics.');
  }

  let forecastSummary: Record<string, unknown> | null = null;
  if (latestModels.length > 0) {
    const model = latestModels[0];
    const pts = await db
      .select()
      .from(forecasts)
      .where(eq(forecasts.modelId, model.id));
    const predTotal = pts
      .filter((p) => p.isActual === 0)
      .reduce((s, p) => s + Number(p.predictedValue), 0);
    forecastSummary = {
      modelName: model.name,
      targetMetric: model.targetMetric,
      horizonDays: model.horizonDays,
      projectedTotal: Number(predTotal.toFixed(2)),
    };
  }

  // Deterministic grounded facts dictionary (prevents AI from inventing numbers)
  const topProduct = analytics.bestSellingProducts[0];
  const growingProduct = demand.predictions.find((p) => p.trendDirection === 'increasing');
  const decliningProduct = demand.predictions.find((p) => p.trendDirection === 'declining');
  const topCategory = analytics.revenueByCategory[0];
  const laggingRegion =
    analytics.revenueByRegion.length > 1
      ? analytics.revenueByRegion[analytics.revenueByRegion.length - 1]
      : null;
  const topRegion = analytics.revenueByRegion[0];
  const championsSegment = rfm.segments.find((s) => s.name === 'Champions');
  const atRiskSegment = rfm.segments.find((s) => s.name === 'At Risk');

  const sortedMonths = [...analytics.monthlyRevenue].sort((a, b) => b.revenue - a.revenue);
  const peakMonth = sortedMonths[0];

  const groundedFacts: Record<string, Record<string, unknown>> = {
    overall_kpis: {
      totalRevenue: analytics.kpis.totalRevenue,
      totalOrders: analytics.kpis.totalOrders,
      averageOrderValue: analytics.kpis.averageOrderValue,
      salesGrowthPct: analytics.kpis.salesGrowthPct,
      currency,
    },
    ...(topProduct
      ? {
          top_product: {
            name: topProduct.name,
            category: topProduct.category,
            revenue: topProduct.revenue,
            quantitySold: topProduct.quantity,
          },
        }
      : {}),
    ...(growingProduct
      ? {
          growing_product_demand: {
            productName: growingProduct.productName,
            historicalQuantity: growingProduct.historicalQuantity,
            predicted30dQuantity: growingProduct.predictedQuantity,
            changePct: growingProduct.changePct,
          },
        }
      : {}),
    ...(decliningProduct
      ? {
          declining_product_demand: {
            productName: decliningProduct.productName,
            historicalQuantity: decliningProduct.historicalQuantity,
            predicted30dQuantity: decliningProduct.predictedQuantity,
            changePct: decliningProduct.changePct,
          },
        }
      : {}),
    ...(topCategory
      ? {
          top_category: topCategory,
        }
      : {}),
    ...(topRegion && laggingRegion
      ? {
          regional_gap: {
            topRegion: topRegion.region,
            topRegionRevenue: topRegion.revenue,
            topRegionSharePct: topRegion.sharePct,
            laggingRegion: laggingRegion.region,
            laggingRegionRevenue: laggingRegion.revenue,
            laggingRegionSharePct: laggingRegion.sharePct,
          },
        }
      : {}),
    ...(championsSegment && championsSegment.customerCount > 0
      ? {
          champions_segment: {
            customerCount: championsSegment.customerCount,
            totalRevenue: championsSegment.totalRevenue,
            avgRevenue: championsSegment.avgRevenue,
          },
        }
      : {}),
    ...(atRiskSegment && atRiskSegment.customerCount > 0
      ? {
          at_risk_segment: {
            customerCount: atRiskSegment.customerCount,
            totalRevenue: atRiskSegment.totalRevenue,
            avgRecencyDays: atRiskSegment.avgRecencyDays,
          },
        }
      : {}),
    ...(peakMonth
      ? {
          peak_seasonality_month: peakMonth,
        }
      : {}),
    ...(forecastSummary ? { latest_forecast: forecastSummary } : {}),
  };

  // Build transparent rule-based baseline recommendations first
  const ruleBased: RecommendationCandidate[] = [];

  if (growingProduct) {
    ruleBased.push({
      title: `Rising Demand Alert: ${growingProduct.productName}`,
      category: 'inventory',
      priority: 'high',
      explanation: `${growingProduct.productName} shows a +${growingProduct.changePct}% projected demand increase (${growingProduct.predictedQuantity} units forecast over the next 30 days vs ${growingProduct.historicalQuantity} historical units sold).`,
      supportingData: groundedFacts.growing_product_demand,
      suggestedAction: `Review inventory safety stock and supplier lead times for ${growingProduct.productName} to avoid stockouts during peak demand.`,
    });
  }

  if (decliningProduct) {
    ruleBased.push({
      title: `Softening Demand for ${decliningProduct.productName}`,
      category: 'risk',
      priority: 'medium',
      explanation: `${decliningProduct.productName} is projected to decline by ${decliningProduct.changePct}% in daily run rate (${decliningProduct.predictedQuantity} expected units over 30 days).`,
      supportingData: groundedFacts.declining_product_demand,
      suggestedAction: `Audit pricing, bundling, or promotional placement for ${decliningProduct.productName} and avoid excess replenishment orders.`,
    });
  }

  if (championsSegment && championsSegment.customerCount > 0) {
    ruleBased.push({
      title: `Champions Segment Drives ${currency} ${championsSegment.totalRevenue.toLocaleString()}`,
      category: 'customer',
      priority: 'high',
      explanation: `${championsSegment.customerCount} Champion customers generate an average of ${currency} ${championsSegment.avgRevenue.toLocaleString()} per customer with high purchase frequency.`,
      supportingData: groundedFacts.champions_segment,
      suggestedAction: `Launch VIP early-access offers or loyalty perks for your ${championsSegment.customerCount} Champions to protect retention and referral velocity.`,
    });
  }

  if (atRiskSegment && atRiskSegment.customerCount > 0) {
    ruleBased.push({
      title: `Re-engage ${atRiskSegment.customerCount} At-Risk Customers`,
      category: 'customer',
      priority: 'high',
      explanation: `${atRiskSegment.customerCount} previously active customers representing ${currency} ${atRiskSegment.totalRevenue.toLocaleString()} in historical revenue have averaged ${atRiskSegment.avgRecencyDays} days since their last purchase.`,
      supportingData: groundedFacts.at_risk_segment,
      suggestedAction: `Run a targeted win-back email campaign with personalized product recommendations to recover At-Risk accounts.`,
    });
  }

  if (laggingRegion && topRegion) {
    ruleBased.push({
      title: `Regional Performance Opportunity in ${laggingRegion.region}`,
      category: 'regional',
      priority: 'medium',
      explanation: `${laggingRegion.region} accounts for ${laggingRegion.sharePct}% of revenue (${currency} ${laggingRegion.revenue.toLocaleString()}), trailing ${topRegion.region} at ${topRegion.sharePct}% (${currency} ${topRegion.revenue.toLocaleString()}).`,
      supportingData: groundedFacts.regional_gap,
      suggestedAction: `Evaluate regional marketing spend, shipping SLAs, and top-performing catalog assortment in ${laggingRegion.region}.`,
    });
  }

  if (peakMonth) {
    ruleBased.push({
      title: `Peak Seasonal Revenue Observed in ${peakMonth.month}`,
      category: 'seasonal',
      priority: 'medium',
      explanation: `${peakMonth.month} recorded your highest monthly revenue at ${currency} ${peakMonth.revenue.toLocaleString()} across ${peakMonth.orders} orders (${peakMonth.units} units).`,
      supportingData: groundedFacts.peak_seasonality_month,
      suggestedAction: `Align promotional campaigns and inventory staging 3-4 weeks ahead of similar seasonal peaks.`,
    });
  }

  if (ruleBased.length === 0 && topProduct) {
    ruleBased.push({
      title: `Scale Core Revenue Driver: ${topProduct.name}`,
      category: 'growth',
      priority: 'medium',
      explanation: `${topProduct.name} (${topProduct.category}) leads sales with ${currency} ${topProduct.revenue.toLocaleString()} across ${topProduct.quantity} units sold.`,
      supportingData: groundedFacts.top_product,
      suggestedAction: `Feature ${topProduct.name} in cross-sell bundles to lift overall Average Order Value (${currency} ${analytics.kpis.averageOrderValue.toLocaleString()}).`,
    });
  }

  let finalItems = ruleBased;
  let source: 'openai' | 'rule_engine' = 'rule_engine';

  // Use OpenAI API server-side when configured, strictly grounded in validated DB metrics
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (apiKey) {
    try {
      const client = new OpenAI({ apiKey });
      const completion = await client.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You are a senior business intelligence analyst for SalesPredict AI. Generate 4 to 6 concise, high-impact business recommendations strictly grounded in the provided JSON metrics. NEVER invent numbers, percentages, products, or regions that are not in the input JSON. Every recommendation must cite one key from groundedFacts in `supportingFactKey`. Return JSON matching: { "recommendations": [{ "title": string, "category": "growth"|"risk"|"inventory"|"customer"|"seasonal"|"regional", "priority": "high"|"medium"|"low", "explanation": string, "suggestedAction": string, "supportingFactKey": string }] }.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              companyName,
              currency,
              groundedFacts,
            }),
          },
        ],
      });

      const content = completion.choices[0]?.message?.content;
      if (content) {
        const parsed = OpenAIRecommendationSchema.safeParse(JSON.parse(content));
        if (parsed.success) {
          finalItems = parsed.data.recommendations.map((rec) => ({
            title: rec.title,
            category: rec.category,
            priority: rec.priority,
            explanation: rec.explanation,
            suggestedAction: rec.suggestedAction,
            supportingData:
              groundedFacts[rec.supportingFactKey] ?? groundedFacts.overall_kpis,
          }));
          source = 'openai';
        }
      }
    } catch (err) {
      console.warn('[OpenAI Recommendation Fallback] Using deterministic rule engine:', err);
    }
  }

  // Persist recommendations in PostgreSQL
  const inserted = await db
    .insert(recommendations)
    .values(
      finalItems.map((item) => ({
        companyId,
        title: item.title,
        category: item.category,
        priority: item.priority,
        explanation: item.explanation,
        supportingData: item.supportingData,
        suggestedAction: item.suggestedAction,
        source,
        status: 'active',
        createdBy: userId,
      })),
    )
    .returning();

  await incrementUsage(companyId, 'aiRequestsCount', 1);
  await recordAuditLog({
    companyId,
    userId,
    action: 'recommendations.generate',
    resourceType: 'recommendation',
    status: 'success',
    metadata: { count: inserted.length, source },
  });

  return {
    source,
    recommendations: inserted,
  };
}
