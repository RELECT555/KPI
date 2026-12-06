import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// docs/backend/02-data-model.md §8. Append-only history of the fields that
// control behaviour (a trigger in a hand-written migration rejects UPDATE and
// DELETE). `activity` is the kernel of the module graph: everyone may use it, it
// depends on no one, so `department_id`, `record_id` and `actor_id` carry no
// foreign keys — a FK would point the dependency the wrong way.
export const recordChanges = pgTable(
  'record_changes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    departmentId: uuid('department_id'),
    recordType: text('record_type').notNull(),
    recordId: uuid('record_id').notNull(),
    recordVersion: integer('record_version'),
    actorId: uuid('actor_id').notNull(),
    origin: text('origin', { enum: ['user', 'system', 'reset'] }).notNull(),
    kind: text('kind', {
      enum: ['created', 'updated', 'deleted', 'submitted', 'reviewed', 'returned', 'published'],
    }).notNull(),
    // { field: [before, after] }
    delta: jsonb('delta').$type<Record<string, [unknown, unknown]>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('record_changes_origin_check', sql`${t.origin} in ('user', 'system', 'reset')`),
    check(
      'record_changes_kind_check',
      sql`${t.kind} in ('created', 'updated', 'deleted', 'submitted', 'reviewed', 'returned', 'published')`,
    ),
    index('record_changes_record_idx').on(t.recordType, t.recordId, t.createdAt),
    index('record_changes_department_idx').on(t.departmentId, t.createdAt),
  ],
);
