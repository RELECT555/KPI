import { sql } from 'drizzle-orm';
import { boolean, check, date, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { departments } from '../../../departments/adapters/outbound/tables.js';
import { users } from '../../../users/adapters/outbound/tables.js';

// docs/backend/02-data-model.md §5.
export const periods = pgTable(
  'periods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    year: integer('year').notNull(),
    quarter: integer('quarter').notNull(),
    title: text('title').notNull(),
    // Calendar dates as `YYYY-MM-DD` strings: a quarter has no time zone.
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    // A landmark only (Q-K5): nothing is blocked or published by it.
    deadlineOn: date('deadline_on', { mode: 'string' }).notNull(),
    status: text('status', { enum: ['active', 'published'] }).notNull().default('active'),
    // Existing periods (and old application replicas during rollout) retain catalog-wide behavior.
    legacyMetricPlan: boolean('legacy_metric_plan').notNull().default(true),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'set null' }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('periods_department_year_quarter_uq').on(t.departmentId, t.year, t.quarter),
    // At most one active quarter per department (business logic §6).
    uniqueIndex('periods_one_active_per_department_uq')
      .on(t.departmentId)
      .where(sql`${t.status} = 'active'`),
    check('periods_quarter_check', sql`${t.quarter} between 1 and 4`),
    check('periods_dates_check', sql`${t.startsOn} <= ${t.endsOn}`),
    check('periods_status_check', sql`${t.status} in ('active', 'published')`),
    check('periods_published_check', sql`${t.status} <> 'published' or ${t.publishedAt} is not null`),
  ],
);

// Metric IDs are validated through the catalog port. There is deliberately no
// foreign key to metrics: periods does not depend on the metrics module.
export const periodMetrics = pgTable(
  'period_metrics',
  {
    periodId: uuid('period_id').notNull().references(() => periods.id, { onDelete: 'cascade' }),
    metricId: uuid('metric_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.periodId, t.metricId] })],
);

export const periodParticipants = pgTable(
  'period_participants',
  {
    periodId: uuid('period_id')
      .notNull()
      .references(() => periods.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // The job title IN this quarter. No foreign key: there is no edge
    // `periods → directories` in the module graph.
    jobTitleId: uuid('job_title_id').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.periodId, t.employeeId] })],
);
