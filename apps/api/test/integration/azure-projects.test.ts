import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { AzureClient } from '../../src/platform/azure/index.js';
import { as, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// The four project routes over HTTP, on the real container, with a fake Azure client:
// sync -> attach to department A -> visible in A, invisible (404) from B.
let t: TestApp;
let w: World;
let managerA: string;
let managerB: string;
let employee: string;
let admin: string;

const urls: string[] = [];
let organization: { id: string; name: string; state?: string }[] = [];
const client: AzureClient = {
  organization: 'acme',
  async getJson<T>(url: string) {
    urls.push(url);
    return { body: { value: organization } as T, continuationToken: null };
  },
};

before(async () => {
  t = await startTestApp({ azureClient: client });
  w = await buildWorld(t);
  managerA = await tokenOf(t, w.a.manager);
  managerB = await tokenOf(t, w.b.manager);
  employee = await tokenOf(t, w.a.employee);
  admin = await tokenOf(t, w.admin.email);
});

after(async () => {
  await t?.stop();
});

const sync = (token: string) => t.app.inject({ method: 'POST', url: '/azure/projects/sync', headers: withKey(token) });
const azureList = async (token: string, query = '') =>
  (await t.app.inject({ method: 'GET', url: `/azure/projects${query}`, headers: as(token) })).json() as {
    id: string;
    externalId: string;
    name: string;
    attached: boolean;
  }[];
const attach = (token: string, payload: unknown, key?: string) =>
  t.app.inject({ method: 'POST', url: '/projects/attach', headers: withKey(token, key), payload: payload as object });
const projectsOf = async (token: string) =>
  (await t.app.inject({ method: 'GET', url: '/projects', headers: as(token) })).json() as { id: string; name: string; externalId: string }[];

test('anonymous: 401 before 422; an employee is forbidden on all four', async () => {
  for (const [method, url, payload] of [
    ['GET', '/azure/projects?departmentId=nope', undefined],
    ['POST', '/azure/projects/sync', undefined],
    ['POST', '/projects/attach', { nonsense: true }],
    ['DELETE', '/projects/not-a-uuid', undefined],
  ] as const) {
    assert.equal((await t.app.inject({ method, url, payload })).statusCode, 401, `${method} ${url}`);
  }
  const h = withKey(employee);
  const codes = [
    (await t.app.inject({ method: 'GET', url: '/azure/projects', headers: h })).statusCode,
    (await t.app.inject({ method: 'POST', url: '/azure/projects/sync', headers: h })).statusCode,
    (await t.app.inject({ method: 'POST', url: '/projects/attach', headers: h, payload: { azureProjectIds: [randomUUID()] } })).statusCode,
    (await t.app.inject({ method: 'DELETE', url: `/projects/${randomUUID()}`, headers: h })).statusCode,
  ];
  assert.deepEqual(codes, [403, 403, 403, 403]);
});

test('an empty answer from Azure is 503 azure.unavailable and the cache stays empty', async () => {
  organization = [];
  const res = await sync(managerA);
  assert.equal(res.statusCode, 503);
  assert.equal((res.json() as { code: string }).code, 'azure.unavailable');
  assert.deepEqual(await azureList(managerA), []);
});

test('sync -> attach to A: visible in A, invisible in B (404 on detach), repeats create no duplicates', async () => {
  organization = [
    { id: 'az-alpha', name: 'Alpha' },
    { id: 'az-beta', name: 'Beta' },
    { id: 'az-gone', name: 'Gone' },
  ];
  const synced = await sync(managerA);
  assert.equal(synced.statusCode, 200);
  assert.deepEqual(synced.json(), { synced: 3 });
  assert.ok(urls.length > 0);
  for (const url of urls) assert.ok(url.includes('api-version=7.1') && url.includes('$top=100'), url);

  const cache = await azureList(managerA);
  assert.deepEqual(cache.map((p) => [p.name, p.attached]), [['Alpha', false], ['Beta', false], ['Gone', false]]);
  const alpha = cache.find((p) => p.externalId === 'az-alpha');
  assert.ok(alpha);

  const key = randomUUID();
  const first = await attach(managerA, { azureProjectIds: [alpha.id] }, key);
  assert.equal(first.statusCode, 200);
  const [created] = first.json() as { id: string; name: string; externalId: string; color: string; departmentId: string }[];
  assert.equal(created?.externalId, 'az-alpha');
  assert.equal(created?.departmentId, w.a.id);
  assert.match(created?.color ?? '', /^project-[1-8]$/);

  // Same key replays; a new key finds the project already attached: one row either way.
  assert.deepEqual((await attach(managerA, { azureProjectIds: [alpha.id] }, key)).json(), [created]);
  const again = await attach(managerA, { azureProjectIds: [alpha.id] });
  assert.equal(again.statusCode, 200);
  assert.deepEqual(again.json(), [created]);
  assert.deepEqual((await projectsOf(managerA)).map((p) => p.externalId), ['az-alpha']);

  // The picker of A shows it as attached, the picker of B does not; B's own list has nothing.
  assert.equal((await azureList(managerA)).find((p) => p.externalId === 'az-alpha')?.attached, true);
  assert.equal((await azureList(managerB)).find((p) => p.externalId === 'az-alpha')?.attached, false);
  assert.deepEqual(await projectsOf(managerB), []);

  // INV-1: B cannot detach A's project; it is as missing as an unknown id.
  const foreign = await t.app.inject({ method: 'DELETE', url: `/projects/${created?.id}`, headers: as(managerB) });
  const unknown = await t.app.inject({ method: 'DELETE', url: `/projects/${randomUUID()}`, headers: as(managerB) });
  assert.equal(foreign.statusCode, 404);
  assert.equal(unknown.statusCode, 404);
  assert.equal((foreign.json() as { code: string }).code, 'project.not_found');
  assert.equal((await projectsOf(managerA)).length, 1);
});

test('a project that left Azure is switched off: not offered, cannot be attached', async () => {
  organization = [
    { id: 'az-alpha', name: 'Alpha' },
    { id: 'az-beta', name: 'Beta' },
  ];
  assert.deepEqual((await sync(managerA)).json(), { synced: 2 });
  const names = (await azureList(managerA)).map((p) => p.name);
  assert.deepEqual(names, ['Alpha', 'Beta']);
  const [row] = await t.db.select().from(t.schema.azureProjects).where(eq(t.schema.azureProjects.externalId, 'az-gone'));
  assert.equal(row?.isActive, false);
  const res = await attach(managerA, { azureProjectIds: [row?.id ?? randomUUID()] });
  assert.equal(res.statusCode, 404);
  assert.equal((res.json() as { code: string }).code, 'project.not_found');
});

test('departmentId counts only for an administrator', async () => {
  const beta = (await azureList(admin)).find((p) => p.externalId === 'az-beta');
  assert.ok(beta);
  // A manager naming B still writes to A.
  const viaManager = await attach(managerA, { azureProjectIds: [beta.id], departmentId: w.b.id });
  assert.equal(viaManager.statusCode, 200);
  assert.equal((viaManager.json() as { departmentId: string }[])[0]?.departmentId, w.a.id);
  assert.deepEqual(await projectsOf(managerB), []);
  // The administrator picks B; with none, 422; with an unknown one, 404.
  const viaAdmin = await attach(admin, { azureProjectIds: [beta.id], departmentId: w.b.id });
  assert.equal(viaAdmin.statusCode, 200);
  assert.equal((viaAdmin.json() as { departmentId: string }[])[0]?.departmentId, w.b.id);
  // An administrator addresses a project by id alone, whatever the department.
  const ofB = (viaAdmin.json() as { id: string }[])[0];
  assert.equal((await t.app.inject({ method: 'DELETE', url: `/projects/${ofB?.id}`, headers: as(admin) })).statusCode, 204);
  assert.deepEqual(await projectsOf(managerB), []);
  assert.equal((await attach(admin, { azureProjectIds: [beta.id] })).statusCode, 422);
  assert.equal((await attach(admin, { azureProjectIds: [beta.id], departmentId: randomUUID() })).statusCode, 404);
  assert.equal((await t.app.inject({ method: 'GET', url: `/azure/projects?departmentId=${w.b.id}`, headers: as(admin) })).statusCode, 200);
});

test('detach: 204; a project a criterion refers to is 409 project.in_use and stays', async () => {
  const [alpha] = (await projectsOf(managerA)).filter((p) => p.externalId === 'az-alpha');
  assert.ok(alpha);
  const metric = await t.app.inject({
    method: 'POST',
    url: '/metrics',
    headers: withKey(managerA),
    payload: { title: 'Uses a project', description: '', jobTitleIds: [] },
  });
  assert.equal(metric.statusCode, 201);
  const metricId = (metric.json() as { id: string }).id;
  const criterion = await t.app.inject({
    method: 'POST',
    url: `/metrics/${metricId}/criteria`,
    headers: withKey(managerA),
    payload: { kind: 'fixed', title: 'Delivery', weight: 10, projectId: alpha.id },
  });
  assert.equal(criterion.statusCode, 201, criterion.body);

  const inUse = await t.app.inject({ method: 'DELETE', url: `/projects/${alpha.id}`, headers: as(managerA) });
  assert.equal(inUse.statusCode, 409);
  assert.equal((inUse.json() as { code: string }).code, 'project.in_use');
  assert.ok((await projectsOf(managerA)).some((p) => p.id === alpha.id));

  const [beta] = (await projectsOf(managerA)).filter((p) => p.externalId === 'az-beta');
  assert.ok(beta);
  assert.equal((await t.app.inject({ method: 'DELETE', url: `/projects/${beta.id}`, headers: as(managerA) })).statusCode, 204);
  assert.equal((await t.app.inject({ method: 'DELETE', url: `/projects/${beta.id}`, headers: as(managerA) })).statusCode, 404);
});
