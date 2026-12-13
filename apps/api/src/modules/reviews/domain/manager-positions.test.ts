import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planManagerPositions, type PositionInput } from './manager-positions.js';
import type { ScoredRow, SheetMetric } from './sheet.js';

const metrics: SheetMetric[] = [
  {
    id: 'm1',
    title: 'Quality',
    description: '',
    criteria: [
      { id: 'cf', metricId: 'm1', kind: 'fixed', title: 'F', description: '', weight: 50, source: null, projectId: null },
      { id: 'cm', metricId: 'm1', kind: 'manual', title: 'M', description: '', weight: null, source: 'free', projectId: null },
      { id: 'cp', metricId: 'm1', kind: 'manual', title: 'P', description: '', weight: null, source: 'projects', projectId: null },
    ],
  },
];
const position = (o: Partial<PositionInput> & { id: string; criterionId: string }): PositionInput => ({
  title: null, projectId: null, weightId: null, ...o,
});
const row = (id: string, criterionId: string, o: Partial<ScoredRow> = {}): ScoredRow => ({
  id, criterionId, position: 1, title: null, projectId: null, weightId: null, weight: null, addedBy: 'manager', selfScore: null, managerScore: null, ...o,
});
const percents = new Map([['w-s', 10], ['w-m', 15]]);
const plan = (existing: ScoredRow[], positions: PositionInput[]) => planManagerPositions(metrics, existing, positions, percents);
const rule = (res: ReturnType<typeof plan>) => {
  assert.ok(!res.ok);
  return (res.error.context as { rule?: string }).rule ?? res.error.code;
};

test('a new position is written as the manager\'s, with the percent of its weight copied', () => {
  const res = plan([], [position({ id: 'a', criterionId: 'cm', title: ' Release ', weightId: 'w-m' })]);
  assert.ok(res.ok);
  assert.deepEqual(res.value.upserts, [
    { id: 'a', criterionId: 'cm', kind: 'manual', position: 1, title: 'Release', projectId: null, weightId: 'w-m', weight: 15, addedBy: 'manager', selfScore: null, managerScore: null },
  ]);
});

test('the list is the full set of the manager\'s positions: the missing ones go, the employee\'s never do', () => {
  const existing = [row('old', 'cm'), row('theirs', 'cm', { addedBy: 'employee', title: 'Mine' })];
  const res = plan(existing, []);
  assert.ok(res.ok);
  assert.deepEqual(res.value.deleteIds, ['old']);
});

test('an edited position keeps both scores and its place; a new one goes after the last', () => {
  const existing = [row('a', 'cm', { position: 3, title: 'x', weightId: 'w-s', weight: 8, selfScore: 70, managerScore: 90 })];
  const res = plan(existing, [position({ id: 'a', criterionId: 'cm', title: 'y', weightId: 'w-s' }), position({ id: 'b', criterionId: 'cm', title: 'z' })]);
  assert.ok(res.ok);
  const [a, b] = res.value.upserts;
  assert.deepEqual([a?.position, a?.weight, a?.selfScore, a?.managerScore], [3, 8, 70, 90]);
  assert.equal(b?.position, 4);
});

test('refused: a fixed criterion, an id of the employee, a repeated project (the employee\'s too), a weight outside the dictionary', () => {
  assert.equal(rule(plan([], [position({ id: 'a', criterionId: 'cf' })])), 'fixed_shape');
  assert.equal(rule(plan([row('e', 'cm', { addedBy: 'employee' })], [position({ id: 'e', criterionId: 'cm' })])), 'id_taken');
  assert.equal(rule(plan([row('e', 'cp', { addedBy: 'employee', projectId: 'pr' })], [position({ id: 'a', criterionId: 'cp', projectId: 'pr' })])), 'duplicate_project');
  assert.equal(rule(plan([], [position({ id: 'a', criterionId: 'cm', weightId: 'nope' })])), 'weight_unknown');
  assert.equal(rule(plan([], [position({ id: 'a', criterionId: 'cm', projectId: 'pr' })])), 'project_not_allowed');
  assert.equal(rule(plan([], [position({ id: 'a', criterionId: 'cp', title: 'x' })])), 'title_not_allowed');
  assert.equal(rule(plan([], [position({ id: 'a', criterionId: 'elsewhere' })])), 'review.criterion_not_assigned');
});
