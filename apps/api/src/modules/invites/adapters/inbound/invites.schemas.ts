import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the web
// client is generated from. A token travels only in a POST body (never a URL).

export const createInviteBodySchema = z
  .object({ userId: z.uuid() })
  .strict()
  .register(z.globalRegistry, { id: 'CreateInviteBody' });

export const createdInviteSchema = z
  .object({
    id: z.uuid(),
    /** Shown once here; the link is `/invite#<token>`. */
    token: z.string(),
    expiresAt: z.iso.datetime(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'CreatedInvite' });

export const pendingInviteSchema = z
  .object({
    id: z.uuid(),
    userId: z.uuid(),
    email: z.string(),
    displayName: z.string(),
    createdByName: z.string().nullable(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    /** To copy the link again; `null` when it cannot be shown. */
    token: z.string().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'PendingInvite' });

export const pendingInviteListSchema = z.array(pendingInviteSchema).register(z.globalRegistry, { id: 'PendingInviteList' });

const tokenField = z.string().min(1).max(128);

export const checkInviteBodySchema = z
  .object({ token: tokenField })
  .strict()
  .register(z.globalRegistry, { id: 'CheckInviteBody' });

export const inviteInfoSchema = z
  .object({
    email: z.string(),
    displayName: z.string(),
    expiresAt: z.iso.datetime(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'InviteInfo' });

export const acceptInviteBodySchema = z
  .object({
    token: tokenField,
    password: z.string().min(8).max(128),
  })
  .strict()
  .register(z.globalRegistry, { id: 'AcceptInviteBody' });

export const inviteSessionSchema = z
  .object({
    token: z.string(),
    expiresAt: z.iso.datetime(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'InviteSession' });
