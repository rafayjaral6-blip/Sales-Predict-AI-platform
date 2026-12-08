import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '@/lib/db';
import { customers, products, saleItems, sales } from '@/lib/db/schema';

export type DatePreset = 'today' | '7d' | '30d' | '90d' | '12m' | 'custom' | 'all';

export interface AnalyticsFilter {
  preset: DatePreset;
  startDate?: string;
  endDate?: string;
  category?: string;
  region?: string;
}

export interface AnalyticsSummary {
  hasData: boolean;
  kpis: {
    totalRevenue: number;
    totalOrders: number;
    totalProductsSold: number;
    averageOrderValue: number;
    salesGrowthPct: number | null;
    uniqueCustomers: number;
  };
  dailySales: Array<{ date: string; revenue: number; orders: number; units: number }>;
  monthlyRevenue: Array<{ month: string; revenue: number; orders: number; units: number }>;
  bestSellingProducts: Array<{
    productId: string;
    name: string;
    category: string;
    quantity: number;
    revenue: number;
  }>;
  revenueByCategory: Array<{ category: string; revenue: number; quantity: number; sharePct: number }>;
  revenueByRegion: Array<{ region: string; revenue: number; orders: number; sharePct: number }>;
  customerTrends: Array<{
    month: string;
    newCustomers: number;
    returningCustomers: number;
    avgSpend: number;
  }>;
  filterOptions: {
    categories: string[];
    regions: string[];
    products: Array<{ id: string; name: string; category: string }>;
  };
  dateRange: {
    start: string | null;
    end: string | null;
  };
}

export function resolveDateRange(filter: AnalyticsFilter): { start?: Date; end?: Date } {
  const now = new Date();
  const endOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999),
  );

  switch (filter.preset) {
    case 'today': {
      const start = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
      );
      return { start, end: endOfToday };
    }
    case '7d': {
      const start = new Date(endOfToday.getTime() - 6 * 86400 * 1000);
      start.setUTCHours(0, 0, 0, 0);
      return { start, end: endOfToday };
    }
    case '30d': {
      const start = new Date(endOfToday.getTime() - 29 * 86400 * 1000);
      start.setUTCHours(0, 0, 0, 0);
      return { start, end: endOfToday };
    }
    case '90d': {
      const start = new Date(endOfToday.getTime() - 89 * 86400 * 1000);
      start.setUTCHours(0, 0, 0, 0);
      return { start, end: endOfToday };
    }
    case '12m': {
      const start = new Date(endOfToday);
      start.setUTCFullYear(start.getUTCFullYear() - 1);
      start.setUTCHours(0, 0, 0, 0);
      return { start, end: endOfToday };
    }
    case 'custom': {
      const start = filter.startDate ? new Date(`${filter.startDate}T00:00:00.000Z`) : undefined;
      const end = filter.endDate ? new Date(`${filter.endDate}T23:59:59.999Z`) : undefined;
      return {
        start: start && !Number.isNaN(start.getTime()) ? start : undefined,
        end: end && !Number.isNaN(end.getTime()) ? end : undefined,
      };
    }
    case 'all':
    default:
      return {};
  }
}

export async function getCompanyAnalytics(
  companyId: string,
  filter: AnalyticsFilter = { preset: 'all' },
): Promise<AnalyticsSummary> {
  const [companyProducts, companyCustomers] = await Promise.all([
    db.select().from(products).where(eq(products.companyId, companyId)),
    db.select().from(customers).where(eq(customers.companyId, companyId)),
  ]);

  const categoriesSet = new Set<string>();
  const productMap = new Map<string, { id: string; name: string; category: string }>();
  for (const p of companyProducts) {
    categoriesSet.add(p.category);
    productMap.set(p.id, { id: p.id, name: p.name, category: p.category });
  }

  const { start, end } = resolveDateRange(filter);

  const conditions = [eq(sales.companyId, companyId)];
  if (start) conditions.push(gte(sales.orderDate, start));
  if (end) conditions.push(lte(sales.orderDate, end));
  if (filter.region && filter.region !== 'all') {
    conditions.push(eq(sales.region, filter.region));
  }

  const filteredSales = await db
    .select()
    .from(sales)
    .where(and(...conditions))
    .orderBy(desc(sales.orderDate));

  // Also fetch all sales dates & regions for filter options / customer first-purchase tracking
  const allCompanySales = await db
    .select({
      id: sales.id,
      orderDate: sales.orderDate,
      customerId: sales.customerId,
      region: sales.region,
      totalRevenue: sales.totalRevenue,
    })
    .from(sales)
    .where(eq(sales.companyId, companyId));

  const regionsSet = new Set<string>();
  const customerFirstOrder = new Map<string, string>();
  for (const s of allCompanySales) {
    regionsSet.add(s.region);
    if (s.customerId) {
      const monthKey = s.orderDate.toISOString().slice(0, 7);
      const prev = customerFirstOrder.get(s.customerId);
      if (!prev || monthKey < prev) {
        customerFirstOrder.set(s.customerId, monthKey);
      }
    }
  }

  if (allCompanySales.length === 0) {
    return {
      hasData: false,
      kpis: {
        totalRevenue: 0,
        totalOrders: 0,
        totalProductsSold: 0,
        averageOrderValue: 0,
        salesGrowthPct: null,
        uniqueCustomers: 0,
      },
      dailySales: [],
      monthlyRevenue: [],
      bestSellingProducts: [],
      revenueByCategory: [],
      revenueByRegion: [],
      customerTrends: [],
      filterOptions: {
        categories: [],
        regions: [],
        products: [],
      },
      dateRange: {
        start: start ? start.toISOString().slice(0, 10) : null,
        end: end ? end.toISOString().slice(0, 10) : null,
      },
    };
  }

  const filteredItems = await db
    .select({
      saleId: saleItems.saleId,
      productId: saleItems.productId,
      quantity: saleItems.quantity,
      revenue: saleItems.revenue,
    })
    .from(saleItems)
    .where(eq(saleItems.companyId, companyId));

  const saleLookup = new Map(filteredSales.map((s) => [s.id, s]));

  // Apply category filter if chosen
  const validSaleIdsByCategory = new Set<string>();
  const itemsInRange = filteredItems.filter((item) => {
    const sale = saleLookup.get(item.saleId);
    if (!sale) return false;
    if (filter.category && filter.category !== 'all') {
      const prod = productMap.get(item.productId);
      if (!prod || prod.category !== filter.category) return false;
    }
    validSaleIdsByCategory.add(item.saleId);
    return true;
  });

  const activeSales =
    filter.category && filter.category !== 'all'
      ? filteredSales.filter((s) => validSaleIdsByCategory.has(s.id))
      : filteredSales;

  let totalRevenue = 0;
  let totalProductsSold = 0;
  const uniqueCustomersSet = new Set<string>();

  const dailyMap = new Map<string, { revenue: number; orders: number; units: number }>();
  const monthlyMap = new Map<string, { revenue: number; orders: number; units: number }>();
  const regionMap = new Map<string, { revenue: number; orders: number }>();
  const customerMonthly = new Map<
    string,
    { newSet: Set<string>; returningSet: Set<string>; revenue: number }
  >();

  // Calculate revenue per sale considering category filter if active
  const saleFilteredRevenue = new Map<string, { revenue: number; units: number }>();
  for (const item of itemsInRange) {
    const rev = Number(item.revenue);
    const prev = saleFilteredRevenue.get(item.saleId) ?? { revenue: 0, units: 0 };
    prev.revenue += rev;
    prev.units += item.quantity;
    saleFilteredRevenue.set(item.saleId, prev);
  }

  for (const sale of activeSales) {
    const rev =
      filter.category && filter.category !== 'all'
        ? (saleFilteredRevenue.get(sale.id)?.revenue ?? 0)
        : Number(sale.totalRevenue);
    const units =
      filter.category && filter.category !== 'all'
        ? (saleFilteredRevenue.get(sale.id)?.units ?? 0)
        : sale.totalQuantity;

    totalRevenue += rev;
    totalProductsSold += units;
    if (sale.customerId) uniqueCustomersSet.add(sale.customerId);

    const dayKey = sale.orderDate.toISOString().slice(0, 10);
    const dPrev = dailyMap.get(dayKey) ?? { revenue: 0, orders: 0, units: 0 };
    dPrev.revenue += rev;
    dPrev.orders += 1;
    dPrev.units += units;
    dailyMap.set(dayKey, dPrev);

    const monthKey = sale.orderDate.toISOString().slice(0, 7);
    const mPrev = monthlyMap.get(monthKey) ?? { revenue: 0, orders: 0, units: 0 };
    mPrev.revenue += rev;
    mPrev.orders += 1;
    mPrev.units += units;
    monthlyMap.set(monthKey, mPrev);

    const rPrev = regionMap.get(sale.region) ?? { revenue: 0, orders: 0 };
    rPrev.revenue += rev;
    rPrev.orders += 1;
    regionMap.set(sale.region, rPrev);

    if (sale.customerId) {
      const cm = customerMonthly.get(monthKey) ?? {
        newSet: new Set<string>(),
        returningSet: new Set<string>(),
        revenue: 0,
      };
      const firstMonth = customerFirstOrder.get(sale.customerId);
      if (firstMonth === monthKey) {
        cm.newSet.add(sale.customerId);
      } else {
        cm.returningSet.add(sale.customerId);
      }
      cm.revenue += rev;
      customerMonthly.set(monthKey, cm);
    }
  }

  // Product and Category Breakdown
  const productAgg = new Map<string, { name: string; category: string; quantity: number; revenue: number }>();
  const categoryAgg = new Map<string, { revenue: number; quantity: number }>();

  for (const item of itemsInRange) {
    const prod = productMap.get(item.productId);
    if (!prod) continue;
    const rev = Number(item.revenue);
    const pPrev = productAgg.get(item.productId) ?? {
      name: prod.name,
      category: prod.category,
      quantity: 0,
      revenue: 0,
    };
    pPrev.quantity += item.quantity;
    pPrev.revenue += rev;
    productAgg.set(item.productId, pPrev);

    const cPrev = categoryAgg.get(prod.category) ?? { revenue: 0, quantity: 0 };
    cPrev.revenue += rev;
    cPrev.quantity += item.quantity;
    categoryAgg.set(prod.category, cPrev);
  }

  // Compute sales growth % comparing first half vs second half of the selected window (or prev period when start & end exist)
  let salesGrowthPct: number | null = null;
  if (start && end) {
    const durationMs = end.getTime() - start.getTime();
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - durationMs);
    let prevRev = 0;
    for (const s of allCompanySales) {
      if (s.orderDate >= prevStart && s.orderDate <= prevEnd) {
        prevRev += Number(s.totalRevenue);
      }
    }
    if (prevRev > 0) {
      salesGrowthPct = Number((((totalRevenue - prevRev) / prevRev) * 100).toFixed(1));
    }
  } else {
    const sortedMonths = Array.from(monthlyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    if (sortedMonths.length >= 2) {
      const prev = sortedMonths[sortedMonths.length - 2][1].revenue;
      const curr = sortedMonths[sortedMonths.length - 1][1].revenue;
      if (prev > 0) {
        salesGrowthPct = Number((((curr - prev) / prev) * 100).toFixed(1));
      }
    }
  }

  const totalOrders = activeSales.length;
  const averageOrderValue = totalOrders > 0 ? Number((totalRevenue / totalOrders).toFixed(2)) : 0;

  return {
    hasData: true,
    kpis: {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalOrders,
      totalProductsSold,
      averageOrderValue,
      salesGrowthPct,
      uniqueCustomers: uniqueCustomersSet.size || companyCustomers.length,
    },
    dailySales: Array.from(dailyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, val]) => ({
        date,
        revenue: Number(val.revenue.toFixed(2)),
        orders: val.orders,
        units: val.units,
      })),
    monthlyRevenue: Array.from(monthlyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, val]) => ({
        month,
        revenue: Number(val.revenue.toFixed(2)),
        orders: val.orders,
        units: val.units,
      })),
    bestSellingProducts: Array.from(productAgg.entries())
      .map(([productId, v]) => ({
        productId,
        name: v.name,
        category: v.category,
        quantity: v.quantity,
        revenue: Number(v.revenue.toFixed(2)),
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10),
    revenueByCategory: Array.from(categoryAgg.entries())
      .map(([category, v]) => ({
        category,
        revenue: Number(v.revenue.toFixed(2)),
        quantity: v.quantity,
        sharePct: totalRevenue > 0 ? Number(((v.revenue / totalRevenue) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue),
    revenueByRegion: Array.from(regionMap.entries())
      .map(([region, v]) => ({
        region,
        revenue: Number(v.revenue.toFixed(2)),
        orders: v.orders,
        sharePct: totalRevenue > 0 ? Number(((v.revenue / totalRevenue) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue),
    customerTrends: Array.from(customerMonthly.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, v]) => {
        const totalCust = v.newSet.size + v.returningSet.size;
        return {
          month,
          newCustomers: v.newSet.size,
          returningCustomers: v.returningSet.size,
          avgSpend: totalCust > 0 ? Number((v.revenue / totalCust).toFixed(2)) : 0,
        };
      }),
    filterOptions: {
      categories: Array.from(categoriesSet).sort(),
      regions: Array.from(regionsSet).sort(),
      products: companyProducts
        .map((p) => ({ id: p.id, name: p.name, category: p.category }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    },
    dateRange: {
      start: start ? start.toISOString().slice(0, 10) : null,
      end: end ? end.toISOString().slice(0, 10) : null,
    },
  };
}
