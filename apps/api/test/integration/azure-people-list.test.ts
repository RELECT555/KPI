import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq, inArray } from 'drizzle-orm';
import { addUser, startTestApp, type TestApp } from './app.js';

// The Azure people picker and the team add/remove on a real database. The routes
// belong to a later task, so the real use-cases are composed here over the real
// repositories; only the Azure network source is a literal fake.
let t: TestApp;
let team: Awaited<ReturnType<typeof compose>>;
let a: { id: string; developer: string; manager: string };
let b: { id: string; developer: string; employee: string };

type Graph = { descriptor: string; subjectKind: string; displayName: string; mailAddress: string };
let directory: Graph[] = [];
/** The pictures Azure would give, by descriptor; and the descriptors a sync asked for. */
let pictures: Record<string, Uint8Array> = {};
let asked: string[] = [];

async function compose() {
  const users = await import('../../src/modules/users/users-module.js');
  const { DrizzleDepartmentRepository } = await import('../../src/modules/departments/departments-module.js');
  const { DrizzleJobTitleRepository } = await import('../../src/modules/directories/directories-module.js');
  const { buildActivityModule } = await import('../../src/modules/activity/activity-module.js');
  const { DrizzleIdempotencyStore } = await import('../../src/platform/idempotency/index.js');
  const { withUnitOfWork } = await import('../../src/platform/unit-of-work/index.js');
  const { systemClock, randomIds } = await import('../../src/platform/clock/index.js');
  return users.buildTeamModule({
    accounts: new users.DrizzleAccountRepository(),
    people: new users.DrizzleAzurePeopleRepository(),
    source: { fetchPeople: async () => directory, fetchAvatar: async (_c: unknown, descriptor: string) => (asked.push(descriptor), pictures[descriptor] ?? null) },
    departments: new DrizzleDepartmentRepository(),
    jobTitles: new DrizzleJobTitleRepository(),
    checker: { can: async () => true },
    recorder: buildActivityModule().recorder,
    idempotency: new DrizzleIdempotencyStore(systemClock),
    runInTx: withUnitOfWork,
    clock: systemClock,
    ids: randomIds,
  });
}

async function department(name: string) {
  const [dep] = await t.db.insert(t.schema.departments).values({ name }).returning();
  const [title] = await t.db.insert(t.schema.jobTitles).values({ departmentId: dep?.id ?? '', name: 'Разработчик' }).returning();
  if (!dep || !title) throw new Error('fixture not created');
  return { id: dep.id, developer: title.id };
}

const key = () => ({ key: randomUUID(), requestHash: 'h' });

before(async () => {
  t = await startTestApp();
  team = await compose();
  const depA = await department('Dept A');
  const depB = await department('Dept B');
  const manager = await addUser(t, { email: 'manager-a@example.test', role: 'manager', departmentId: depA.id });
  const employee = await addUser(t, { email: 'employee-b@example.test', role: 'employee', departmentId: depB.id, jobTitleId: depB.developer });
  a = { ...depA, manager };
  b = { ...depB, employee };
});

after(async () => {
  await t?.stop();
});

const viewerA = () => ({ id: a.manager as never, departmentId: a.id as never, isAdmin: false });
const person = async (name: string, email: string) => {
  const [row] = await t.db.insert(t.schema.azurePeople).values({ externalId: `ext-${name}`, name, email, syncedAt: new Date() }).returning();
  if (!row) throw new Error('person not created');
  return row;
};

test('INV-1: azure people list hides a person whose email matches a user in another department, response identical to a missing one', async () => {
  const hidden = await person('Hidden Hannah', 'Employee-B@Example.test');
  const visible = await person('Visible Victor', 'victor@example.test');

  const listed = await team.listAzurePeople(viewerA(), {});
  assert.ok(listed.ok);
  assert.deepEqual(listed.value.items.map((p) => p.id), [visible.id]);

  const input = { role: 'employee' as const, jobTitleId: a.developer };
  const forHidden = await team.addTeamMember(viewerA(), { ...input, azurePersonId: hidden.id }, key());
  const forMissing = await team.addTeamMember(viewerA(), { ...input, azurePersonId: randomUUID() }, key());
  const forGarbage = await team.addTeamMember(viewerA(), { ...input, azurePersonId: 'not-a-uuid' }, key());
  for (const res of [forHidden, forMissing, forGarbage]) {
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'azure_person.not_found');
  }
  const body = (r: typeof forHidden) => JSON.stringify(r.ok ? null : { kind: r.error.kind, code: r.error.code, message: r.error.message, context: r.error.context });
  assert.equal(body(forHidden), body(forMissing));
  assert.equal(body(forHidden), body(forGarbage));
});

test('add makes a pending user linked to the person, who then leaves the list; remove takes it back', async () => {
  const p = await person('Pending Pete', 'Pete@Example.test');
  const added = await team.addTeamMember(viewerA(), { azurePersonId: p.id, role: 'employee', jobTitleId: a.developer }, key());
  assert.ok(added.ok);
  assert.equal(added.value.email, 'pete@example.test');
  assert.equal(added.value.displayName, 'Pending Pete');
  assert.equal(added.value.hasPassword, false);
  assert.equal(added.value.departmentId, a.id);
  const [row] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.id, added.value.id));
  assert.equal(row?.azurePersonId, p.id);
  assert.equal(row?.passwordHash, null);

  const changes = await t.db.select().from(t.schema.recordChanges).where(eq(t.schema.recordChanges.recordId, added.value.id));
  assert.equal(changes.length, 1);

  const again = await team.addTeamMember(viewerA(), { azurePersonId: p.id, role: 'employee', jobTitleId: a.developer }, key());
  assert.ok(!again.ok);
  assert.equal(again.error.code, 'azure_person.not_found');

  const foreign = await team.removeTeamMember({ ...viewerA(), id: b.employee as never, departmentId: b.id as never }, added.value.id);
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'user.not_found');

  const removed = await team.removeTeamMember(viewerA(), added.value.id);
  assert.ok(removed.ok);
  assert.equal((await t.db.select().from(t.schema.users).where(eq(t.schema.users.id, added.value.id))).length, 0);
  const back = await team.listAzurePeople(viewerA(), { search: 'pete' });
  assert.ok(back.ok);
  assert.deepEqual(back.value.items.map((x) => x.id), [p.id]);
});

test('remove refuses a member who already has a password', async () => {
  const res = await team.removeTeamMember(viewerA(), a.manager as never);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'team_member.in_use');
});

test('the list pages by (lower(name), id), searches name and e-mail, and treats % literally', async () => {
  for (const n of ['Page Alpha', 'page bravo', 'Page Charlie']) await person(n, `${n.replace(' ', '.')}@page.test`);
  const first = await team.listAzurePeople(viewerA(), { search: 'page', limit: 2 });
  assert.ok(first.ok);
  assert.deepEqual(first.value.items.map((p) => p.name), ['Page Alpha', 'page bravo']);
  assert.ok(first.value.nextCursor);
  const second = await team.listAzurePeople(viewerA(), { search: 'page', limit: 2, cursor: first.value.nextCursor ?? '' });
  assert.ok(second.ok);
  assert.deepEqual(second.value.items.map((p) => p.name), ['Page Charlie']);
  assert.equal(second.value.nextCursor, null);

  const byEmail = await team.listAzurePeople(viewerA(), { search: 'charlie@page' });
  assert.ok(byEmail.ok);
  assert.deepEqual(byEmail.value.items.map((p) => p.name), ['Page Charlie']);
  const wildcard = await team.listAzurePeople(viewerA(), { search: '%' });
  assert.ok(wildcard.ok);
  assert.equal(wildcard.value.items.length, 0);
});

test('sync upserts the directory and switches the missing people off; an empty answer changes nothing', async () => {
  directory = [
    { descriptor: 'ext-sync-1', subjectKind: 'user', displayName: 'Sync One', mailAddress: 'one@sync.test' },
    { descriptor: 'ext-sync-2', subjectKind: 'user', displayName: 'Sync Two', mailAddress: 'two@sync.test' },
  ];
  const res = await team.syncAzurePeople(viewerA(), { organization: 'acme', pat: 'typed-pat' });
  assert.ok(res.ok);
  assert.deepEqual(res.value, { synced: 2, ignored: 0, avatars: 0 });
  const rows = await t.db.select().from(t.schema.azurePeople);
  assert.equal(rows.find((r) => r.externalId === 'ext-sync-1')?.isActive, true);
  assert.equal(rows.find((r) => r.externalId === 'ext-Page Alpha')?.isActive, false, 'not in the answer: switched off');

  directory = [];
  await assert.rejects(team.syncAzurePeople(viewerA(), { organization: 'acme', pat: 'typed-pat' }), (e: { code?: string }) => e.code === 'azure.unavailable');
  const after = await t.db.select().from(t.schema.azurePeople).where(eq(t.schema.azurePeople.externalId, 'ext-sync-1'));
  assert.equal(after[0]?.isActive, true);
});

test('sync keeps the pictures: a data URL in the list, "none" is not asked again, a stale one is', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  directory = [
    { descriptor: 'ext-av-1', subjectKind: 'user', displayName: 'Avatar One', mailAddress: 'one@avatar.test' },
    { descriptor: 'ext-av-2', subjectKind: 'user', displayName: 'Avatar Two', mailAddress: 'two@avatar.test' },
  ];
  pictures = { 'ext-av-1': png };
  asked = [];
  const credentials = { organization: 'acme', pat: 'typed-pat' };

  const first = await team.syncAzurePeople(viewerA(), credentials);
  assert.ok(first.ok);
  assert.equal(first.value.avatars, 1);
  assert.ok(asked.includes('ext-av-1') && asked.includes('ext-av-2'));
  const rows = await t.db.select().from(t.schema.azurePeople).where(inArray(t.schema.azurePeople.externalId, ['ext-av-1', 'ext-av-2']));
  const one = rows.find((r) => r.externalId === 'ext-av-1');
  const two = rows.find((r) => r.externalId === 'ext-av-2');
  assert.deepEqual([...(one?.avatar ?? [])], [...png]);
  assert.equal(one?.avatarType, 'image/png');
  assert.equal(two?.avatar, null);
  assert.ok(two?.avatarFetchedAt instanceof Date, 'asked, and there is none');

  const listed = await team.listAzurePeople(viewerA(), { search: '@avatar.test' });
  assert.ok(listed.ok);
  const byName = Object.fromEntries(listed.value.items.map((p) => [p.name, p.avatar]));
  assert.equal(byName['Avatar One'], `data:image/png;base64,${Buffer.from(png).toString('base64')}`);
  assert.equal(byName['Avatar Two'], null);

  asked = [];
  await team.syncAzurePeople(viewerA(), credentials);
  assert.ok(!asked.includes('ext-av-1') && !asked.includes('ext-av-2'), 'fresh: not asked again');

  await t.db.update(t.schema.azurePeople).set({ avatarFetchedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) }).where(eq(t.schema.azurePeople.externalId, 'ext-av-2'));
  asked = [];
  await team.syncAzurePeople(viewerA(), credentials);
  assert.deepEqual(asked.filter((d) => d.startsWith('ext-av-')), ['ext-av-2'], 'stale: asked again');
});
