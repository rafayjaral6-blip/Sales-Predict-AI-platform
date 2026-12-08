import { NextResponse } from 'next/server';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { customers, products, sales, salesImports } from '@/lib/db/schema';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { recordAuditLog } from '@/lib/audit';

export async function GET(request: Request) {
  try {
    const ctx = await requirePermission('analytics:read');
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get('pageSize') || 25)));
    const q = (searchParams.get('q') || '').trim();
    const offset = (page - 1) * pageSize;

    const baseCond = eq(sales.companyId, ctx.company.id);
    const whereClause = q
      ? and(
          baseCond,
          or(
            ilike(sales.externalOrderId, `%${q}%`),
            ilike(sales.region, `%${q}%`),
          ),
        )
      : baseCond;

    const [rows, countRes, importsList, productsCount, customersCount] = await Promise.all([
      db
        .select({
          id: sales.id,
          externalOrderId: sales.externalOrderId,
          orderDate: sales.orderDate,
          region: sales.region,
          totalRevenue: sales.totalRevenue,
          totalQuantity: sales.totalQuantity,
          currency: sales.currency,
          importId: sales.importId,
          customerName: customers.name,
        })
        .from(sales)
        .leftJoin(customers, eq(sales.customerId, customers.id))
        .where(whereClause)
        .orderBy(desc(sales.orderDate))
        .limit(pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(sales)
        .where(whereClause),
      db
        .select()
        .from(salesImports)
        .where(eq(salesImports.companyId, ctx.company.id))
        .orderBy(desc(salesImports.createdAt))
        .limit(20),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(products)
        .where(eq(products.companyId, ctx.company.id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(customers)
        .where(eq(customers.companyId, ctx.company.id)),
    ]);

    return NextResponse.json({
      sales: rows,
      total: countRes[0]?.count ?? 0,
      page,
      pageSize,
      imports: importsList,
      counts: {
        products: productsCount[0]?.count ?? 0,
        customers: customersCount[0]?.count ?? 0,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const DeleteSchema = z.object({
  saleId: z.string().uuid().optional(),
  importId: z.string().uuid().optional(),
});

export async function DELETE(request: Request) {
  try {
    const ctx = await requirePermission('sales:delete');
    const body = await request.json();
    const parsed = DeleteSchema.safeParse(body);
    if (!parsed.success || (!parsed.data.saleId && !parsed.data.importId)) {
      return NextResponse.json(
        { error: 'Provide either saleId or importId to delete.' },
        { status: 400 },
      );
    }

    if (parsed.data.saleId) {
      await db
        .delete(sales)
        .where(and(eq(sales.id, parsed.data.saleId), eq(sales.companyId, ctx.company.id)));

      await recordAuditLog({
        companyId: ctx.company.id,
        userId: ctx.user.id,
        action: 'sales.delete_record',
        resourceType: 'sale',
        resourceId: parsed.data.saleId,
      });

      return NextResponse.json({ deleted: true });
    }

    if (parsed.data.importId) {
      await db.transaction(async (tx) => {
        await tx
          .delete(sales)
          .where(
            and(
              eq(sales.importId, parsed.data.importId!),
              eq(sales.companyId, ctx.company.id),
            ),
          );
        await tx
          .delete(salesImports)
          .where(
            and(
              eq(salesImports.id, parsed.data.importId!),
              eq(salesImports.companyId, ctx.company.id),
            ),
          );
      });

      await recordAuditLog({
        companyId: ctx.company.id,
        userId: ctx.user.id,
        action: 'sales.delete_import_batch',
        resourceType: 'sales_import',
        resourceId: parsed.data.importId,
      });

      return NextResponse.json({ deleted: true });
    }

    return NextResponse.json({ deleted: false });
  } catch (err) {
    return handleApiError(err);
  }
}
