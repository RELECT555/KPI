import { notFound, ok, withViewer } from '../http';
import { periodById, reviewsOfPeriod, teamRow } from '../reviews-state';
import type { MockHandlers } from '../types';

// The team of a quarter (`reviewsList`: status, progress, percent by the manager's scores). A whole-team list is one
// array, no paging (04-contracts §1). The job-title directory is `handlers/directories.ts`.

export const handlers: MockHandlers = {
  'GET /periods/:periodId/reviews': withViewer((viewer, _request, { params }) => {
    const period = periodById(params['periodId'] ?? '');
    // Another department's quarter and a missing one are one answer (INV-1).
    if (!period || period.departmentId !== viewer.departmentId) return notFound('period.not_found');
    return ok(reviewsOfPeriod(period.id).map(teamRow));
  }, 'results.read.department'),

};
