import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPARTMENT_A, DEPARTMENT_B, fixedClock, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type PeriodId, type UserId } from '../../../shared/ids/index.js';
import { makeCurrentPeriodReader } from './extensions/current-period-reader.js';
import { makePeriodGate } from './period-gate.js';
import { makePeriodWrites } from './period-writes.js';
import { fakePeriodRepository, period } from './repository-fake.js';

const id = brand<PeriodId>('00000000-0000-4000-8000-0000000000c1');
const actor = viewerIn(DEPARTMENT_A).id as UserId;
const tx = undefined as never;

test('INV-2: the gate refuses department settings with period.locked when the settings area is closed', async () => {
  const closed = makePeriodGate({ periods: fakePeriodRepository({ settingsAreWritable: async () => false }) });
  const res = await closed.assertWritableInTx(tx, DEPARTMENT_A);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.locked');
  const open = makePeriodGate({ periods: fakePeriodRepository({ settingsAreWritable: async () => true }) });
  assert.ok((await open.assertWritableInTx(tx, DEPARTMENT_A)).ok);
});

test('INV-2: lockForWriteInTx refuses a published quarter and hides a foreign one', async () => {
  const periods = fakePeriodRepository({
    lockInDepartment: async (d, pid) => (d === DEPARTMENT_A ? period(pid, d, { status: pid === id ? 'active' : 'published', publishedAt: new Date() }) : null),
  });
  const writes = makePeriodWrites({ periods });
  assert.ok((await writes.lockForWriteInTx(tx, DEPARTMENT_A, id)).ok);

  const published = await writes.lockForWriteInTx(tx, DEPARTMENT_A, brand<PeriodId>('00000000-0000-4000-8000-0000000000c2'));
  assert.ok(!published.ok);
  assert.equal(published.error.code, 'period.locked');

  const foreign = await writes.lockForWriteInTx(tx, DEPARTMENT_B, id);
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'period.not_found');
});

test('markPublishedInTx: publishes an active quarter; again is already_published; a stale version is a conflict', async () => {
  const now = fixedClock().now();
  const base = { departmentId: DEPARTMENT_A, periodId: id, version: 1, publishedBy: actor, now };

  const published = makePeriodWrites({
    periods: fakePeriodRepository({
      lockInDepartment: async (d, pid) => period(pid, d),
      markPublished: async (pid) => ({ kind: 'published', period: period(pid, DEPARTMENT_A, { status: 'published', publishedAt: now, version: 2 }) }),
    }),
  });
  const ok = await published.markPublishedInTx(tx, base);
  assert.ok(ok.ok);
  assert.equal(ok.value.status, 'published');

  const twice = makePeriodWrites({
    periods: fakePeriodRepository({ lockInDepartment: async (d, pid) => period(pid, d, { status: 'published', publishedAt: now }) }),
  });
  const again = await twice.markPublishedInTx(tx, base);
  assert.ok(!again.ok);
  assert.equal(again.error.code, 'period.already_published');

  const stale = makePeriodWrites({
    periods: fakePeriodRepository({
      lockInDepartment: async (d, pid) => period(pid, d, { version: 4 }),
      markPublished: async () => ({ kind: 'stale', currentVersion: 4 }),
    }),
  });
  const conflict = await stale.markPublishedInTx(tx, base);
  assert.ok(!conflict.ok);
  assert.equal(conflict.error.code, 'period.version_conflict');
  assert.deepEqual(conflict.error.context, { currentVersion: 4 });

  const missing = makePeriodWrites({ periods: fakePeriodRepository({ lockInDepartment: async () => null }) });
  const none = await missing.markPublishedInTx(tx, base);
  assert.ok(!none.ok);
  assert.equal(none.error.code, 'period.not_found');
});

test('the current-period reader gives users the compact view, or null without quarters', async () => {
  const reader = makeCurrentPeriodReader({
    periods: fakePeriodRepository({ currentInDepartment: async (d) => period(id, d) }),
  });
  assert.deepEqual(await reader.forDepartment(DEPARTMENT_A), {
    id,
    year: 2026,
    quarter: 1,
    title: 'Q1 2026',
    status: 'active',
    deadline: '2026-04-14',
  });
  const empty = makeCurrentPeriodReader({ periods: fakePeriodRepository({ currentInDepartment: async () => null }) });
  assert.equal(await empty.forDepartment(DEPARTMENT_A), null);
});
