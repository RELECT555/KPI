import { sql } from 'drizzle-orm';
import { check, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { projects } from '../../../directories/adapters/outbound/tables.js';
import { criteria } from '../../../metrics/adapters/outbound/tables.js';
import { periods } from '../../../periods/adapters/outbound/tables.js';
import { users } from '../../../users/adapters/outbound/tables.js';

// docs/backend/02-data-model.md §6.

// One review per employee per quarter, created with the quarter (`PeriodParticipantListener`).
export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    periodId: uuid('period_id')
      .notNull()
      .references(() => periods.id, { onDelete: 'restrict' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // Copy from the quarter, immutable. No foreign key: there is no edge `reviews → departments`;
    // INV-1 filters on this column.
    departmentId: uuid('department_id').notNull(),
    status: text('status', { enum: ['draft', 'submitted', 'reviewed'] }).notNull().default('draft'),
    selfComment: text('self_comment').notNull().default(''),
    managerComment: text('manager_comment').notNull().default(''),
    // Why the manager sent it back; cleared by the next submission.
    returnComment: text('return_comment'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('reviews_period_employee_uq').on(t.periodId, t.employeeId),
    index('reviews_department_period_idx').on(t.departmentId, t.periodId),
    check('reviews_status_check', sql`${t.status} in ('draft', 'submitted', 'reviewed')`),
    check('reviews_draft_check', sql`${t.status} <> 'draft' or ${t.reviewedAt} is null`),
    // `submitted_at` may be null on a reviewed row: a fixed-only employee can be reviewed without a self-assessment (§7).
    check('reviews_reviewed_check', sql`${t.status} <> 'reviewed' or ${t.reviewedAt} is not null`),
  ],
);

// Answers and scores in one table: a row per fixed criterion, a row per position of a manual one.
export const reviewItems = pgTable(
  'review_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    criterionId: uuid('criterion_id')
      .notNull()
      .references(() => criteria.id, { onDelete: 'restrict' }),
    // Copy of `criteria.kind`, for the partial indexes and checks below.
    criterionKind: text('criterion_kind', { enum: ['fixed', 'manual'] }).notNull(),
    // Order of the positions of one manual criterion.
    position: integer('position').notNull().default(0),
    // manual / free: the name of the piece of work.
    title: text('title'),
    // manual / projects: the project of the directory. `restrict`: a project in use cannot be detached.
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'restrict' }),
    size: text('size', { enum: ['S', 'M', 'L'] }),
    // 0–100. Zero IS a filled score; NULL is "not filled" (INV-4).
    selfScore: numeric('self_score', { precision: 5, scale: 2 }),
    // Never reaches an employee before publication (INV-3).
    managerScore: numeric('manager_score', { precision: 5, scale: 2 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('review_items_review_idx').on(t.reviewId),
    index('review_items_criterion_idx').on(t.criterionId),
    // A fixed criterion is answered once per review.
    uniqueIndex('review_items_fixed_uq')
      .on(t.reviewId, t.criterionId)
      .where(sql`${t.criterionKind} = 'fixed'`),
    // A project is not picked twice within one criterion.
    uniqueIndex('review_items_project_uq')
      .on(t.reviewId, t.criterionId, t.projectId)
      .where(sql`${t.projectId} is not null`),
    check('review_items_kind_check', sql`${t.criterionKind} in ('fixed', 'manual')`),
    check('review_items_size_check', sql`${t.size} is null or ${t.size} in ('S', 'M', 'L')`),
    check('review_items_self_score_check', sql`${t.selfScore} is null or ${t.selfScore} between 0 and 100`),
    check('review_items_manager_score_check', sql`${t.managerScore} is null or ${t.managerScore} between 0 and 100`),
    check('review_items_title_check', sql`${t.title} is null or char_length(${t.title}) <= 200`),
    // A fixed criterion has nothing of a position: no name, project or size.
    check(
      'review_items_fixed_shape_check',
      sql`${t.criterionKind} <> 'fixed' or (${t.title} is null and ${t.projectId} is null and ${t.size} is null)`,
    ),
  ],
);
