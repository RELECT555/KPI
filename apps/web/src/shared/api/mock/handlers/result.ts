import { periods } from '../fixtures';
import { fail, ok, withViewer } from '../http';
import type { MockHandlers } from '../types';
import { publishedResult } from './employee-seed';
import { reviewOf } from './self-assessment';

// "My result". Scenarios are chosen in `self-assessment.ts` (CURRENT_PERIOD_PUBLISHED and the
// per-sign-in table). A quarter answers `{ published: false, reviewStatus }` until it is published;
// the past quarter Q3 2026 is always published: open it with the quarter picker or
// `/result?period=<id>`. Before publication the body carries NO scores, comment or percentage (INV-3).
// The published body is a precomputed snapshot, as the api stores it: nothing here recalculates it.

export const handlers: MockHandlers = {
  'GET /periods/:periodId/results/me': withViewer((viewer, _request, { params }) => {
    const period = periods.find((p) => p.id === params['periodId']);
    // Another department's quarter and a missing one are one answer (INV-1).
    if (!period || period.departmentId !== viewer.departmentId) return fail(404, 'NotFound', 'results.not_found');
    if (period.status === 'published') return ok(publishedResult(period.id));

    const review = reviewOf(viewer, period);
    return review ? ok({ published: false, reviewStatus: review.status }) : fail(404, 'NotFound', 'results.not_found');
  }, 'results.read.own'),
};

