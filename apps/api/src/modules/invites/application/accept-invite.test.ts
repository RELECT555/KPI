import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import type { IssuedSession, SessionClaims } from '../../../platform/auth/index.js';
import { passthroughTx, recordingRecorder } from '../../../platform/extensions/testing/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import { makeAcceptInvite, type AcceptInviteDeps } from './accept-invite.js';
import {
  author,
  depsFor,
  draft,
  fakeAccounts,
  lockingTx,
  memoryInvites,
  NOW,
  person,
  seedInvite,
  unusableCases,
  type Case,
  type MemoryInvites,
} from './invites-fakes.js';

const PASSWORD = 'a-good-password';
const epochPerson = { ...person, sessionEpoch: 3 };

function setup(invites: MemoryInvites, c: Partial<Case> = {}, overrides: Partial<AcceptInviteDeps> = {}) {
  const order: string[] = [];
  const issued: SessionClaims[] = [];
  const recorder = recordingRecorder();
  const accounts = fakeAccounts(c.people ?? [author, epochPerson]);
  const runInTx: TxRunner = (fn) => (order.push('runInTx'), passthroughTx(fn));
  const deps: AcceptInviteDeps = {
    ...depsFor(invites, c),
    accounts,
    hashPassword: async (plain) => (order.push('hashPassword'), `hashed:${plain}`),
    sessions: {
      issue: async (claims): Promise<IssuedSession> => (issued.push(claims), { token: 'session-token', expiresAt: NOW }),
    },
    recorder,
    runInTx,
    ...overrides,
  };
  return { accept: makeAcceptInvite(deps), order, issued, recorder, accounts };
}

test('sets the password through setPasswordInTx, spends the link and signs the invitee in with their own session epoch', async () => {
  const invites = memoryInvites();
  const row = await seedInvite(invites, draft('good-token'));
  const { accept, order, issued, recorder, accounts } = setup(invites);
  const res = await accept({ token: 'good-token', password: PASSWORD });
  assert.ok(res.ok);
  assert.deepEqual(res.value, { token: 'session-token', expiresAt: NOW });
  assert.equal(accounts.passwords.get(person.id), `hashed:${PASSWORD}`);
  assert.deepEqual(issued, [{ userId: person.id, epoch: 3 }]);
  const after = invites.rows.find((r) => r.id === row.id);
  assert.equal(after?.usedAt?.getTime(), NOW.getTime());
  assert.equal(after?.tokenSealed, null);
  assert.deepEqual(invites.calls, ['lockByTokenHash', 'markUsed']);
  // scrypt is slow on purpose: never inside the transaction.
  assert.deepEqual(order, ['hashPassword', 'runInTx']);
  const audit = JSON.stringify(recorder.changes);
  assert.equal(recorder.changes[0]?.recordType, 'invite');
  assert.equal(recorder.changes[0]?.actorId, person.id);
  assert.ok(!audit.includes('good-token') && !audit.includes(PASSWORD) && !audit.includes('hashed:'), audit);
});

test('INV-5: unknown, expired, used and revoked tokens give the same invite.invalid — and nothing is written', async () => {
  const invites = memoryInvites();
  const answers = new Set<string>();
  for (const c of await unusableCases(invites)) {
    const { accept, issued, accounts } = setup(invites, c);
    const res = await accept({ token: c.token, password: PASSWORD });
    assert.ok(!res.ok, c.name);
    answers.add(JSON.stringify({ kind: res.error.kind, code: res.error.code, message: res.error.message, context: res.error.context }));
    assert.deepEqual(issued, [], c.name);
    assert.equal(accounts.passwords.size, 0, c.name);
  }
  assert.deepEqual(invites.calls, []);
  assert.equal(answers.size, 1, [...answers].join('\n'));
  assert.match([...answers][0] ?? '', /"code":"invite.invalid"/);
});

test('a lost race for the password (setPasswordInTx answers false) is invite.invalid; the link is not spent', async () => {
  const invites = memoryInvites();
  const row = await seedInvite(invites, draft('good-token'));
  const accounts = { ...fakeAccounts([author, epochPerson]), setPasswordInTx: async () => false };
  const { accept, issued } = setup(invites, {}, { accounts });
  const res = await accept({ token: 'good-token', password: PASSWORD });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'invite.invalid');
  assert.deepEqual(issued, []);
  assert.equal(invites.rows.find((r) => r.id === row.id)?.usedAt, null);
});

test('INV-6: two parallel accepts of one link — exactly one succeeds', async () => {
  const invites = memoryInvites();
  await seedInvite(invites, draft('good-token'));
  // Both pass the check before either locks: the row lock is what decides.
  const { accept, issued } = setup(invites, {}, {
    runInTx: lockingTx(invites),
    hashPassword: async (plain) => (await setImmediate(), `hashed:${plain}`),
  });
  const results = await Promise.all([
    accept({ token: 'good-token', password: PASSWORD }),
    accept({ token: 'good-token', password: 'another-password' }),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const lost = results.find((r) => !r.ok);
  assert.ok(lost && !lost.ok);
  assert.equal(lost.error.code, 'invite.invalid');
  assert.equal(issued.length, 1);
  assert.deepEqual(invites.calls.filter((c) => c === 'markUsed'), ['markUsed']);
});

test('an administrator\'s invitation without an author is accepted', async () => {
  const invites = memoryInvites();
  await seedInvite(invites, draft('admin-token', { createdBy: null, grantsAdmin: true, tokenSealed: null, departmentId: null }));
  const admin = { ...epochPerson, isAdmin: true, departmentId: null };
  const { accept, issued } = setup(invites, { people: [admin] });
  const res = await accept({ token: 'admin-token', password: PASSWORD });
  assert.ok(res.ok);
  assert.deepEqual(issued, [{ userId: person.id, epoch: 3 }]);
});
