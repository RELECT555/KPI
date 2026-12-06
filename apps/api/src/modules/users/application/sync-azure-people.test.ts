import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, fixedClock, passthroughTx, viewerIn } from '../../../platform/extensions/testing/index.js';
import type { GraphUser } from '../domain/azure-person.js';
import { fakeAzurePeopleRepository } from './azure-people-fakes.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import { makeSyncAzurePeople } from './sync-azure-people.js';

const manager = viewerIn(null, { isAdmin: false });
const pat = 'typed-pat-123';
const typed = { organization: 'acme', pat };
const graph = (n: number, overrides: Partial<GraphUser> = {}): GraphUser => ({
  descriptor: `aad.${n}`,
  subjectKind: 'user',
  displayName: `Person ${n}`,
  mailAddress: `p${n}@example.test`,
  ...overrides,
});

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]);

interface Avatars {
  /** Descriptors the repository says need a picture. */
  needing?: string[];
  fetch?: (descriptor: string) => Promise<Uint8Array | null>;
  clock?: ReturnType<typeof fixedClock>;
}

function setup(fetched: readonly GraphUser[], checker = allow(TEAM_MEMBER_ADD), avatars: Avatars = {}) {
  const saved: Array<[string, string | null]> = [];
  const log: string[] = [];
  const sent: unknown[] = [];
  const calls: { upsert: unknown[]; deactivate: unknown[] } = { upsert: [], deactivate: [] };
  const sync = makeSyncAzurePeople({
    source: {
      fetchPeople: async (c) => (log.push('fetch'), sent.push(c), fetched),
      fetchAvatar: async (_c, descriptor) => (avatars.fetch ?? (async () => null))(descriptor),
    },
    people: fakeAzurePeopleRepository({
      upsertAll: async (p, at) => void (log.push('upsert'), calls.upsert.push([p, at])),
      deactivateMissing: async (d, at) => void (log.push('deactivate'), calls.deactivate.push([d, at])),
      listNeedingAvatar: async () => [...(avatars.needing ?? [])],
      saveAvatar: async (descriptor, image) => void saved.push([descriptor, image?.type ?? null]),
    }),
    checker,
    runInTx: (fn) => (log.push('tx'), passthroughTx(fn)),
    clock: avatars.clock ?? fixedClock(),
  });
  return { sync, log, calls, sent, saved };
}

test('upserts the eligible people and deactivates the rest, the network call made before the transaction', async () => {
  const { sync, log, calls, sent } = setup([graph(1), graph(2), graph(3, { mailAddress: undefined })]);
  const res = await sync(manager, typed);
  assert.ok(res.ok);
  assert.deepEqual(res.value, { synced: 2, ignored: 1, avatars: 0 });
  assert.deepEqual(log, ['fetch', 'tx', 'upsert', 'deactivate']);
  assert.deepEqual(sent, [typed], 'the organization and the PAT of the viewer go to the source');
  assert.ok(!JSON.stringify(calls).includes(pat), 'and into no write');
  assert.deepEqual(calls.deactivate, [[['aad.1', 'aad.2'], fixedClock().now()]]);
  assert.equal((calls.upsert[0] as unknown[][])[0]?.length, 2);
});

test('an empty or fully filtered answer is azure.unavailable and the cache is not touched', async () => {
  for (const fetched of [[], [graph(1, { subjectKind: 'group' }), graph(2, { displayName: 'Build Service (acme)' })]]) {
    const { sync, log } = setup(fetched);
    await assert.rejects(sync(manager, typed), (e: { code?: string; status?: number }) => e.code === 'azure.unavailable');
    assert.deepEqual(log, ['fetch']);
  }
});

test('without team.member.add: access.forbidden and the source is not called', async () => {
  const { sync, log } = setup([graph(1)], denyAll);
  const res = await sync(manager, typed);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(log, []);
});

test('after the list is saved, the pictures of those who need one are asked for and kept', async () => {
  const asked: string[] = [];
  const { sync, saved, log } = setup([graph(1), graph(2), graph(3)], allow(TEAM_MEMBER_ADD), {
    needing: ['aad.1', 'aad.3'],
    fetch: async (d) => (asked.push(d), PNG),
  });
  const res = await sync(manager, typed);
  assert.ok(res.ok);
  assert.equal(res.value.avatars, 2);
  assert.deepEqual(asked.sort(), ['aad.1', 'aad.3']);
  assert.deepEqual(saved.sort(), [['aad.1', 'image/png'], ['aad.3', 'image/png']]);
  assert.deepEqual(log.slice(0, 4), ['fetch', 'tx', 'upsert', 'deactivate'], 'the list is saved before any picture is asked for');
});

test('no picture, or something that is not one, is kept as "none" so it is not asked again; a failure is left for the next sync', async () => {
  const { sync, saved } = setup([graph(1)], allow(TEAM_MEMBER_ADD), {
    needing: ['aad.none', 'aad.html', 'aad.down'],
    fetch: async (d) => {
      if (d === 'aad.none') return null;
      if (d === 'aad.html') return new TextEncoder().encode('<html></html>');
      throw new Error('boom');
    },
  });
  const res = await sync(manager, typed);
  assert.ok(res.ok);
  assert.equal(res.value.avatars, 0);
  assert.deepEqual(saved.sort(), [['aad.html', null], ['aad.none', null]]);
});

test('the pictures never fail a sync that already saved the list', async () => {
  const log: string[] = [];
  const sync = makeSyncAzurePeople({
    source: { fetchPeople: async () => [graph(1)], fetchAvatar: async () => PNG },
    people: fakeAzurePeopleRepository({
      upsertAll: async () => void log.push('upsert'),
      deactivateMissing: async () => void log.push('deactivate'),
      listNeedingAvatar: async () => Promise.reject(new Error('db down')),
    }),
    checker: allow(TEAM_MEMBER_ADD),
    runInTx: passthroughTx,
    clock: fixedClock(),
  });
  const res = await sync(manager, typed);
  assert.ok(res.ok);
  assert.deepEqual(res.value, { synced: 1, ignored: 0, avatars: 0 });
});

test('the time given to the pictures is a budget: when it is spent the rest waits for the next sync', async () => {
  let now = fixedClock().now().getTime();
  const clock = { now: () => new Date(now) } as ReturnType<typeof fixedClock>;
  const asked: string[] = [];
  const needing = Array.from({ length: 40 }, (_, i) => `aad.${i}`);
  const { sync } = setup([graph(1)], allow(TEAM_MEMBER_ADD), {
    needing,
    clock,
    // Every picture takes 5 s of the clock; the budget is 25 s, with 8 asked at once.
    fetch: async (d) => (asked.push(d), (now += 5_000), PNG),
  });
  const res = await sync(manager, typed);
  assert.ok(res.ok);
  assert.ok(asked.length > 0 && asked.length < needing.length, `asked ${asked.length} of ${needing.length}`);
});
