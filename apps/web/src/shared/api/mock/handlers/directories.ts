import { DEPARTMENT_ID, currentPeriodOf, jobTitles, users } from '../fixtures';
import { fail, ok, withViewer } from '../http';
import type { MockHandlers } from '../types';
import { projects } from './employee-seed';
import { weightById, weights, weightUse, type MockWeight } from '../weights';

// Directories of the mock: job titles (the shared `jobTitles` of fixtures, so the team
// screens agree), the weights dictionary («name — %», as many as the admin wants) and the projects. Mutations change this in-memory
// state; a page reload restores it. `metrics.ts` registers which titles its metrics use, so deleting one in use answers 409.
//
// To see the states in a browser:
//  - a job title named with `#conflict` answers its first rename with 409 (version conflict);
//  - deleting a title that an employee or a metric holds answers `job_title.in_use`.

// Shared with the employee screens (employee-seed), so a project has one name everywhere.
export { projects };

const titleVersions = new Map<string, number>();
const consumedConflicts = new Set<string>();
const versionOf = (id: string): number => titleVersions.get(id) ?? 1;
const dto = (j: { id: string; name: string }) => ({ id: j.id, name: j.name, version: versionOf(j.id) });

/** Set by `metrics.ts`: which job titles metrics are assigned to. */
let metricsUse: () => string[] = () => [];
export const registerMetricsUse = (fn: () => string[]): void => {
  metricsUse = fn;
};

export const isJobTitleAssigned = (id: string): boolean =>
  users.some((u) => u.jobTitleId === id) || metricsUse().includes(id);

const lockedPeriod = () => currentPeriodOf(DEPARTMENT_ID)?.status === 'published';
const isPercent = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 100;
const weightName = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const invalidWeight = () => fail(422, 'Validation', 'weight.invalid');

const nameOf = (body: unknown): string => {
  const { name } = (body ?? {}) as { name?: unknown };
  return typeof name === 'string' ? name.trim() : '';
};

export const handlers: MockHandlers = {
  'GET /job-titles': withViewer(() => ok(jobTitles.map(dto)), 'directory.read'),

  'POST /job-titles': withViewer((_viewer, _request, { body }) => {
    const name = nameOf(body);
    if (name === '' || name.length > 100) return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: ['name'] }] });
    if (jobTitles.some((j) => j.name.toLowerCase() === name.toLowerCase())) {
      return fail(409, 'Conflict', 'job_title.name_taken');
    }
    const created = { id: crypto.randomUUID(), name };
    jobTitles.push(created);
    return ok(dto(created), 201);
  }, 'directory.manage'),

  'PATCH /job-titles/:id': withViewer((_viewer, _request, { params, body }) => {
    const title = jobTitles.find((j) => j.id === params['id']);
    if (!title) return fail(404, 'NotFound', 'job_title.not_found');
    const { version } = (body ?? {}) as { version?: unknown };
    if (version !== versionOf(title.id)) {
      return fail(409, 'Conflict', 'job_title.version_conflict', { currentVersion: versionOf(title.id) });
    }
    const name = nameOf(body);
    if (name === '' || name.length > 100) return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: ['name'] }] });
    if (name.includes('#conflict') && !consumedConflicts.has(title.id)) {
      consumedConflicts.add(title.id);
      titleVersions.set(title.id, versionOf(title.id) + 1);
      return fail(409, 'Conflict', 'job_title.version_conflict', { currentVersion: versionOf(title.id) });
    }
    if (jobTitles.some((j) => j.id !== title.id && j.name.toLowerCase() === name.toLowerCase())) {
      return fail(409, 'Conflict', 'job_title.name_taken');
    }
    title.name = name.replace('#conflict', '').trim();
    titleVersions.set(title.id, versionOf(title.id) + 1);
    return ok(dto(title));
  }, 'directory.manage'),

  'DELETE /job-titles/:id': withViewer((_viewer, _request, { params, query }) => {
    const index = jobTitles.findIndex((j) => j.id === params['id']);
    const title = jobTitles[index];
    if (!title) return fail(404, 'NotFound', 'job_title.not_found');
    if (Number(query.get('version')) !== versionOf(title.id)) {
      return fail(409, 'Conflict', 'job_title.version_conflict', { currentVersion: versionOf(title.id) });
    }
    if (isJobTitleAssigned(title.id)) return fail(409, 'Conflict', 'job_title.in_use');
    jobTitles.splice(index, 1);
    return { status: 204 };
  }, 'directory.manage'),

  'GET /projects': withViewer(() => ok(projects), 'directory.read'),

  'GET /weights': withViewer(() => ok(weights), 'directory.read'),

  'POST /weights': withViewer((_viewer, _request, { body }) => {
    const input = (body ?? {}) as { name?: unknown; percent?: unknown };
    if (lockedPeriod()) return fail(409, 'Conflict', 'period.locked');
    const name = weightName(input.name);
    if (name === '' || name.length > 50 || !isPercent(input.percent)) return invalidWeight();
    if (weights.some((w) => w.name.toLowerCase() === name.toLowerCase())) return fail(409, 'Conflict', 'weight.name_taken');
    const created: MockWeight = { id: crypto.randomUUID(), departmentId: DEPARTMENT_ID, name, percent: input.percent, version: 1 };
    weights.push(created);
    return ok(created, 201);
  }, 'directory.manage'),

  'PATCH /weights/:id': withViewer((_viewer, _request, { params, body }) => {
    const weight = weightById(params['id']);
    if (!weight) return fail(404, 'NotFound', 'weight.not_found');
    const input = (body ?? {}) as { name?: unknown; percent?: unknown; version?: unknown };
    if (lockedPeriod()) return fail(409, 'Conflict', 'period.locked');
    if (input.version !== weight.version) return fail(409, 'Conflict', 'weight.version_conflict', { currentVersion: weight.version });
    const name = input.name === undefined ? weight.name : weightName(input.name);
    const percent = input.percent === undefined ? weight.percent : input.percent;
    if (name === '' || name.length > 50 || !isPercent(percent)) return invalidWeight();
    if (weights.some((w) => w.id !== weight.id && w.name.toLowerCase() === name.toLowerCase())) return fail(409, 'Conflict', 'weight.name_taken');
    Object.assign(weight, { name, percent, version: weight.version + 1 });
    return ok(weight);
  }, 'directory.manage'),

  'DELETE /weights/:id': withViewer((_viewer, _request, { params, query }) => {
    const index = weights.findIndex((w) => w.id === params['id']);
    const weight = weights[index];
    if (!weight) return fail(404, 'NotFound', 'weight.not_found');
    if (lockedPeriod()) return fail(409, 'Conflict', 'period.locked');
    if (Number(query.get('version')) !== weight.version) return fail(409, 'Conflict', 'weight.version_conflict', { currentVersion: weight.version });
    if (weightUse()(weight.id)) return fail(409, 'Conflict', 'weight.in_use');
    weights.splice(index, 1);
    return { status: 204 };
  }, 'directory.manage'),
};
