import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOREIGN_KEY_VIOLATION, pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from './errors.js';

test('finds the SQLSTATE on the error itself', () => {
  assert.equal(pgErrorCode({ code: UNIQUE_VIOLATION }), UNIQUE_VIOLATION);
});

test('finds the SQLSTATE behind a Drizzle wrapper', () => {
  const wrapped = new Error('Failed query', { cause: { code: FOREIGN_KEY_VIOLATION, constraint_name: 'users_job_title_fk' } });
  assert.equal(pgErrorCode(wrapped), FOREIGN_KEY_VIOLATION);
  assert.equal(pgConstraint(wrapped), 'users_job_title_fk');
});

test('ignores codes that are not SQLSTATE and non-objects', () => {
  assert.equal(pgErrorCode({ code: 'ECONNRESET' }), undefined);
  assert.equal(pgErrorCode('boom'), undefined);
  assert.equal(pgErrorCode(null), undefined);
});
