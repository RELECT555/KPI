import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { as, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// `metricsAssigned` on a real database: an employee reads the metrics assigned
// to their job title (and to the whole team) without `metric.manage`, with the
// criteria, never an archived metric, never another department's (INV-1), and the
// assignment follows the title when a manager changes it.
let t: TestApp;
let world: World;
let tokens: { managerA: string; managerB: string; employeeA: string; employeeB: string; admin: string };
let employeeAId = '';

interface MetricBody {
  id: string;
  title: string;
  version: number;
  criteria: Array<{ title: string; weight: number | null }>;
}

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  tokens = {
    managerA: await tokenOf(t, world.a.manager),
    managerB: await tokenOf(t, world.b.manager),
    employeeA: await tokenOf(t, world.a.employee),
    employeeB: await tokenOf(t, world.b.employee),
    admin: await tokenOf(t, world.admin.email),
  };
  const users = (await get('/users', tokens.managerA)).json() as Array<{ id: string; email: string }>;
  employeeAId = users.find((u) => u.email === world.a.employee)?.id ?? '';
});

after(async () => {
  await t?.stop();
});

const get = (url: string, token: string) => t.app.inject({ method: 'GET', url, headers: as(token) });
const post = (url: string, token: string, payload: unknown) =>
  t.app.inject({ method: 'POST', url, headers: withKey(token), payload: payload as object });

async function metric(token: string, title: string, jobTitleIds: string[], weight?: number): Promise<MetricBody> {
  const res = await post('/metrics', token, { title, description: '', jobTitleIds });
  assert.equal(res.statusCode, 201, res.body);
  const created = res.json() as MetricBody;
  if (weight !== undefined) assert.equal((await post(`/metrics/${created.id}/criteria`, token, { kind: 'fixed', title: `${title} criterion`, weight })).statusCode, 201);
  return created;
}

const titlesOf = async (token: string) => ((await get('/metrics/assigned', token)).json() as MetricBody[]).map((m) => m.title).sort();

test('an employee without any metric in the department reads an empty list', async () => {
  assert.deepEqual((await get('/metrics/assigned', tokens.employeeA)).json(), []);
});

test('the whole team and the own title are assigned, another title is not; criteria come along', async () => {
  const dev = world.a.jobTitleIds['Разработчик'] ?? '';
  const analyst = world.a.jobTitleIds['Аналитик'] ?? '';
  await metric(tokens.managerA, 'Whole team', [], 100);
  await metric(tokens.managerA, 'Developers', [dev], 100);
  await metric(tokens.managerA, 'Analysts', [analyst], 100);

  const res = await get('/metrics/assigned', tokens.employeeA);
  assert.equal(res.statusCode, 200);
  const list = res.json() as MetricBody[];
  assert.deepEqual(list.map((m) => m.title).sort(), ['Developers', 'Whole team']);
  assert.deepEqual(list.find((m) => m.title === 'Developers')?.criteria.map((c) => [c.title, c.weight]), [['Developers criterion', 100]]);
});

test('an archived metric is not assigned any more', async () => {
  const doomed = await metric(tokens.managerA, 'Doomed', []);
  assert.ok((await titlesOf(tokens.employeeA)).includes('Doomed'));
  const del = await t.app.inject({ method: 'DELETE', url: `/metrics/${doomed.id}?version=${doomed.version}`, headers: as(tokens.managerA) });
  assert.equal(del.statusCode, 204);
  assert.ok(!(await titlesOf(tokens.employeeA)).includes('Doomed'));
});

test('INV-1: another department sees none of these; a manager has no title and gets []; an administrator is refused', async () => {
  assert.deepEqual(await titlesOf(tokens.employeeB), []);
  assert.deepEqual((await get('/metrics/assigned', tokens.managerA)).json(), []);
  const admin = await get('/metrics/assigned', tokens.admin);
  assert.equal(admin.statusCode, 403);
  assert.equal(admin.json().code, 'access.forbidden');
  assert.equal((await t.app.inject({ method: 'GET', url: '/metrics/assigned' })).statusCode, 401);
});

test('the assignment follows the job title when a manager changes it', async () => {
  const analyst = world.a.jobTitleIds['Аналитик'] ?? '';
  const res = await t.app.inject({
    method: 'PUT',
    url: `/users/${employeeAId}/job-title`,
    headers: as(tokens.managerA),
    payload: { jobTitleId: analyst, version: 1 },
  });
  assert.equal(res.statusCode, 200, res.body);
  assert.deepEqual(await titlesOf(tokens.employeeA), ['Analysts', 'Whole team']);
});
