import { index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Platform table (module-graph.json `platformTables`). One row per
// (user, operation, key), written in the transaction of the effect it guards
// (docs/architecture/02-engineering.md, docs/backend/02-data-model.md §7).
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid('user_id').notNull(),
    operation: text('operation').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    status: text('status', { enum: ['pending', 'done'] }).notNull(),
    response: jsonb('response'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.operation, t.key] }),
    // DEFERRED: the `platform.cleanup` job (a later phase) deletes expired rows.
    index('idempotency_keys_expires_at_idx').on(t.expiresAt),
  ],
);
