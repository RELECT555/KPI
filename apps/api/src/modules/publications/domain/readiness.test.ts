import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkReadiness, type ReadinessEmployee, type ReadinessInput, type ReadinessMetric } from './readiness.js';

const employee = (name: string, overrides: Partial<ReadinessEmployee> = {}): ReadinessEmployee => ({
  employeeId: `id-${name}`,
  displayName: name,
  status: 'reviewed',
  hasAssignedMetrics: true,
  hasManualCriterion: false,
  scoresComplete: true,
  selfComplete: false,
  ...overrides,
});
const fixed = (weight: number, title = 'Criterion') => ({ title, kind: 'fixed' as const, weight });
const metric = (...criteria: ReadinessMetric['criteria'][number][]): ReadinessMetric => ({ title: 'Quality', criteria });
const ready = (): ReadinessInput => ({ employees: [employee('Ann')], metrics: [metric(fixed(60), fixed(40))] });

describe('checkReadiness: the first reason by order', () => {
  it('a complete quarter is ready — a fixed-only employee needs no self-assessment', () => {
    assert.deepEqual(checkReadiness(ready()), { ready: true });
  });

  it('1 no_employees comes before everything', () => {
    assert.deepEqual(checkReadiness({ employees: [], metrics: [] }), { ready: false, reason: 'no_employees' });
  });

  it('2 no_metrics', () => {
    assert.deepEqual(checkReadiness({ ...ready(), metrics: [] }), { ready: false, reason: 'no_metrics', action: 'metrics' });
  });

  it('3 metric_title_empty: a blank metric title or a blank criterion title', () => {
    const blankMetric: ReadinessMetric = { title: '  ', criteria: [fixed(100)] };
    assert.equal((checkReadiness({ ...ready(), metrics: [blankMetric] }) as { reason: string }).reason, 'metric_title_empty');
    const blankCriterion = metric(fixed(100, ' '));
    assert.equal((checkReadiness({ ...ready(), metrics: [blankCriterion] }) as { reason: string }).reason, 'metric_title_empty');
  });

  it('weights are normalised, so no total is required: fixed weights that do not add up to 100 are ready (Q-K2)', () => {
    for (const weights of [[60, 30], [10, 15, 20], [100, 100], [33.33, 33.33, 33.33]]) {
      const res = checkReadiness({ ...ready(), metrics: [metric(...weights.map((w) => fixed(w)))] });
      assert.deepEqual(res, { ready: true }, weights.join('+'));
    }
  });

  it('a manual criterion changes nothing about weights either', () => {
    const mixed = metric(fixed(10), { title: 'Own work', kind: 'manual', weight: null });
    const res = checkReadiness({ employees: [employee('Ann', { hasManualCriterion: true, selfComplete: true })], metrics: [mixed] });
    assert.deepEqual(res, { ready: true });
  });

  it('5 employee_without_metrics names the first such employee', () => {
    const res = checkReadiness({
      ...ready(),
      employees: [employee('Ann'), employee('Bob', { hasAssignedMetrics: false }), employee('Cy', { hasAssignedMetrics: false })],
    });
    assert.deepEqual(res, { ready: false, reason: 'employee_without_metrics', action: 'metrics', employeeId: 'id-Bob', employeeName: 'Bob' });
  });

  it('6 review_not_reviewed: draft and submitted both stop it', () => {
    for (const status of ['draft', 'submitted'] as const) {
      const res = checkReadiness({ ...ready(), employees: [employee('Ann'), employee('Bob', { status })] });
      assert.deepEqual(res, { ready: false, reason: 'review_not_reviewed', action: 'review', employeeId: 'id-Bob', employeeName: 'Bob' });
    }
  });

  it('7 scores_incomplete: a missing manager score', () => {
    const res = checkReadiness({ ...ready(), employees: [employee('Ann', { scoresComplete: false })] });
    assert.deepEqual(res, { ready: false, reason: 'scores_incomplete', action: 'review', employeeId: 'id-Ann', employeeName: 'Ann' });
  });

  it('7 scores_incomplete: with a manual criterion the self-assessment must be complete too', () => {
    const mixed = metric(fixed(10), { title: 'Own work', kind: 'manual', weight: null });
    const res = checkReadiness({ employees: [employee('Ann', { hasManualCriterion: true, selfComplete: false })], metrics: [mixed] });
    assert.equal((res as { reason: string }).reason, 'scores_incomplete');
  });

  it('the order holds across employees: rule 5 for anyone beats rule 6 for someone earlier', () => {
    const res = checkReadiness({
      ...ready(),
      employees: [employee('Ann', { status: 'draft' }), employee('Bob', { hasAssignedMetrics: false })],
    });
    assert.equal((res as { reason: string }).reason, 'employee_without_metrics');
  });
});
