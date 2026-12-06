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
