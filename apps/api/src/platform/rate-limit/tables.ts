import { integer, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

// Platform table (module-graph.json `platformTables`). Fixed-window counters
// shared by every replica: a limiter in process memory would let each replica
// grant the full quota (INV-9).
export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    // A hash: the subject (an email, an address) is not stored in the clear.
    key: text('key').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    hits: integer('hits').notNull(),
  },
  // DEFERRED: the `platform.cleanup` job (a later phase) deletes past windows.
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
