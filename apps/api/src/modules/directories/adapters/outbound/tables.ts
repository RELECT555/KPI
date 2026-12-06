import { sql } from 'drizzle-orm';
import { check, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { departments } from '../../../departments/adapters/outbound/tables.js';

// docs/backend/02-data-model.md §2. `azure_projects` (the Azure DevOps cache)
// belongs to this module too and arrives with package L.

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

// Read-only for the UI: rows come from the dev seed now and from `projectsAttach`
// (a choice among the cached Azure DevOps projects) with package L.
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
