import { z } from 'zod';
import type { EmployeePayload, QuarterPayload } from '../../domain/snapshot.js';

// `payload` is `jsonb`: the database does not know its shape. What is read back is
// checked here, so a row written by another version of the code fails loudly at the
// edge instead of leaking an unchecked value into a result.

// A label: the name of the dictionary weight ("S" / "M" / "L" in a quarter published before the dictionary).
const size = z.string();

const item = z
  .object({
    criterionId: z.string(),
    metricId: z.string(),
    criterionTitle: z.string(),
    kind: z.enum(['fixed', 'manual']),
    title: z.string().nullable(),
    projectName: z.string().nullable(),
    size: size.nullable(),
    weight: z.number(),
    selfScore: z.number().nullable(),
    managerScore: z.number(),
  })
  .strict();

const metricResult = z
  .object({ metricId: z.string(), title: z.string(), score: z.number(), weightPercent: z.number(), contribution: z.number() })
  .strict();

export const employeePayloadSchema: z.ZodType<EmployeePayload> = z
  .object({
    reviewId: z.string(),
    employee: z.object({ id: z.string(), name: z.string(), jobTitleId: z.string(), jobTitle: z.string() }).strict(),
    items: z.array(item),
    selfComment: z.string(),
    managerComment: z.string(),
    total: z.number(),
    perMetric: z.array(metricResult),
  })
  .strict();

const criterion = z
  .object({
    id: z.string(),
    kind: z.enum(['fixed', 'manual']),
    title: z.string(),
    weight: z.number().nullable(),
    // Quarters published before the weight dictionary carry the S/M/L copy of the criterion; new ones do not.
    weights: z.object({ s: z.number(), m: z.number(), l: z.number() }).strict().nullable().optional(),
    source: z.enum(['free', 'projects']).nullable(),
  })
  .strict();

export const quarterPayloadSchema: z.ZodType<QuarterPayload> = z
  .object({
    period: z.object({ title: z.string(), startsOn: z.string(), endsOn: z.string(), publishedAt: z.string() }).strict(),
    participants: z.array(
      z.object({ employeeId: z.string(), reviewId: z.string(), name: z.string(), jobTitleId: z.string(), jobTitle: z.string() }).strict(),
    ),
    metrics: z.array(z.object({ id: z.string(), title: z.string(), jobTitleIds: z.array(z.string()), criteria: z.array(criterion) }).strict()),
  })
  .strict();
