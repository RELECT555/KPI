import { z } from 'zod';

// Account administration (04-contracts §6, users). Closed objects, explicit
// response schemas: they ARE the OpenAPI contract the web client is generated from.
// Ranges and shapes the domain owns come back as `validation.invalid` with
// `meta.field` and `meta.rule`; Zod checks only the form.

const roleSchema = z.enum(['employee', 'manager']);

export const userSchema = z
  .object({
    id: z.uuid(),
    email: z.string(),
    displayName: z.string(),
    role: roleSchema,
    isAdmin: z.boolean(),
    departmentId: z.uuid().nullable(),
    jobTitleId: z.uuid().nullable(),
    /** `pending`: added to a team, no password yet, so no sign-in until Microsoft sign-in is connected. */
    status: z.enum(['active', 'pending', 'deactivated']),
    version: z.number().int(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'User' });

// What `usersList` returns: the account plus the picture kept from the last Azure sync. Only the list has it:
// the writes (`usersUpdate`, `usersJobTitleSet`, `teamMemberAdd`) answer a plain `User`, since they never change a picture.
// (Not `TeamMember`: the reviews module registers that id for a row of the quarter overview.)
export const rosterMemberSchema = z
  .object({
    ...userSchema.shape,
    /** A `data:` URL; `null` while Azure has none for the person, and for an account never linked to one. */
    avatar: z.string().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'RosterMember' });

export const rosterMemberListSchema = z.array(rosterMemberSchema).register(z.globalRegistry, { id: 'RosterMemberList' });

export const listUsersQuerySchema = z.object({ role: roleSchema.optional() }).strict();

export const createUserBodySchema = z
  .object({
    email: z.email().max(320),
    displayName: z.string(),
    role: roleSchema,
    isAdmin: z.boolean().default(false),
    /** Explicit; `null` = an administrator outside any department. */
    departmentId: z.uuid().nullable(),
    /** Required for an employee, absent for a manager. */
    jobTitleId: z.uuid().nullable().default(null),
  })
  .strict()
  .register(z.globalRegistry, { id: 'UserCreateBody' });

export const userCreatedSchema = z
  .object({
    user: userSchema,
    /** In clear, once. `null` when the request is a replay of an earlier one. */
    oneTimePassword: z.string().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'UserCreated' });

export const updateUserBodySchema = z
  .object({
    version: z.number().int().positive(),
    displayName: z.string().optional(),
    role: roleSchema.optional(),
    isAdmin: z.boolean().optional(),
    /** Only for a person who has none yet. */
    departmentId: z.uuid().nullable().optional(),
    jobTitleId: z.uuid().nullable().optional(),
    deactivated: z.boolean().optional(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'UserUpdateBody' });

export const passwordResetSchema = z
  .object({
    /** In clear, once. `null` when the request is a replay of an earlier one. */
    oneTimePassword: z.string().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'PasswordReset' });

export const setJobTitleBodySchema = z
  .object({ jobTitleId: z.uuid(), version: z.number().int().positive() })
  .strict()
  .register(z.globalRegistry, { id: 'UserJobTitleBody' });

// An enum, not a boolean coercion: "false" would coerce to true.
export const setJobTitleQuerySchema = z.object({ confirmReset: z.enum(['true', 'false']).default('false') }).strict();
