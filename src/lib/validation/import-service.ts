import { eq, inArray, and } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  customers,
  notifications,
  products,
  saleItems,
  sales,
  salesImportErrors,
  salesImports,
} from '@/lib/db/schema';
import { incrementUsage, recordAuditLog } from '@/lib/audit';
import {
  ColumnMapping,
  ImportRowError,
  ParsedDataset,
  validateMappedRows,
} from './sales-import';

export interface ImportSummaryResult {
  importId: string;
  fileName: string;
  fileType: 'csv' | 'xlsx';
  status: 'completed' | 'completed_with_errors' | 'failed';
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  totalRevenueImported: number;
  errorsPreview: ImportRowError[];
}

export async function executeSalesImport(params: {
  companyId: string;
  userId: string;
  dataset: ParsedDataset;
  mapping: ColumnMapping;
  ipAddress?: string | null;
}): Promise<ImportSummaryResult> {
  const { companyId, userId, dataset, mapping, ipAddress } = params;

  // Fetch existing order IDs for this company to detect duplicates accurately
  const existingSales = await db
    .select({ externalOrderId: sales.externalOrderId })
    .from(sales)
    .where(eq(sales.companyId, companyId));

  const existingOrderIds = new Set(existingSales.map((s) => s.externalOrderId));

  const { validRows, errors, duplicateCount } = validateMappedRows(
    dataset.rows,
    mapping,
    existingOrderIds,
  );

  const totalRows = dataset.rows.length;
  const status: 'completed' | 'completed_with_errors' | 'failed' =
    validRows.length === 0 && errors.length > 0
      ? 'failed'
      : errors.length > 0
        ? 'completed_with_errors'
        : 'completed';

  let importId = '';
  let totalRevenueImported = 0;

  await db.transaction(async (tx) => {
    const [importRecord] = await tx
      .insert(salesImports)
      .values({
        companyId,
        uploadedBy: userId,
        fileName: dataset.fileName,
        fileType: dataset.fileType,
        fileSizeBytes: dataset.fileSizeBytes,
        status,
        totalRows,
        validRows: validRows.length,
        errorRows: errors.length,
        duplicateRows: duplicateCount,
        columnMapping: mapping as Record<string, string>,
      })
      .returning();

    importId = importRecord.id;

    // Persist every validation/duplicate error for user review & downloadable CSV report
    if (errors.length > 0) {
      const errorChunks = 500;
      for (let i = 0; i < errors.length; i += errorChunks) {
        const chunk = errors.slice(i, i + errorChunks);
        await tx.insert(salesImportErrors).values(
          chunk.map((e) => ({
            companyId,
            importId,
            rowNumber: e.rowNumber,
            errorType: e.errorType,
            field: e.field,
            message: e.message,
            rawData: e.rawData,
          })),
        );
      }
    }

    if (validRows.length === 0) {
      return;
    }

    // 1. Upsert Products
    const uniqueProducts = new Map<
      string,
      { externalProductId: string; name: string; category: string; unitPrice: number }
    >();
    for (const r of validRows) {
      uniqueProducts.set(r.externalProductId, {
        externalProductId: r.externalProductId,
        name: r.productName,
        category: r.category,
        unitPrice: r.unitPrice,
      });
    }

    const existingProducts = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.companyId, companyId),
          inArray(products.externalProductId, Array.from(uniqueProducts.keys())),
        ),
      );

    const productIdMap = new Map<string, string>();
    for (const p of existingProducts) {
      productIdMap.set(p.externalProductId, p.id);
    }

    const missingProducts = Array.from(uniqueProducts.values()).filter(
      (p) => !productIdMap.has(p.externalProductId),
    );
    if (missingProducts.length > 0) {
      for (let i = 0; i < missingProducts.length; i += 300) {
        const inserted = await tx
          .insert(products)
          .values(
            missingProducts.slice(i, i + 300).map((p) => ({
              companyId,
              externalProductId: p.externalProductId,
              name: p.name,
              category: p.category,
              unitPrice: p.unitPrice.toFixed(2),
            })),
          )
          .returning();
        for (const p of inserted) {
          productIdMap.set(p.externalProductId, p.id);
        }
      }
    }

    // 2. Upsert Customers
    const uniqueCustomers = new Map<
      string,
      { externalCustomerId: string; name: string; region: string }
    >();
    for (const r of validRows) {
      uniqueCustomers.set(r.externalCustomerId, {
        externalCustomerId: r.externalCustomerId,
        name: r.customerName,
        region: r.region,
      });
    }

    const existingCustomers = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.companyId, companyId),
          inArray(customers.externalCustomerId, Array.from(uniqueCustomers.keys())),
        ),
      );

    const customerIdMap = new Map<string, string>();
    for (const c of existingCustomers) {
      customerIdMap.set(c.externalCustomerId, c.id);
    }

    const missingCustomers = Array.from(uniqueCustomers.values()).filter(
      (c) => !customerIdMap.has(c.externalCustomerId),
    );
    if (missingCustomers.length > 0) {
      for (let i = 0; i < missingCustomers.length; i += 300) {
        const inserted = await tx
          .insert(customers)
          .values(
            missingCustomers.slice(i, i + 300).map((c) => ({
              companyId,
              externalCustomerId: c.externalCustomerId,
              name: c.name,
              region: c.region,
            })),
          )
          .returning();
        for (const c of inserted) {
          customerIdMap.set(c.externalCustomerId, c.id);
        }
      }
    }

    // 3. Aggregate orders by externalOrderId (multi-line orders become 1 sale + N sale_items)
    const ordersMap = new Map<
      string,
      {
        externalOrderId: string;
        orderDate: Date;
        customerId: string | undefined;
        region: string;
        totalRevenue: number;
        totalQuantity: number;
        items: Array<{
          productId: string;
          quantity: number;
          unitPrice: number;
          revenue: number;
        }>;
      }
    >();

    for (const row of validRows) {
      totalRevenueImported += row.revenue;
      const prodId = productIdMap.get(row.externalProductId)!;
      const custId = customerIdMap.get(row.externalCustomerId);

      const existingOrder = ordersMap.get(row.externalOrderId);
      if (existingOrder) {
        existingOrder.totalRevenue += row.revenue;
        existingOrder.totalQuantity += row.quantity;
        existingOrder.items.push({
          productId: prodId,
          quantity: row.quantity,
          unitPrice: row.unitPrice,
          revenue: row.revenue,
        });
      } else {
        ordersMap.set(row.externalOrderId, {
          externalOrderId: row.externalOrderId,
          orderDate: row.orderDate,
          customerId: custId,
          region: row.region,
          totalRevenue: row.revenue,
          totalQuantity: row.quantity,
          items: [
            {
              productId: prodId,
              quantity: row.quantity,
              unitPrice: row.unitPrice,
              revenue: row.revenue,
            },
          ],
        });
      }
    }

    const orderList = Array.from(ordersMap.values());
    const saleIdByOrderExt = new Map<string, string>();

    for (let i = 0; i < orderList.length; i += 300) {
      const batch = orderList.slice(i, i + 300);
      const insertedSales = await tx
        .insert(sales)
        .values(
          batch.map((o) => ({
            companyId,
            importId,
            externalOrderId: o.externalOrderId,
            orderDate: o.orderDate,
            customerId: o.customerId ?? null,
            region: o.region,
            totalRevenue: o.totalRevenue.toFixed(2),
            totalQuantity: o.totalQuantity,
            currency: 'USD',
          })),
        )
        .returning();

      for (const s of insertedSales) {
        saleIdByOrderExt.set(s.externalOrderId, s.id);
      }
    }

    const allSaleItems: Array<{
      companyId: string;
      saleId: string;
      productId: string;
      quantity: number;
      unitPrice: string;
      revenue: string;
    }> = [];

    for (const order of orderList) {
      const saleId = saleIdByOrderExt.get(order.externalOrderId)!;
      for (const item of order.items) {
        allSaleItems.push({
          companyId,
          saleId,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toFixed(2),
          revenue: item.revenue.toFixed(2),
        });
      }
    }

    for (let i = 0; i < allSaleItems.length; i += 500) {
      await tx.insert(saleItems).values(allSaleItems.slice(i, i + 500));
    }

    await tx.insert(notifications).values({
      companyId,
      userId,
      title: 'Sales Import Completed',
      message: `Imported ${validRows.length} valid rows from ${dataset.fileName}${errors.length > 0 ? ` (${errors.length} rows flagged for review)` : ''}.`,
      type: errors.length > 0 ? 'warning' : 'success',
      link: '/import',
    });
  });

  if (validRows.length > 0) {
    await incrementUsage(companyId, 'uploadedRecordsCount', validRows.length);
  }

  await recordAuditLog({
    companyId,
    userId,
    action: 'sales.import',
    resourceType: 'sales_import',
    resourceId: importId,
    status: status === 'failed' ? 'error' : 'success',
    ipAddress,
    metadata: {
      fileName: dataset.fileName,
      totalRows,
      validRows: validRows.length,
      errorRows: errors.length,
      duplicateRows: duplicateCount,
    },
  });

  return {
    importId,
    fileName: dataset.fileName,
    fileType: dataset.fileType,
    status,
    totalRows,
    validRows: validRows.length,
    errorRows: errors.length,
    duplicateRows: duplicateCount,
    totalRevenueImported: Number(totalRevenueImported.toFixed(2)),
    errorsPreview: errors.slice(0, 50),
  };
}
