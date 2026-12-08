import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import { z } from 'zod';

export const MAX_IMPORT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_IMPORT_ROWS = 50_000;

export const CANONICAL_FIELDS = [
  'orderId',
  'orderDate',
  'productId',
  'productName',
  'category',
  'quantity',
  'unitPrice',
  'revenue',
  'customerId',
  'customerName',
  'region',
] as const;

export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

export type ColumnMapping = Partial<Record<CanonicalField, string>>;

export const ColumnMappingSchema = z.object({
  orderId: z.string().optional(),
  orderDate: z.string().min(1, 'Order Date mapping is required'),
  productId: z.string().optional(),
  productName: z.string().optional(),
  category: z.string().optional(),
  quantity: z.string().optional(),
  unitPrice: z.string().optional(),
  revenue: z.string().optional(),
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  region: z.string().optional(),
});

export interface ParsedDataset {
  fileName: string;
  fileType: 'csv' | 'xlsx';
  fileSizeBytes: number;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  suggestedMapping: ColumnMapping;
}

export interface ValidatedSaleRow {
  rowNumber: number;
  externalOrderId: string;
  orderDate: Date;
  externalProductId: string;
  productName: string;
  category: string;
  quantity: number;
  unitPrice: number;
  revenue: number;
  externalCustomerId: string;
  customerName: string;
  region: string;
}

export interface ImportRowError {
  rowNumber: number;
  errorType: 'validation' | 'missing_value' | 'duplicate' | 'parse_error';
  field: string;
  message: string;
  rawData: Record<string, unknown>;
}

const HEADER_SYNONYMS: Record<CanonicalField, string[]> = {
  orderId: ['order_id', 'orderid', 'order id', 'invoice', 'invoice_id', 'transaction_id', 'id'],
  orderDate: ['order_date', 'orderdate', 'order date', 'date', 'sale_date', 'transaction_date', 'created_at'],
  productId: ['product_id', 'productid', 'product id', 'sku', 'item_id', 'item_code'],
  productName: ['product_name', 'productname', 'product name', 'product', 'item_name', 'item', 'title'],
  category: ['category', 'product_category', 'department', 'segment', 'line'],
  quantity: ['quantity', 'qty', 'units', 'units_sold', 'count', 'amount_units'],
  unitPrice: ['unit_price', 'unitprice', 'unit price', 'price', 'rate', 'item_price'],
  revenue: ['revenue', 'total', 'total_revenue', 'sales', 'amount', 'line_total', 'gross_sales'],
  customerId: ['customer_id', 'customerid', 'customer id', 'client_id', 'buyer_id', 'account_id'],
  customerName: ['customer_name', 'customername', 'customer name', 'customer', 'client_name', 'buyer'],
  region: ['region', 'country', 'state', 'territory', 'area', 'market', 'location'],
};

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function suggestColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const usedHeaders = new Set<string>();

  for (const field of CANONICAL_FIELDS) {
    const synonyms = HEADER_SYNONYMS[field];
    const match = headers.find((header) => {
      if (usedHeaders.has(header)) return false;
      const norm = normalizeHeader(header);
      return synonyms.some((s) => norm === normalizeHeader(s));
    });
    if (match) {
      mapping[field] = match;
      usedHeaders.add(match);
    }
  }

  return mapping;
}

export async function parseUploadedFile(file: File): Promise<ParsedDataset> {
  const fileName = file.name || 'dataset';
  const lowerName = fileName.toLowerCase();
  const fileSizeBytes = file.size;

  if (fileSizeBytes === 0) {
    throw new Error('The uploaded file is empty.');
  }
  if (fileSizeBytes > MAX_IMPORT_FILE_BYTES) {
    throw new Error('File exceeds the 15 MB maximum upload limit.');
  }

  const isCsv = lowerName.endsWith('.csv') || file.type === 'text/csv';
  const isXlsx =
    lowerName.endsWith('.xlsx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  if (!isCsv && !isXlsx) {
    throw new Error('Unsupported file format. Please upload a .csv or .xlsx file.');
  }

  if (isCsv) {
    const text = await file.text();
    const cleaned = text.replace(/^\uFEFF/, '');
    const result = Papa.parse<Record<string, unknown>>(cleaned, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
    });

    const headers = (result.meta.fields ?? []).filter((h) => h.length > 0);
    if (headers.length === 0) {
      throw new Error('Could not detect any column headers in the CSV file.');
    }

    const rows = result.data.slice(0, MAX_IMPORT_ROWS);
    return {
      fileName,
      fileType: 'csv',
      fileSizeBytes,
      headers,
      rows,
      suggestedMapping: suggestColumnMapping(headers),
    };
  }

  // XLSX parsing with ExcelJS
  const arrayBuffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const worksheet = workbook.worksheets.find((ws) => ws.rowCount > 0);
  if (!worksheet) {
    throw new Error('The Excel workbook contains no readable worksheets.');
  }

  const headers: string[] = [];
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const val = String(cell.text || cell.value || '').trim();
    headers[colNumber - 1] = val || `Column_${colNumber}`;
  });

  const cleanHeaders = headers.filter((h) => Boolean(h && h.length > 0));
  if (cleanHeaders.length === 0) {
    throw new Error('Could not detect header row in the Excel worksheet.');
  }

  const rows: Array<Record<string, unknown>> = [];
  worksheet.eachRow({ includeEmpty: false }, (row, rowIdx) => {
    if (rowIdx === 1 || rows.length >= MAX_IMPORT_ROWS) return;
    const obj: Record<string, unknown> = {};
    let hasAnyValue = false;
    headers.forEach((header, colIdx) => {
      if (!header) return;
      const cell = row.getCell(colIdx + 1);
      let val: unknown = cell.value;
      if (val && typeof val === 'object' && 'result' in (val as Record<string, unknown>)) {
        val = (val as { result: unknown }).result;
      } else if (val && typeof val === 'object' && 'text' in (val as Record<string, unknown>)) {
        val = (val as { text: unknown }).text;
      }
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        hasAnyValue = true;
      }
      obj[header] = val ?? '';
    });
    if (hasAnyValue) {
      rows.push(obj);
    }
  });

  return {
    fileName,
    fileType: 'xlsx',
    fileSizeBytes,
    headers: cleanHeaders,
    rows,
    suggestedMapping: suggestColumnMapping(cleanHeaders),
  };
}

function parseFlexibleNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Strip currency symbols, commas, spaces
  const normalized = trimmed.replace(/[$€£¥,\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function parseFlexibleDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 80000) {
    // Excel serial date number
    const utcDays = Math.floor(value - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (
      dt.getUTCFullYear() === Number(y) &&
      dt.getUTCMonth() === Number(m) - 1 &&
      dt.getUTCDate() === Number(d)
    ) {
      return dt;
    }
    return null;
  }

  // MM/DD/YYYY or DD/MM/YYYY
  const slashMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);
    // If first part > 12, interpret as DD/MM/YYYY; else MM/DD/YYYY
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    const dt = new Date(Date.UTC(y, month - 1, day));
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    ) {
      return dt;
    }
    return null;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getCellString(row: Record<string, unknown>, column?: string): string {
  if (!column) return '';
  const val = row[column];
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

export function validateMappedRows(
  rows: Array<Record<string, unknown>>,
  mapping: ColumnMapping,
  existingOrderIds: Set<string>,
): {
  validRows: ValidatedSaleRow[];
  errors: ImportRowError[];
  duplicateCount: number;
} {
  const validRows: ValidatedSaleRow[] = [];
  const errors: ImportRowError[] = [];
  let duplicateCount = 0;

  // Track seen (orderId + productId) in this file to catch duplicate line items
  const seenFileLines = new Set<string>();
  const fileOrderIds = new Set<string>();

  rows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // 1-indexed with header row at 1

    const rawDate = mapping.orderDate ? rawRow[mapping.orderDate] : undefined;
    if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
      errors.push({
        rowNumber,
        errorType: 'missing_value',
        field: mapping.orderDate || 'orderDate',
        message: 'Order Date is missing.',
        rawData: rawRow,
      });
      return;
    }

    const parsedDate = parseFlexibleDate(rawDate);
    if (!parsedDate) {
      errors.push({
        rowNumber,
        errorType: 'validation',
        field: mapping.orderDate || 'orderDate',
        message: `Invalid Order Date "${String(rawDate)}". Use YYYY-MM-DD or MM/DD/YYYY.`,
        rawData: rawRow,
      });
      return;
    }

    const rawProductName = getCellString(rawRow, mapping.productName);
    const rawProductId = getCellString(rawRow, mapping.productId);
    if (!rawProductName && !rawProductId) {
      errors.push({
        rowNumber,
        errorType: 'missing_value',
        field: mapping.productName || mapping.productId || 'product',
        message: 'Product Name or Product ID is required.',
        rawData: rawRow,
      });
      return;
    }

    const productName = rawProductName || `Product ${rawProductId}`;
    const externalProductId =
      rawProductId ||
      productName
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .slice(0, 48);

    const rawQuantity = mapping.quantity ? rawRow[mapping.quantity] : undefined;
    const rawUnitPrice = mapping.unitPrice ? rawRow[mapping.unitPrice] : undefined;
    const rawRevenue = mapping.revenue ? rawRow[mapping.revenue] : undefined;

    let quantity =
      rawQuantity !== undefined && String(rawQuantity).trim() !== ''
        ? parseFlexibleNumber(rawQuantity)
        : 1;
    let unitPrice =
      rawUnitPrice !== undefined && String(rawUnitPrice).trim() !== ''
        ? parseFlexibleNumber(rawUnitPrice)
        : null;
    let revenue =
      rawRevenue !== undefined && String(rawRevenue).trim() !== ''
        ? parseFlexibleNumber(rawRevenue)
        : null;

    if (quantity === null || quantity <= 0 || !Number.isFinite(quantity)) {
      errors.push({
        rowNumber,
        errorType: 'validation',
        field: mapping.quantity || 'quantity',
        message: `Quantity must be a positive number (received "${String(rawQuantity ?? '')}").`,
        rawData: rawRow,
      });
      return;
    }
    quantity = Math.round(quantity);
    if (quantity <= 0) quantity = 1;

    if (revenue === null && unitPrice === null) {
      errors.push({
        rowNumber,
        errorType: 'missing_value',
        field: mapping.revenue || mapping.unitPrice || 'revenue',
        message: 'Either Revenue or Unit Price must be provided.',
        rawData: rawRow,
      });
      return;
    }

    if (revenue !== null && revenue < 0) {
      errors.push({
        rowNumber,
        errorType: 'validation',
        field: mapping.revenue || 'revenue',
        message: 'Revenue cannot be negative.',
        rawData: rawRow,
      });
      return;
    }

    if (unitPrice !== null && unitPrice < 0) {
      errors.push({
        rowNumber,
        errorType: 'validation',
        field: mapping.unitPrice || 'unitPrice',
        message: 'Unit Price cannot be negative.',
        rawData: rawRow,
      });
      return;
    }

    if (revenue === null && unitPrice !== null) {
      revenue = Number((unitPrice * quantity).toFixed(2));
    }
    if (unitPrice === null && revenue !== null) {
      unitPrice = Number((revenue / quantity).toFixed(2));
    }

    const finalRevenue = Number((revenue ?? 0).toFixed(2));
    const finalUnitPrice = Number((unitPrice ?? 0).toFixed(2));

    const rawOrderId = getCellString(rawRow, mapping.orderId);
    const externalOrderId =
      rawOrderId || `AUTO-${parsedDate.toISOString().slice(0, 10)}-${rowNumber}`;

    if (existingOrderIds.has(externalOrderId)) {
      duplicateCount += 1;
      errors.push({
        rowNumber,
        errorType: 'duplicate',
        field: mapping.orderId || 'orderId',
        message: `Order ID "${externalOrderId}" already exists in database.`,
        rawData: rawRow,
      });
      return;
    }

    const lineKey = `${externalOrderId}::${externalProductId}`;
    if (seenFileLines.has(lineKey)) {
      duplicateCount += 1;
      errors.push({
        rowNumber,
        errorType: 'duplicate',
        field: mapping.orderId || 'orderId',
        message: `Duplicate line item for Order "${externalOrderId}" and Product "${externalProductId}" in upload.`,
        rawData: rawRow,
      });
      return;
    }

    seenFileLines.add(lineKey);
    fileOrderIds.add(externalOrderId);

    const rawCustomerName = getCellString(rawRow, mapping.customerName);
    const rawCustomerId = getCellString(rawRow, mapping.customerId);
    const customerName = rawCustomerName || (rawCustomerId ? `Customer ${rawCustomerId}` : 'Walk-in / Guest');
    const externalCustomerId =
      rawCustomerId ||
      (rawCustomerName
        ? `CUST-${rawCustomerName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 40)}`
        : 'GUEST-CUSTOMER');

    const category = getCellString(rawRow, mapping.category) || 'General';
    const region = getCellString(rawRow, mapping.region) || 'Global';

    validRows.push({
      rowNumber,
      externalOrderId,
      orderDate: parsedDate,
      externalProductId,
      productName,
      category,
      quantity,
      unitPrice: finalUnitPrice,
      revenue: finalRevenue,
      externalCustomerId,
      customerName,
      region,
    });
  });

  return { validRows, errors, duplicateCount };
}
