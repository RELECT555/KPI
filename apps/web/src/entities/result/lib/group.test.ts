import { expect, test } from '@rstest/core';
import { formatFixed, formatNumber, formatPercent } from './format';
import { groupByMetric, itemLabel } from './group';
import type { ResultItem } from '../model/types';

const item = (patch: Partial<ResultItem>): ResultItem => ({
  criterionId: 'c1',
  metricId: 'm1',
  criterionTitle: 'Критерий',
  kind: 'fixed',
  title: null,
  projectName: null,
  size: null,
  weight: 10,
  selfScore: null,
  managerScore: 0,
  ...patch,
});

test('items are grouped under their metrics in the order of the response', () => {
  const groups = groupByMetric({
    perMetric: [
      { metricId: 'm2', title: 'Б', score: 80, weightPercent: 40, contribution: 32 },
      { metricId: 'm1', title: 'А', score: 100, weightPercent: 60, contribution: 60 },
    ],
    items: [item({ metricId: 'm1', criterionId: 'a' }), item({ metricId: 'm2', criterionId: 'b' }), item({ metricId: 'm1', criterionId: 'c' })],
  });
  expect(groups.map((g) => g.metric.metricId)).toEqual(['m2', 'm1']);
  expect(groups[1]?.items.map((i) => i.criterionId)).toEqual(['a', 'c']);
});

test('an item of a metric absent from the response is not drawn', () => {
  const groups = groupByMetric({ perMetric: [], items: [item({})] });
  expect(groups).toEqual([]);
});

test('the label prefers the position name, then the project, then the criterion', () => {
  expect(itemLabel(item({ title: 'Релиз', projectName: 'Альфа' }))).toBe('Релиз');
  expect(itemLabel(item({ projectName: 'Альфа' }))).toBe('Альфа');
  expect(itemLabel(item({}))).toBe('Критерий');
});

test('a percent has one decimal in the locale format; zero stays a zero', () => {
  expect(formatPercent(91.4, 'ru')).toBe('91,4%');
  expect(formatPercent(80, 'en')).toBe('80.0%');
  expect(formatNumber(0, 'ru')).toBe('0');
  expect(formatFixed(12, 'ru')).toBe('12,0');
});
