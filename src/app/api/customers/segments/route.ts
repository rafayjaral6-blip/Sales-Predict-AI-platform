import { NextResponse } from 'next/server';
import { computeAndPersistRfmSegments } from '@/lib/customers/rfm';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await requirePermission('customers:read');
    const data = await computeAndPersistRfmSegments(ctx.company.id);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST() {
  try {
    const ctx = await requirePermission('customers:read');
    const data = await computeAndPersistRfmSegments(ctx.company.id);
    await recordAuditLog({
      companyId: ctx.company.id,
      userId: ctx.user.id,
      action: 'customers.rfm_refresh',
      resourceType: 'customer_segment',
      metadata: { segmentedCustomers: data.members.length },
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
