import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brand, type ProjectId } from '../../../shared/ids/index.js';
import { buildCriterion, diffCriterion, patchCriterion, validateWeight, type CriterionFields } from './criterion.js';

const scale = { s: 10, m: 15, l: 20 };
const fixed: CriterionFields = { kind: 'fixed', title: 'Speed', description: '', weight: 40, projectId: null };
const manual: CriterionFields = { kind: 'manual', title: 'Work', description: '', source: 'free', weights: scale };

test('weights: 1–100 with at most three decimals; zero and 101 are out', () => {
  for (const ok of [1, 100, 33.333, 12.5]) assert.ok(validateWeight(ok).ok, String(ok));
  for (const [bad, rule] of [[0, 'range'], [0.999, 'range'], [100.001, 'range'], [Number.NaN, 'range'], [10.1234, 'precision']] as const) {
    const res = validateWeight(bad);
    assert.ok(!res.ok, String(bad));
    assert.deepEqual(res.error.context, { field: 'weight', rule });
  }
});

test('a new fixed criterion needs a title and a valid weight; a manual one carries the scale copy', () => {
  const made = buildCriterion({ kind: 'fixed', title: '  Speed ', description: ' x ', weight: 25, projectId: null });
  assert.ok(made.ok);
  assert.deepEqual(made.value, { kind: 'fixed', title: 'Speed', description: 'x', weight: 25, projectId: null });

  const empty = buildCriterion({ kind: 'fixed', title: '   ', description: '', weight: 25, projectId: null });
  assert.ok(!empty.ok);
  assert.deepEqual(empty.error.context, { field: 'title', rule: 'required' });
  const heavy = buildCriterion({ kind: 'fixed', title: 'x', description: '', weight: 120, projectId: null });
  assert.ok(!heavy.ok);

  const m = buildCriterion({ kind: 'manual', title: 'Work', description: '', source: 'projects', weights: scale });
  assert.ok(m.ok);
  assert.deepEqual(m.value, { kind: 'manual', title: 'Work', description: '', source: 'projects', weights: scale });
});

test('title ≤ 100 and description ≤ 1000 characters', () => {
  assert.ok(buildCriterion({ kind: 'fixed', title: 'x'.repeat(100), description: 'y'.repeat(1000), weight: 1, projectId: null }).ok);
  const longTitle = buildCriterion({ kind: 'fixed', title: 'x'.repeat(101), description: '', weight: 1, projectId: null });
  assert.ok(!longTitle.ok);
  const longDescription = buildCriterion({ kind: 'fixed', title: 'x', description: 'y'.repeat(1001), weight: 1, projectId: null });
  assert.ok(!longDescription.ok);
  assert.deepEqual(longDescription.error.context, { field: 'description', rule: 'too_long' });
});

test('a weight, a title or the project binding change nothing about the answers', () => {
  const project = brand<ProjectId>('00000000-0000-4000-8000-0000000000d1');
  const res = patchCriterion(fixed, { weight: 60, title: 'Pace', projectId: project }, null);
  assert.ok(res.ok);
  assert.equal(res.value.invalidatesAnswers, false);
  assert.equal(res.value.changed, true);
  assert.deepEqual(res.value.fields, { kind: 'fixed', title: 'Pace', description: '', weight: 60, projectId: project });
});

test('a patch that changes nothing is not a change', () => {
  const res = patchCriterion(fixed, { title: 'Speed', weight: 40 }, null);
  assert.ok(res.ok);
  assert.equal(res.value.changed, false);
  assert.equal(res.value.invalidatesAnswers, false);
});

test('a change of kind invalidates the answers and builds a criterion of the new kind', () => {
  const toManual = patchCriterion(fixed, { kind: 'manual', source: 'projects' }, scale);
  assert.ok(toManual.ok);
  assert.equal(toManual.value.invalidatesAnswers, true);
  assert.deepEqual(toManual.value.fields, { kind: 'manual', title: 'Speed', description: '', source: 'projects', weights: scale });

  const toFixed = patchCriterion(manual, { kind: 'fixed', weight: 30 }, null);
  assert.ok(toFixed.ok);
  assert.equal(toFixed.value.invalidatesAnswers, true);
  assert.deepEqual(toFixed.value.fields, { kind: 'fixed', title: 'Work', description: '', weight: 30, projectId: null });
});

test('the fields of the new kind are required, the fields of the other kind refused', () => {
  const noSource = patchCriterion(fixed, { kind: 'manual' }, scale);
  assert.ok(!noSource.ok);
  assert.deepEqual(noSource.error.context, { field: 'source', rule: 'required' });
  const noWeight = patchCriterion(manual, { kind: 'fixed' }, null);
  assert.ok(!noWeight.ok);
  assert.deepEqual(noWeight.error.context, { field: 'weight', rule: 'required' });
  const weightOnManual = patchCriterion(manual, { weight: 20 }, null);
  assert.ok(!weightOnManual.ok);
  assert.deepEqual(weightOnManual.error.context, { field: 'weight', rule: 'not_for_manual' });
  const sourceOnFixed = patchCriterion(fixed, { source: 'free' }, null);
  assert.ok(!sourceOnFixed.ok);
  assert.deepEqual(sourceOnFixed.error.context, { field: 'source', rule: 'not_for_fixed' });
});

test('a manual criterion keeps its scale copy; only a change of source invalidates the answers', () => {
  const renamed = patchCriterion({ ...manual, weights: { s: 5, m: 6, l: 7 } }, { title: 'Other' }, null);
  assert.ok(renamed.ok);
  assert.equal(renamed.value.fields.kind === 'manual' && renamed.value.fields.weights.m, 6);
  assert.equal(renamed.value.invalidatesAnswers, false);

  const resourced = patchCriterion(manual, { source: 'projects' }, null);
  assert.ok(resourced.ok);
  assert.equal(resourced.value.invalidatesAnswers, true);
});

test('the audit delta lists only what differs', () => {
  assert.deepEqual(diffCriterion(fixed, { ...fixed, weight: 55, title: 'Speed' }), { weight: [40, 55] });
  assert.deepEqual(diffCriterion(null, fixed), {
    kind: [null, 'fixed'],
    title: [null, 'Speed'],
    description: [null, ''],
    weight: [null, 40],
  });
  assert.deepEqual(diffCriterion(fixed, null), {
    kind: ['fixed', null],
    title: ['Speed', null],
    description: ['', null],
    weight: [40, null],
  });
  assert.deepEqual(Object.keys(diffCriterion(fixed, manual)).sort(), ['kind', 'source', 'title', 'weight', 'weights']);
});
