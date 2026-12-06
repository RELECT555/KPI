import { periods, type MockPeriod } from '../fixtures';
import { fail, notFound, ok, withViewer } from '../http';
import {
  activePeriodOf,
  openPeriod,
  periodById,
  publish,
  publishedAtOf,
  readinessOf,
  reviewsOfPeriod,
  teamRow,
} from '../reviews-state';
import type { MockHandlers } from '../types';

// Quarters of the department: list, current, create, readiness, publish (docs/backend/04-contracts.md §6, periods).

const toDto = (p: MockPeriod) => ({
  id: p.id,
  departmentId: p.departmentId,
  year: p.year,
  quarter: p.quarter,
  title: p.title,
  startsOn: p.startsOn,
  endsOn: p.endsOn,
  deadlineOn: p.deadline,
  status: p.status,
  publishedAt: publishedAtOf(p.id),
  version: p.version,
});

const newestFirst = (a: MockPeriod, b: MockPeriod) => b.year * 4 + b.quarter - (a.year * 4 + a.quarter);
const ofDepartment = (departmentId: string | null) => periods.filter((p) => p.departmentId === departmentId).sort(newestFirst);
const periodNotFound = () => notFound('period.not_found');

export const handlers: MockHandlers = {
  'GET /periods': withViewer((viewer) => ok(ofDepartment(viewer.departmentId).map(toDto)), 'period.read'),

  // The active period, else the last published one; 404 means «no quarters yet».
  'GET /periods/current': withViewer((viewer) => {
    const all = ofDepartment(viewer.departmentId);
    const current = all.find((p) => p.status === 'active') ?? all[0];
    return current ? ok(toDto(current)) : periodNotFound();
  }, 'period.read'),

  'GET /periods/:id': withViewer((viewer, _request, { params }) => {
    const period = periodById(params['id'] ?? '');
    return period && period.departmentId === viewer.departmentId ? ok(toDto(period)) : periodNotFound();
  }, 'period.read'),

  'POST /periods': withViewer((viewer, _request, { body }) => {
    const { year, quarter } = (body ?? {}) as { year?: unknown; quarter?: unknown };
    if (!Number.isInteger(year) || (year as number) < 2000 || (year as number) > 2100 || ![1, 2, 3, 4].includes(quarter as number)) {
      return fail(422, 'Validation', 'period.invalid');
    }
    if (activePeriodOf(viewer.departmentId)) return fail(409, 'Conflict', 'period.active_exists');
    if (ofDepartment(viewer.departmentId).some((p) => p.year === year && p.quarter === quarter)) {
      return fail(409, 'Conflict', 'period.exists');
    }
    return ok(toDto(openPeriod(year as number, quarter as 1 | 2 | 3 | 4)), 201);
  }, 'period.create'),

  'GET /periods/:id/readiness': withViewer((viewer, _request, { params }) => {
    const period = periodById(params['id'] ?? '');
    if (!period || period.departmentId !== viewer.departmentId) return periodNotFound();
    // A published quarter has nothing left to check.
    return ok(period.status === 'published' ? { ready: true } : readinessOf(period));
  }, 'period.publish'),

  'POST /periods/:id/publish': withViewer((viewer, _request, { params, body }) => {
    const period = periodById(params['id'] ?? '');
    if (!period || period.departmentId !== viewer.departmentId) return periodNotFound();
    if (period.status === 'published') return fail(409, 'Conflict', 'period.already_published');
    if ((body as { version?: unknown } | undefined)?.version !== period.version) {
      return fail(409, 'Conflict', 'period.version_conflict', { currentVersion: period.version });
    }
    const readiness = readinessOf(period);
    if (!readiness.ready) return fail(409, 'Conflict', 'period.not_ready', { ...readiness });
    publish(period);
    return ok(toDto(period));
  }, 'period.publish'),

  // CSV of the team results of a quarter; a plain `text/csv` body (the mock router sends text as is).
  'GET /periods/:id/results.csv': withViewer((viewer, _request, { params }) => {
    const period = periodById(params['id'] ?? '');
    if (!period || period.departmentId !== viewer.departmentId) return periodNotFound();
    const rows = reviewsOfPeriod(period.id).map(teamRow).map((m) => [m.displayName, m.jobTitle.name, m.status, m.percent ?? '']);
    const csv = ['employee,job_title,status,percent', ...rows.map((r) => r.join(','))].join('\n');
    return { headers: { 'content-type': 'text/csv; charset=utf-8' }, body: `${csv}\n` };
  }, 'results.export'),
};
