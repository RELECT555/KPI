import { expect, test } from '@rstest/core';
import { draftOf, filledCount, hasIncompletePosition, isDirty, itemsOf, metricsOf, parseScore, previewPercent, toPatch, type Draft } from './draft';
import type { ManagerReview, ReviewItem } from '@/entities/manager-review';

const item = (id: string, weight: number, managerScore: number | null): ReviewItem => ({
  id,
  criterionId: `c-${id}`,
  criterionTitle: 'Критерий',
  kind: 'fixed',
  title: `Позиция ${id}`,
  projectId: null,
  projectName: null,
  weightId: null,
  weight,
  addedBy: 'employee',
  selfScore: null,
  managerScore,
});

const draft = (scores: Record<string, string>, comment = '', positions: Draft['positions'] = []): Draft => ({ scores, comment, positions });

const review = (items: ReviewItem[], comment = ''): ManagerReview => ({
  id: 'r1',
  periodId: 'p1',
  employeeId: 'e1',
  employee: { id: 'e1', displayName: 'Алексей', jobTitle: { id: 'j', name: 'Разработчик' }, version: 1 },
  status: 'submitted',
  version: 3,
  periodStatus: 'active',
  metricsEditable: false,
  selfComment: '',
  managerComment: comment,
  returnComment: null,
  metrics: [{ id: 'm1', title: 'Качество', container: null, items }],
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

test('preview: weights 15 and 20, scores 80 and 100 give 32', () => {
  const r = review([item('a', 15, null), item('b', 20, null)]);
  expect(previewPercent(r, draft({ a: '80', b: '100' }))).toBe(32);
});

test('preview: a zero score drags the result down, it is not skipped', () => {
  const r = review([item('a', 15, null), item('b', 15, null)]);
  expect(previewPercent(r, draft({ a: '80', b: '0' }))).toBe(12);
  expect(filledCount(r, draft({ a: '80', b: '0' }))).toBe(2);
});

test('preview: nothing scored is undefined, not 0', () => {
  const r = review([item('a', 15, null)]);
  expect(previewPercent(r, draft({ a: '' }))).toBeUndefined();
});

test('dirty compares with the server values', () => {
  const r = review([item('a', 15, 80)], 'ok');
  expect(isDirty(r, draftOf(r))).toBe(false);
  expect(isDirty(r, draft({ a: '81' }, 'ok'))).toBe(true);
  expect(isDirty(r, draft({ a: '80' }, 'changed'))).toBe(true);
});

test('patch sends null for a cleared score and 0 for zero', () => {
  const r = review([item('a', 15, 80), item('b', 15, null)]);
  const patch = toPatch(r, draft({ a: '', b: '0' }, 'c'));
  expect(patch).toEqual({
    reviewId: 'r1',
    version: 3,
    managerComment: 'c',
    scores: [
      { itemId: 'a', score: null },
      { itemId: 'b', score: 0 },
    ],
    positions: [],
  });
});

// --- the manager's own positions -----------------------------------------------------------------------

const withContainer = (items: ReviewItem[]): ManagerReview => ({
  ...review(items),
  metrics: [{ id: 'm1', title: 'Качество', container: { criterionId: 'cm', source: 'free' }, items }],
});
const own = (id: string, weight: number, over: Partial<ReviewItem> = {}): ReviewItem => ({
  ...item(id, weight, null),
  criterionId: 'cm',
  kind: 'manual',
  title: 'Релиз',
  weightId: 'w2',
  addedBy: 'manager',
  ...over,
});
const position = (id: string, over: Partial<Draft['positions'][number]> = {}): Draft['positions'][number] => ({
  id,
  criterionId: 'cm',
  title: 'Релиз',
  projectId: null,
  weightId: 'w2',
  weight: 15,
  ...over,
});

test('the draft starts with the manager\'s saved positions and not with the employee\'s', () => {
  const r = withContainer([own('p', 15), own('e', 10, { addedBy: 'employee' })]);
  expect(draftOf(r).positions.map((p) => p.id)).toEqual(['p']);
});

test('a new position counts in the sheet with the percent it copied; a half-written one weighs nothing', () => {
  const r = withContainer([item('a', 20, null)]);
  const d = draft({ a: '100', n: '50' }, '', [position('n')]);
  expect(itemsOf(r, d).map((i) => [i.id, i.weight])).toEqual([['a', 20], ['n', 15]]);
  expect(metricsOf(r, d)[0]?.items.at(-1)).toMatchObject({ addedBy: 'manager', title: 'Релиз' });
  expect(previewPercent(r, d)).toBeCloseTo((20 * 100 + 15 * 50) / 100);
  const half = draft({ a: '100', n: '50' }, '', [position('n', { weightId: null, weight: null })]);
  expect(itemsOf(r, half).find((i) => i.id === 'n')?.weight).toBe(0);
  expect(hasIncompletePosition(r, half)).toBe(true);
  expect(hasIncompletePosition(r, d)).toBe(false);
});

test('adding, changing or removing a position makes the draft dirty; the save body carries the full set of them', () => {
  const r = withContainer([own('p', 15)]);
  expect(isDirty(r, draftOf(r))).toBe(false);
  const added = { ...draftOf(r), positions: [...draftOf(r).positions, position('n')] };
  expect(isDirty(r, added)).toBe(true);
  expect(isDirty(r, { ...draftOf(r), positions: [] })).toBe(true);
  const renamed = { ...draftOf(r), positions: draftOf(r).positions.map((p) => ({ ...p, title: 'Другое' })) };
  expect(isDirty(r, renamed)).toBe(true);

  const patch = toPatch(r, { ...added, scores: { ...added.scores, n: '70' } });
  expect(patch.positions).toEqual([
    { id: 'p', criterionId: 'cm', title: 'Релиз', projectId: null, weightId: 'w2' },
    { id: 'n', criterionId: 'cm', title: 'Релиз', projectId: null, weightId: 'w2' },
  ]);
  expect(patch.scores.map((s) => s.itemId)).toEqual(['p', 'n']);
  // A removed position leaves the list, and its score with it.
  expect(toPatch(r, { ...draftOf(r), positions: [] }).scores).toEqual([]);
});
