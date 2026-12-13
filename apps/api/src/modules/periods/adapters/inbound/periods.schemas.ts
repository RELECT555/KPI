import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the
// web client is generated from.

export const periodSchema = z
  .object({
    id: z.uuid(),
    departmentId: z.uuid(),
    year: z.number().int(),
    quarter: z.number().int(),
    title: z.string(),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    deadlineOn: z.iso.date(),
    status: z.enum(['active', 'published']),
    publishedAt: z.iso.datetime().nullable(),
    version: z.number().int(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'Period' });

export const periodListSchema = z.array(periodSchema).register(z.globalRegistry, { id: 'PeriodList' });

// Range checks (year 2000–2100, quarter 1–4) are the domain's: `period.invalid`
// is the documented answer, so Zod checks only the shape.
export const createPeriodBodySchema = z
  .object({ year: z.number().int(), quarter: z.number().int() })
  .strict()
  .register(z.globalRegistry, { id: 'PeriodCreateBody' });

export const metricPlanSchema = z.object({ version: z.number().int().positive(), metrics: z.array(z.object({ id: z.uuid(), title: z.string() }).strict()) }).strict();
export const updateMetricPlanSchema = z.object({ version: z.number().int().positive(), metricIds: z.array(z.uuid()).max(1000), confirmReset: z.boolean().default(false) }).strict();
