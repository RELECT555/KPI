import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeCheckInvite } from './check-invite.js';
import { depsFor, draft, memoryInvites, person, seedInvite, unusableCases } from './invites-fakes.js';

test('a usable link answers the invitee\'s e-mail and name and when it expires', async () => {
  const invites = memoryInvites();
  const row = await seedInvite(invites, draft('good-token'));
  const res = await makeCheckInvite(depsFor(invites))('good-token');
  assert.ok(res.ok);
  assert.deepEqual(res.value, { email: person.email, displayName: person.displayName, expiresAt: row.expiresAt });
});

test('INV-5: unknown, expired, used and revoked tokens give the same invite.invalid (and so do an unfit author or invitee)', async () => {
  const invites = memoryInvites();
  const answers = new Set<string>();
  for (const c of await unusableCases(invites)) {
    const res = await makeCheckInvite(depsFor(invites, c))(c.token);
    assert.ok(!res.ok, c.name);
    answers.add(JSON.stringify({ kind: res.error.kind, code: res.error.code, message: res.error.message, context: res.error.context }));
  }
  assert.equal(answers.size, 1, [...answers].join('\n'));
  assert.match([...answers][0] ?? '', /"code":"invite.invalid"/);
});
