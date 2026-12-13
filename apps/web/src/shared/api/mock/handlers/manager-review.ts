import { jobTitleById, userById } from '../fixtures';
import { fail, notFound, ok, withViewer } from '../http';
import { weightById, takeWeight } from '../weights';
import {
  affectedByJobTitleChange,
  changeJobTitle,
  periodById,
  planOf,
  reviewDto,
  reviewForViewer,
  reviewOfEmployee,
  userVersionOf,
  activePeriodOf,
  type Item,
  type Review,
} from '../reviews-state';
import type { MockHandlers, MockResponse } from '../types';

// The manager's side of one review: read with all scores, save scores, finish, return, change the employee's job title
// (docs/backend/04-contracts.md §6, reviews + `usersJobTitleSet`). Rules follow docs/product/01-business-logic.md §7–8.

/** The manual criteria positions can be added to (the metric containers of the mock's catalog). */
const CONTAINERS = new Set(['c-work']);
interface PositionInput {
  id?: unknown;
  criterionId?: unknown;
  title?: unknown;
  projectId?: string | null;
  weightId?: string | null;
}

const reviewNotFound = () => notFound('review.not_found');
const isScore = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;

/** Common guards of every write: the period is open (INV-2) and the version is current (INV-5). */
function writable(review: Review, version: unknown): MockResponse | undefined {
  if (periodById(review.periodId)?.status === 'published') return fail(409, 'Conflict', 'period.locked');
  if (version !== review.version) return fail(409, 'Conflict', 'review.version_conflict', { currentVersion: review.version });
  return undefined;
}

export const handlers: MockHandlers = {
  'GET /reviews/:id': withViewer((viewer, _request, { params }) => {
    const review = reviewForViewer(viewer, params['id'] ?? '');
    return review ? ok(reviewDto(review)) : reviewNotFound();
  }, 'review.score'),

  'GET /periods/:id/metrics': withViewer((viewer, _request, { params }) => {
    const period = periodById(params['id'] ?? '');
    return period && period.departmentId === viewer.departmentId ? ok(planOf()) : notFound('period.not_found');
  }, 'period.create'),

  'PATCH /reviews/:id/scores': withViewer((viewer, _request, { params, body }) => {
    const review = reviewForViewer(viewer, params['id'] ?? '');
    if (!review) return reviewNotFound();
    const input = (body ?? {}) as { version?: unknown; managerComment?: unknown; scores?: unknown; positions?: unknown };
    const blocked = writable(review, input.version);
    if (blocked) return blocked;

    // The manager's own positions: the FULL set of them (absent = untouched). The employee's rows are never touched.
    if (Array.isArray(input.positions)) {
      const rows = input.positions as PositionInput[];
      const seen = new Set<string>();
      for (const row of rows) {
        const criterion = CONTAINERS.has(String(row.criterionId));
        if (!criterion) return fail(422, 'Validation', 'review.criterion_not_assigned');
        if (typeof row.id !== 'string' || seen.has(row.id)) return fail(422, 'Validation', 'validation.invalid', { field: 'positions' });
        seen.add(row.id);
        if (row.weightId !== undefined && row.weightId !== null && !weightById(row.weightId)) return fail(422, 'Validation', 'weight.not_found');
        const taken = review.items.find((i) => i.id === row.id);
        if (taken && taken.addedBy !== 'manager') return fail(422, 'Validation', 'review.item_invalid', { rule: 'not_yours', itemId: row.id });
      }
      const before = new Map(review.items.map((i) => [i.id, i]));
      const mine = rows.map((row): Item => {
        const old = before.get(row.id as string);
        // The same weight keeps the percent the position copied; another one takes the dictionary's current percent.
        const weight = old && old.weightId === (row.weightId ?? null) ? { weightId: old.weightId, weight: old.weight } : takeWeight(row.weightId);
        return {
          id: row.id as string,
          criterionId: row.criterionId as string,
          title: typeof row.title === 'string' ? row.title : '',
          projectId: row.projectId ?? null,
          projectName: null,
          ...weight,
          addedBy: 'manager',
          selfScore: old?.selfScore ?? null,
          managerScore: old?.managerScore ?? null,
        };
      });
      review.items = [...review.items.filter((i) => i.addedBy !== 'manager'), ...mine];
    }

    const scores = Array.isArray(input.scores) ? (input.scores as Array<{ itemId?: unknown; score?: unknown }>) : [];
    for (const { itemId, score } of scores) {
      const item = review.items.find((i) => i.id === itemId);
      if (!item) return fail(422, 'Validation', 'review.criterion_not_assigned');
      // `null` clears a score; zero is a filled score (INV-4), so never test it for falsiness.
      if (score !== null && !isScore(score)) return fail(422, 'Validation', 'validation.invalid', { field: 'score' });
    }
    for (const { itemId, score } of scores) {
      const item = review.items.find((i) => i.id === itemId);
      if (item) item.managerScore = score === null ? null : (score as number);
    }
    if (typeof input.managerComment === 'string') review.managerComment = input.managerComment.slice(0, 2000);
    review.version += 1;
    return ok(reviewDto(review));
  }, 'review.score'),

  'POST /reviews/:id/finish': withViewer((viewer, _request, { params, body }) => {
    const review = reviewForViewer(viewer, params['id'] ?? '');
    if (!review) return reviewNotFound();
    const blocked = writable(review, (body as { version?: unknown } | undefined)?.version);
    if (blocked) return blocked;
    if (review.status === 'reviewed') return fail(409, 'Conflict', 'review.invalid_state');
    const missing = review.items.filter((i) => i.managerScore === null).map((i) => i.id);
    if (missing.length > 0 || review.items.length === 0) return fail(422, 'Validation', 'review.scores_incomplete', { missing });
    review.status = 'reviewed';
    review.version += 1;
    return ok(reviewDto(review));
  }, 'review.score'),

  'POST /reviews/:id/return': withViewer((viewer, _request, { params, body }) => {
    const review = reviewForViewer(viewer, params['id'] ?? '');
    if (!review) return reviewNotFound();
    const input = (body ?? {}) as { version?: unknown; reason?: unknown };
    const blocked = writable(review, input.version);
    if (blocked) return blocked;
    if (review.status === 'draft') return fail(409, 'Conflict', 'review.invalid_state');
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (reason === '') return fail(422, 'Validation', 'review.return_reason_required');
    // The manager's scores and comment go, the employee's answers stay; the reason is shown to the employee.
    for (const item of review.items) item.managerScore = null;
    review.managerComment = '';
    review.returnComment = reason;
    review.status = 'draft';
    review.version += 1;
    return ok(reviewDto(review));
  }, 'review.return'),

  'PUT /users/:id/job-title': withViewer((viewer, _request, { params, query, body }) => {
    const employee = userById(params['id'] ?? '');
    if (!employee || employee.departmentId !== viewer.departmentId) return notFound('user.not_found');
    if (employee.role !== 'employee') return fail(422, 'Validation', 'user.not_employee');
    const input = (body ?? {}) as { jobTitleId?: unknown; version?: unknown };
    if (typeof input.jobTitleId !== 'string' || !jobTitleById(input.jobTitleId)) return fail(422, 'Validation', 'job_title.not_found');
    if (input.version !== userVersionOf(employee.id)) {
      return fail(409, 'Conflict', 'user.version_conflict', { currentVersion: userVersionOf(employee.id) });
    }
    // Job titles of employees are frozen once the quarter is published (§6).
    const active = activePeriodOf(viewer.departmentId);
    if (!active) return fail(409, 'Conflict', 'period.locked');
    const review = reviewOfEmployee(active.id, employee.id);
    const affected = affectedByJobTitleChange(review);
    if (affected && query.get('confirmReset') !== 'true') {
      return fail(409, 'Conflict', 'user.reset_confirmation_required', { affected });
    }
    changeJobTitle(employee, input.jobTitleId, review);
    return ok({ id: employee.id, version: userVersionOf(employee.id) });
  }, 'user.job_title.change'),
};
