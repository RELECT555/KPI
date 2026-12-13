import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowAll, denyAll, counterIds, DEPARTMENT_A, fixedClock, memoryIdempotency, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type JobTitleId, type PeriodId, type UserId } from '../../../shared/ids/index.js';
import { fakePeriodRepository, period } from './repository-fake.js';
import { makeSyncPeriodTeam } from './sync-period-team.js';
import type { CreatePeriodDeps } from './create-period.js';

const id = brand<PeriodId>('period');
const first = brand<UserId>('first');
const second = brand<UserId>('second');
const title = brand<JobTitleId>('title');

test('adds only missing employees, creates their reviews, and is safe to repeat', async () => {
  const participants = [{ employeeId: first, jobTitleId: title }];
  const heard: string[] = [];
  const deps: CreatePeriodDeps = {
    periods: fakePeriodRepository({
      lockInDepartment: async (departmentId) => period(id, departmentId),
      listParticipants: async () => participants,
      insertParticipants: async (_id, added) => { participants.push(...added); },
    }),
    employees: { listActiveEmployeesInTx: async () => [{ id: first, jobTitleId: title }, { id: second, jobTitleId: title }] },
    listeners: [{ onParticipantsAddedInTx: async (_tx, _period, added) => { heard.push(...added.map((p) => p.employeeId)); } }],
    checker: allowAll, recorder: recordingRecorder(), idempotency: memoryIdempotency(), runInTx: passthroughTx,
    clock: fixedClock(), ids: counterIds(),
  };
  const sync = makeSyncPeriodTeam(deps);
  assert.deepEqual(await sync(viewerIn(DEPARTMENT_A), id), { ok: true, value: { added: 1 } });
  assert.deepEqual(await sync(viewerIn(DEPARTMENT_A), id), { ok: true, value: { added: 0 } });
  assert.deepEqual(heard, [second]);
  assert.deepEqual(participants.map((p) => p.employeeId), [first, second]);
  const forbidden = await makeSyncPeriodTeam({ ...deps, checker: denyAll })(viewerIn(DEPARTMENT_A), id);
  assert.ok(!forbidden.ok && forbidden.error.code === 'access.forbidden');
  const locked = await makeSyncPeriodTeam({ ...deps, periods: fakePeriodRepository({ lockInDepartment: async (departmentId) => period(id, departmentId, { status: 'published' }) }) })(viewerIn(DEPARTMENT_A), id);
  assert.ok(!locked.ok && locked.error.code === 'period.locked');
});
