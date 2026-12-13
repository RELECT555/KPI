import { sql } from 'drizzle-orm';
import { check, index, integer, numeric, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { departments } from '../../../departments/adapters/outbound/tables.js';
import { jobTitles, projects } from '../../../directories/adapters/outbound/tables.js';

// docs/backend/02-data-model.md §4.
export const metrics = pgTable(
  'metrics',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    version: integer('version').notNull().default(1),
    // Soft delete: published quarters keep answers that point at the metric's criteria.
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('metrics_department_idx').on(t.departmentId), check('metrics_title_check', sql`char_length(${t.title}) between 1 and 100`)],
);

// No rows = the whole team (business logic §4.1).
export const metricJobTitles = pgTable(
  'metric_job_titles',
  {
    metricId: uuid('metric_id')
      .notNull()
      .references(() => metrics.id, { onDelete: 'cascade' }),
    // `restrict`: a title a metric is assigned to cannot be deleted (`job_title.in_use`).
    jobTitleId: uuid('job_title_id')
      .notNull()
      .references(() => jobTitles.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.metricId, t.jobTitleId] })],
);

export const criteria = pgTable(
  'criteria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    metricId: uuid('metric_id')
      .notNull()
      .references(() => metrics.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['fixed', 'manual'] }).notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    position: integer('position').notNull(),
    // fixed: percent, 1–100.
    weight: numeric('weight', { precision: 6, scale: 3 }),
    // manual: free text or a project of the directory.
    source: text('source', { enum: ['free', 'projects'] }),
    // Legacy: the copy of the S/M/L scale a manual criterion used to carry. New rows leave them NULL (a position
    // takes its weight from the dictionary); the columns go in a later migration (02-data-model §10).
    weightS: numeric('weight_s', { precision: 5, scale: 2 }),
    weightM: numeric('weight_m', { precision: 5, scale: 2 }),
    weightL: numeric('weight_l', { precision: 5, scale: 2 }),
    // fixed: optional, informational binding. `restrict`: a project in use cannot be detached.
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'restrict' }),
    version: integer('version').notNull().default(1),
    // Soft delete: answers of published quarters (`review_items`) reference the row.
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('criteria_metric_idx').on(t.metricId),
    check('criteria_kind_check', sql`${t.kind} in ('fixed', 'manual')`),
    check('criteria_source_check', sql`${t.source} is null or ${t.source} in ('free', 'projects')`),
    check('criteria_title_check', sql`char_length(${t.title}) between 1 and 100`),
    // A kind is a shape: `fixed` has a weight and nothing of `manual`, and the other way round.
    check(
      'criteria_fixed_check',
      sql`${t.kind} <> 'fixed' or (${t.weight} is not null and ${t.weight} between 1 and 100 and ${t.source} is null
        and ${t.weightS} is null and ${t.weightM} is null and ${t.weightL} is null)`,
    ),
    check(
      'criteria_manual_check',
      sql`${t.kind} <> 'manual' or (${t.source} is not null and ${t.weight} is null and ${t.projectId} is null
        and (${t.weightS} is null or (1 <= ${t.weightS} and ${t.weightS} < ${t.weightM} and ${t.weightM} < ${t.weightL} and ${t.weightL} <= 100)))`,
    ),
  ],
);
