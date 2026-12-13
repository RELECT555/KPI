import { sql } from 'drizzle-orm';
import { boolean, check, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { departments } from '../../../departments/adapters/outbound/tables.js';

// docs/backend/02-data-model.md §2.

// The cache of the organization's Azure DevOps projects: shared by every department,
// filled by a manual sync. `projects.external_id` equals `external_id` by VALUE (no FK).
export const azureProjects = pgTable('azure_projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  externalId: text('external_id').notNull().unique(),
  name: text('name').notNull(),
  url: text('url'),
  // false = gone from the organization at the last sync; the row stays.
  isActive: boolean('is_active').notNull().default(true),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const jobTitles = pgTable(
  'job_titles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('job_titles_department_name_lower_uq').on(t.departmentId, sql`lower(${t.name})`)],
);

// Rows come from `projectsAttach` (a choice among the cached Azure DevOps projects) and the dev seed.
export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    color: text('color').notNull(),
    // Azure DevOps project id. A VALUE, not a reference: no foreign key.
    externalId: text('external_id'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('projects_department_external_uq')
      .on(t.departmentId, t.externalId)
      .where(sql`${t.externalId} is not null`),
  ],
);

// The dictionary of criterion weights (business logic §4.3): any number of named percents per department.
export const weights = pgTable(
  'weights',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    percent: numeric('percent', { precision: 5, scale: 2 }).notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('weights_department_name_lower_uq').on(t.departmentId, sql`lower(${t.name})`),
    check('weights_name_check', sql`char_length(${t.name}) between 1 and 50`),
    check('weights_percent_check', sql`${t.percent} between 1 and 100`),
  ],
);

// Legacy: the three-value S/M/L scale the dictionary above replaces. Nothing reads it any more; the table is
// dropped by a later migration (a migration works with the code of the previous release, 02-data-model §10).
export const weightScales = pgTable(
  'weight_scales',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    departmentId: uuid('department_id')
      .notNull()
      .unique()
      .references(() => departments.id, { onDelete: 'restrict' }),
    s: numeric('s', { precision: 5, scale: 2 }).notNull(),
    m: numeric('m', { precision: 5, scale: 2 }).notNull(),
    l: numeric('l', { precision: 5, scale: 2 }).notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The same rule `@kpi/scoring` checks (`isMetricWeights`).
    check('weight_scales_order_check', sql`1 <= ${t.s} and ${t.s} < ${t.m} and ${t.m} < ${t.l} and ${t.l} <= 100`),
  ],
);
