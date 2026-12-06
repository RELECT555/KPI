import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NewPeriodParticipant } from '../../../platform/extensions/index.js';
import {
  allow,
  counterIds,
  DEPARTMENT_A,
  denyAll,
  fixedClock,
  idem,
  memoryIdempotency,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { brand, type JobTitleId, type UserId } from '../../../shared/ids/index.js';
import type { ReadDepartmentEmployees } from '../../users/ports/index.js';
import { makeCreatePeriod, type CreatePeriodDeps } from './create-period.js';
import { PERIOD_CREATE } from './extensions/actions.js';
import { fakePeriodRepository, period } from './repository-fake.js';

const manager = viewerIn(DEPARTMENT_A);
const ana = brand<UserId>('00000000-0000-4000-8000-0000000000e1');
const ben = brand<UserId>('00000000-0000-4000-8000-0000000000e2');
const developer = brand<JobTitleId>('00000000-0000-4000-8000-0000000000f1');
const analyst = brand<JobTitleId>('00000000-0000-4000-8000-0000000000f2');

function setup(overrides: Partial<CreatePeriodDeps> = {}) {
  const trace: string[] = [];
  const heard: Array<{ periodId: string; participants: readonly NewPeriodParticipant[] }> = [];
  const recorder = recordingRecorder();
  const employees: ReadDepartmentEmployees = {
    listActiveEmployeesInTx: async (_tx, departmentId) => (
      trace.push(`roster:${departmentId}`),
      [
        { id: ana, jobTitleId: developer },
        { id: ben, jobTitleId: analyst },
      ]
    ),
  };
  const deps: CreatePeriodDeps = {
    periods: fakePeriodRepository({
      hasActive: async () => false,
      yearQuarterTaken: async () => false,
      insert: async (input) => (trace.push('insert'), period(input.id, input.departmentId)),
      insertParticipants: async (_id, participants) => void trace.push(`participants:${participants.length}`),
      findInDepartment: async (departmentId, id) => period(id, departmentId),
    }),
    employees,
    listeners: [
      {
        onParticipantsAddedInTx: async (_tx, p, participants) => {
          trace.push('listener');
          heard.push({ periodId: p.id, participants });
        },
      },
    ],
    checker: allow(PERIOD_CREATE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { create: makeCreatePeriod(deps), trace, heard, recorder };
}

test('creates the quarter with the current employees as participants and tells the listeners in the same transaction', async () => {
  const { create, trace, heard, recorder } = setup();
  const res = await create(manager, { year: 2026, quarter: 1 }, idem());
  assert.ok(res.ok);
  assert.equal(res.value.title, 'Q1 2026');
  assert.deepEqual(trace, ['insert', `roster:${DEPARTMENT_A}`, 'participants:2', 'listener']);
  assert.equal(heard.length, 1);
  assert.deepEqual(heard[0]?.participants, [
    { employeeId: ana, jobTitleId: developer },
    { employeeId: ben, jobTitleId: analyst },
  ]);
  assert.equal(recorder.changes[0]?.recordType, 'period');
  assert.equal(recorder.changes[0]?.kind, 'created');
  assert.deepEqual(recorder.changes[0]?.delta, { title: [null, 'Q1 2026'], participants: [null, 2] });
});

test('without period.create: access.forbidden, nothing written', async () => {
  const { create, trace } = setup({ checker: denyAll });
  const res = await create(manager, { year: 2026, quarter: 1 }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(trace, []);
});

test('a viewer outside any department cannot create a quarter', async () => {
  const { create } = setup();
  const res = await create(viewerIn(null, { isAdmin: true }), { year: 2026, quarter: 1 }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});

test('year or quarter out of range: period.invalid before any write', async () => {
  const { create, trace } = setup();
  const res = await create(manager, { year: 2026, quarter: 5 }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.invalid');
  assert.deepEqual(trace, []);
});

test('a second active quarter is 409 period.active_exists, nothing written', async () => {
  const { create, trace } = setup({
    periods: fakePeriodRepository({ hasActive: async () => true }),
  });
  const res = await create(manager, { year: 2026, quarter: 2 }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.active_exists');
  assert.deepEqual(trace, []);
});

test('the same year and quarter again is 409 period.exists', async () => {
  const { create } = setup({
    periods: fakePeriodRepository({ hasActive: async () => false, yearQuarterTaken: async () => true }),
  });
  const res = await create(manager, { year: 2026, quarter: 1 }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.exists');
});

test('a unique index that refuses the insert (a race) is reported as the reason it is', async () => {
  let taken = false;
  const { create } = setup({
    periods: fakePeriodRepository({
      hasActive: async () => false,
      yearQuarterTaken: async () => taken,
      insert: async () => ((taken = false), null),
    }),
  });
  const active = await create(manager, { year: 2026, quarter: 1 }, idem());
  assert.ok(!active.ok);
  assert.equal(active.error.code, 'period.active_exists');

  const { create: again } = setup({
    periods: fakePeriodRepository({
      hasActive: async () => false,
      yearQuarterTaken: async () => taken,
      insert: async () => ((taken = true), null),
    }),
  });
  const exists = await again(manager, { year: 2026, quarter: 1 }, idem());
  assert.ok(!exists.ok);
  assert.equal(exists.error.code, 'period.exists');
});

test('INV-6: the same key and body replays the quarter instead of creating a second one', async () => {
  const { create, trace } = setup();
  const first = await create(manager, { year: 2026, quarter: 1 }, idem('key-0000-0001', 'h'));
  const second = await create(manager, { year: 2026, quarter: 1 }, idem('key-0000-0001', 'h'));
  assert.ok(first.ok && second.ok);
  assert.equal(second.value.id, first.value.id);
  assert.equal(trace.filter((t) => t === 'insert').length, 1);

  const other = await create(manager, { year: 2026, quarter: 1 }, idem('key-0000-0001', 'another'));
  assert.ok(!other.ok);
  assert.equal(other.error.code, 'idempotency.mismatch');
});

test('an error inside the transaction propagates and nothing is recorded', async () => {
  const { create, recorder } = setup({
    employees: {
      listActiveEmployeesInTx: async () => {
        throw new Error('db down');
      },
    },
  });
  await assert.rejects(() => create(manager, { year: 2026, quarter: 1 }, idem()), /db down/);
  assert.equal(recorder.changes.length, 0);
});
