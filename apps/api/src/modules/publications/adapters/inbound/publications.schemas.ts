import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the web client
// is generated from. The result an employee gets has no field the manager's side could
// fill before publication: `PendingResult` is the status and nothing else (INV-3).

const statusSchema = z.enum(['draft', 'submitted', 'reviewed']);

export const periodParamSchema = z.object({ periodId: z.uuid() }).strict();

// --- readiness and publication ---------------------------------------------------------

export const readinessSchema = z
  .object({
    ready: z.boolean(),
    reason: z
      .enum([
        'no_employees',
        'no_metrics',
        'metric_title_empty',
        'weights_sum',
        'employee_without_metrics',
        'review_not_reviewed',
        'scores_incomplete',
      ])
      .optional(),
    action: z.enum(['metrics', 'review']).optional(),
    employeeId: z.uuid().optional(),
    employeeName: z.string().optional(),
    sum: z.number().optional(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'Readiness' });

export const publishBodySchema = z
  .object({ version: z.number().int().positive() })
  .strict()
  .register(z.globalRegistry, { id: 'PeriodPublishBody' });

// The same fields as `Period` of `periods`; a registry id belongs to one schema, so it is a sibling.
export const publishedPeriodSchema = z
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
  .register(z.globalRegistry, { id: 'PublishedPeriod' });

// --- the employee's result ----------------------------------------------------------------

const pendingResultSchema = z
  .object({ published: z.literal(false), reviewStatus: statusSchema })
  .strict()
  .register(z.globalRegistry, { id: 'PendingResult' });

const metricResultSchema = z
  .object({
    metricId: z.uuid(),
    title: z.string(),
    score: z.number(),
    weightPercent: z.number(),
    contribution: z.number(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'MetricResult' });

const resultItemSchema = z
  .object({
    criterionId: z.uuid(),
    metricId: z.uuid(),
    criterionTitle: z.string(),
    kind: z.enum(['fixed', 'manual']),
    title: z.string().nullable(),
    projectName: z.string().nullable(),
    size: z.enum(['S', 'M', 'L']).nullable(),
    weight: z.number(),
    selfScore: z.number().nullable(),
    managerScore: z.number(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'ResultItem' });

const publishedResultSchema = z
  .object({
    published: z.literal(true),
    periodId: z.uuid(),
    total: z.number(),
    formulaVersion: z.string(),
    perMetric: z.array(metricResultSchema),
    items: z.array(resultItemSchema),
    selfComment: z.string(),
    managerComment: z.string(),
    publishedAt: z.iso.datetime(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'PublishedResult' });

export const myResultSchema = z
  .discriminatedUnion('published', [pendingResultSchema, publishedResultSchema])
  .register(z.globalRegistry, { id: 'MyResult' });

// --- the manager's table -----------------------------------------------------------------------

const teamResultMemberSchema = z
  .object({
    reviewId: z.uuid(),
    employeeId: z.uuid(),
    displayName: z.string(),
    jobTitle: z.object({ id: z.uuid(), name: z.string() }).strict(),
    status: statusSchema,
    percent: z.number().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'TeamResultMember' });

export const teamResultSchema = z
  .object({
    periodId: z.uuid(),
    status: z.enum(['active', 'published']),
    formulaVersion: z.string(),
    publishedAt: z.iso.datetime().nullable(),
    members: z.array(teamResultMemberSchema),
  })
  .strict()
  .register(z.globalRegistry, { id: 'TeamResult' });

/** The CSV file; the OpenAPI client skips it (hand-written in web, 04-contracts §6). */
export const csvSchema = z.string();
