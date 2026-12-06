import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPARTMENT_A } from '../../../platform/extensions/testing/index.js';
import { makeReadAssignedMetrics } from './read-assigned-metrics.js';
import { fakeMetricRepository, fixedCriterion, jobTitleId, metric } from './repository-fake.js';

const [dev, analyst] = [jobTitleId(1), jobTitleId(2)];

const reader = makeReadAssignedMetrics({
  metrics: fakeMetricRepository({
    listInDepartment: async (d) => [
      metric('m1', d, { title: 'Whole team' }),
      metric('m2', d, { title: 'Developers', jobTitleIds: [dev], criteria: [fixedCriterion('c1', 'm2', 100)] }),
      metric('m3', d, { title: 'Analysts', jobTitleIds: [analyst] }),
    ],
  }),
});

test('forJobTitle: the metrics assigned to the title, plus those of the whole team (no assignment)', async () => {
  const titles = (await reader.forJobTitle(DEPARTMENT_A, dev)).map((m) => m.title);
  assert.deepEqual(titles, ['Whole team', 'Developers']);
  assert.deepEqual((await reader.forJobTitle(DEPARTMENT_A, analyst)).map((m) => m.title), ['Whole team', 'Analysts']);
});

test('the DTO carries criteria, weights and versions, and no domain object', async () => {
  const [, developers] = await reader.listForDepartment(DEPARTMENT_A);
  assert.deepEqual(developers?.criteria[0], {
    id: 'c1',
    metricId: 'm2',
    kind: 'fixed',
    title: 'Criterion c1',
    description: '',
    position: 1,
    weight: 100,
    source: null,
    weights: null,
    projectId: null,
    version: 1,
  });
});
