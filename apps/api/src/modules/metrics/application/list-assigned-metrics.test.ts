import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, denyAll, viewerIn } from '../../../platform/extensions/testing/index.js';
import { PERIOD_READ } from '../../periods/ports/index.js';
import type { MetricDto, ReadAssignedMetrics } from '../ports/index.js';
import { makeListAssignedMetrics } from './list-assigned-metrics.js';
import { jobTitleId } from './repository-fake.js';

const dev = jobTitleId(1);
const metricDto = { id: 'm1', title: 'Quality' } as unknown as MetricDto;

function setup(title: typeof dev | null, asked: string[] = []) {
  // Only the two reads this use-case may call; any other member of the port is absent on purpose.
  const assigned = {
    forJobTitle: async (d: string, t: string) => (asked.push(`${d}:${t}`), [metricDto]),
    listForDepartment: async () => assert.fail('the viewer sees only what is assigned to them'),
  } as unknown as ReadAssignedMetrics;
  return makeListAssignedMetrics({
    assigned,
    viewerJobTitles: { find: async (d, u) => (asked.push(`title:${d}:${u}`), title) },
    checker: allow(PERIOD_READ),
  });
}

test('INV-1: the title is the viewer\'s own, in the viewer\'s department; the metrics are those assigned by it', async () => {
  const asked: string[] = [];
  const viewer = viewerIn(DEPARTMENT_A);
  const res = await setup(dev, asked)(viewer);
  assert.ok(res.ok);
  assert.deepEqual(res.value, [metricDto]);
  assert.deepEqual(asked, [`title:${DEPARTMENT_A}:${viewer.id}`, `${DEPARTMENT_A}:${dev}`]);
});

test('a person without a title (a manager) has nothing assigned: an empty list, no metric is read', async () => {
  const asked: string[] = [];
  const res = await setup(null, asked)(viewerIn(DEPARTMENT_A));
  assert.ok(res.ok);
  assert.deepEqual(res.value, []);
  assert.equal(asked.length, 1);
});

test('without period.read, or without a department: access.forbidden', async () => {
  const denied = await makeListAssignedMetrics({
    assigned: {} as ReadAssignedMetrics,
    viewerJobTitles: { find: async () => assert.fail('no lookup') },
    checker: denyAll,
  })(viewerIn(DEPARTMENT_A));
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');

  const nowhere = await setup(dev)(viewerIn(null));
  assert.ok(!nowhere.ok);
  assert.equal(nowhere.error.code, 'access.forbidden');
});
