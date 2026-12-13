import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the
// web client is generated from. Ranges (a score 0–100, a comment's length) are
// the domain's — `validation.invalid` with `meta.field` / `meta.rule`, where the
// 0–100 rule lives in `@kpi/scoring` (INV-4); Zod checks the shape only.
//
// The employee's schemas (`OwnReview`) have NO field for a manager score, the
// manager's comment or the percent: the contract itself cannot carry them (INV-3).

const statusSchema = z.enum(['draft', 'submitted', 'reviewed']);
const authorSchema = z.enum(['employee', 'manager']);
const periodStatusSchema = z.enum(['active', 'published']);

export const periodParamSchema = z.object({ periodId: z.uuid() }).strict();

// --- the employee's read ------------------------------------------------------------

const ownItemSchema = z
  .object({
    id: z.uuid(),
    title: z.string().nullable(),
    projectId: z.uuid().nullable(),
    weightId: z.uuid().nullable(),
    /** The percent of that weight as it was when the position took it. */
    weight: z.number().nullable(),
    addedBy: authorSchema,
    selfScore: z.number().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'OwnReviewItem' });

const ownFixedCriterionSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    description: z.string(),
    kind: z.literal('fixed'),
    weight: z.number(),
    projectName: z.string().nullable(),
    item: ownItemSchema,
  })
  .strict()
  .register(z.globalRegistry, { id: 'OwnFixedCriterion' });

const ownManualCriterionSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    description: z.string(),
    kind: z.literal('manual'),
    source: z.enum(['free', 'projects']),
    items: z.array(ownItemSchema),
  })
  .strict()
  .register(z.globalRegistry, { id: 'OwnManualCriterion' });

export const ownReviewSchema = z
  .object({
    id: z.uuid(),
    periodId: z.uuid(),
    status: statusSchema,
    periodStatus: periodStatusSchema,
    version: z.number().int(),
    returnReason: z.string().nullable(),
    selfComment: z.string(),
    metrics: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          description: z.string(),
          criteria: z.array(z.discriminatedUnion('kind', [ownFixedCriterionSchema, ownManualCriterionSchema])),
        })
        .strict(),
    ),
  })
  .strict()
  .register(z.globalRegistry, { id: 'OwnReview' });

// --- the manager's read -------------------------------------------------------------

const managerItemSchema = z
  .object({
    id: z.uuid(),
    criterionId: z.uuid(),
    criterionTitle: z.string(),
    kind: z.enum(['fixed', 'manual']),
    title: z.string(),
    projectId: z.uuid().nullable(),
    projectName: z.string().nullable(),
    weightId: z.uuid().nullable(),
    weight: z.number(),
    addedBy: authorSchema,
    selfScore: z.number().nullable(),
    managerScore: z.number().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'ManagerReviewItem' });

export const managerReviewSchema = z
  .object({
    id: z.uuid(),
    periodId: z.uuid(),
    employeeId: z.uuid(),
    employee: z
      .object({
        id: z.uuid(),
        displayName: z.string(),
        jobTitle: z.object({ id: z.uuid(), name: z.string() }).strict(),
        version: z.number().int(),
      })
      .strict(),
    status: statusSchema,
    version: z.number().int(),
    periodStatus: periodStatusSchema,
    metricsEditable: z.boolean(),
    selfComment: z.string(),
    managerComment: z.string(),
    returnComment: z.string().nullable(),
    metrics: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          container: z.object({ criterionId: z.uuid(), source: z.enum(['free', 'projects']) }).strict().nullable(),
          items: z.array(managerItemSchema),
        })
        .strict(),
    ),
    percent: z.number().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'ManagerReview' });

/** `reviewsGet` answers in the shape the viewer may have: the manager's, or the employee's own. */
export const reviewSchema = z.union([managerReviewSchema, ownReviewSchema]).register(z.globalRegistry, { id: 'Review' });

export const metricsBodySchema = z
  .object({
    version: z.number().int(),
    /** The whole set the employee should have; the order is not kept. */
    metricIds: z.array(z.uuid()).max(200),
    /** The caller has seen what the change drops (answers, status) and accepts it (INV-8). */
    confirmReset: z.boolean().default(false),
  })
  .strict();

export const teamMemberSchema = z
  .object({
    reviewId: z.uuid(),
    employeeId: z.uuid(),
    displayName: z.string(),
    jobTitle: z.object({ id: z.uuid(), name: z.string() }).strict(),
    status: statusSchema,
    /** A `draft` the manager sent back. */
    returned: z.boolean(),
    scored: z.number().int(),
    total: z.number().int(),
    percent: z.number().nullable(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'TeamMember' });

export const teamSchema = z.array(teamMemberSchema).register(z.globalRegistry, { id: 'TeamMemberList' });

// --- bodies ----------------------------------------------------------------------------------

const versionSchema = z.number().int().positive();

export const selfItemBodySchema = z
  .object({
    /** A manual position's permanent id, made by the client. For a fixed criterion the server derives its own. */
    id: z.uuid(),
    criterionId: z.uuid(),
    title: z.string().nullable().default(null),
    projectId: z.uuid().nullable().default(null),
    weightId: z.uuid().nullable().default(null),
    selfScore: z.number().nullable().default(null),
  })
  .strict();

export const selfSaveBodySchema = z
  .object({
    version: versionSchema,
    /** Absent = keep. */
    selfComment: z.string().optional(),
    /** The FULL list of what the employee wrote: what is missing is removed. */
    items: z.array(selfItemBodySchema).max(500),
  })
  .strict()
  .register(z.globalRegistry, { id: 'ReviewSelfSaveBody' });

export const versionBodySchema = z.object({ version: versionSchema }).strict().register(z.globalRegistry, { id: 'ReviewVersionBody' });

export const positionBodySchema = z
  .object({
    /** The position's permanent id, made by the client. */
    id: z.uuid(),
    criterionId: z.uuid(),
    title: z.string().nullable().default(null),
    projectId: z.uuid().nullable().default(null),
    weightId: z.uuid().nullable().default(null),
  })
  .strict();

export const scoresBodySchema = z
  .object({
    version: versionSchema,
    /** Absent = keep. */
    managerComment: z.string().optional(),
    /** Only the listed items change; `score: null` clears one. */
    scores: z.array(z.object({ itemId: z.uuid(), score: z.number().nullable() }).strict()).max(500),
    /** The manager's own positions as the FULL set (what is not listed goes); absent = keep them. */
    positions: z.array(positionBodySchema).max(500).optional(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'ReviewScoresBody' });

export const returnBodySchema = z
  .object({ version: versionSchema, reason: z.string() })
  .strict()
  .register(z.globalRegistry, { id: 'ReviewReturnBody' });
