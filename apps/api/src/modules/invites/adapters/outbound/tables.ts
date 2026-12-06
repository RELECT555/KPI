import { boolean, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from '../../../users/adapters/outbound/tables.js';

// One-time invitation links (docs/backend/02-data-model.md §3). The token is
// looked up by its hash and kept only sealed with the app secret, to show the
// link again: a read of the database gives nobody a way in.
export const invites = pgTable(
  'invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // The pending account; a clean child of it, so it goes with the account.
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // A COPY of the invitee's department, without a foreign key: the graph forbids a join with `users`.
    departmentId: uuid('department_id'),
    tokenHash: text('token_hash').notNull(),
    // Cleared once the link is spent or revoked; never set for an administrator's.
    tokenSealed: text('token_sealed'),
    grantsAdmin: boolean('grants_admin').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('invites_token_hash_uq').on(t.tokenHash)],
);
