import { breakdownReview, FORMULA_VERSION, type ScoredGroup } from '@kpi/scoring';

// What a publication freezes (docs/backend/02-data-model.md §7): one payload for the
// quarter and one per employee, built from plain facts handed in by the application
// layer. Pure. The percent and the breakdown come from `@kpi/scoring` and nowhere
// else (INV-4); nothing here does arithmetic on scores.
//
// The inputs are declared structurally: the domain does not import the ports of
// other modules, and their DTOs satisfy these shapes.

export { FORMULA_VERSION };

export interface SnapshotPeriodInput {
  title: string;
  startsOn: string;
  endsOn: string;
}

export interface SnapshotMetricInput {
  id: string;
  title: string;
  jobTitleIds: readonly string[];
  criteria: readonly {
    id: string;
    kind: 'fixed' | 'manual';
    title: string;
    weight: number | null;
    source: 'free' | 'projects' | null;
  }[];
}

export interface SnapshotItemInput {
  criterionId: string;
  metricId: string;
  criterionTitle: string;
  kind: 'fixed' | 'manual';
  title: string | null;
  projectName: string | null;
  /** The name of the dictionary weight the position carries. */
  weightName: string | null;
  weight: number;
  counted: boolean;
  selfScore: number | null;
  managerScore: number | null;
}

export interface SnapshotReviewInput {
  reviewId: string;
  employeeId: string;
  jobTitleId: string;
  jobTitleName: string;
  selfComment: string;
  managerComment: string;
  items: readonly SnapshotItemInput[];
}

export interface SnapshotInput {
  period: SnapshotPeriodInput;
  publishedAt: Date;
  metrics: readonly SnapshotMetricInput[];
  reviews: readonly SnapshotReviewInput[];
  /** Display names of the employees by id (`users`). */
  names: ReadonlyMap<string, string>;
}

// --- the payloads ------------------------------------------------------------------

export interface QuarterPayload {
  period: SnapshotPeriodInput & { publishedAt: string };
  participants: { employeeId: string; reviewId: string; name: string; jobTitleId: string; jobTitle: string }[];
  metrics: SnapshotMetricInput[];
}

export interface SnapshotItem {
  criterionId: string;
  metricId: string;
  criterionTitle: string;
  kind: 'fixed' | 'manual';
  title: string | null;
  projectName: string | null;
  /** The name of the dictionary weight ("S" in a quarter published before the dictionary): a label, the percent is `weight`. */
  size: string | null;
  weight: number;
  selfScore: number | null;
  managerScore: number;
}

export interface MetricResult {
  metricId: string;
  title: string;
  score: number;
  weightPercent: number;
  contribution: number;
}

export interface EmployeePayload {
  reviewId: string;
  employee: { id: string; name: string; jobTitleId: string; jobTitle: string };
  /** The items that took part in the formula; an unfinished manual position is not part of the result. */
  items: SnapshotItem[];
  selfComment: string;
  managerComment: string;
  /** The bonus percent, tenths. */
  total: number;
  perMetric: MetricResult[];
}

export interface Snapshot {
  formulaVersion: string;
  quarter: QuarterPayload;
  employees: { employeeId: string; payload: EmployeePayload }[];
}

/**
 * A review reaching the snapshot must already be ready (`checkReadiness`): every
 * counted item scored. A violation is a bug, not a user error, so it is thrown
 * and the publication rolls back whole.
 */
export class SnapshotInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotInvariantError';
  }
}

function employeePayload(review: SnapshotReviewInput, name: string, metricTitles: ReadonlyMap<string, string>): EmployeePayload {
  const counted = review.items.filter((i) => i.counted);
  const items = counted.map((i): SnapshotItem => {
    if (i.managerScore === null) throw new SnapshotInvariantError(`item of criterion ${i.criterionId} has no manager score`);
    return {
      criterionId: i.criterionId,
      metricId: i.metricId,
      criterionTitle: i.criterionTitle,
      kind: i.kind,
      title: i.title,
      projectName: i.projectName,
      size: i.weightName,
      weight: i.weight,
      selfScore: i.selfScore,
      managerScore: i.managerScore,
    };
  });

  const groups = new Map<string, ScoredGroup & { items: { weight: number; score: number | undefined }[] }>();
  for (const item of items) {
    const group = groups.get(item.metricId) ?? { id: item.metricId, items: [] };
    group.items.push({ weight: item.weight, score: item.managerScore });
    groups.set(item.metricId, group);
  }
  const breakdown = breakdownReview([...groups.values()]);
  if (!breakdown) throw new SnapshotInvariantError(`review ${review.reviewId} has nothing to score`);

  return {
    reviewId: review.reviewId,
    employee: { id: review.employeeId, name, jobTitleId: review.jobTitleId, jobTitle: review.jobTitleName },
    items,
    selfComment: review.selfComment,
    managerComment: review.managerComment,
    total: breakdown.total,
    perMetric: breakdown.groups.map((g) => ({
      metricId: g.id,
      title: metricTitles.get(g.id) ?? '',
      score: g.score,
      weightPercent: g.weightPercent,
      contribution: g.contribution,
    })),
  };
}

export function buildSnapshot(input: SnapshotInput): Snapshot {
  const metricTitles = new Map(input.metrics.map((m) => [m.id, m.title]));
  const nameOf = (employeeId: string) => input.names.get(employeeId) ?? '';
  const reviews = [...input.reviews].sort(
    (a, b) => nameOf(a.employeeId).localeCompare(nameOf(b.employeeId)) || a.employeeId.localeCompare(b.employeeId),
  );
  return {
    formulaVersion: FORMULA_VERSION,
    quarter: {
      period: { ...input.period, publishedAt: input.publishedAt.toISOString() },
      participants: reviews.map((r) => ({
        employeeId: r.employeeId,
        reviewId: r.reviewId,
        name: nameOf(r.employeeId),
        jobTitleId: r.jobTitleId,
        jobTitle: r.jobTitleName,
      })),
      // Field by field: the input is a DTO of another module and carries more (versions, ids of the department) than a snapshot keeps.
      metrics: input.metrics.map((m) => ({
        id: m.id,
        title: m.title,
        jobTitleIds: [...m.jobTitleIds],
        criteria: m.criteria.map((c) => ({ id: c.id, kind: c.kind, title: c.title, weight: c.weight, source: c.source })),
      })),
    },
    employees: reviews.map((r) => ({ employeeId: r.employeeId, payload: employeePayload(r, nameOf(r.employeeId), metricTitles) })),
  };
}
