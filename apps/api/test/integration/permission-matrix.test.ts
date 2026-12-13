import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import type { RouteOptions } from 'fastify';
import { effectiveActions } from '../../src/modules/access/domain/access.js';
import { as, buildWorld, startTestApp, tokenOf, type TestApp, type World } from './app.js';

// The permission matrix (docs/backend/05-access.md §4, docs/architecture/02-engineering.md §4):
// every registered operation × {employee, manager, manager of ANOTHER department,
// administrator outside any department, anonymous}. The expectation is GENERATED
// from the catalog row (its access column) and from the role matrix; the only
// thing written here is a harmless sample request per operation — a route
// without a sample, or without a catalog row, fails the test.
//
//   anonymous                    → 401 on every non-public route
//   action the persona lacks     → 403
//   action the persona holds     → anything but 401/403 (the sample is harmless: 409/422/…)
//   a by-id sample of department A, persona of department B → 404 (INV-1)

let t: TestApp;
let world: World;
const routes: RouteOptions[] = [];

type Persona = 'employee' | 'manager' | 'foreignManager' | 'admin' | 'anonymous';
const PERSONAS: Persona[] = ['employee', 'manager', 'foreignManager', 'admin', 'anonymous'];
const tokens = new Map<Persona, string>();

interface Sample {
  url: string;
  payload?: unknown;
  /** The row of department A addressed by id: a persona of department B must get 404. */
  rowOfA?: true;
}

const stale = 999;

function samples(w: World): Record<string, Sample> {
  const analyst = w.a.jobTitleIds['Аналитик'] ?? '';
  return {
    authProviders: { url: '/auth/providers' },
    authLogin: { url: '/auth/login', payload: { email: 'nobody@example.test', password: 'x' } },
    authLogout: { url: '/auth/logout' },
    usersMe: { url: '/users/me' },
    accessMe: { url: '/access/me' },
    usersList: { url: '/users' },
    usersCreate: {
      url: '/users',
      payload: {
        email: `matrix-${randomUUID()}@example.test`,
        displayName: 'Matrix',
        role: 'employee',
        isAdmin: false,
        departmentId: randomUUID(),
        jobTitleId: randomUUID(),
      },
    },
    usersUpdate: { url: `/users/${randomUUID()}`, payload: { version: stale, displayName: 'Matrix' } },
    usersPasswordReset: { url: `/users/${randomUUID()}/password-reset` },
    usersJobTitleSet: { url: `/users/${randomUUID()}/job-title`, payload: { jobTitleId: randomUUID(), version: stale } },
    departmentsMe: { url: '/departments/me' },
    departmentsList: { url: '/departments' },
    departmentsCreate: { url: '/departments', payload: { name: `Matrix ${randomUUID()}` } },
    departmentsUpdate: { url: `/departments/${w.a.id}`, payload: { name: 'Matrix', version: stale } },
    jobTitlesList: { url: '/job-titles' },
    jobTitlesCreate: { url: '/job-titles', payload: { name: `Matrix ${randomUUID()}` } },
    jobTitlesUpdate: { url: `/job-titles/${analyst}`, payload: { name: 'Matrix', version: stale }, rowOfA: true },
    jobTitlesDelete: { url: `/job-titles/${analyst}?version=${stale}`, rowOfA: true },
    projectsList: { url: '/projects' },
    azureProjectsList: { url: '/azure/projects' },
    azureProjectsSync: { url: '/azure/projects/sync' },
    projectsAttach: { url: '/projects/attach', payload: { azureProjectIds: [randomUUID()] } },
    projectsDetach: { url: `/projects/${randomUUID()}` },
    weightsList: { url: '/weights' },
    weightsCreate: { url: '/weights', payload: { name: 'XL', percent: 30 } },
    weightsUpdate: { url: `/weights/${randomUUID()}`, payload: { name: 'XL', percent: 30, version: stale } },
    weightsDelete: { url: `/weights/${randomUUID()}?version=${stale}` },
    periodsList: { url: '/periods' },
    periodsCurrent: { url: '/periods/current' },
    periodsGet: { url: `/periods/${randomUUID()}` },
    periodsGetMetricPlan: { url: `/periods/${randomUUID()}/metrics` },
    periodsUpdateMetricPlan: { url: `/periods/${randomUUID()}/metrics`, payload: { version: stale, metricIds: [] } },
    periodsSyncTeam: { url: `/periods/${randomUUID()}/team/sync` },
    periodsCreate: { url: '/periods', payload: { year: 2026, quarter: 1 } },
    metricsList: { url: '/metrics' },
    metricsAssigned: { url: '/metrics/assigned' },
    metricsSummary: { url: '/metrics/summary' },
    metricsGet: { url: `/metrics/${randomUUID()}` },
    metricsCreate: { url: '/metrics', payload: { title: 'Matrix', description: '', jobTitleIds: [] } },
    metricsUpdate: { url: `/metrics/${randomUUID()}`, payload: { version: stale, title: 'Matrix' } },
    metricsDelete: { url: `/metrics/${randomUUID()}?version=${stale}` },
    criteriaCreate: { url: `/metrics/${randomUUID()}/criteria`, payload: { kind: 'fixed', title: 'Matrix', weight: 10 } },
    criteriaUpdate: { url: `/criteria/${randomUUID()}`, payload: { version: stale, title: 'Matrix' } },
    criteriaDelete: { url: `/criteria/${randomUUID()}?version=${stale}` },
    criteriaReorder: { url: `/metrics/${randomUUID()}/criteria/reorder`, payload: { ids: [], version: stale } },
    reviewsList: { url: `/periods/${randomUUID()}/reviews` },
    reviewsMine: { url: `/periods/${randomUUID()}/reviews/me` },
    reviewsGet: { url: `/reviews/${randomUUID()}` },
    reviewsSelfSave: { url: `/reviews/${randomUUID()}/self`, payload: { version: stale, items: [] } },
    reviewsSelfSubmit: { url: `/reviews/${randomUUID()}/self/submit`, payload: { version: stale } },
    reviewsScoresSave: { url: `/reviews/${randomUUID()}/scores`, payload: { version: stale, scores: [] } },
    reviewsMetricsSet: { url: `/reviews/${randomUUID()}/metrics`, payload: { version: stale, metricIds: [] } },
    reviewsFinish: { url: `/reviews/${randomUUID()}/finish`, payload: { version: stale } },
    reviewsReturn: { url: `/reviews/${randomUUID()}/return`, payload: { version: stale, reason: 'Matrix' } },
    periodsReadiness: { url: `/periods/${randomUUID()}/readiness` },
    periodsPublish: { url: `/periods/${randomUUID()}/publish`, payload: { version: stale } },
    resultsMe: { url: `/periods/${randomUUID()}/results/me` },
    resultsTeam: { url: `/periods/${randomUUID()}/results` },
    azurePeopleList: { url: '/azure/people' },
    azurePeopleSync: { url: '/azure/people/sync', payload: { organization: 'acme', pat: 'x' } },
    teamMemberAdd: { url: '/team/members', payload: { azurePersonId: randomUUID(), role: 'employee', jobTitleId: analyst } },
    teamMemberRemove: { url: `/team/members/${randomUUID()}` },
    resultsExport: { url: `/periods/${randomUUID()}/results.csv` },
  };
}

const CATALOG = new URL('../../../../docs/backend/04-contracts.md', import.meta.url);
const ROW = /^\| `(\w+)` \| (GET|POST|PUT|PATCH|DELETE) `([^`]+)` \| ([^|]+) \|/;

function accessColumn(): Map<string, string> {
  const rows = new Map<string, string>();
  for (const line of readFileSync(CATALOG, 'utf8').split(/\r?\n/)) {
    const m = ROW.exec(line);
    if (m) rows.set(m[1]!, m[4]!.trim().replace(/`/g, ''));
  }
  return rows;
}

const opId = (r: RouteOptions) => (r.schema as { operationId: string }).operationId;
const methodOf = (r: RouteOptions) => (Array.isArray(r.method) ? r.method[0]! : r.method);

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  // The routes of the REAL container, collected the way the contract test does.
  const { buildApp } = await import('../../src/platform/http/index.js');
  const { buildContainer } = await import('../../src/platform/di/index.js');
  const container = await buildContainer();
  const probe = await buildApp({
    registerRoutes: (fastify) => {
      fastify.addHook('onRoute', (route) => {
        const schema = route.schema as { operationId?: string } | undefined;
        if (schema?.operationId && route.method !== 'HEAD') routes.push(route);
      });
      container.registerRoutes(fastify);
    },
  });
  await probe.ready();
  await probe.close();

  tokens.set('employee', await tokenOf(t, world.a.employee));
  tokens.set('manager', await tokenOf(t, world.a.manager));
  tokens.set('foreignManager', await tokenOf(t, world.b.manager));
  tokens.set('admin', await tokenOf(t, world.admin.email));
});

after(async () => {
  await t?.stop();
});

const subjectOf = (persona: Persona) => {
  switch (persona) {
    case 'employee':
      return { role: 'employee' as const, isAdmin: false, hasDepartment: true };
    case 'manager':
    case 'foreignManager':
      return { role: 'manager' as const, isAdmin: false, hasDepartment: true };
    default:
      return { role: 'employee' as const, isAdmin: true, hasDepartment: false };
  }
};

test('the matrix covers every registered route: a catalog row and a sample each', () => {
  const catalog = accessColumn();
  const sample = samples(world);
  const problems = routes.flatMap((r) => [
    ...(catalog.has(opId(r)) ? [] : [`${opId(r)}: no catalog row`]),
    ...(sample[opId(r)] ? [] : [`${opId(r)}: no sample request in permission-matrix.test.ts`]),
  ]);
  assert.deepEqual(problems, []);
  assert.ok(routes.length >= 15, `routes: ${routes.length}`);
});

test('every operation × persona answers as the catalog and the role matrix say', async () => {
  const catalog = accessColumn();
  const sample = samples(world);
  const problems: string[] = [];

  for (const route of routes) {
    const id = opId(route);
    const access = catalog.get(id);
    const request = sample[id];
    if (!access || !request || access === '—') continue; // public routes: no persona matters

    for (const persona of PERSONAS) {
      const token = tokens.get(persona);
      const res = await t.app.inject({
        method: methodOf(route) as 'GET',
        url: request.url,
        headers: { ...(token ? as(token) : {}), 'idempotency-key': randomUUID() },
        payload: methodOf(route) === 'GET' || methodOf(route) === 'DELETE' ? undefined : (request.payload ?? {}),
      });

      let expected: string;
      let ok: boolean;
      if (persona === 'anonymous') {
        expected = '401';
        ok = res.statusCode === 401;
      } else if (access === 'self') {
        expected = 'not 401/403';
        ok = res.statusCode !== 401 && res.statusCode !== 403;
      } else {
        const holds = effectiveActions(subjectOf(persona), { has: () => true }).includes(access);
        if (!holds) {
          expected = '403';
          ok = res.statusCode === 403;
        } else if (request.rowOfA && persona === 'foreignManager') {
          expected = '404 (INV-1)';
          ok = res.statusCode === 404;
        } else {
          expected = 'not 401/403';
          ok = res.statusCode !== 401 && res.statusCode !== 403;
        }
      }
      if (!ok) problems.push(`${id} as ${persona}: expected ${expected}, got ${res.statusCode} ${res.body.slice(0, 120)}`);
    }
  }
  assert.deepEqual(problems, []);
});
