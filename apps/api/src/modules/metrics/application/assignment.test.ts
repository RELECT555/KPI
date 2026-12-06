import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignmentDelta, selectionOf } from './assignment.js';
import { jobTitleId } from './repository-fake.js';

const [dev, analyst, designer] = [jobTitleId(1), jobTitleId(2), jobTitleId(3)];

test('an empty assignment is the whole team', () => {
  assert.deepEqual(selectionOf([]), { kind: 'all' });
  assert.deepEqual(selectionOf([dev]), { kind: 'only', jobTitleIds: [dev] });
});

test('assignment delta: nobody when the set is the same, whatever the order', () => {
  assert.equal(assignmentDelta([], []), null);
  assert.equal(assignmentDelta([dev, analyst], [analyst, dev]), null);
});

test('assignment delta: from everyone to some, from some to everyone, between sets', () => {
  assert.deepEqual(assignmentDelta([], [dev]), { kind: 'except', jobTitleIds: [dev] });
  assert.deepEqual(assignmentDelta([dev], []), { kind: 'except', jobTitleIds: [dev] });
  const moved = assignmentDelta([dev, analyst], [analyst, designer]);
  assert.equal(moved?.kind, 'only');
  assert.deepEqual(moved?.kind === 'only' && [...moved.jobTitleIds].sort(), [dev, designer].sort());
});
