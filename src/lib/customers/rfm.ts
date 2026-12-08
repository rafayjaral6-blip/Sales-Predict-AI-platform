import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  customerSegmentMembers,
  customerSegments,
  customers,
  sales,
} from '@/lib/db/schema';

export type RfmSegmentName =
  | 'Champions'
  | 'Loyal Customers'
  | 'Potential Loyalists'
  | 'New Customers'
  | 'At Risk'
  | 'Lost Customers';

const SEGMENT_DESCRIPTIONS: Record<RfmSegmentName, string> = {
  Champions: 'Purchased recently, buy frequently, and generate the highest revenue.',
  'Loyal Customers': 'Buy regularly with strong spend; responsive to retention programs.',
  'Potential Loyalists': 'Recent buyers with moderate frequency who can grow into loyalists.',
  'New Customers': 'Made their first purchase recently with low order count so far.',
  'At Risk': 'Previously strong spenders or frequent buyers who have not ordered recently.',
  'Lost Customers': 'Lowest recency, frequency, and monetary engagement in the dataset.',
};

function assignQuintileScores(values: number[], ascendingBest: boolean): number[] {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return [5];

  const indexed = values.map((v, i) => ({ v, i }));
  indexed.sort((a, b) => (ascendingBest ? a.v - b.v : b.v - a.v));

  const scores = Array<number>(n).fill(3);
  indexed.forEach((item, rank) => {
    // rank 0 = worst, rank n-1 = best -> score 1..5
    const score = Math.min(5, Math.max(1, Math.floor((rank / n) * 5) + 1));
    scores[item.i] = score;
  });
  return scores;
}

function classifyRfmSegment(r: number, f: number, m: number): RfmSegmentName {
  if (r >= 4 && f >= 4 && m >= 4) return 'Champions';
  if (f >= 4 && r >= 3) return 'Loyal Customers';
  if (r >= 4 && f === 1) return 'New Customers';
  if (r >= 3 && f >= 2) return 'Potential Loyalists';
  if (r <= 2 && (f >= 3 || m >= 3)) return 'At Risk';
  return 'Lost Customers';
}

export interface CustomerSegmentOverview {
  hasData: boolean;
  segments: Array<{
    id: string;
    name: RfmSegmentName;
    description: string;
    customerCount: number;
    totalRevenue: number;
    avgRevenue: number;
    avgFrequency: number;
    avgRecencyDays: number;
  }>;
  members: Array<{
    customerId: string;
    externalCustomerId: string;
    customerName: string;
    region: string;
    segmentName: RfmSegmentName;
    recencyDays: number;
    frequencyCount: number;
    monetaryValue: number;
    rScore: number;
    fScore: number;
    mScore: number;
    rfmScore: number;
  }>;
  disclaimer: string;
}

export async function computeAndPersistRfmSegments(
  companyId: string,
): Promise<CustomerSegmentOverview> {
  const [companyCustomers, companySales] = await Promise.all([
    db.select().from(customers).where(eq(customers.companyId, companyId)),
    db.select().from(sales).where(eq(sales.companyId, companyId)),
  ]);

  if (companyCustomers.length === 0 || companySales.length === 0) {
    return {
      hasData: false,
      segments: [],
      members: [],
      disclaimer:
        'Customer segments are analytical RFM classifications of historical purchases, not guaranteed predictions of future behavior.',
    };
  }

  // Reference date = max(latest sale date, now) or latest sale date so historical datasets segment accurately
  let maxSaleDate = new Date(0);
  const custAgg = new Map<
    string,
    { lastOrder: Date; frequency: number; monetary: number }
  >();

  for (const s of companySales) {
    if (s.orderDate > maxSaleDate) maxSaleDate = s.orderDate;
    if (!s.customerId) continue;
    const prev = custAgg.get(s.customerId) ?? {
      lastOrder: s.orderDate,
      frequency: 0,
      monetary: 0,
    };
    if (s.orderDate > prev.lastOrder) prev.lastOrder = s.orderDate;
    prev.frequency += 1;
    prev.monetary += Number(s.totalRevenue);
    custAgg.set(s.customerId, prev);
  }

  const activeCustomers = companyCustomers
    .map((c) => {
      const agg = custAgg.get(c.id);
      if (!agg) return null;
      const recencyDays = Math.max(
        0,
        Math.round((maxSaleDate.getTime() - agg.lastOrder.getTime()) / (86400 * 1000)),
      );
      return {
        customer: c,
        recencyDays,
        frequencyCount: agg.frequency,
        monetaryValue: Number(agg.monetary.toFixed(2)),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (activeCustomers.length === 0) {
    return {
      hasData: false,
      segments: [],
      members: [],
      disclaimer:
        'Customer segments are analytical RFM classifications of historical purchases, not guaranteed predictions of future behavior.',
    };
  }

  // Recency: smaller days is better -> ascendingBest = false
  const rScores = assignQuintileScores(
    activeCustomers.map((c) => c.recencyDays),
    false,
  );
  const fScores = assignQuintileScores(
    activeCustomers.map((c) => c.frequencyCount),
    true,
  );
  const mScores = assignQuintileScores(
    activeCustomers.map((c) => c.monetaryValue),
    true,
  );

  const memberAssignments = activeCustomers.map((c, idx) => {
    const rScore = rScores[idx];
    const fScore = fScores[idx];
    const mScore = mScores[idx];
    const segmentName = classifyRfmSegment(rScore, fScore, mScore);
    return {
      customerId: c.customer.id,
      externalCustomerId: c.customer.externalCustomerId,
      customerName: c.customer.name,
      region: c.customer.region,
      segmentName,
      recencyDays: c.recencyDays,
      frequencyCount: c.frequencyCount,
      monetaryValue: c.monetaryValue,
      rScore,
      fScore,
      mScore,
      rfmScore: rScore + fScore + mScore,
    };
  });

  // Aggregate per segment
  const segmentOrder: RfmSegmentName[] = [
    'Champions',
    'Loyal Customers',
    'Potential Loyalists',
    'New Customers',
    'At Risk',
    'Lost Customers',
  ];

  const segmentAgg = new Map<
    RfmSegmentName,
    { count: number; totalRev: number; totalFreq: number; totalRecency: number }
  >();
  for (const name of segmentOrder) {
    segmentAgg.set(name, { count: 0, totalRev: 0, totalFreq: 0, totalRecency: 0 });
  }
  for (const m of memberAssignments) {
    const agg = segmentAgg.get(m.segmentName)!;
    agg.count += 1;
    agg.totalRev += m.monetaryValue;
    agg.totalFreq += m.frequencyCount;
    agg.totalRecency += m.recencyDays;
  }

  const persistedSegments: CustomerSegmentOverview['segments'] = [];

  await db.transaction(async (tx) => {
    await tx.delete(customerSegmentMembers).where(eq(customerSegmentMembers.companyId, companyId));
    await tx.delete(customerSegments).where(eq(customerSegments.companyId, companyId));

    const segmentIdMap = new Map<RfmSegmentName, string>();
    for (const name of segmentOrder) {
      const agg = segmentAgg.get(name)!;
      const avgRev = agg.count > 0 ? agg.totalRev / agg.count : 0;
      const avgFreq = agg.count > 0 ? agg.totalFreq / agg.count : 0;
      const avgRec = agg.count > 0 ? agg.totalRecency / agg.count : 0;

      const [inserted] = await tx
        .insert(customerSegments)
        .values({
          companyId,
          name,
          description: SEGMENT_DESCRIPTIONS[name],
          customerCount: agg.count,
          totalRevenue: agg.totalRev.toFixed(2),
          avgRevenue: avgRev.toFixed(2),
          avgFrequency: avgFreq.toFixed(2),
          avgRecencyDays: avgRec.toFixed(2),
        })
        .returning();

      segmentIdMap.set(name, inserted.id);
      persistedSegments.push({
        id: inserted.id,
        name,
        description: inserted.description,
        customerCount: inserted.customerCount,
        totalRevenue: Number(inserted.totalRevenue),
        avgRevenue: Number(inserted.avgRevenue),
        avgFrequency: Number(inserted.avgFrequency),
        avgRecencyDays: Number(inserted.avgRecencyDays),
      });
    }

    for (let i = 0; i < memberAssignments.length; i += 300) {
      const batch = memberAssignments.slice(i, i + 300);
      await tx.insert(customerSegmentMembers).values(
        batch.map((m) => ({
          companyId,
          segmentId: segmentIdMap.get(m.segmentName)!,
          customerId: m.customerId,
          recencyDays: m.recencyDays,
          frequencyCount: m.frequencyCount,
          monetaryValue: m.monetaryValue.toFixed(2),
          rScore: m.rScore,
          fScore: m.fScore,
          mScore: m.mScore,
          rfmScore: m.rfmScore,
        })),
      );
    }
  });

  return {
    hasData: true,
    segments: persistedSegments,
    members: memberAssignments.sort((a, b) => b.monetaryValue - a.monetaryValue),
    disclaimer:
      'Customer segments are analytical RFM classifications of historical purchases, not guaranteed predictions of future behavior.',
  };
}
