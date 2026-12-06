import { expect, test } from '@rstest/core';
import { idempotencyHeaders, newIdempotencyKey } from './idempotency';

test('a key is 8-128 characters (docs/backend/04-contracts.md §1)', () => {
  const key = newIdempotencyKey();
  expect(key.length).toBeGreaterThanOrEqual(8);
  expect(key.length).toBeLessThanOrEqual(128);
});

test('every action gets its own key', () => {
  expect(idempotencyHeaders()['Idempotency-Key']).not.toBe(idempotencyHeaders()['Idempotency-Key']);
});
