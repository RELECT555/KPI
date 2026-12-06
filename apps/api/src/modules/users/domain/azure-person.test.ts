import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterEligiblePeople, type GraphUser } from './azure-person.js';

const user = (overrides: Partial<GraphUser> = {}): GraphUser => ({
  descriptor: 'aad.1',
  subjectKind: 'user',
  displayName: 'Ann Lee',
  mailAddress: 'Ann.Lee@example.test',
  ...overrides,
});

test('keeps a user with a name and a mail address', () => {
  assert.deepEqual(filterEligiblePeople([user()]), {
    eligible: [{ descriptor: 'aad.1', name: 'Ann Lee', email: 'Ann.Lee@example.test' }],
    ignored: 0,
  });
});

test('takes the principal name when there is no mail address', () => {
  const { eligible } = filterEligiblePeople([user({ mailAddress: undefined, principalName: 'ann@corp.test' })]);
  assert.equal(eligible[0]?.email, 'ann@corp.test');
});

test('drops deleted people, groups and service accounts without counting them', () => {
  const result = filterEligiblePeople([
    user({ descriptor: 'a', isDeletedInOrigin: true }),
    user({ descriptor: 'b', subjectKind: 'group' }),
    user({ descriptor: 'c', displayName: 'Build Service (acme)' }),
    user({ descriptor: 'd', displayName: 'Project Collection Service Accounts' }),
  ]);
  assert.deepEqual(result, { eligible: [], ignored: 0 });
});

test('a person without any e-mail is ignored and counted', () => {
  const result = filterEligiblePeople([
    user({ descriptor: 'a', mailAddress: undefined }),
    user({ descriptor: 'b', mailAddress: '  ', principalName: 'Build\\no-at-sign' }),
    user({ descriptor: 'c' }),
  ]);
  assert.equal(result.ignored, 2);
  assert.deepEqual(result.eligible.map((p) => p.descriptor), ['c']);
});

test('a repeated descriptor is kept once', () => {
  assert.equal(filterEligiblePeople([user(), user()]).eligible.length, 1);
});
