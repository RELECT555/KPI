import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findUsableInvite } from './find-usable-invite.js';
import { depsFor, draft, memoryInvites, person, seedInvite, unusableCases } from './invites-fakes.js';

// The one check behind `invitesCheck` and `invitesAccept`. Every way a link can be
// unusable is the same `invite.invalid`: the visitor learns nothing.

test('a pending link of an author who may still invite is usable: the invitation and the invitee', async () => {
  const invites = memoryInvites();
  await seedInvite(invites, draft('good-token'));
  const found = await findUsableInvite(depsFor(invites), 'good-token');
  assert.equal(found.invite.userId, person.id);
  assert.equal(found.invitee.email, person.email);
});

test('an administrator\'s invitation without an author is usable', async () => {
  const invites = memoryInvites();
  await seedInvite(invites, draft('admin-token', { createdBy: null, grantsAdmin: true, tokenSealed: null, departmentId: null }));
  const found = await findUsableInvite(depsFor(invites), 'admin-token');
  assert.equal(found.invite.grantsAdmin, true);
});

test('INV-5: unknown, expired, used and revoked tokens give the same invite.invalid — and so do an unfit author or invitee', async () => {
  const invites = memoryInvites();
  for (const c of await unusableCases(invites)) {
    await assert.rejects(findUsableInvite(depsFor(invites, c), c.token), (e: { code?: string; message?: string }) => {
      assert.equal(e.code, 'invite.invalid', c.name);
      assert.equal(e.message, 'The invitation is invalid or expired', c.name);
      return true;
    });
  }
});
