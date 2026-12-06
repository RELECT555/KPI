import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scoreReview } from '@kpi/scoring';
import { buildSnapshot, FORMULA_VERSION, SnapshotInvariantError, type SnapshotInput, type SnapshotItemInput } from './snapshot.js';

const item = (overrides: Partial<SnapshotItemInput>): SnapshotItemInput => ({
  criterionId: 'c1',
  metricId: 'm1',
  criterionTitle: 'On time',
  kind: 'fixed',
  title: null,
  projectName: null,
  size: null,
  weight: 15,
  counted: true,
  selfScore: 70,
  managerScore: 80,
  ...overrides,
});

const input = (items: SnapshotItemInput[], extra: Partial<SnapshotInput> = {}): SnapshotInput => ({
  period: { title: 'Q1 2026', startsOn: '2026-01-01', endsOn: '2026-03-31' },
  publishedAt: new Date('2026-04-02T09:00:00.000Z'),
  metrics: [
    { id: 'm1', title: 'Quality', jobTitleIds: [], criteria: [{ id: 'c1', kind: 'fixed', title: 'On time', weight: 15, weights: null, source: null }] },
    { id: 'm2', title: 'Growth', jobTitleIds: ['jt1'], criteria: [] },
  ],
  reviews: [
    { reviewId: 'r1', employeeId: 'e1', jobTitleId: 'jt1', jobTitleName: 'Developer', selfComment: 'mine', managerComment: 'theirs', items },
  ],
  names: new Map([['e1', 'Ann']]),
  ...extra,
});

describe('buildSnapshot', () => {
  it('the total is the formula of @kpi/scoring over the manager scores (weights 15 and 20, scores 80 and 100 → 91.4)', () => {
    const snapshot = buildSnapshot(
      input([item({}), item({ criterionId: 'c2', criterionTitle: 'Quality', weight: 20, managerScore: 100 })]),
    );
    const payload = snapshot.employees[0]?.payload;
    assert.equal(payload?.total, 91.4);
    assert.equal(payload?.total, scoreReview([{ weight: 15, score: 80 }, { weight: 20, score: 100 }]));
    assert.equal(snapshot.formulaVersion, FORMULA_VERSION);
  });

  it('per metric: score, weight share and contribution; zero is a filled score', () => {
    const snapshot = buildSnapshot(
      input([
        item({ managerScore: 0, weight: 10 }),
        item({ criterionId: 'c2', metricId: 'm2', criterionTitle: 'Course', weight: 10, managerScore: 100 }),
      ]),
    );
    const payload = snapshot.employees[0]?.payload;
    assert.equal(payload?.total, 50);
    assert.deepEqual(payload?.perMetric, [
      { metricId: 'm1', title: 'Quality', score: 0, weightPercent: 50, contribution: 0 },
      { metricId: 'm2', title: 'Growth', score: 100, weightPercent: 50, contribution: 50 },
    ]);
  });

  it('an unfinished manual position is not part of the result; a counted one keeps its name, project and size', () => {
    const snapshot = buildSnapshot(
      input([
        item({ kind: 'manual', criterionId: 'c3', title: 'Release', size: 'M', weight: 15, managerScore: 90 }),
        item({ kind: 'manual', criterionId: 'c3', title: null, size: null, weight: 0, counted: false, managerScore: null }),
      ]),
    );
    const items = snapshot.employees[0]?.payload.items ?? [];
    assert.equal(items.length, 1);
    assert.deepEqual([items[0]?.title, items[0]?.size, items[0]?.managerScore], ['Release', 'M', 90]);
  });

  it('the quarter row freezes the roster (ordered by name), the metrics and the dates', () => {
    const snapshot = buildSnapshot(
      input([item({})], {
        reviews: [
          { reviewId: 'r2', employeeId: 'e2', jobTitleId: 'jt1', jobTitleName: 'Developer', selfComment: '', managerComment: '', items: [item({})] },
          { reviewId: 'r1', employeeId: 'e1', jobTitleId: 'jt1', jobTitleName: 'Developer', selfComment: '', managerComment: '', items: [item({})] },
        ],
        names: new Map([['e1', 'Ann'], ['e2', 'Zed']]),
      }),
    );
    assert.deepEqual(snapshot.quarter.participants.map((p) => p.name), ['Ann', 'Zed']);
    assert.equal(snapshot.quarter.period.publishedAt, '2026-04-02T09:00:00.000Z');
    assert.deepEqual(snapshot.quarter.metrics.map((m) => m.title), ['Quality', 'Growth']);
  });

  it('the quarter row keeps only what a snapshot is made of, whatever extra the DTOs of other modules carry', () => {
    const metric = { id: 'm1', title: 'Quality', jobTitleIds: [], version: 7, departmentId: 'd1', criteria: [{ id: 'c1', kind: 'fixed' as const, title: 'On time', weight: 15, weights: null, source: null, version: 3, position: 0 }] };
    const snapshot = buildSnapshot(input([item({})], { metrics: [metric] }));
    assert.deepEqual(Object.keys(snapshot.quarter.metrics[0] ?? {}).sort(), ['criteria', 'id', 'jobTitleIds', 'title']);
    assert.deepEqual(Object.keys(snapshot.quarter.metrics[0]?.criteria[0] ?? {}).sort(), ['id', 'kind', 'source', 'title', 'weight', 'weights']);
  });

  it('a counted item without a manager score, or nothing to score, is an invariant violation, not a result', () => {
    assert.throws(() => buildSnapshot(input([item({ managerScore: null })])), SnapshotInvariantError);
    assert.throws(() => buildSnapshot(input([])), SnapshotInvariantError);
  });
});
