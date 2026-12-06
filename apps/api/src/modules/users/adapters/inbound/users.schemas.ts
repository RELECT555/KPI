import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the
// web client is generated from.

export const authProvidersResponseSchema = z.array(z.string()).register(z.globalRegistry, { id: 'AuthProviders' });

export const loginBodySchema = z
  .object({
    email: z.string().trim().min(3).max(320),
    password: z.string().min(1).max(256),
  })
  .strict()
  .register(z.globalRegistry, { id: 'LoginBody' });

export const sessionSchema = z
  .object({
    token: z.string(),
    expiresAt: z.iso.datetime(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'Session' });

export const logoutQuerySchema = z
  .object({
    // `?all=true` bumps the session epoch: every device is signed out.
    all: z.enum(['true', 'false']).default('false'),
  })
  .strict();

const namedRef = z.object({ id: z.uuid(), name: z.string() }).strict();

const currentPeriodSchema = z
  .object({
    id: z.uuid(),
    year: z.number().int(),
    quarter: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    title: z.string(),
    status: z.enum(['active', 'published']),
    deadline: z.iso.date(),
  })
  .strict();

export const userMeSchema = z
  .object({
    id: z.uuid(),
    email: z.string(),
    displayName: z.string(),
    // For display. The client decides nothing by it: it asks `accessMe`.
    role: z.enum(['employee', 'manager']),
    isAdmin: z.boolean(),
    departmentId: z.uuid().nullable(),
    department: namedRef.nullable(),
    jobTitle: namedRef.nullable(),
    currentPeriod: currentPeriodSchema.nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'UserMe' });

// --- Team made of the Azure directory (04-contracts, azurePeople* / teamMember*) ---

export const azurePersonSchema = z
  // `avatar` is a `data:` URL of the picture kept from the last sync, `null` while Azure has none.
  .object({ id: z.string(), name: z.string(), email: z.string(), avatar: z.string().nullable() })
  .strict()
  .register(z.globalRegistry, { id: 'AzurePerson' });

export const azurePeopleQuerySchema = z
  .object({
    q: z.string().max(200).optional(),
    // Whole numbers only: the use-case truncates, the form is checked here.
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().min(1).max(512).optional(),
  })
  .strict();

export const azurePeoplePageSchema = z
  .object({ items: z.array(azurePersonSchema), nextCursor: z.string().nullable() })
  .strict()
  .register(z.globalRegistry, { id: 'AzurePeoplePage' });

/**
 * What the administrator typed for this one call: the organization NAME (a path segment of
 * `dev.azure.com`, so letters, digits and hyphens only) and their own PAT, which is never stored or echoed.
 */
export const azurePeopleSyncBodySchema = z
  .object({
    organization: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/),
    pat: z.string().trim().min(1).max(512),
  })
  .strict()
  .register(z.globalRegistry, { id: 'AzurePeopleSyncBody' });

export const azurePeopleSyncResultSchema = z
  .object({ synced: z.number().int(), ignored: z.number().int(), avatars: z.number().int() })
  .strict()
  .register(z.globalRegistry, { id: 'AzurePeopleSyncResult' });

export const teamMemberAddBodySchema = z
  .object({
    // A plain string on purpose: a malformed id is as unknown as a missing or hidden one (INV-1).
    azurePersonId: z.string().min(1).max(64),
    role: z.enum(['employee', 'manager']),
    jobTitleId: z.uuid().optional(),
    /** Only an administrator chooses; ignored for anyone else. */
    departmentId: z.uuid().optional(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'TeamMemberAddBody' });
