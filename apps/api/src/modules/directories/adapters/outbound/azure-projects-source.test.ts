import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AzureClient } from '../../../../platform/azure/index.js';
import { makeAzureProjectsSource } from './azure-projects-source.js';

test('reads every page of the Projects list with api-version 7.1 and $top=100 and returns them together', async () => {
  const urls: string[] = [];
  const pages = [
    { body: { value: [{ id: 'a' }] }, continuationToken: 'next/1' },
    { body: { value: [{ id: 'b' }] }, continuationToken: null },
  ];
  const client: AzureClient = {
    organization: 'acme',
    async getJson<T>(url: string) {
      urls.push(url);
      return pages[urls.length - 1] as { body: T; continuationToken: string | null };
    },
  };
  const projects = await makeAzureProjectsSource(client).fetchProjects();
  assert.deepEqual(projects.map((p) => p.id), ['a', 'b']);
  for (const url of urls) {
    assert.ok(url.startsWith('https://dev.azure.com/acme/_apis/projects?'), url);
    assert.ok(url.includes('api-version=7.1'), url);
    assert.ok(url.includes('$top=100'), url);
  }
  assert.ok(!urls[0]?.includes('continuationToken'));
  assert.ok(urls[1]?.endsWith('&continuationToken=next%2F1'));
});

test('a body without a list is an empty page, not a crash', async () => {
  const client: AzureClient = { organization: 'acme', getJson: async <T>() => ({ body: {} as T, continuationToken: null }) };
  assert.deepEqual(await makeAzureProjectsSource(client).fetchProjects(), []);
});
