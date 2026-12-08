import { pgTable, uuid, text, integer, boolean, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { companies } from './companies';
import { users } from './auth';

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').notNull().default('info'), // 'info' | 'success' | 'warning' | 'error'
    isRead: boolean('is_read').notNull().default(false),
    link: text('link'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    userReadIdx: index('notifications_user_read_idx').on(table.userId, table.isRead),
  }),
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    plan: text('plan').notNull().default('free'), // 'free' | 'starter' | 'professional' | 'enterprise'
    status: text('status').notNull().default('active'), // 'active' | 'trialing' | 'past_due' | 'canceled'
    billingCycle: text('billing_cycle').notNull().default('monthly'), // 'monthly' | 'annual'
    provider: text('provider'), // 'stripe' | 'manual' | null (modular payment provider hook)
    externalCustomerId: text('external_customer_id'),
    externalSubscriptionId: text('external_subscription_id'),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true })
      .defaultNow()
      .notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyUnique: uniqueIndex('subscriptions_company_id_uniq').on(table.companyId),
  }),
);

export const usageRecords = pgTable(
  'usage_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    periodMonth: text('period_month').notNull(), // e.g., '2026-12'
    uploadedRecordsCount: integer('uploaded_records_count').notNull().default(0),
    forecastGenerationsCount: integer('forecast_generations_count').notNull().default(0),
    aiRequestsCount: integer('ai_requests_count').notNull().default(0),
    reportsGeneratedCount: integer('reports_generated_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyMonthUnique: uniqueIndex('usage_records_company_month_uniq').on(
      table.companyId,
      table.periodMonth,
    ),
  }),
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(), // e.g., 'sales.import', 'forecast.create', 'auth.login', 'member.role_update'
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    status: text('status').notNull().default('success'), // 'success' | 'error'
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    companyCreatedIdx: index('audit_logs_company_created_idx').on(table.companyId, table.createdAt),
    actionIdx: index('audit_logs_action_idx').on(table.action),
  }),
);
