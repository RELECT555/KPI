import assert from 'node:assert/strict';
import { test } from 'node:test';

// The config module parses process.env at import; give it a database URL so the
// import itself succeeds (the cases below pass their own env to parseConfig).
process.env.DATABASE_URL ??= 'postgres://test:test@localhost:5432/test';
const { parseConfig } = await import('./index.js');

const base = { DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/db' };

test('no Azure variables: AZURE is null', () => {
  assert.equal(parseConfig({ ...base }).AZURE, null);
});

test('blank Azure variables count as unset', () => {
  const cfg = parseConfig({
    ...base,
    AZURE_DEVOPS_ORG_URL: '',
    AZURE_DEVOPS_PAT: ' ',
  });
  assert.equal(cfg.AZURE, null);
});

test('ORG_URL with PAT: pat is set, entra is not', () => {
  const cfg = parseConfig({
    ...base,
    AZURE_DEVOPS_ORG_URL: 'https://dev.azure.com/acme',
    AZURE_DEVOPS_PAT: 'pat-value',
  });
  assert.deepEqual(cfg.AZURE, {
    orgUrl: 'https://dev.azure.com/acme',
    pat: 'pat-value',
  });
});

test('ORG_URL without PAT and without the full Entra triple fails validation', () => {
  assert.throws(
    () =>
      parseConfig({
        ...base,
        AZURE_DEVOPS_ORG_URL: 'https://dev.azure.com/acme',
      }),
    /AZURE_DEVOPS_PAT/,
  );
  assert.throws(
    () =>
      parseConfig({
        ...base,
        AZURE_DEVOPS_ORG_URL: 'https://dev.azure.com/acme',
        AZURE_DEVOPS_TENANT_ID: 't',
        AZURE_DEVOPS_CLIENT_ID: 'c',
      }),
    /AZURE_DEVOPS_PAT/,
  );
});

test('ORG_URL with the full Entra triple needs no PAT', () => {
  const cfg = parseConfig({
    ...base,
    AZURE_DEVOPS_ORG_URL: 'https://dev.azure.com/acme',
    AZURE_DEVOPS_TENANT_ID: 't',
    AZURE_DEVOPS_CLIENT_ID: 'c',
    AZURE_DEVOPS_CLIENT_SECRET: 's',
  });
  assert.deepEqual(cfg.AZURE, {
    orgUrl: 'https://dev.azure.com/acme',
    entra: { tenantId: 't', clientId: 'c', clientSecret: 's' },
  });
});

test('full Entra triple together with PAT: both are set', () => {
  const cfg = parseConfig({
    ...base,
    AZURE_DEVOPS_ORG_URL: 'https://dev.azure.com/acme',
    AZURE_DEVOPS_PAT: 'pat-value',
    AZURE_DEVOPS_TENANT_ID: 't',
    AZURE_DEVOPS_CLIENT_ID: 'c',
    AZURE_DEVOPS_CLIENT_SECRET: 's',
  });
  assert.equal(cfg.AZURE?.pat, 'pat-value');
  assert.deepEqual(cfg.AZURE?.entra, {
    tenantId: 't',
    clientId: 'c',
    clientSecret: 's',
  });
});

test('an invalid ORG_URL fails validation', () => {
  assert.throws(
    () =>
      parseConfig({
        ...base,
        AZURE_DEVOPS_ORG_URL: 'not a url',
        AZURE_DEVOPS_PAT: 'p',
      }),
    /AZURE_DEVOPS_ORG_URL/,
  );
});
