import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AzureClient } from '../../../../platform/azure/index.js';
import { makeAzurePeopleSource } from './azure-people-source.js';

test('reads every page of the Graph users list with api-version 7.1-preview.1 and returns them together', async () => {
  const urls: string[] = [];
  const pages = [
    { body: { value: [{ descriptor: 'a' }] }, continuationToken: 'next/1' },
    { body: { value: [{ descriptor: 'b' }] }, continuationToken: null },
  ];
  const client: AzureClient = {
    organization: 'acme',
    async getJson<T>(url: string) {
      urls.push(url);
      return pages[urls.length - 1] as { body: T; continuationToken: string | null };
    },
  };
  const people = await makeAzurePeopleSource(client).fetchPeople();
  assert.deepEqual(people.map((p) => p.descriptor), ['a', 'b']);
  assert.equal(urls[0], 'https://vssps.dev.azure.com/acme/_apis/graph/users?api-version=7.1-preview.1');
  assert.equal(urls[1], 'https://vssps.dev.azure.com/acme/_apis/graph/users?api-version=7.1-preview.1&continuationToken=next%2F1');
});

test('a body without a list is an empty page, not a crash', async () => {
  const client: AzureClient = { organization: 'acme', getJson: async <T>() => ({ body: {} as T, continuationToken: null }) };
  assert.deepEqual(await makeAzurePeopleSource(client).fetchPeople(), []);
});
