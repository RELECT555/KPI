import { expect, test } from '@rstest/core';
import { draftOf, filledCount, isDirty, parseScore, previewPercent, toPatch } from './draft';
import type { ManagerReview, ReviewItem } from '@/entities/manager-review';

const item = (id: string, weight: number, managerScore: number | null): ReviewItem => ({
  id,
  criterionId: `c-${id}`,
  criterionTitle: 'Критерий',
  kind: 'fixed',
  title: `Позиция ${id}`,
  projectName: null,
  size: null,
  weight,
  selfScore: null,
  managerScore,
});

const review = (items: ReviewItem[], comment = ''): ManagerReview => ({
  id: 'r1',
  periodId: 'p1',
  employeeId: 'e1',
  employee: { id: 'e1', displayName: 'Алексей', jobTitle: { id: 'j', name: 'Разработчик' }, version: 1 },
  status: 'submitted',
  version: 3,
  periodStatus: 'active',
  scoringLocked: null,
  selfComment: '',
  managerComment: comment,
  returnComment: null,
  metrics: [{ id: 'm1', title: 'Качество', items }],
  percent: null,
});

test('zero is a filled score, an empty field is not', () => {
  expect(parseScore('0')).toEqual({ kind: 'ok', value: 0 });
  expect(parseScore('')).toEqual({ kind: 'empty' });
  expect(parseScore('  ')).toEqual({ kind: 'empty' });
  expect(parseScore('101')).toEqual({ kind: 'invalid' });
  expect(parseScore('-1')).toEqual({ kind: 'invalid' });
  expect(parseScore('abc')).toEqual({ kind: 'invalid' });
  expect(parseScore('72,5')).toEqual({ kind: 'ok', value: 72.5 });
});

test('preview: weights 15 and 20, scores 80 and 100 give 91.4', () => {
  const r = review([item('a', 15, null), item('b', 20, null)]);
  expect(previewPercent(r, { scores: { a: '80', b: '100' }, comment: '' })).toBe(91.4);
});

test('preview: a zero score drags the result down, it is not skipped', () => {
  const r = review([item('a', 15, null), item('b', 15, null)]);
  expect(previewPercent(r, { scores: { a: '80', b: '0' }, comment: '' })).toBe(40);
  expect(filledCount(r, { scores: { a: '80', b: '0' }, comment: '' })).toBe(2);
});

test('preview: nothing scored is undefined, not 0', () => {
  const r = review([item('a', 15, null)]);
  expect(previewPercent(r, { scores: { a: '' }, comment: '' })).toBeUndefined();
});

test('dirty compares with the server values', () => {
  const r = review([item('a', 15, 80)], 'ok');
  expect(isDirty(r, draftOf(r))).toBe(false);
  expect(isDirty(r, { scores: { a: '81' }, comment: 'ok' })).toBe(true);
  expect(isDirty(r, { scores: { a: '80' }, comment: 'changed' })).toBe(true);
});

test('patch sends null for a cleared score and 0 for zero', () => {
  const r = review([item('a', 15, 80), item('b', 15, null)]);
  const patch = toPatch(r, { scores: { a: '', b: '0' }, comment: 'c' });
  expect(patch).toEqual({
    reviewId: 'r1',
    version: 3,
    managerComment: 'c',
    scores: [
      { itemId: 'a', score: null },
      { itemId: 'b', score: 0 },
    ],
  });
});
