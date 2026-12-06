import { brand, type CriterionId, type DepartmentId, type JobTitleId, type MetricId, type PeriodId, type ProjectId, type ReviewId, type UserId } from '../../../shared/ids/index.js';
import type { ResetImpact } from '../../../platform/extensions/index.js';
import type { MetricDto, CriterionDto } from '../../metrics/ports/index.js';
import type { PeriodDto } from '../../periods/ports/index.js';
import type { ItemWrite } from '../domain/self-save.js';
import type { ReviewStatus, ScoredRow } from '../domain/sheet.js';
import type {
  EmployeeReviewRecord,
  ManagerReviewRecord,
  ResetTarget,
  ReviewHeader,
  ReviewPatch,
  ReviewRepository,
  ReviewWrite,
} from './ports.js';

// An in-memory twin of the review repository for use-case tests: same contract
// (department filter, `version = expected`, ids that belong elsewhere are
// rejected), no database. The real SQL is exercised by test/integration.

export interface FakeReviews extends ReviewRepository {
  /** What is stored, for assertions. */
  readonly state: Map<string, ManagerReviewRecord>;
  /** The names of the write methods called, in order. */
  readonly trace: string[];
}

export function memoryReviewRepository(seed: readonly ManagerReviewRecord[] = []): FakeReviews {
  const state = new Map<string, ManagerReviewRecord>(seed.map((r) => [r.header.id, structuredClone(r)]));
  const trace: string[] = [];

  const visible = (departmentId: DepartmentId, r: ManagerReviewRecord | undefined, owner?: UserId) =>
    r && r.header.departmentId === departmentId && (owner === undefined || r.header.employeeId === owner) ? r : null;

  const repo: FakeReviews = {
    state,
    trace,
    withTx: () => repo,

    async findForEmployee(departmentId, employeeId, key) {
      const found = [...state.values()].find(
        (r) =>
          r.header.departmentId === departmentId &&
          r.header.employeeId === employeeId &&
          ('id' in key ? r.header.id === key.id : r.header.periodId === key.periodId),
      );
      if (!found) return null;
      // The employee's read: the manager's columns are not selected at all (INV-3).
      const { managerComment: _managerComment, ...header } = found.header;
      return {
        header,
        items: found.items.map(({ managerScore: _managerScore, ...row }) => row),
      } satisfies EmployeeReviewRecord;
    },
    async findInDepartment(departmentId, id) {
      const r = visible(departmentId, state.get(id));
      return r ? structuredClone(r) : null;
    },
    async listInPeriod(departmentId, periodId) {
      return [...state.values()].filter((r) => r.header.departmentId === departmentId && r.header.periodId === periodId).map((r) => structuredClone(r));
    },
    async findPeriodOf(departmentId, id, owner) {
      return visible(departmentId, state.get(id), owner)?.header.periodId ?? null;
    },
    async lockInDepartment(departmentId, id, owner) {
      trace.push('lock');
      const r = visible(departmentId, state.get(id), owner);
      return r ? structuredClone(r) : null;
    },
    async update(id, patch: ReviewPatch, version, _now): Promise<ReviewWrite> {
      const r = state.get(id);
      if (!r) return { kind: 'missing' };
      if (r.header.version !== version) return { kind: 'stale', currentVersion: r.header.version };
      trace.push('update');
      r.header = { ...r.header, ...patch, version: version + 1 };
      return { kind: 'written', version: r.header.version };
    },
    async applyItems(reviewId, upserts: readonly ItemWrite[], deleteIds) {
      trace.push('applyItems');
      const r = state.get(reviewId);
      if (!r) return { rejected: upserts.map((u) => u.id) };
      r.items = r.items.filter((i) => !deleteIds.includes(i.id));
      const rejected: string[] = [];
      for (const u of upserts) {
        const elsewhere = [...state.values()].some((o) => o.header.id !== reviewId && o.items.some((i) => i.id === u.id));
        if (elsewhere) {
          rejected.push(u.id);
          continue;
        }
        const row: ScoredRow = {
          id: u.id,
          criterionId: u.criterionId,
          position: u.position,
          title: u.title,
          projectId: u.projectId,
          size: u.size,
          selfScore: u.selfScore,
          managerScore: u.managerScore,
        };
        const at = r.items.findIndex((i) => i.id === u.id);
        if (at >= 0) r.items[at] = row;
        else r.items.push(row);
      }
      return { rejected };
    },
    async clearManagerScores(reviewId) {
      trace.push('clearManagerScores');
      const r = state.get(reviewId);
      if (!r) return 0;
      const set = r.items.filter((i) => i.managerScore !== null).length;
      r.items = r.items.map((i) => ({ ...i, managerScore: null }));
      return set;
    },
    async insertEmpty(input) {
      trace.push('insertEmpty');
      for (const n of input.reviews) {
        if ([...state.values()].some((r) => r.header.periodId === input.periodId && r.header.employeeId === n.employeeId)) continue;
        state.set(n.id, { header: header(n.id, input.departmentId, input.periodId, n.employeeId), items: [] });
      }
    },
    async previewAnswerReset(target) {
      return impactOf(state, target, false);
    },
    async applyAnswerReset(target) {
      return impactOf(state, target, true);
    },
    async previewScoreReset() {
      return { employees: 0, reviews: 0, items: 0 };
    },
    async applyScoreReset() {
      return { employees: 0, reviews: 0, items: 0 };
    },
  };
  return repo;
}

function impactOf(state: Map<string, ManagerReviewRecord>, target: ResetTarget, apply: boolean): ResetImpact {
  let reviews = 0;
  let items = 0;
  for (const r of state.values()) {
    if (r.header.periodId !== target.periodId || !target.employeeIds.includes(r.header.employeeId)) continue;
    const hit = r.items.filter((i) => target.criterionIds.includes(i.criterionId as CriterionId));
    if (hit.length === 0 && r.header.status === 'draft') continue;
    reviews += 1;
    items += hit.length;
    if (apply) {
      r.items = r.items.filter((i) => !hit.includes(i));
      r.header = { ...r.header, status: 'draft', submittedAt: null, reviewedAt: null, version: r.header.version + 1 };
    }
  }
  return { employees: reviews, reviews, items };
}

// --- fixtures ---------------------------------------------------------------------------

export const ids = {
  department: brand<DepartmentId>('00000000-0000-4000-8000-00000000000a'),
  otherDepartment: brand<DepartmentId>('00000000-0000-4000-8000-00000000000b'),
  period: brand<PeriodId>('00000000-0000-4000-8000-0000000000c1'),
  employee: brand<UserId>('00000000-0000-4000-8000-0000000000e1'),
  otherEmployee: brand<UserId>('00000000-0000-4000-8000-0000000000e2'),
  manager: brand<UserId>('00000000-0000-4000-8000-0000000000a1'),
  review: brand<ReviewId>('00000000-0000-4000-8000-0000000000d1'),
  jobTitle: brand<JobTitleId>('00000000-0000-4000-8000-0000000000f1'),
  metric: brand<MetricId>('00000000-0000-4000-8000-0000000000b1'),
  fixedA: brand<CriterionId>('00000000-0000-4000-8000-0000000000c2'),
  fixedB: brand<CriterionId>('00000000-0000-4000-8000-0000000000c3'),
  manual: brand<CriterionId>('00000000-0000-4000-8000-0000000000c4'),
  project: brand<ProjectId>('00000000-0000-4000-8000-0000000000a9'),
};

export const header = (
  id: string,
  departmentId: DepartmentId,
  periodId: PeriodId,
  employeeId: UserId,
  overrides: Partial<ReviewHeader> = {},
): ReviewHeader => ({
  id: brand<ReviewId>(id),
  periodId,
  employeeId,
  departmentId,
  status: 'draft' as ReviewStatus,
  selfComment: '',
  managerComment: '',
  returnComment: null,
  submittedAt: null,
  reviewedAt: null,
  version: 1,
  ...overrides,
});

export const review = (overrides: Partial<ReviewHeader> = {}, items: ScoredRow[] = []): ManagerReviewRecord => ({
  header: header(ids.review, ids.department, ids.period, ids.employee, overrides),
  items,
});

export const row = (id: string, criterionId: string, overrides: Partial<ScoredRow> = {}): ScoredRow => ({
  id,
  criterionId,
  position: 0,
  title: null,
  projectId: null,
  size: null,
  selfScore: null,
  managerScore: null,
  ...overrides,
});

export const fixedCriterion = (id: CriterionId, weight: number, overrides: Partial<CriterionDto> = {}): CriterionDto => ({
  id,
  metricId: ids.metric,
  kind: 'fixed',
  title: `Fixed ${id.slice(-2)}`,
  description: '',
  position: 1,
  weight,
  source: null,
  weights: null,
  projectId: null,
  version: 1,
  ...overrides,
});

export const manualCriterion = (id: CriterionId, source: 'free' | 'projects' = 'free', overrides: Partial<CriterionDto> = {}): CriterionDto => ({
  id,
  metricId: ids.metric,
  kind: 'manual',
  title: `Manual ${id.slice(-2)}`,
  description: '',
  position: 2,
  weight: null,
  source,
  weights: { s: 10, m: 15, l: 20 },
  projectId: null,
  version: 1,
  ...overrides,
});

export const metricDto = (criteria: CriterionDto[], overrides: Partial<MetricDto> = {}): MetricDto => ({
  id: ids.metric,
  departmentId: ids.department,
  title: 'Quality',
  description: '',
  jobTitleIds: [],
  criteria,
  version: 1,
  ...overrides,
});

export const periodDto = (overrides: Partial<PeriodDto> = {}): PeriodDto => ({
  id: ids.period,
  departmentId: ids.department,
  year: 2026,
  quarter: 4,
  title: 'Q4 2026',
  startsOn: '2026-10-01',
  endsOn: '2026-12-31',
  deadlineOn: '2027-01-14',
  status: 'active',
  publishedAt: null,
  version: 1,
  ...overrides,
});
