import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { addUser, startTestApp, type TestApp } from './app.js';

// The `invites` table and its repository on a real database, and the `users` side
// of the flow (`InviteeAccounts`): lock order of an acceptance, uniqueness of the
// token hash, what a pending list shows.
let t: TestApp;
let repoMod: typeof import('../../src/modules/invites/invites-module.js');
let usersMod: typeof import('../../src/modules/users/users-module.js');
let brandId: typeof import('../../src/shared/ids/index.js');
let uow: typeof import('../../src/platform/unit-of-work/index.js');

before(async () => {
  t = await startTestApp();
  repoMod = await import('../../src/modules/invites/invites-module.js');
  usersMod = await import('../../src/modules/users/users-module.js');
  brandId = await import('../../src/shared/ids/index.js');
  uow = await import('../../src/platform/unit-of-work/index.js');
});

after(async () => {
  await t?.stop();
});

const NOW = new Date('2026-12-07T10:00:00Z');
const HOUR = 3600 * 1000;

const sqlState = async (run: () => Promise<unknown>): Promise<string | undefined> => {
  try {
    await run();
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    return err.cause?.code ?? err.code;
  }
  return undefined;
};

const newAdmin = (email: string) => addUser(t, { email, isAdmin: true, departmentId: null });

const draft = (userId: string, patch: Record<string, unknown> = {}) => ({
  tokenHash: repoMod.hashInviteToken(repoMod.newInviteToken()),
  tokenSealed: null,
  userId: brandId.brand<import('../../src/shared/ids/index.js').UserId>(userId),
  departmentId: null,
  grantsAdmin: false,
  createdBy: null,
  createdAt: NOW,
  expiresAt: new Date(NOW.getTime() + HOUR),
  ...patch,
});

test('insert returns the row and findByTokenHash finds it by hash only', async () => {
  const repo = new repoMod.DrizzleInviteRepository();
  const userId = await newAdmin('ins@example.test');
  const d = draft(userId);
  const created = await repo.insert(d);
  assert.equal(created.userId, userId);
  assert.equal(created.usedAt, null);
  assert.equal((await repo.findByTokenHash(d.tokenHash))?.id, created.id);
  assert.equal(await repo.findByTokenHash('0'.repeat(64)), null);
});

test('token_hash is unique (23505)', async () => {
  const repo = new repoMod.DrizzleInviteRepository();
  const userId = await newAdmin('uniq@example.test');
  const d = draft(userId);
  await repo.insert(d);
  assert.equal(await sqlState(() => repo.insert(d)), '23505');
});

test('lockByTokenHash makes a second transaction wait for the first to finish', async () => {
  const repo = new repoMod.DrizzleInviteRepository();
  const userId = await newAdmin('lock@example.test');
  const d = draft(userId);
  await repo.insert(d);

  const events: string[] = [];
  let release: () => void = () => undefined;
  const hold = new Promise<void>((resolve) => (release = resolve));
  let firstLocked: () => void = () => undefined;
  const locked = new Promise<void>((resolve) => (firstLocked = resolve));

  const first = uow.withUnitOfWork(async (tx) => {
    await repo.withTx(tx).lockByTokenHash(d.tokenHash);
    events.push('first locked');
    firstLocked();
    await hold;
    events.push('first done');
  });
  await locked;
  const second = uow.withUnitOfWork(async (tx) => {
    await repo.withTx(tx).lockByTokenHash(d.tokenHash);
    events.push('second locked');
  });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(events, ['first locked'], 'the second one waits while the first holds the row');
  release();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['first locked', 'first done', 'second locked']);
});

test('listPending hides used, revoked and expired invitations and filters by department', async () => {
  const repo = new repoMod.DrizzleInviteRepository();
  const dep = (await t.db.insert(t.schema.departments).values({ name: `List ${randomUUID()}` }).returning())[0]?.id ?? '';
  const depId = brandId.brand<import('../../src/shared/ids/index.js').DepartmentId>(dep);
  const other = brandId.brand<import('../../src/shared/ids/index.js').DepartmentId>(randomUUID());
  const mk = async (name: string, patch: Record<string, unknown>) =>
    repo.insert(draft(await newAdmin(`${name}@example.test`), patch));

  const pending = await mk('p-pending', { departmentId: depId });
  const used = await mk('p-used', { departmentId: depId });
  const revoked = await mk('p-revoked', { departmentId: depId });
  await mk('p-expired', { departmentId: depId, expiresAt: new Date(NOW.getTime() - 1) });
  await mk('p-other', { departmentId: other });
  await repo.markUsed(used.id, NOW);
  await repo.markRevoked(revoked.id, NOW);

  const mine = await repo.listPending({ now: NOW, limit: 50, departmentId: depId });
  assert.deepEqual(mine.map((i) => i.id), [pending.id]);

  const none = await repo.listPending({ now: NOW, limit: 50, departmentId: null });
  assert.deepEqual(none, [], 'a viewer outside any department sees nothing');
});

test('revokePendingOfUser revokes only that user\'s pending links and clears the sealed token', async () => {
  const repo = new repoMod.DrizzleInviteRepository();
  const userId = await newAdmin('rev@example.test');
  const otherUser = await newAdmin('rev-other@example.test');
  const mine = await repo.insert(draft(userId, { tokenSealed: 'sealed' }));
  const used = await repo.insert(draft(userId));
  await repo.markUsed(used.id, NOW);
  const theirs = await repo.insert(draft(otherUser));

  await repo.revokePendingOfUser(brandId.brand<import('../../src/shared/ids/index.js').UserId>(userId), NOW);

  const after = await uow.withUnitOfWork((tx) => repo.withTx(tx).lockById(mine.id));
  assert.deepEqual([after?.revokedAt, after?.tokenSealed], [NOW, null]);
  assert.equal((await uow.withUnitOfWork((tx) => repo.withTx(tx).lockById(used.id)))?.revokedAt, null);
  assert.equal((await uow.withUnitOfWork((tx) => repo.withTx(tx).lockById(theirs.id)))?.revokedAt, null);
});

test('deleting the user removes the invitation (cascade)', async () => {
  const repo = new repoMod.DrizzleInviteRepository();
  const userId = await newAdmin('cascade@example.test');
  const d = draft(userId);
  await repo.insert(d);
  await t.db.delete(t.schema.users).where((await import('drizzle-orm')).eq(t.schema.users.id, userId));
  assert.equal(await repo.findByTokenHash(d.tokenHash), null);
});

test('InviteeAccounts.find shows hasPassword, active and sessionEpoch', async () => {
  const accounts = new usersMod.DrizzleInviteeAccounts();
  const pendingId = await newAdmin('invitee-pending@example.test');
  await t.db.update(t.schema.users).set({ passwordHash: null }).where((await import('drizzle-orm')).eq(t.schema.users.id, pendingId));
  const activeId = await addUser(t, { email: 'invitee-active@example.test', isAdmin: true, departmentId: null });
  const offId = await addUser(t, { email: 'invitee-off@example.test', isAdmin: true, departmentId: null, deactivated: true });
  const b = (id: string) => brandId.brand<import('../../src/shared/ids/index.js').UserId>(id);

  const pending = await accounts.find(b(pendingId));
  assert.deepEqual([pending?.hasPassword, pending?.active, pending?.sessionEpoch, pending?.isAdmin], [false, true, 0, true]);
  const active = await accounts.find(b(activeId));
  assert.deepEqual([active?.hasPassword, active?.active], [true, true]);
  assert.equal((await accounts.find(b(offId)))?.active, false);
  assert.equal(await accounts.find(b(randomUUID())), null);
});

test('InviteeAccounts.viewerOf builds a viewer without a role; unknown is null', async () => {
  const accounts = new usersMod.DrizzleInviteeAccounts();
  const id = await newAdmin('viewer-of@example.test');
  const viewer = await accounts.viewerOf(brandId.brand<import('../../src/shared/ids/index.js').UserId>(id));
  assert.deepEqual(viewer, { id, departmentId: null, isAdmin: true });
  assert.equal(await accounts.viewerOf(brandId.brand<import('../../src/shared/ids/index.js').UserId>(randomUUID())), null);
});

test('setPasswordInTx sets the password once, the second call answers false', async () => {
  const accounts = new usersMod.DrizzleInviteeAccounts();
  const id = await newAdmin('set-pass@example.test');
  const userId = brandId.brand<import('../../src/shared/ids/index.js').UserId>(id);
  await t.db.update(t.schema.users).set({ passwordHash: null }).where((await import('drizzle-orm')).eq(t.schema.users.id, id));

  assert.equal(await uow.withUnitOfWork((tx) => accounts.setPasswordInTx(tx, userId, 'hash-1')), true);
  assert.equal(await uow.withUnitOfWork((tx) => accounts.setPasswordInTx(tx, userId, 'hash-2')), false);
  const after = await accounts.find(userId);
  assert.equal(after?.hasPassword, true);
  const [row] = await t.db.select().from(t.schema.users).where((await import('drizzle-orm')).eq(t.schema.users.id, id));
  assert.equal(row?.passwordHash, 'hash-1', 'the second call did not overwrite');
});
