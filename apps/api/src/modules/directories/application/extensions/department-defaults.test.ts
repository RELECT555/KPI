import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counterIds, DEPARTMENT_A, fixedClock } from '../../../../platform/extensions/testing/index.js';
import { makeDepartmentDefaults } from './department-defaults.js';
import { fakeJobTitleRepository, fakeWeightScaleRepository } from '../repository-fake.js';

test('a new department gets the scale 10/15/20 and the three starting titles', async () => {
  const scales: unknown[] = [];
  const titles: string[] = [];
  const listener = makeDepartmentDefaults({
    weightScales: fakeWeightScaleRepository({ insert: async (i) => void scales.push(i.weights) }),
    jobTitles: fakeJobTitleRepository({ insertMany: async (items) => void titles.push(...items.map((i) => i.name)) }),
    clock: fixedClock(),
    ids: counterIds(),
  });
  await listener.onCreatedInTx(undefined as never, { id: DEPARTMENT_A });
  assert.deepEqual(scales, [{ s: 10, m: 15, l: 20 }]);
  assert.deepEqual(titles, ['Разработчик', 'Аналитик', 'Дизайнер']);
});
