// In-memory quarter state of the dev mock for the MANAGER screens (`/team`, `/team/:employeeId`): reviews of the
// active period, their items, and the rules the server applies to them. Mutable on purpose, a reload restores it.
// It imitates the server, so the percent here comes from `@kpi/scoring` exactly as it does on the api (INV-4).
import { scoreReview } from '@kpi/scoring';
import {
  DEPARTMENT_ID,
  employees,
  jobTitleById,
  jobTitles,
  periods,
  userById,
  type MockPeriod,
  type MockUser,
} from './fixtures';
import { registerWeightUse, takeWeight, weights } from './weights';

export type ReviewStatus = 'draft' | 'submitted' | 'reviewed';

interface CriterionDef {
  id: string;
  metricId: string;
  title: string;
  kind: 'fixed' | 'manual';
  /** `fixed`: weight in %. */
  weight?: number;
}

interface MetricDef {
  id: string;
  title: string;
  /** Empty = the whole team. */
  jobTitleIds: string[];
}

const [developer] = jobTitles as [(typeof jobTitles)[number]];

const METRICS: MetricDef[] = [
  { id: 'm-quality', title: 'Качество работы', jobTitleIds: [] },
  { id: 'm-team', title: 'Командная работа', jobTitleIds: [] },
  { id: 'm-projects', title: 'Рабочие задачи и проекты', jobTitleIds: [developer.id] },
];

const CRITERIA: CriterionDef[] = [
  { id: 'c-code', metricId: 'm-quality', title: 'Качество кода и решений', kind: 'fixed', weight: 40 },
  { id: 'c-tests', metricId: 'm-quality', title: 'Надёжность и тесты', kind: 'fixed', weight: 20 },
  { id: 'c-comm', metricId: 'm-team', title: 'Коммуникация', kind: 'fixed', weight: 20 },
  { id: 'c-help', metricId: 'm-team', title: 'Помощь коллегам', kind: 'fixed', weight: 20 },
  { id: 'c-work', metricId: 'm-projects', title: 'Задачи квартала', kind: 'manual' },
];

export interface Item {
  id: string;
  criterionId: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  /** The dictionary entry the position took and the percent it COPIED then: a later edit of the entry leaves it alone. */
  weightId: string | null;
  weight: number | null;
  addedBy: 'employee' | 'manager';
  selfScore: number | null;
  managerScore: number | null;
}

export interface Review {
  id: string;
  periodId: string;
  employeeId: string;
  status: ReviewStatus;
  version: number;
  selfComment: string;
  managerComment: string;
  returnComment: string | null;
  items: Item[];
}

const criterionOf = (id: string) => CRITERIA.find((c) => c.id === id) as CriterionDef;

/** `weight` of an item as the server computes it: fixed criterion → its weight, manual → the copied percent, unnamed → 0. */
export function weightOf(item: Item): number {
  const criterion = criterionOf(item.criterionId);
  if (criterion.kind === 'fixed') return criterion.weight ?? 0;
  return item.weight !== null && item.title.trim() ? item.weight : 0;
}

/** Items the employee's job title gets: every fixed criterion of the assigned metrics, manual ones come from the employee. */
function fixedItemsFor(reviewId: string, jobTitleId: string | null, keep: Item[] = []): Item[] {
  const assigned = METRICS.filter((m) => m.jobTitleIds.length === 0 || (jobTitleId !== null && m.jobTitleIds.includes(jobTitleId)));
  return CRITERIA.filter((c) => c.kind === 'fixed' && assigned.some((m) => m.id === c.metricId)).map((c) => {
    const id = `${reviewId}:${c.id}`;
    return (
      keep.find((i) => i.id === id) ?? {
        id,
        criterionId: c.id,
        title: c.title,
        projectId: null,
        projectName: null,
        weightId: null,
        weight: null,
        addedBy: 'employee' as const,
        selfScore: null,
        managerScore: null,
      }
    );
  });
}

const named = (name: string) => weights.find((w) => w.name === name)?.id ?? null;

const isAssigned = (jobTitleId: string | null, metricId: string) => {
  const m = METRICS.find((x) => x.id === metricId) as MetricDef;
  return m.jobTitleIds.length === 0 || (jobTitleId !== null && m.jobTitleIds.includes(jobTitleId));
};

// ---- seed: the active period Q4 2026 with three employees in different statuses --------------------------

const reviews: Review[] = [];

function seed(): void {
  const active = periods.find((p) => p.status === 'active');
  if (!active) return;
  for (const employee of employees()) reviews.push(emptyReview(active, employee));

  const byName = (name: string) => reviews.find((r) => userById(r.employeeId)?.displayName === name);
  const scoreAll = (r: Review, key: 'selfScore' | 'managerScore', values: number[]) =>
    r.items.forEach((item, i) => {
      item[key] = values[i] ?? null;
    });

  const alexey = byName('Алексей Громов');
  if (alexey) {
    alexey.items.push(
      { id: `${alexey.id}:m:1`, criterionId: 'c-work', title: 'Миграция биллинга', projectId: null, projectName: null, ...takeWeight(named('L')), addedBy: 'employee', selfScore: 85, managerScore: null },
      { id: `${alexey.id}:m:2`, criterionId: 'c-work', title: 'Портал клиентов', projectId: null, projectName: null, ...takeWeight(named('M')), addedBy: 'employee', selfScore: 90, managerScore: null },
    );
    scoreAll(alexey, 'selfScore', [90, 80, 85, 90, 85, 90]);
    alexey.items[0]!.managerScore = 80;
    alexey.items[1]!.managerScore = 70;
    alexey.status = 'submitted';
    alexey.selfComment = 'Закрыл миграцию биллинга раньше срока, портал клиентов выкатили в два этапа.';
  }

  const maria = byName('Мария Ковалёва');
  if (maria) {
    scoreAll(maria, 'selfScore', [80, 85, 90, 80]);
    scoreAll(maria, 'managerScore', [85, 90, 80, 75]);
    maria.status = 'reviewed';
    maria.managerComment = 'Стабильный квартал, требования к документации выросли.';
    maria.selfComment = 'Собрала требования по двум продуктам.';
  }
  // Дмитрий Орлов stays `draft`: no self-assessment yet; he has fixed criteria only, so scoring is open.
}

function emptyReview(period: MockPeriod, employee: MockUser): Review {
  const id = `r-${period.id.slice(-4)}-${employee.id.slice(-4)}`;
  return {
    id,
    periodId: period.id,
    employeeId: employee.id,
    status: 'draft',
    version: 1,
    selfComment: '',
    managerComment: '',
    returnComment: null,
    items: fixedItemsFor(id, employee.jobTitleId),
  };
}

seed();

// ---- queries ----------------------------------------------------------------------------------------------

export const reviewById = (id: string) => reviews.find((r) => r.id === id);
/**
 * A published quarter that has no reviews yet (a past one another slice put into `fixtures.periods`) gets a finished
 * history: everyone reviewed, every score set, so the read-only view and the CSV have something to show.
 */
function ensureHistory(periodId: string): void {
  const period = periodById(periodId);
  if (!period || period.status !== 'published' || reviews.some((r) => r.periodId === periodId)) return;
  employees().forEach((employee, n) => {
    const review = emptyReview(period, employee);
    review.status = 'reviewed';
    review.items.forEach((item, i) => {
      item.selfScore = 70 + ((i * 7 + n * 5) % 25);
      item.managerScore = 65 + ((i * 11 + n * 7) % 30);
    });
    review.managerComment = 'Итоги квартала подведены.';
    reviews.push(review);
  });
}

export const reviewsOfPeriod = (periodId: string) => {
  ensureHistory(periodId);
  return reviews.filter((r) => r.periodId === periodId).sort((a, b) => name(a).localeCompare(name(b), 'ru'));
};
export const reviewOfEmployee = (periodId: string, employeeId: string) =>
  reviews.find((r) => r.periodId === periodId && r.employeeId === employeeId);

export const name = (r: Review) => userById(r.employeeId)?.displayName ?? '';

/** The metrics the quarter's plan offers (`GET /periods/:id/metrics`): the department's whole mock catalog. */
export const planOf = () => ({ version: 1, metrics: METRICS.map((m) => ({ id: m.id, title: m.title })) });

export const periodById = (id: string) => periods.find((p) => p.id === id);
const publishedAt = new Map<string, string>();
export const publishedAtOf = (id: string) => publishedAt.get(id) ?? null;

/** The review of a period of the viewer's own department, else `undefined` (INV-1: the same answer as «does not exist»). */
export function reviewForViewer(viewer: MockUser, id: string): Review | undefined {
  const review = reviewById(id);
  const period = review ? periodById(review.periodId) : undefined;
  return review && period && period.departmentId === viewer.departmentId ? review : undefined;
}

export function percentOf(review: Review): number | null {
  const value = scoreReview(review.items.map((i) => ({ weight: weightOf(i), score: i.managerScore ?? undefined })));
  return value === undefined ? null : value;
}

/** A weight is in use while any position of any review holds it: it cannot be deleted from the dictionary then. */
registerWeightUse((id) => reviews.some((r) => r.items.some((i) => i.weightId === id)));

export function teamRow(review: Review) {
  const employee = userById(review.employeeId);
  const jobTitle = jobTitleById(employee?.jobTitleId ?? null);
  return {
    reviewId: review.id,
    employeeId: review.employeeId,
    displayName: employee?.displayName ?? '',
    jobTitle: { id: jobTitle?.id ?? '', name: jobTitle?.name ?? '' },
    status: review.status,
    returned: review.status === 'draft' && review.returnComment !== null,
    scored: review.items.filter((i) => i.managerScore !== null).length,
    total: review.items.length,
    percent: percentOf(review),
  };
}

const userVersions = new Map<string, number>();
export const userVersionOf = (id: string) => userVersions.get(id) ?? 1;

export function reviewDto(review: Review) {
  const employee = userById(review.employeeId);
  const jobTitle = jobTitleById(employee?.jobTitleId ?? null);
  const period = periodById(review.periodId);
  const metrics = METRICS.filter((m) => isAssigned(employee?.jobTitleId ?? null, m.id)).map((m) => ({
    id: m.id,
    title: m.title,
    // The metric's container: the manual criterion positions are added to (by the employee and by the manager).
    container: CRITERIA.some((c) => c.metricId === m.id && c.kind === 'manual') ? { criterionId: CRITERIA.find((c) => c.metricId === m.id && c.kind === 'manual')!.id, source: 'free' as const } : null,
    items: review.items
      .filter((i) => criterionOf(i.criterionId).metricId === m.id)
      .map((i) => ({
        id: i.id,
        criterionId: i.criterionId,
        criterionTitle: criterionOf(i.criterionId).title,
        kind: criterionOf(i.criterionId).kind,
        title: i.title,
        projectId: i.projectId,
        projectName: i.projectName,
        weightId: i.weightId,
        weight: weightOf(i),
        addedBy: i.addedBy,
        selfScore: i.selfScore,
        managerScore: i.managerScore,
      })),
  }));
  return {
    id: review.id,
    periodId: review.periodId,
    employeeId: review.employeeId,
    employee: {
      id: review.employeeId,
      displayName: employee?.displayName ?? '',
      jobTitle: { id: jobTitle?.id ?? '', name: jobTitle?.name ?? '' },
      version: userVersionOf(review.employeeId),
    },
    status: review.status,
    version: review.version,
    periodStatus: period?.status ?? 'active',
    // The mock keeps the job-title rule of a quarter created before metric plans: nothing to drag in the dev mock.
    metricsEditable: false,
    selfComment: review.selfComment,
    managerComment: review.managerComment,
    returnComment: review.returnComment,
    metrics,
    percent: percentOf(review),
  };
}

// ---- readiness (docs/backend/04-contracts.md §5) -----------------------------------------------------------

export interface ReadinessAnswer {
  ready: boolean;
  reason?: string;
  action?: 'metrics' | 'review';
  employeeId?: string;
  employeeName?: string;
  sum?: number;
}

export function readinessOf(period: MockPeriod): ReadinessAnswer {
  const rows = reviewsOfPeriod(period.id);
  if (rows.length === 0) return { ready: false, reason: 'no_employees' };
  const unfinished = rows.find((r) => r.status !== 'reviewed');
  if (unfinished) {
    return { ready: false, reason: 'review_not_reviewed', action: 'review', employeeId: unfinished.employeeId, employeeName: name(unfinished) };
  }
  const incomplete = rows.find((r) => r.items.some((i) => i.managerScore === null));
  if (incomplete) {
    return { ready: false, reason: 'scores_incomplete', action: 'review', employeeId: incomplete.employeeId, employeeName: name(incomplete) };
  }
  return { ready: true };
}

// ---- mutations --------------------------------------------------------------------------------------------

export function publish(period: MockPeriod): void {
  period.status = 'published';
  period.version += 1;
  publishedAt.set(period.id, new Date().toISOString());
}

/** New quarter: current employees join, every review starts from a clean sheet (§6). */
export function openPeriod(year: number, quarter: 1 | 2 | 3 | 4): MockPeriod {
  const lastMonth = quarter * 3;
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = new Date(year, lastMonth, 0).getDate();
  const period: MockPeriod = {
    id: `0b6f6e5a-3000-4000-8000-${String(periods.length + 1).padStart(12, '0')}`,
    departmentId: DEPARTMENT_ID,
    year,
    quarter,
    title: `Q${quarter} ${year}`,
    status: 'active',
    startsOn: `${year}-${pad(lastMonth - 2)}-01`,
    endsOn: `${year}-${pad(lastMonth)}-${pad(lastDay)}`,
    deadline: `${year}-${pad(lastMonth)}-20`,
    version: 1,
  };
  periods.push(period);
  for (const employee of employees()) reviews.push(emptyReview(period, employee));
  return period;
}

/** A job title change: the quarter's scores are dropped and the review goes back to `draft`; comments stay (§8). */
export function changeJobTitle(employee: MockUser, jobTitleId: string, review: Review | undefined): void {
  employee.jobTitleId = jobTitleId;
  userVersions.set(employee.id, userVersionOf(employee.id) + 1);
  if (!review) return;
  review.items = fixedItemsFor(review.id, jobTitleId, review.items).map((i) => ({ ...i, managerScore: null }));
  review.status = 'draft';
  review.version += 1;
}

export const affectedByJobTitleChange = (review: Review | undefined) =>
  review && (review.status !== 'draft' || review.items.some((i) => i.managerScore !== null))
    ? { reviews: 1, items: review.items.filter((i) => i.managerScore !== null).length }
    : undefined;

export const activePeriodOf = (departmentId: string | null) =>
  periods.find((p) => p.departmentId === departmentId && p.status === 'active');
