import { periods, type MockPeriod, type MockUser } from '../fixtures';
import { fail, ok, withViewer } from '../http';
import { takeWeight, weightById } from '../weights';
import type { MockHandlers } from '../types';
import { Q3_ID, Q4_ID, seedReview, type Scenario, type SeedItem, type SeedReview } from './employee-seed';

// ---------------------------------------------------------------------------------------------
// Scenarios of the employee screens. Edit the constants and reload the page: the state lives in
// memory and mutations (save, submit) change it, a reload restores the seed.
// ---------------------------------------------------------------------------------------------

/**
 * What self-assessment each sign-in sees in the current quarter (Q4 2026):
 *  - `draft`     half filled, editable;
 *  - `returned`  a draft with the manager's reason for returning it (banner);
 *  - `submitted` sent: read-only until the manager returns it.
 * A quarter opened later (manager "Create quarter") starts blank for everyone.
 */
export const SCENARIO_BY_EMAIL: Record<string, Scenario> = {
  'employee@kpi.local': 'draft',
  'analyst@kpi.local': 'returned',
  'designer@kpi.local': 'submitted',
};

/** `true`: Q4 2026 is published for everyone: a read-only form and a full "My result" page. */
export const CURRENT_PERIOD_PUBLISHED = false;

/** `true`: the first save answers 409 `review.version_conflict`, as if another tab saved first. */
export const CONFLICT_ON_NEXT_SAVE = false;

// ---------------------------------------------------------------------------------------------

// A past, published quarter for the history of "My result" (`/result?period=<id>`). The manager
// screens share `fixtures.periods`, so it shows up in their quarter lists too, as history should.
const q3: MockPeriod = {
  id: Q3_ID,
  departmentId: '0b6f6e5a-0000-4000-8000-000000000001',
  year: 2026,
  quarter: 3,
  title: 'Q3 2026',
  status: 'published',
  startsOn: '2026-07-01',
  endsOn: '2026-09-30',
  deadline: '2026-09-20',
  version: 3,
};
if (!periods.some((p) => p.id === Q3_ID)) periods.push(q3);
const q4 = periods.find((p) => p.id === Q4_ID);
if (q4 && CURRENT_PERIOD_PUBLISHED) q4.status = 'published';

let conflictPending = CONFLICT_ON_NEXT_SAVE;
const reviews = new Map<string, SeedReview>();

const periodOf = (viewer: MockUser, periodId: string | undefined) => {
  const period = periods.find((p) => p.id === periodId);
  return period && period.departmentId === viewer.departmentId ? period : undefined;
};

/** The viewer's review of a quarter, seeded on first read. Past (published) quarters have none: the result page has the snapshot. */
export function reviewOf(viewer: MockUser, period: MockPeriod): SeedReview | undefined {
  if (period.id === Q3_ID) return undefined;
  const key = `${viewer.id}:${period.id}`;
  let review = reviews.get(key);
  if (!review) {
    const scenario: Scenario =
      period.id !== Q4_ID ? 'blank' : period.status === 'published' ? 'published' : (SCENARIO_BY_EMAIL[viewer.email] ?? 'draft');
    review = seedReview(viewer, period.id, scenario);
    reviews.set(key, review);
  }
  // The quarter may have been published by the manager screens since the review was seeded.
  if (period.status === 'published') review.periodStatus = 'published';
  return review;
}

interface ItemInput {
  id: string;
  criterionId: string;
  title: string | null;
  projectId: string | null;
  weightId: string | null;
  selfScore: number | null;
}

const hasScore = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;

/** Same rule as the server: a manual position counts only when named and weighed. */
const isComplete = (item: SeedItem, source: 'free' | 'projects') =>
  (source === 'projects' ? item.projectId !== null : (item.title ?? '').trim() !== '') && item.weightId !== null && hasScore(item.selfScore);

function lockedAnswer(review: SeedReview) {
  if (review.periodStatus === 'published') return fail(409, 'Conflict', 'period.locked');
  if (review.status !== 'draft') return fail(409, 'Conflict', 'review.self_locked', { status: review.status });
  return undefined;
}

/** The review a mutation names, only if it is the viewer's own (anything else is "not found"). */
function ownReview(viewer: MockUser, id: string | undefined): SeedReview | undefined {
  for (const period of periods) {
    const review = reviewOf(viewer, period);
    if (review && review.id === id) return review;
  }
  return undefined;
}

export const handlers: MockHandlers = {
  'GET /periods/:periodId/reviews/me': withViewer((viewer, _request, { params }) => {
    const period = periodOf(viewer, params['periodId']);
    const review = period && reviewOf(viewer, period);
    return review ? ok(review) : fail(404, 'NotFound', 'review.not_found');
  }, 'review.self.write'),

  'PATCH /reviews/:id/self': withViewer((viewer, _request, { params, body }) => {
    const review = ownReview(viewer, params['id']);
    if (!review) return fail(404, 'NotFound', 'review.not_found');
    const input = (body ?? {}) as { version?: number; selfComment?: string; items?: ItemInput[] };

    if (conflictPending) {
      conflictPending = false;
      review.version += 1;
      review.selfComment = 'Комментарий, сохранённый в другой вкладке.';
      return fail(409, 'Conflict', 'review.version_conflict', { currentVersion: review.version });
    }
    if (input.version !== review.version) return fail(409, 'Conflict', 'review.version_conflict', { currentVersion: review.version });
    const locked = lockedAnswer(review);
    if (locked) return locked;

    const items = Array.isArray(input.items) ? input.items : [];
    if (items.some((i) => i.selfScore !== null && !hasScore(i.selfScore))) {
      return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: 'items', message: 'score 0..100' }] });
    }
    for (const metric of review.metrics) {
      for (const criterion of metric.criteria) {
        const mine = items.filter((i) => i.criterionId === criterion.id);
        if (criterion.kind === 'fixed') {
          const row = mine[0];
          if (row) criterion.item.selfScore = row.selfScore;
          continue;
        }
        const projectIds = mine.flatMap((i) => (i.projectId ? [i.projectId] : []));
        const duplicate = projectIds.find((id, index) => projectIds.indexOf(id) !== index);
        if (duplicate) {
          return fail(422, 'Validation', 'review.item_invalid', { rule: 'duplicate_project', itemId: mine.find((i) => i.projectId === duplicate)?.id });
        }
        if (mine.some((i) => i.weightId !== null && !weightById(i.weightId))) return fail(422, 'Validation', 'weight.not_found');
        // The employee's own positions are replaced as a whole (ids are the client's UUIDs); the manager's rows stay.
        const before = new Map(criterion.items.map((i) => [i.id, i]));
        const theirs = criterion.items.filter((i) => i.addedBy === 'manager');
        const own = mine.map((i): SeedItem => {
          const old = before.get(i.id);
          // The same weight keeps the percent the position copied; another one takes the dictionary's current percent.
          const weight = old && old.weightId === i.weightId ? { weightId: old.weightId, weight: old.weight } : takeWeight(i.weightId);
          return { id: i.id, title: i.title, projectId: i.projectId, ...weight, addedBy: 'employee', selfScore: i.selfScore };
        });
        criterion.items = [...theirs, ...own];
      }
    }
    review.selfComment = input.selfComment ?? review.selfComment;
    review.version += 1;
    return ok(review);
  }, 'review.self.write'),

  'POST /reviews/:id/self/submit': withViewer((viewer, _request, { params, body }) => {
    const review = ownReview(viewer, params['id']);
    if (!review) return fail(404, 'NotFound', 'review.not_found');
    const { version } = (body ?? {}) as { version?: number };
    if (version !== review.version) return fail(409, 'Conflict', 'review.version_conflict', { currentVersion: review.version });
    const locked = lockedAnswer(review);
    if (locked) return locked;

    const missing: string[] = [];
    for (const metric of review.metrics) {
      for (const criterion of metric.criteria) {
        if (criterion.kind === 'fixed') {
          if (criterion.item.selfScore === null) missing.push(criterion.id);
        } else if (!criterion.items.every((i) => i.addedBy === 'manager' || isComplete(i, criterion.source))) {
          missing.push(criterion.id);
        }
      }
    }
    if (missing.length > 0) return fail(422, 'Validation', 'review.self_incomplete', { missing });

    review.status = 'submitted';
    review.returnReason = null;
    review.version += 1;
    return ok(review);
  }, 'review.self.write'),
};
