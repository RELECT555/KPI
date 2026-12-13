import { expect, test } from '@rstest/core';
import type { FixedCriterion, ManualCriterion, ReviewItem } from '../model/types';
import { isCriterionFilled, selfProgress } from './progress';

const item = (over: Partial<ReviewItem> = {}): ReviewItem => ({ id: 'i', title: 'Портал', projectId: null, weightId: 'w2', weight: 15, addedBy: 'employee', selfScore: 80, ...over });
const fixed = (selfScore: number | null): FixedCriterion => ({
  id: 'f', title: 'Код', description: '', kind: 'fixed', weight: 10, projectName: null, item: item({ selfScore }),
});
const manual = (items: ReviewItem[], source: 'free' | 'projects' = 'free'): ManualCriterion => ({
  id: 'm', title: 'Проекты', description: '', kind: 'manual', source, items,
});

test('zero is a filled score, null is not', () => {
  expect(isCriterionFilled(fixed(0))).toBe(true);
  expect(isCriterionFilled(fixed(null))).toBe(false);
});

test('a manual criterion needs a position, and every position complete', () => {
  expect(isCriterionFilled(manual([]))).toBe(false);
  expect(isCriterionFilled(manual([item()]))).toBe(true);
  expect(isCriterionFilled(manual([item(), item({ weightId: null, weight: null })]))).toBe(false);
  expect(isCriterionFilled(manual([item({ title: ' ' })]))).toBe(false);
  expect(isCriterionFilled(manual([item()], 'projects'))).toBe(false);
  expect(isCriterionFilled(manual([item({ title: null, projectId: 'p' })], 'projects'))).toBe(true);
});

test('counts criteria across metrics', () => {
  expect(selfProgress([{ criteria: [fixed(10), fixed(null)] }, { criteria: [manual([item()])] }])).toEqual({ filled: 2, total: 3 });
  expect(selfProgress([])).toEqual({ filled: 0, total: 0 });
});
