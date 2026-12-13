import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counterIds, DEPARTMENT_A, fixedClock } from '../../../../platform/extensions/testing/index.js';
import { makeDepartmentDefaults } from './department-defaults.js';
import { fakeJobTitleRepository, fakeWeightRepository } from '../repository-fake.js';

test('a new department gets the weights S/M/L (10/15/20) and the three starting titles', async () => {
  const weights: unknown[] = [];
  const titles: string[] = [];
  const listener = makeDepartmentDefaults({
    weights: fakeWeightRepository({ insertMany: async (items) => void weights.push(...items.map((i) => [i.name, i.percent])) }),
    jobTitles: fakeJobTitleRepository({ insertMany: async (items) => void titles.push(...items.map((i) => i.name)) }),
    clock: fixedClock(),
    ids: counterIds(),
  });
  await listener.onCreatedInTx(undefined as never, { id: DEPARTMENT_A });
  assert.deepEqual(weights, [['S', 10], ['M', 15], ['L', 20]]);
  assert.deepEqual(titles, ['Разработчик', 'Аналитик', 'Дизайнер']);
});
