import { expect, test } from '@rstest/core';
import type { OwnReview } from '@/entities/review';
import { countMissing, draftFromReview, hasInvalidScore, inputFromDraft, isDirty, newManualItem, parseScore, previewSelfScore } from './draft';

const review: OwnReview = {
  id: 'r1',
  periodId: 'p1',
  status: 'draft',
  periodStatus: 'active',
  version: 3,
  returnReason: null,
  selfComment: '',
  metrics: [
    {
      id: 'm1',
      title: 'Качество',
      description: '',
      criteria: [
        { id: 'c1', kind: 'fixed', title: 'Баги', description: '', weight: 15, projectName: null, item: { id: 'i1', title: null, projectId: null, weightId: null, weight: null, addedBy: 'employee', selfScore: null } },
        { id: 'c2', kind: 'fixed', title: 'Сроки', description: '', weight: 20, projectName: null, item: { id: 'i2', title: null, projectId: null, weightId: null, weight: null, addedBy: 'employee', selfScore: null } },
      ],
    },
    {
      id: 'm2',
      title: 'Проекты',
      description: '',
      criteria: [{ id: 'c3', kind: 'manual', title: 'Работы', description: '', source: 'free', items: [] }],
    },
  ],
};

test('a zero is a filled score, an empty string is not', () => {
  expect(parseScore('0')).toBe(0);
  expect(parseScore('')).toBeUndefined();
  expect(parseScore('  ')).toBeUndefined();
  expect(parseScore('100')).toBe(100);
  expect(parseScore('101')).toBeNull();
  expect(parseScore('-1')).toBeNull();
  expect(parseScore('abc')).toBeNull();
  expect(parseScore('7,5')).toBe(7.5);
});

test('the preview uses the scoring formula: weights 15 and 20, scores 80 and 100 give 32', () => {
  const draft = draftFromReview(review);
  draft.items[0]!.score = '80';
  draft.items[1]!.score = '100';
  expect(previewSelfScore(review, draft)).toBe(32);
});

test('a zero score counts in the preview', () => {
  const draft = draftFromReview(review);
  draft.items[0]!.score = '0';
  draft.items[1]!.score = '100';
  // (15·0 + 20·100) / 100 = 20
  expect(previewSelfScore(review, draft)).toBe(20);
});

test('nothing scored gives no preview', () => {
  expect(previewSelfScore(review, draftFromReview(review))).toBeUndefined();
});

test('a manual position weighs by the percent it copied and counts only when named and weighed', () => {
  const draft = draftFromReview(review);
  draft.items[0]!.score = '50';
  const half = newManualItem('c3');
  half.title = 'Релиз';
  half.score = '100';
  draft.items.push(half); // no weight: weight 0, does not move the result
  expect(previewSelfScore(review, draft)).toBe(7.5);
  half.weightId = 'w3';
  half.weight = 20;
  expect(previewSelfScore(review, draft)).toBe(27.5); // (15·50 + 20·100) / 100
});

test('missing counts unscored fixed criteria and every incomplete position; a manual criterion with no position blocks nothing', () => {
  const draft = draftFromReview(review);
  expect(countMissing(review, draft)).toBe(2);
  draft.items[0]!.score = '0';
  draft.items[1]!.score = '90';
  expect(countMissing(review, draft)).toBe(0);
  const item = newManualItem('c3');
  draft.items.push(item);
  expect(countMissing(review, draft)).toBe(1);
  item.title = 'Релиз';
  item.weightId = 'w2';
  item.weight = 15;
  item.score = '70';
  expect(countMissing(review, draft)).toBe(0);
});

test('dirty compares input with the server value; trimmed text is not a change', () => {
  const draft = draftFromReview(review);
  expect(isDirty(draft, review)).toBe(false);
  draft.comment = 'Готово';
  expect(isDirty(draft, review)).toBe(true);
  draft.comment = '';
  draft.items[0]!.score = '0';
  expect(isDirty(draft, review)).toBe(true);
});

test('the save body maps empty text to null and keeps zero', () => {
  const draft = draftFromReview(review);
  draft.items[0]!.score = '0';
  draft.items[1]!.score = '';
  const body = inputFromDraft(draft);
  expect(body.items[0]?.selfScore).toBe(0);
  expect(body.items[1]?.selfScore).toBeNull();
  expect(body.items[0]?.title).toBeNull();
});

test('an out-of-range score marks the draft invalid', () => {
  const draft = draftFromReview(review);
  expect(hasInvalidScore(draft)).toBe(false);
  draft.items[0]!.score = '150';
  expect(hasInvalidScore(draft)).toBe(true);
});
