import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseUploadedFile,
  suggestColumnMapping,
  validateMappedRows,
} from '../src/lib/validation/sales-import';
import { runForecastPipeline } from '../src/lib/forecasting/engine';
import { hasPermission } from '../src/lib/permissions';

test('suggestColumnMapping maps heterogeneous CSV headers accurately', () => {
  const mapping = suggestColumnMapping([
    'Invoice',
    'Sale Date',
    'SKU',
    'Item Name',
    'Department',
    'Qty',
    'Price',
    'Gross Sales',
    'Client ID',
    'Buyer',
    'Territory',
  ]);

  assert.equal(mapping.orderId, 'Invoice');
  assert.equal(mapping.orderDate, 'Sale Date');
  assert.equal(mapping.productId, 'SKU');
  assert.equal(mapping.productName, 'Item Name');
  assert.equal(mapping.category, 'Department');
  assert.equal(mapping.quantity, 'Qty');
  assert.equal(mapping.unitPrice, 'Price');
  assert.equal(mapping.revenue, 'Gross Sales');
  assert.equal(mapping.customerId, 'Client ID');
  assert.equal(mapping.customerName, 'Buyer');
  assert.equal(mapping.region, 'Territory');
});

test('CSV parse + validation captures invalid dates, negative values, and duplicates without silent drops', async () => {
  const csvContent = [
    'Order ID,Order Date,Product Name,Quantity,Unit Price,Revenue,Customer Name,Region',
    'ORD-1,2026-09-01,Widget A,2,50,100,Acme,North',
    'ORD-1,2026-09-01,Widget A,2,50,100,Acme,North', // duplicate in file
    'ORD-2,not-a-date,Widget B,1,30,30,Beta,South', // invalid date
    'ORD-3,2026-09-03,Widget C,-5,20,100,Gamma,East', // invalid quantity
    'ORD-4,2026-09-04,Widget D,3,40,120,Delta,West', // already exists in DB
  ].join('\n');

  const file = new File([csvContent], 'test-sales.csv', { type: 'text/csv' });
  const parsed = await parseUploadedFile(file);
  assert.equal(parsed.rows.length, 5);

  const existingOrderIds = new Set(['ORD-4']);
  const result = validateMappedRows(parsed.rows, parsed.suggestedMapping, existingOrderIds);

  assert.equal(result.validRows.length, 1);
  assert.equal(result.validRows[0].externalOrderId, 'ORD-1');
  assert.equal(result.errors.length, 4);
  assert.equal(result.duplicateCount, 2);
});

test('runForecastPipeline produces bounded predictions and chronological holdout metrics', async () => {
  const rawPoints = Array.from({ length: 35 }, (_, i) => {
    const dt = new Date(Date.UTC(2026, 8, 1 + i));
    const seasonal = (i % 7 === 5 || i % 7 === 6 ? 120 : 0);
    return {
      date: dt.toISOString().slice(0, 10),
      value: 500 + i * 8 + seasonal,
    };
  });

  const result = await runForecastPipeline({
    rawPoints,
    targetMetric: 'revenue',
    horizonDays: 30,
  });

  assert.equal(result.predictions.length, 30);
  assert.ok(result.metrics.mae >= 0);
  assert.ok(result.metrics.rmse >= 0);
  assert.equal(result.trendDirection, 'upward');
  for (const pt of result.predictions) {
    assert.ok(pt.predictedValue >= 0);
    assert.ok(pt.lowerBound <= pt.predictedValue);
    assert.ok(pt.upperBound >= pt.predictedValue);
  }
});

test('RBAC permission matrix enforces role boundaries', () => {
  assert.equal(hasPermission('owner', 'billing:manage'), true);
  assert.equal(hasPermission('admin', 'billing:manage'), false);
  assert.equal(hasPermission('admin', 'sales:delete'), true);
  assert.equal(hasPermission('manager', 'sales:delete'), false);
  assert.equal(hasPermission('manager', 'forecast:run'), true);
  assert.equal(hasPermission('employee', 'forecast:run'), false);
  assert.equal(hasPermission('employee', 'analytics:read'), true);
});
