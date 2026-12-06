import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertActionDeclarations } from './action-declaration.js';

const name = { ru: 'х', en: 'x' };

test('accepts entity.verb keys, including nested ones', () => {
  assertActionDeclarations([
    { key: 'metric.manage', name },
    { key: 'review.self.write', name },
    { key: 'user.job_title.change', name },
  ]);
});

test('rejects a key that is not entity.verb', () => {
  assert.throws(() => assertActionDeclarations([{ key: 'manage', name }]), /not entity\.verb/);
  assert.throws(() => assertActionDeclarations([{ key: 'Metric.Manage', name }]), /not entity\.verb/);
});

test('rejects a key declared twice', () => {
  assert.throws(
    () => assertActionDeclarations([{ key: 'metric.manage', name }, { key: 'metric.manage', name }]),
    /declared twice/,
  );
});
