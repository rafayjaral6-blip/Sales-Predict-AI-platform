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
import { products, customers } from './sales';
import { users } from './auth';

export const forecastingModels = pgTable(
  'forecasting_models',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: text('name').notNull(), // e.g., 'Holt-Winters Seasonal', 'Ridge Autoregressive ML', 'Prophet Worker'
    algorithm: text('algorithm').notNull(), // 'holt_winters' | 'ridge_ar' | 'linear_trend' | 'prophet'
    targetMetric: text('target_metric').notNull(), // 'revenue' | 'quantity' | 'orders'
    horizonDays: integer('horizon_days').notNull(),
    filters: jsonb('filters').$type<{
      productId?: string;
      category?: string;
      region?: string;
      startDate?: string;
      endDate?: string;
    }>(),
    hyperparameters: jsonb('hyperparameters').$type<Record<string, unknown>>(),
    status: text('status').notNull().default('completed'), // 'completed' | 'failed'
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyCreatedIdx: index('forecasting_models_company_created_idx').on(
      table.companyId,
      table.createdAt,
    ),
  }),
);

export const modelEvaluations = pgTable(
  'model_evaluations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    modelId: uuid('model_id')
      .notNull()
      .references(() => forecastingModels.id, { onDelete: 'cascade' }),
    mae: numeric('mae', { precision: 14, scale: 4 }).notNull(),
    rmse: numeric('rmse', { precision: 14, scale: 4 }).notNull(),
    mape: numeric('mape', { precision: 10, scale: 4 }),
    trainSize: integer('train_size').notNull(),
    testSize: integer('test_size').notNull(),
    r2Score: numeric('r2_score', { precision: 10, scale: 4 }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    modelIdx: index('model_evaluations_model_id_idx').on(table.modelId),
  }),
);

export const forecasts = pgTable(
  'forecasts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    modelId: uuid('model_id')
      .notNull()
      .references(() => forecastingModels.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    category: text('category'),
    region: text('region'),
    forecastDate: timestamp('forecast_date', { withTimezone: true }).notNull(),
    predictedValue: numeric('predicted_value', { precision: 14, scale: 2 }).notNull(),
    lowerBound: numeric('lower_bound', { precision: 14, scale: 2 }),
    upperBound: numeric('upper_bound', { precision: 14, scale: 2 }),
    isActual: integer('is_actual').notNull().default(0), // 0 = prediction, 1 = historical baseline point
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyModelDateIdx: index('forecasts_company_model_date_idx').on(
      table.companyId,
      table.modelId,
      table.forecastDate,
    ),
    companyProductIdx: index('forecasts_company_product_idx').on(table.companyId, table.productId),
  }),
);

export const customerSegments = pgTable(
  'customer_segments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: text('name').notNull(), // 'Champions' | 'Loyal Customers' | 'Potential Loyalists' | 'New Customers' | 'At Risk' | 'Lost Customers'
    description: text('description').notNull(),
    customerCount: integer('customer_count').notNull().default(0),
    totalRevenue: numeric('total_revenue', { precision: 14, scale: 2 }).notNull().default('0'),
    avgRevenue: numeric('avg_revenue', { precision: 14, scale: 2 }).notNull().default('0'),
    avgFrequency: numeric('avg_frequency', { precision: 10, scale: 2 }).notNull().default('0'),
    avgRecencyDays: numeric('avg_recency_days', { precision: 10, scale: 2 }).notNull().default('0'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyNameUnique: uniqueIndex('customer_segments_company_name_uniq').on(
      table.companyId,
      table.name,
    ),
  }),
);

export const customerSegmentMembers = pgTable(
  'customer_segment_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    segmentId: uuid('segment_id')
      .notNull()
      .references(() => customerSegments.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    recencyDays: integer('recency_days').notNull(),
    frequencyCount: integer('frequency_count').notNull(),
    monetaryValue: numeric('monetary_value', { precision: 14, scale: 2 }).notNull(),
    rScore: integer('r_score').notNull(),
    fScore: integer('f_score').notNull(),
    mScore: integer('m_score').notNull(),
    rfmScore: integer('rfm_score').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyCustomerUnique: uniqueIndex('csm_company_customer_uniq').on(
      table.companyId,
      table.customerId,
    ),
    segmentIdx: index('csm_segment_id_idx').on(table.segmentId),
  }),
);

export const recommendations = pgTable(
  'recommendations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    category: text('category').notNull(), // 'growth' | 'risk' | 'inventory' | 'customer' | 'seasonal' | 'regional'
    priority: text('priority').notNull(), // 'high' | 'medium' | 'low'
    explanation: text('explanation').notNull(),
    supportingData: jsonb('supporting_data').$type<Record<string, unknown>>().notNull(),
    suggestedAction: text('suggested_action').notNull(),
    source: text('source').notNull().default('rule_engine'), // 'openai' | 'rule_engine'
    status: text('status').notNull().default('active'), // 'active' | 'acknowledged' | 'dismissed'
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyCreatedIdx: index('recommendations_company_created_idx').on(
      table.companyId,
      table.createdAt,
    ),
  }),
);

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    reportType: text('report_type').notNull(), // 'daily_sales' | 'weekly_sales' | 'monthly_revenue' | 'product_performance' | 'customer_segmentation' | 'sales_forecast'
    format: text('format').notNull().default('json'), // 'pdf' | 'csv' | 'json'
    dateRangeStart: timestamp('date_range_start', { withTimezone: true }),
    dateRangeEnd: timestamp('date_range_end', { withTimezone: true }),
    summary: jsonb('summary').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyCreatedIdx: index('reports_company_created_idx').on(table.companyId, table.createdAt),
  }),
);
