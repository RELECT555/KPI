import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkForFinish, buildSheet, fixedItemId, isScoringLocked, itemsOf, managerPercent, missingForSubmit, progress, type ScoredRow, type SheetMetric } from './sheet.js';

const metric = (...criteria: SheetMetric['criteria'][number][]): SheetMetric => ({ id: 'm1', title: 'Quality', description: '', criteria });
const fixed = (id: string, weight: number) =>
  ({ id, metricId: 'm1', kind: 'fixed', title: id, description: '', weight, source: null, weights: null, projectId: null }) as const;
const manual = (id: string, source: 'free' | 'projects' = 'free') =>
  ({ id, metricId: 'm1', kind: 'manual', title: id, description: '', weight: null, source, weights: { s: 10, m: 15, l: 20 }, projectId: null }) as const;
const row = (id: string, criterionId: string, o: Partial<ScoredRow> = {}): ScoredRow => ({
  id, criterionId, position: 0, title: null, projectId: null, size: null, selfScore: null, managerScore: null, ...o,
});

test('fixedItemId: deterministic per (review, criterion), different otherwise, shaped like a uuid', () => {
  const a = fixedItemId('r1', 'c1');
  assert.equal(a, fixedItemId('r1', 'c1'));
  assert.notEqual(a, fixedItemId('r1', 'c2'));
  assert.notEqual(a, fixedItemId('r2', 'c1'));
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('a fixed criterion always has exactly one item, with an id even before its row exists', () => {
  const sheet = buildSheet('r1', [metric(fixed('c1', 60), fixed('c2', 40))], []);
  const items = itemsOf(sheet);
  assert.equal(items.length, 2);
  assert.equal(items[0]?.id, fixedItemId('r1', 'c1'));
  assert.deepEqual(items.map((i) => [i.weight, i.counted, i.row]), [[60, true, null], [40, true, null]]);
});

test('a manual position counts only with a name (or project) AND a size; its weight is the S/M/L of the criterion (business logic §4.2)', () => {
  const rows = [
    row('p1', 'c1', { position: 1, title: 'Done A', size: 'M', selfScore: 80 }),
    row('p2', 'c1', { position: 2, title: 'No size' }),
    row('p3', 'c1', { position: 3, title: '   ', size: 'L' }),
  ];
  const items = itemsOf(buildSheet('r1', [metric(manual('c1'))], rows));
  assert.deepEqual(items.map((i) => [i.id, i.counted, i.weight]), [['p1', true, 15], ['p2', false, 0], ['p3', false, 0]]);
  const byProject = itemsOf(buildSheet('r1', [metric(manual('c1', 'projects'))], [row('p1', 'c1', { projectId: 'pr', size: 'S' }), row('p2', 'c1', { title: 'ignored', size: 'S' })]));
  assert.deepEqual(byProject.map((i) => [i.counted, i.weight]), [[true, 10], [false, 0]]);
});

test('percent: Σ(weight × score) / Σ(weight), rounded to tenths only at the end (the example of §5: 91.4)', () => {
  const sheet = buildSheet<ScoredRow>('r1', [metric(fixed('c1', 15), fixed('c2', 20))], [row('i1', 'c1', { managerScore: 80 }), row('i2', 'c2', { managerScore: 100 })]);
  assert.equal(managerPercent(sheet), 91.4);
});

test('zero is a filled score: it counts as scored and pulls the percent down (INV-4)', () => {
  const sheet = buildSheet<ScoredRow>('r1', [metric(fixed('c1', 50), fixed('c2', 50))], [row('i1', 'c1', { managerScore: 0 }), row('i2', 'c2', { managerScore: 100 })]);
  assert.equal(managerPercent(sheet), 50);
  assert.deepEqual(progress(sheet), { scored: 2, total: 2 });
  assert.deepEqual(checkForFinish(sheet), { missing: [], empty: false });
});

test('nothing scored: no percent (null), not zero', () => {
  const sheet = buildSheet<ScoredRow>('r1', [metric(fixed('c1', 50))], []);
  assert.equal(managerPercent(sheet), null);
  assert.deepEqual(progress(sheet), { scored: 0, total: 1 });
});

test('finish check: names the items without a score; a sheet with nothing to score is empty', () => {
  const sheet = buildSheet<ScoredRow>('r1', [metric(fixed('c1', 50), fixed('c2', 50))], [row('i1', 'c1', { managerScore: 70 })]);
  assert.deepEqual(checkForFinish(sheet), { missing: [fixedItemId('r1', 'c2')], empty: false });
  assert.deepEqual(checkForFinish(buildSheet<ScoredRow>('r1', [metric(manual('c1'))], [])), { missing: [], empty: true });
});

test('submit check: every fixed criterion needs a self-score (0 is one); a manual criterion needs a complete, scored position', () => {
  const answered = buildSheet('r1', [metric(fixed('c1', 100))], [row('i1', 'c1', { selfScore: 0 })]);
  assert.deepEqual(missingForSubmit(answered), []);

  const sheet = buildSheet('r1', [metric(fixed('c1', 50), manual('c2'))], []);
  assert.deepEqual(missingForSubmit(sheet), [{ criterionId: 'c1', itemId: fixedItemId('r1', 'c1') }, { criterionId: 'c2' }]);

  const unfinished = buildSheet('r1', [metric(manual('c1'))], [row('p1', 'c1', { title: 'A', selfScore: 90 })]);
  assert.deepEqual(missingForSubmit(unfinished), [{ criterionId: 'c1', itemId: 'p1' }]);
  const done = buildSheet('r1', [metric(manual('c1'))], [row('p1', 'c1', { title: 'A', size: 'S', selfScore: 90 })]);
  assert.deepEqual(missingForSubmit(done), []);
});

test('scoring waits for the submission only when a manual criterion is assigned', () => {
  assert.equal(isScoringLocked([metric(fixed('c1', 100))], 'draft'), false);
  assert.equal(isScoringLocked([metric(fixed('c1', 50), manual('c2'))], 'draft'), true);
  assert.equal(isScoringLocked([metric(manual('c2'))], 'submitted'), false);
});
