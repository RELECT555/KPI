import { getAllPages, type AzureClient } from '../../../../platform/azure/index.js';
import type { AzureProjectRaw } from '../../domain/azure-project.js';
import type { AzureProjectsSource } from '../../application/ports.js';

const API_VERSION = '7.1';
const PAGE_SIZE = 100;

export function makeAzureProjectsSource(client: AzureClient): AzureProjectsSource {
  return {
    fetchProjects: () =>
      getAllPages<{ value?: AzureProjectRaw[] }, AzureProjectRaw>(
        client,
        (token) =>
          `https://dev.azure.com/${encodeURIComponent(client.organization)}/_apis/projects?api-version=${API_VERSION}&$top=${PAGE_SIZE}` +
          (token === null ? '' : `&continuationToken=${encodeURIComponent(token)}`),
        (body) => body.value ?? [],
      ),
  };
}
