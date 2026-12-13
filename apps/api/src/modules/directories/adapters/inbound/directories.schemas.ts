import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the
// web client is generated from.

export const jobTitleSchema = z
  .object({ id: z.uuid(), departmentId: z.uuid(), name: z.string(), version: z.number().int() })
  .strict()
  .register(z.globalRegistry, { id: 'JobTitle' });

export const jobTitleListSchema = z.array(jobTitleSchema).register(z.globalRegistry, { id: 'JobTitleList' });

export const createJobTitleBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    // Counts for an administrator only; ignored for everyone else (04-contracts §7).
    departmentId: z.uuid().optional(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'JobTitleCreateBody' });

export const updateJobTitleBodySchema = z
  .object({ name: z.string().trim().min(1).max(100), version: z.number().int().positive() })
  .strict()
  .register(z.globalRegistry, { id: 'JobTitleUpdateBody' });

export const deleteJobTitleQuerySchema = z.object({ version: z.coerce.number().int().positive() }).strict();

export const projectSchema = z
  .object({
    id: z.uuid(),
    departmentId: z.uuid(),
    name: z.string(),
    color: z.string(),
    externalId: z.string().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'Project' });

export const projectListSchema = z.array(projectSchema).register(z.globalRegistry, { id: 'ProjectList' });

export const weightSchema = z
  .object({ id: z.uuid(), departmentId: z.uuid(), name: z.string(), percent: z.number(), version: z.number().int() })
  .strict()
  .register(z.globalRegistry, { id: 'Weight' });

export const weightListSchema = z.array(weightSchema).register(z.globalRegistry, { id: 'WeightList' });

// The 1–100 range and the two decimals are checked by the use-case (`weight.invalid`, 422): one home for the rule.
export const createWeightBodySchema = z
  .object({
    name: z.string().trim().min(1).max(50),
    percent: z.number(),
    // Counts for an administrator only; ignored for everyone else (04-contracts §7).
    departmentId: z.uuid().optional(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'WeightCreateBody' });

export const updateWeightBodySchema = z
  .object({ name: z.string().trim().min(1).max(50), percent: z.number(), version: z.number().int().positive() })
  .strict()
  .register(z.globalRegistry, { id: 'WeightUpdateBody' });

export const deleteWeightQuerySchema = z.object({ version: z.coerce.number().int().positive() }).strict();

export const azureProjectSchema = z
  .object({
    id: z.uuid(),
    externalId: z.string(),
    name: z.string(),
    url: z.string().nullable(),
    attached: z.boolean(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'AzureProject' });

export const azureProjectListSchema = z.array(azureProjectSchema).register(z.globalRegistry, { id: 'AzureProjectList' });

export const azureProjectsSyncResultSchema = z
  .object({ synced: z.number().int().nonnegative() })
  .strict()
  .register(z.globalRegistry, { id: 'AzureProjectsSyncResult' });

export const attachProjectsBodySchema = z
  .object({
    azureProjectIds: z.array(z.uuid()).min(1).max(100),
    departmentId: z.uuid().optional(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'ProjectsAttachBody' });
