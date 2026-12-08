import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { companies } from './companies';
import { users } from './auth';

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    externalProductId: text('external_product_id').notNull(),
    name: text('name').notNull(),
    category: text('category').notNull().default('Uncategorized'),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyExternalUnique: uniqueIndex('products_company_ext_id_uniq').on(
      table.companyId,
      table.externalProductId,
    ),
    companyCategoryIdx: index('products_company_category_idx').on(table.companyId, table.category),
  }),
);

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    externalCustomerId: text('external_customer_id').notNull(),
    name: text('name').notNull(),
    region: text('region').notNull().default('Unknown'),
    email: text('email'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyExternalUnique: uniqueIndex('customers_company_ext_id_uniq').on(
      table.companyId,
      table.externalCustomerId,
    ),
    companyRegionIdx: index('customers_company_region_idx').on(table.companyId, table.region),
  }),
);

export const salesImports = pgTable(
  'sales_imports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fileName: text('file_name').notNull(),
    fileType: text('file_type').notNull(), // 'csv' | 'xlsx'
    fileSizeBytes: integer('file_size_bytes').notNull(),
    status: text('status').notNull().default('processing'), // 'processing' | 'completed' | 'completed_with_errors' | 'failed'
    totalRows: integer('total_rows').notNull().default(0),
    validRows: integer('valid_rows').notNull().default(0),
    errorRows: integer('error_rows').notNull().default(0),
    duplicateRows: integer('duplicate_rows').notNull().default(0),
    columnMapping: jsonb('column_mapping').$type<Record<string, string>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyCreatedIdx: index('sales_imports_company_created_idx').on(table.companyId, table.createdAt),
  }),
);

export const sales = pgTable(
  'sales',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    importId: uuid('import_id').references(() => salesImports.id, { onDelete: 'set null' }),
    externalOrderId: text('external_order_id').notNull(),
    orderDate: timestamp('order_date', { withTimezone: true }).notNull(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    region: text('region').notNull().default('Unknown'),
    totalRevenue: numeric('total_revenue', { precision: 14, scale: 2 }).notNull(),
    totalQuantity: integer('total_quantity').notNull().default(0),
    currency: text('currency').notNull().default('USD'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyOrderUnique: uniqueIndex('sales_company_ext_order_uniq').on(
      table.companyId,
      table.externalOrderId,
    ),
    companyDateIdx: index('sales_company_order_date_idx').on(table.companyId, table.orderDate),
    companyCustomerIdx: index('sales_company_customer_idx').on(table.companyId, table.customerId),
    companyRegionIdx: index('sales_company_region_idx').on(table.companyId, table.region),
  }),
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
    revenue: numeric('revenue', { precision: 14, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companySaleIdx: index('sale_items_company_sale_idx').on(table.companyId, table.saleId),
    companyProductIdx: index('sale_items_company_product_idx').on(table.companyId, table.productId),
  }),
);

export const salesImportErrors = pgTable(
  'sales_import_errors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    importId: uuid('import_id')
      .notNull()
      .references(() => salesImports.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    errorType: text('error_type').notNull(), // 'validation' | 'missing_value' | 'duplicate' | 'parse_error'
    field: text('field'),
    message: text('message').notNull(),
    rawData: jsonb('raw_data').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    importRowIdx: index('sales_import_errors_import_row_idx').on(table.importId, table.rowNumber),
  }),
);
