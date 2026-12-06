import { DEPARTMENT_ID, currentPeriodOf, employees, jobTitles } from '../fixtures';
import { fail, ok, withViewer } from '../http';
import type { MockHandlers, MockResponse } from '../types';
import { currentScale, projects, registerMetricsUse } from './directories';

// Metrics and criteria of the mock. In-memory: mutations change the state below and a page
// reload restores it. Enough of the server's rules to try every state of the screen:
//  - a write that would reset answers (assignment change, delete, kind change) answers
//    409 `metric.reset_confirmation_required` with `meta.affected` until `confirmReset=true`;
//  - a title containing `#conflict` answers its first save with 409 `*.version_conflict`;
//  - the quarter published (fixtures `periods`) answers every write with `period.locked`.

type Kind = 'fixed' | 'manual';

interface MockCriterion {
  id: string;
  metricId: string;
  kind: Kind;
  title: string;
  description: string;
  position: number;
  weight?: number | null;
  projectId?: string | null;
  source?: 'free' | 'projects' | null;
  weights?: { s: number; m: number; l: number } | null;
  version: number;
}

interface MockMetric {
  id: string;
  title: string;
  description: string;
  jobTitleIds: string[];
  version: number;
}

const [developer, analyst] = jobTitles;
const id = (n: number) => `0b6f6e5a-7000-4000-8000-${String(n).padStart(12, '0')}`;

const metrics: MockMetric[] = [
  { id: id(1), title: 'Качество работы', description: 'Насколько надёжно и аккуратно сделано то, что сдаётся.', jobTitleIds: [], version: 1 },
  {
    id: id(2),
    title: 'Результативность по проектам',
    description: 'Вклад в проекты подразделения и соблюдение сроков.',
    jobTitleIds: [developer?.id, analyst?.id].filter((v): v is string => v !== undefined),
    version: 1,
  },
  { id: id(3), title: 'Командная работа', description: '', jobTitleIds: [], version: 1 },
];

const criteria: MockCriterion[] = [
  { id: id(11), metricId: id(1), kind: 'fixed', title: 'Нет критичных дефектов после релиза', description: '', position: 0, weight: 30, projectId: null, version: 1 },
  { id: id(12), metricId: id(1), kind: 'fixed', title: 'Код-ревью проходит без возвратов', description: 'Доля изменений, принятых с первого раза.', position: 1, weight: 20, projectId: projects[0]?.id ?? null, version: 1 },
  { id: id(21), metricId: id(2), kind: 'manual', title: 'Работа над проектами', description: 'Сотрудник перечисляет проекты и размер вклада.', position: 0, source: 'projects', weights: { s: 10, m: 15, l: 20 }, version: 1 },
  { id: id(22), metricId: id(2), kind: 'fixed', title: 'Задачи сданы в срок', description: '', position: 1, weight: 10, projectId: null, version: 1 },
  { id: id(31), metricId: id(3), kind: 'fixed', title: 'Помогает коллегам и делится знаниями', description: '', position: 2, weight: 30, projectId: null, version: 1 },
];

registerMetricsUse(() => metrics.flatMap((m) => m.jobTitleIds));

const consumedConflicts = new Set<string>();
const locked = () => currentPeriodOf(DEPARTMENT_ID)?.status === 'published';
const lockedResponse = (): MockResponse => fail(409, 'Conflict', 'period.locked');

const criteriaOf = (metricId: string) =>
  criteria.filter((c) => c.metricId === metricId).sort((a, b) => a.position - b.position);
const metricDto = (m: MockMetric) => ({ ...m, criteria: criteriaOf(m.id) });

const hasMarker = (title: unknown): boolean => typeof title === 'string' && title.includes('#conflict');
const clean = (title: string): string => title.replace('#conflict', '').trim();

/** The "someone else saved first" answer, once per row. */
function conflictOnce(rowId: string, code: string, bump: () => number, title: unknown): MockResponse | undefined {
  if (!hasMarker(title) || consumedConflicts.has(rowId)) return undefined;
  consumedConflicts.add(rowId);
  return fail(409, 'Conflict', code, { currentVersion: bump() });
}

const staleVersion = (current: number, sent: unknown, code: string): MockResponse | undefined =>
  sent === current ? undefined : fail(409, 'Conflict', code, { currentVersion: current });

/** What a reset would touch: employees with the metric, their reviews, answers on the criteria. */
function resetNeeded(metricId: string, confirmed: unknown): MockResponse | undefined {
  if (confirmed === true || confirmed === 'true') return undefined;
  const team = employees().filter((e) => e.jobTitleId !== null);
  const items = Math.max(1, criteriaOf(metricId).length) * team.length;
  return fail(409, 'Conflict', 'metric.reset_confirmation_required', {
    metricId,
    affected: { employees: team.length, reviews: team.length, items },
  });
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((v) => b.includes(v));
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const validTitle = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= 110;

// The shape and the arithmetic of the server's `metricsSummary` (docs/backend/04-contracts.md).
function summary() {
  const fixed = criteria.filter((c) => c.kind === 'fixed');
  const manualCount = criteria.length - fixed.length;
  const milli = fixed.reduce((sum, c) => sum + Math.round((c.weight ?? 0) * 1000), 0);
  const gap = 100_000 - milli;
  const reached = Math.abs(gap) <= 1;
  const status =
    manualCount > 0 ? 'not_required' : reached ? 'distributed' : gap > 0 ? 'remaining' : 'exceeded';
  return {
    fixedCount: fixed.length,
    manualCount,
    fixedWeightTotal: milli / 1000,
    remaining: reached || gap < 0 ? 0 : gap / 1000,
    excess: reached || gap > 0 ? 0 : -gap / 1000,
    status,
  };
}

function applyCriterion(target: MockCriterion, body: Record<string, unknown>): MockResponse | undefined {
  const kind = body['kind'];
  if (kind !== 'fixed' && kind !== 'manual') return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: ['kind'] }] });
  if (!validTitle(body['title'])) return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: ['title'] }] });
  target.kind = kind;
  target.title = clean(body['title'] as string);
  target.description = typeof body['description'] === 'string' ? body['description'] : '';
  if (kind === 'fixed') {
    const weight = body['weight'];
    if (typeof weight !== 'number' || weight < 1 || weight > 100) {
      return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: ['weight'] }] });
    }
    const projectId = typeof body['projectId'] === 'string' ? body['projectId'] : null;
    if (projectId !== null && !projects.some((p) => p.id === projectId)) {
      return fail(422, 'Validation', 'criterion.project_not_found');
    }
    Object.assign(target, { weight, projectId, source: null, weights: null });
  } else {
    const source = body['source'] === 'projects' ? 'projects' : 'free';
    // The scale is COPIED at creation; a kept `weights` survives later scale edits.
    Object.assign(target, { weight: null, projectId: null, source, weights: target.weights ?? currentScale() });
  }
  return undefined;
}

export const handlers: MockHandlers = {
  'GET /metrics': withViewer(() => ok(metrics.map(metricDto)), 'metric.manage'),

  'GET /metrics/summary': withViewer(() => ok(summary()), 'metric.manage'),

  'GET /metrics/:id': withViewer((_viewer, _request, { params }) => {
    const metric = metrics.find((m) => m.id === params['id']);
    return metric ? ok(metricDto(metric)) : fail(404, 'NotFound', 'metric.not_found');
  }, 'metric.manage'),

  'POST /metrics': withViewer((_viewer, _request, { body }) => {
    if (locked()) return lockedResponse();
    const { title, description, jobTitleIds } = (body ?? {}) as Record<string, unknown>;
    if (!validTitle(title)) return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: ['title'] }] });
    const ids = isStringArray(jobTitleIds) ? jobTitleIds : [];
    if (ids.some((j) => !jobTitles.some((t) => t.id === j))) return fail(422, 'Validation', 'metric.job_title_unknown');
    const created: MockMetric = {
      id: crypto.randomUUID(),
      title: clean(title),
      description: typeof description === 'string' ? description : '',
      jobTitleIds: ids,
      version: 1,
    };
    metrics.push(created);
    return ok(metricDto(created), 201);
  }, 'metric.manage'),

  'PATCH /metrics/:id': withViewer((_viewer, _request, { params, body }) => {
    if (locked()) return lockedResponse();
    const metric = metrics.find((m) => m.id === params['id']);
    if (!metric) return fail(404, 'NotFound', 'metric.not_found');
    const patch = (body ?? {}) as Record<string, unknown>;
    const stale = staleVersion(metric.version, patch['version'], 'metric.version_conflict');
    if (stale) return stale;
    const conflict = conflictOnce(metric.id, 'metric.version_conflict', () => ++metric.version, patch['title']);
    if (conflict) return conflict;
    if (patch['title'] !== undefined && !validTitle(patch['title'])) {
      return fail(422, 'Validation', 'validation.invalid', { issues: [{ path: ['title'] }] });
    }
    const ids = patch['jobTitleIds'];
    if (ids !== undefined) {
      if (!isStringArray(ids) || ids.some((j) => !jobTitles.some((t) => t.id === j))) {
        return fail(422, 'Validation', 'metric.job_title_unknown');
      }
      if (!sameSet(ids, metric.jobTitleIds) && criteriaOf(metric.id).length > 0) {
        const reset = resetNeeded(metric.id, patch['confirmReset']);
        if (reset) return reset;
      }
      metric.jobTitleIds = ids;
    }
    if (typeof patch['title'] === 'string') metric.title = clean(patch['title']);
    if (typeof patch['description'] === 'string') metric.description = patch['description'];
    metric.version += 1;
    return ok(metricDto(metric));
  }, 'metric.manage'),

  'DELETE /metrics/:id': withViewer((_viewer, _request, { params, query }) => {
    if (locked()) return lockedResponse();
    const index = metrics.findIndex((m) => m.id === params['id']);
    const metric = metrics[index];
    if (!metric) return fail(404, 'NotFound', 'metric.not_found');
    const stale = staleVersion(metric.version, Number(query.get('version')), 'metric.version_conflict');
    if (stale) return stale;
    if (criteriaOf(metric.id).length > 0) {
      const reset = resetNeeded(metric.id, query.get('confirmReset'));
      if (reset) return reset;
    }
    metrics.splice(index, 1);
    for (let i = criteria.length - 1; i >= 0; i--) if (criteria[i]?.metricId === metric.id) criteria.splice(i, 1);
    return { status: 204 };
  }, 'metric.manage'),

  'POST /metrics/:id/criteria': withViewer((_viewer, _request, { params, body }) => {
    if (locked()) return lockedResponse();
    const metric = metrics.find((m) => m.id === params['id']);
    if (!metric) return fail(404, 'NotFound', 'metric.not_found');
    const created: MockCriterion = {
      id: crypto.randomUUID(),
      metricId: metric.id,
      kind: 'fixed',
      title: '',
      description: '',
      position: criteriaOf(metric.id).length,
      version: 1,
    };
    const invalid = applyCriterion(created, (body ?? {}) as Record<string, unknown>);
    if (invalid) return invalid;
    criteria.push(created);
    return ok(created, 201);
  }, 'metric.manage'),

  'PATCH /criteria/:id': withViewer((_viewer, _request, { params, body }) => {
    if (locked()) return lockedResponse();
    const criterion = criteria.find((c) => c.id === params['id']);
    if (!criterion) return fail(404, 'NotFound', 'criterion.not_found');
    const patch = (body ?? {}) as Record<string, unknown>;
    const stale = staleVersion(criterion.version, patch['version'], 'criterion.version_conflict');
    if (stale) return stale;
    const conflict = conflictOnce(criterion.id, 'criterion.version_conflict', () => ++criterion.version, patch['title']);
    if (conflict) return conflict;
    if (patch['kind'] !== undefined && patch['kind'] !== criterion.kind) {
      const reset = resetNeeded(criterion.metricId, patch['confirmReset']);
      if (reset) return reset;
      criterion.weights = null;
    }
    const invalid = applyCriterion(criterion, patch);
    if (invalid) return invalid;
    criterion.version += 1;
    return ok(criterion);
  }, 'metric.manage'),

  'DELETE /criteria/:id': withViewer((_viewer, _request, { params, query }) => {
    if (locked()) return lockedResponse();
    const index = criteria.findIndex((c) => c.id === params['id']);
    const criterion = criteria[index];
    if (!criterion) return fail(404, 'NotFound', 'criterion.not_found');
    const stale = staleVersion(criterion.version, Number(query.get('version')), 'criterion.version_conflict');
    if (stale) return stale;
    const reset = resetNeeded(criterion.metricId, query.get('confirmReset'));
    if (reset) return reset;
    criteria.splice(index, 1);
    criteriaOf(criterion.metricId).forEach((c, position) => (c.position = position));
    return { status: 204 };
  }, 'metric.manage'),

  'POST /metrics/:id/criteria/reorder': withViewer((_viewer, _request, { params, body }) => {
    if (locked()) return lockedResponse();
    const metric = metrics.find((m) => m.id === params['id']);
    if (!metric) return fail(404, 'NotFound', 'metric.not_found');
    const { ids, version } = (body ?? {}) as { ids?: unknown; version?: unknown };
    const stale = staleVersion(metric.version, version, 'metric.version_conflict');
    if (stale) return stale;
    const own = criteriaOf(metric.id);
    if (!isStringArray(ids) || !sameSet(ids, own.map((c) => c.id))) return fail(422, 'Validation', 'validation.invalid');
    ids.forEach((criterionId, position) => {
      const c = criteria.find((x) => x.id === criterionId);
      if (c) c.position = position;
    });
    metric.version += 1;
    return { status: 204 };
  }, 'metric.manage'),
};
