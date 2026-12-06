import assert from 'node:assert/strict';
import { test } from 'node:test';
import { azurePeopleSyncBodySchema } from './users.schemas.js';

const parse = (body: unknown) => azurePeopleSyncBodySchema.safeParse(body);

test('a plain organization name and a token pass, both trimmed', () => {
  const res = parse({ organization: ' acme-corp1 ', pat: ' tok ' });
  assert.ok(res.success);
  assert.deepEqual(res.data, { organization: 'acme-corp1', pat: 'tok' });
});

test('the organization is a name, never a path or a URL: it goes into the Azure host path', () => {
  for (const organization of ['', 'a/b', '../x', 'acme?x=1', 'acme#', 'ac me', '-acme', 'https://dev.azure.com/acme', 'a'.repeat(51)]) {
    assert.ok(!parse({ organization, pat: 'tok' }).success, organization);
  }
});

test('a blank token, a missing field or an extra one is refused', () => {
  assert.ok(!parse({ organization: 'acme', pat: '   ' }).success);
  assert.ok(!parse({ organization: 'acme' }).success);
  assert.ok(!parse({ pat: 'tok' }).success);
  assert.ok(!parse({ organization: 'acme', pat: 'tok', extra: 1 }).success);
});
