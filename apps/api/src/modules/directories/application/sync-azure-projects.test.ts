import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, fixedClock, passthroughTx, viewerIn } from '../../../platform/extensions/testing/index.js';
import type { AzureProjectRaw } from '../domain/azure-project.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import { fakeAzureProjectsRepository } from './repository-fake.js';
import { makeSyncAzureProjects } from './sync-azure-projects.js';

const manager = viewerIn(null, { isAdmin: false });
const raw = (n: number, overrides: Partial<AzureProjectRaw> = {}): AzureProjectRaw => ({
  id: `p-${n}`,
  name: `Project ${n}`,
  url: `https://dev.azure.com/acme/_apis/projects/p-${n}`,
  state: 'wellFormed',
  ...overrides,
});

function setup(fetched: readonly AzureProjectRaw[], checker = allow(DIRECTORY_MANAGE)) {
  const log: string[] = [];
  const calls: { upsert: unknown[]; deactivate: unknown[] } = { upsert: [], deactivate: [] };
  const sync = makeSyncAzureProjects({
    source: { fetchProjects: async () => (log.push('fetch'), fetched) },
    azureProjects: fakeAzureProjectsRepository({
      upsertAll: async (p, at) => void (log.push('upsert'), calls.upsert.push([p, at])),
      deactivateMissing: async (ids, at) => void (log.push('deactivate'), calls.deactivate.push([ids, at])),
    }),
    checker,
    runInTx: (fn) => (log.push('tx'), passthroughTx(fn)),
    clock: fixedClock(),
  });
  return { sync, log, calls };
}

test('upserts the projects seen and deactivates the missing ones, the network call made before the transaction', async () => {
  const { sync, log, calls } = setup([raw(1), raw(2), raw(3, { state: 'deleting' })]);
  const res = await sync(manager);
  assert.ok(res.ok);
  assert.deepEqual(res.value, { synced: 2 });
  assert.deepEqual(log, ['fetch', 'tx', 'upsert', 'deactivate']);
  assert.deepEqual(calls.deactivate, [[['p-1', 'p-2'], fixedClock().now()]]);
  assert.equal((calls.upsert[0] as unknown[][])[0]?.length, 2);
});

test('an empty or fully filtered answer is azure.unavailable and the cache is not touched', async () => {
  for (const fetched of [[], [raw(1, { state: 'deleting' }), raw(2, { name: ' ' })]]) {
    const { sync, log } = setup(fetched);
    await assert.rejects(sync(manager), (e: { code?: string }) => e.code === 'azure.unavailable');
    assert.deepEqual(log, ['fetch']);
  }
});

test('without directory.manage: access.forbidden and the source is not called', async () => {
  const { sync, log } = setup([raw(1)], denyAll);
  const res = await sync(manager);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(log, []);
});
