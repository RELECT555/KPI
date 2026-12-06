import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the
// web client is generated from. Ranges of titles and weights are the domain's
// (`validation.invalid` with `meta.field` / `meta.rule`), Zod checks the shape.

const kindSchema = z.enum(['fixed', 'manual']);
const sourceSchema = z.enum(['free', 'projects']);
const confirmResetSchema = z.boolean().default(false);

export const criterionSchema = z
  .object({
    id: z.uuid(),
    metricId: z.uuid(),
    kind: kindSchema,
    title: z.string(),
    description: z.string(),
    position: z.number().int(),
    /** `fixed`: percent. */
    weight: z.number().nullable(),
    /** `manual`: free text or a project of the directory. */
    source: sourceSchema.nullable(),
    /** `manual`: the S/M/L weights copied from the scale when the criterion was made. */
    weights: z.object({ s: z.number(), m: z.number(), l: z.number() }).strict().nullable(),
    /** `fixed`: optional binding to a project. */
    projectId: z.uuid().nullable(),
    version: z.number().int(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'Criterion' });

export const metricSchema = z
  .object({
    id: z.uuid(),
    departmentId: z.uuid(),
    title: z.string(),
    description: z.string(),
    /** Empty = the whole team. */
    jobTitleIds: z.array(z.uuid()),
    criteria: z.array(criterionSchema),
    version: z.number().int(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'Metric' });

export const metricListSchema = z.array(metricSchema).register(z.globalRegistry, { id: 'MetricList' });

export const metricsSummarySchema = z
  .object({
    fixedCount: z.number().int(),
    manualCount: z.number().int(),
    /** Σ of the weights of fixed criteria, percent. */
    fixedWeightTotal: z.number(),
    remaining: z.number(),
    excess: z.number(),
    status: z.enum(['distributed', 'remaining', 'exceeded', 'not_required']),
  })
  .strict()
  .register(z.globalRegistry, { id: 'MetricsSummary' });

export const createMetricBodySchema = z
  .object({
    title: z.string(),
    description: z.string().default(''),
    /** Empty = the whole team. */
    jobTitleIds: z.array(z.uuid()).max(100).default([]),
  })
  .strict()
  .register(z.globalRegistry, { id: 'MetricCreateBody' });

export const updateMetricBodySchema = z
  .object({
    version: z.number().int().positive(),
    title: z.string().optional(),
    description: z.string().optional(),
    jobTitleIds: z.array(z.uuid()).max(100).optional(),
    confirmReset: confirmResetSchema,
  })
  .strict()
  .register(z.globalRegistry, { id: 'MetricUpdateBody' });

// `confirmReset` in a query string: an enum, not a boolean coercion ("false" would coerce to true).
export const deleteQuerySchema = z
  .object({
    version: z.coerce.number().int().positive(),
    confirmReset: z.enum(['true', 'false']).default('false'),
  })
  .strict();

export const createCriterionBodySchema = z
  .discriminatedUnion('kind', [
    z
      .object({
        kind: z.literal('fixed'),
        title: z.string(),
        description: z.string().default(''),
        weight: z.number(),
        projectId: z.uuid().nullable().default(null),
        confirmReset: confirmResetSchema,
      })
      .strict(),
    z
      .object({
        kind: z.literal('manual'),
        title: z.string(),
        description: z.string().default(''),
        source: sourceSchema,
        confirmReset: confirmResetSchema,
      })
      .strict(),
  ])
  .register(z.globalRegistry, { id: 'CriterionCreateBody' });

// A change of `kind` needs the fields of the new kind (`weight` for fixed,
// `source` for manual); the use-case checks it (`validation.invalid`).
export const updateCriterionBodySchema = z
  .object({
    version: z.number().int().positive(),
    title: z.string().optional(),
    description: z.string().optional(),
    kind: kindSchema.optional(),
    weight: z.number().optional(),
    source: sourceSchema.optional(),
    projectId: z.uuid().nullable().optional(),
    confirmReset: confirmResetSchema,
  })
  .strict()
  .register(z.globalRegistry, { id: 'CriterionUpdateBody' });

export const reorderCriteriaBodySchema = z
  .object({ ids: z.array(z.uuid()).max(100), version: z.number().int().positive() })
  .strict()
  .register(z.globalRegistry, { id: 'CriteriaReorderBody' });
