import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planSelfSave, type SelfItemInput } from './self-save.js';
import { fixedItemId, type ScoredRow, type SheetMetric } from './sheet.js';

const metrics: SheetMetric[] = [
  {
    id: 'm1',
    title: 'Quality',
    description: '',
    criteria: [
      { id: 'cf', metricId: 'm1', kind: 'fixed', title: 'F', description: '', weight: 50, source: null, weights: null, projectId: null },
      { id: 'cm', metricId: 'm1', kind: 'manual', title: 'M', description: '', weight: null, source: 'free', weights: { s: 10, m: 15, l: 20 }, projectId: null },
      { id: 'cp', metricId: 'm1', kind: 'manual', title: 'P', description: '', weight: null, source: 'projects', weights: { s: 10, m: 15, l: 20 }, projectId: null },
    ],
  },
];
const item = (o: Partial<SelfItemInput> & { id: string; criterionId: string }): SelfItemInput => ({
  title: null, projectId: null, size: null, selfScore: null, ...o,
});
const row = (id: string, criterionId: string, o: Partial<ScoredRow> = {}): ScoredRow => ({
  id, criterionId, position: 0, title: null, projectId: null, size: null, selfScore: null, managerScore: null, ...o,
});
const plan = (existing: ScoredRow[], items: SelfItemInput[]) => planSelfSave('r1', metrics, existing, items);

test('an incomplete draft is accepted: a position without a size, a fixed criterion without a score', () => {
  const res = plan([], [item({ id: 'p1', criterionId: 'cm', title: 'Work' }), item({ id: 'x', criterionId: 'cf' })]);
  assert.ok(res.ok);
  assert.equal(res.value.upserts.length, 2);
});

test('a fixed criterion is stored under the id the server derives, not the one the client sent', () => {
  const res = plan([], [item({ id: 'client-made', criterionId: 'cf', selfScore: 0 })]);
  assert.ok(res.ok);
  assert.equal(res.value.upserts[0]?.id, fixedItemId('r1', 'cf'));
  assert.equal(res.value.upserts[0]?.selfScore, 0, 'zero is a score, not an absence');
});

test('the manager score survives an employee save (it is not the employee\'s to touch)', () => {
  const stored = row(fixedItemId('r1', 'cf'), 'cf', { selfScore: 10, managerScore: 77 });
  const res = plan([stored], [item({ id: 'x', criterionId: 'cf', selfScore: 90 })]);
  assert.ok(res.ok);
  assert.equal(res.value.upserts[0]?.managerScore, 77);
});

test('positions missing from the body are deleted; a fixed row keeps the manager score and loses only the self-score', () => {
  const kept = row(fixedItemId('r1', 'cf'), 'cf', { selfScore: 10, managerScore: 60 });
  const res = plan([kept, row('old', 'cm', { title: 'gone' })], []);
  assert.ok(res.ok);
  assert.deepEqual(res.value.deleteIds, ['old']);
  assert.equal(res.value.upserts[0]?.selfScore, null);
  assert.equal(res.value.upserts[0]?.managerScore, 60);
  const bare = plan([row(fixedItemId('r1', 'cf'), 'cf', { selfScore: 10 })], []);
  assert.ok(bare.ok);
  assert.deepEqual(bare.value.deleteIds, [fixedItemId('r1', 'cf')]);
});

test('a criterion that is not assigned: review.criterion_not_assigned', () => {
  const res = plan([], [item({ id: 'p1', criterionId: 'elsewhere' })]);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.criterion_not_assigned');
});

test('review.item_invalid: a repeated project, a project on a free-text criterion, a name on a project criterion, a size on a fixed one, a repeated id', () => {
  const rule = (items: SelfItemInput[]) => {
    const res = plan([], items);
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'review.item_invalid');
    return (res.error.context as { rule: string }).rule;
  };
  assert.equal(rule([item({ id: 'a', criterionId: 'cp', projectId: 'pr' }), item({ id: 'b', criterionId: 'cp', projectId: 'pr' })]), 'duplicate_project');
  assert.equal(rule([item({ id: 'a', criterionId: 'cm', projectId: 'pr' })]), 'project_not_allowed');
  assert.equal(rule([item({ id: 'a', criterionId: 'cp', title: 'x' })]), 'title_not_allowed');
  assert.equal(rule([item({ id: 'a', criterionId: 'cf', size: 'S' })]), 'fixed_shape');
  assert.equal(rule([item({ id: 'a', criterionId: 'cm' }), item({ id: 'a', criterionId: 'cm' })]), 'duplicate_id');
  assert.equal(rule([item({ id: 'a', criterionId: 'cf' }), item({ id: 'b', criterionId: 'cf' })]), 'duplicate_criterion');
});

test('the same project under two DIFFERENT criteria is fine; scores outside 0–100 are validation.invalid', () => {
  const twice = plan([], [item({ id: 'a', criterionId: 'cp', projectId: 'pr' })]);
  assert.ok(twice.ok);
  assert.deepEqual(twice.value.projectIds, ['pr']);
  for (const selfScore of [-1, 100.5, Number.NaN]) {
    const res = plan([], [item({ id: 'a', criterionId: 'cf', selfScore })]);
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'validation.invalid');
  }
});

test('positions are numbered in the order of the body, per criterion', () => {
  const res = plan([], [item({ id: 'a', criterionId: 'cm' }), item({ id: 'b', criterionId: 'cp' }), item({ id: 'c', criterionId: 'cm' })]);
  assert.ok(res.ok);
  assert.deepEqual(res.value.upserts.map((u) => [u.id, u.position]), [['a', 1], ['b', 1], ['c', 2]]);
});
