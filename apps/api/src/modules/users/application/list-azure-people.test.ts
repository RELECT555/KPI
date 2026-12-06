import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, viewerIn } from '../../../platform/extensions/testing/index.js';
import { azurePerson, fakeAzurePeopleRepository } from './azure-people-fakes.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import { makeListAzurePeople } from './list-azure-people.js';
import type { AzurePeopleRepository } from './ports.js';

const viewer = viewerIn(null);
const item = { ...azurePerson(), avatar: null };

function setup(checker = allow(TEAM_MEMBER_ADD)) {
  const queries: Parameters<AzurePeopleRepository['listAddable']>[0][] = [];
  const list = makeListAzurePeople({
    people: fakeAzurePeopleRepository({
      listAddable: async (q) => (queries.push(q), { items: [item], nextCursor: 'c2' }),
    }),
    checker,
  });
  return { list, queries };
}

test('passes search, limit and cursor on and returns the page', async () => {
  const { list, queries } = setup();
  const res = await list(viewer, { search: ' ann ', limit: 20, cursor: 'c1' });
  assert.ok(res.ok);
  assert.deepEqual(res.value, { items: [item], nextCursor: 'c2' });
  assert.deepEqual(queries, [{ search: 'ann', limit: 20, cursor: 'c1' }]);
});

test('limit defaults to 50 and is capped at 100; an empty search is no search', async () => {
  const { list, queries } = setup();
  await list(viewer, { search: '  ' });
  await list(viewer, { limit: 5000 });
  await list(viewer, { limit: 0 });
  assert.deepEqual(queries.map((q) => [q.search, q.limit, q.cursor]), [
    [null, 50, null],
    [null, 100, null],
    [null, 1, null],
  ]);
});

test('without team.member.add: access.forbidden', async () => {
  const res = await setup(denyAll).list(viewer, {});
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
