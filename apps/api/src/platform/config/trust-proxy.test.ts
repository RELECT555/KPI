import assert from 'node:assert/strict';
import { test } from 'node:test';

// The config module parses process.env at import; give it a database URL so the
// import itself succeeds (the cases below pass their own env to parseConfig).
process.env.DATABASE_URL ??= 'postgres://test:test@localhost:5432/test';
const { parseConfig } = await import('./index.js');

const base = { DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/db' };

test('TRUST_PROXY unset: no proxy is trusted (0)', () => {
  assert.equal(parseConfig({ ...base }).TRUST_PROXY, 0);
});

test('TRUST_PROXY is the number of proxies in front of the api', () => {
  assert.equal(parseConfig({ ...base, TRUST_PROXY: '1' }).TRUST_PROXY, 1);
});

for (const bad of ['abc', '-1', '1.5']) {
  test(`TRUST_PROXY=${bad} stops the boot and names the variable`, () => {
    assert.throws(() => parseConfig({ ...base, TRUST_PROXY: bad }), /TRUST_PROXY/);
  });
}
