import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { bytes } from '../../../../platform/db/columns.js';
import { departments } from '../../../departments/adapters/outbound/tables.js';
import { jobTitles } from '../../../directories/adapters/outbound/tables.js';

// The cache of people from the company's Azure directory (docs/backend/02-data-model.md).
// Filled by a manual sync; never read to sign anyone in. Owned by `users`.
export const azurePeople = pgTable('azure_people', {
  id: uuid('id').primaryKey().defaultRandom(),
  // The directory object id: how a sync recognises a person it has seen.
  externalId: text('external_id').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  // false = gone from the directory at the last sync; the row stays for its links.
  isActive: boolean('is_active').notNull().default(true),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull(),
  // The picture, kept here because Azure gives it only to a token and the token is never stored.
  // `avatar_fetched_at` set with no picture = asked and there is none, so it is not asked for again until it is stale.
  avatar: bytes('avatar'),
  avatarType: text('avatar_type'),
  avatarFetchedAt: timestamp('avatar_fetched_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// docs/backend/02-data-model.md §3.
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role', { enum: ['employee', 'manager'] }).notNull(),
    // A right ON TOP of the role (05-access §4), never a role of its own.
    isAdmin: boolean('is_admin').notNull().default(false),
    // NULL only for an administrator outside any department.
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'restrict' }),
    // Required for an employee, NULL for a manager. `restrict`: a title in use cannot be deleted.
    jobTitleId: uuid('job_title_id').references(() => jobTitles.id, { onDelete: 'restrict' }),
    authProvider: text('auth_provider', { enum: ['local', 'entra'] }).notNull().default('local'),
    externalId: text('external_id'),
    // The directory person this account is linked to; one person, one account.
    azurePersonId: uuid('azure_person_id').references(() => azurePeople.id, { onDelete: 'restrict' }),
    // Local provider only. NULL = "pending": added to the team, password not set yet.
    passwordHash: text('password_hash'),
    // In every session token; bumping it signs the user out everywhere.
    sessionEpoch: integer('session_epoch').notNull().default(0),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One of three shapes. The administrator outside any department formally
    // keeps `role = 'employee'` (the column is NOT NULL) but has no job title and
    // gets no department actions: `access` returns only his administrator ones.
    check(
      'users_shape_check',
      sql`(${t.departmentId} is null and ${t.isAdmin} and ${t.jobTitleId} is null)
        or (${t.role} = 'employee' and ${t.departmentId} is not null and ${t.jobTitleId} is not null)
        or (${t.role} = 'manager' and ${t.departmentId} is not null and ${t.jobTitleId} is null)`,
    ),
    uniqueIndex('users_email_lower_uq').on(sql`lower(${t.email})`),
    uniqueIndex('users_provider_external_uq')
      .on(t.authProvider, t.externalId)
      .where(sql`${t.externalId} is not null`),
    uniqueIndex('users_azure_person_uq')
      .on(t.azurePersonId)
      .where(sql`${t.azurePersonId} is not null`),
    // One manager per department; a deactivated one no longer counts.
    uniqueIndex('users_one_manager_per_department_uq')
      .on(t.departmentId)
      .where(sql`${t.role} = 'manager' and ${t.deactivatedAt} is null`),
  ],
);
