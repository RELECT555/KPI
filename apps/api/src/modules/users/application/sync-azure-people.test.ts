import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, fixedClock, passthroughTx, viewerIn } from '../../../platform/extensions/testing/index.js';
import type { GraphUser } from '../domain/azure-person.js';
import { fakeAzurePeopleRepository } from './azure-people-fakes.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import { makeSyncAzurePeople } from './sync-azure-people.js';

const manager = viewerIn(null, { isAdmin: false });
const graph = (n: number, overrides: Partial<GraphUser> = {}): GraphUser => ({
  descriptor: `aad.${n}`,
  subjectKind: 'user',
  displayName: `Person ${n}`,
  mailAddress: `p${n}@example.test`,
  ...overrides,
});

function setup(fetched: readonly GraphUser[], checker = allow(TEAM_MEMBER_ADD)) {
  const log: string[] = [];
  const calls: { upsert: unknown[]; deactivate: unknown[] } = { upsert: [], deactivate: [] };
  const sync = makeSyncAzurePeople({
    source: { fetchPeople: async () => (log.push('fetch'), fetched) },
    people: fakeAzurePeopleRepository({
      upsertAll: async (p, at) => void (log.push('upsert'), calls.upsert.push([p, at])),
      deactivateMissing: async (d, at) => void (log.push('deactivate'), calls.deactivate.push([d, at])),
    }),
    checker,
    runInTx: (fn) => (log.push('tx'), passthroughTx(fn)),
    clock: fixedClock(),
  });
  return { sync, log, calls };
}

test('upserts the eligible people and deactivates the rest, the network call made before the transaction', async () => {
  const { sync, log, calls } = setup([graph(1), graph(2), graph(3, { mailAddress: undefined })]);
  const res = await sync(manager);
  assert.ok(res.ok);
  assert.deepEqual(res.value, { synced: 2, ignored: 1 });
  assert.deepEqual(log, ['fetch', 'tx', 'upsert', 'deactivate']);
  assert.deepEqual(calls.deactivate, [[['aad.1', 'aad.2'], fixedClock().now()]]);
  assert.equal((calls.upsert[0] as unknown[][])[0]?.length, 2);
});

test('an empty or fully filtered answer is azure.unavailable and the cache is not touched', async () => {
  for (const fetched of [[], [graph(1, { subjectKind: 'group' }), graph(2, { displayName: 'Build Service (acme)' })]]) {
    const { sync, log } = setup(fetched);
    await assert.rejects(sync(manager), (e: { code?: string; status?: number }) => e.code === 'azure.unavailable');
    assert.deepEqual(log, ['fetch']);
  }
});

test('without team.member.add: access.forbidden and the source is not called', async () => {
  const { sync, log } = setup([graph(1)], denyAll);
  const res = await sync(manager);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(log, []);
});
