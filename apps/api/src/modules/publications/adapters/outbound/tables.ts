import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { periods } from '../../../periods/adapters/outbound/tables.js';
import { users } from '../../../users/adapters/outbound/tables.js';

// docs/backend/02-data-model.md §7.

// The frozen result of a published quarter: ONE row for the quarter (`employee_id` null:
// roster, metrics, weights) and one per employee (answers, scores, percent). Written in the
// transaction that flips `periods.status`, never changed afterwards: a trigger in a
// hand-written migration rejects UPDATE and DELETE (INV-2). A published quarter is read
// from here, so later edits of metrics, titles or projects cannot move a result.
export const publicationSnapshots = pgTable(
  'publication_snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    periodId: uuid('period_id')
      .notNull()
      .references(() => periods.id, { onDelete: 'restrict' }),
    employeeId: uuid('employee_id').references(() => users.id, { onDelete: 'restrict' }),
    // Copy from the quarter, immutable. No foreign key: there is no edge `publications → departments`;
    // INV-1 filters on this column.
    departmentId: uuid('department_id').notNull(),
    // The formula the percent was worked out with (`@kpi/scoring` FORMULA_VERSION): an old result stays reproducible.
    formulaVersion: text('formula_version').notNull(),
    payload: jsonb('payload').notNull(),
    // The manager who published; no foreign key (the row outlives any account change).
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One row of the quarter and one per employee: `NULLS NOT DISTINCT` makes "the row of the quarter" unique too.
    unique('publication_snapshots_period_employee_uq').on(t.periodId, t.employeeId).nullsNotDistinct(),
    index('publication_snapshots_department_period_idx').on(t.departmentId, t.periodId),
    check('publication_snapshots_formula_check', sql`char_length(${t.formulaVersion}) > 0`),
  ],
);
