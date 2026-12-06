import { getAllPages, type AzureClient } from '../../../../platform/azure/index.js';
import type { AzurePeopleSource } from '../../application/ports.js';
import type { GraphUser } from '../../domain/azure-person.js';

// The Graph API of Azure DevOps lives on `vssps.dev.azure.com`, apart from the
// organization's own host; the preview version is the one that has `users`.
const GRAPH_API_VERSION = '7.1-preview.1';

export function makeAzurePeopleSource(client: AzureClient): AzurePeopleSource {
  return {
    fetchPeople: () =>
      getAllPages<{ value?: GraphUser[] }, GraphUser>(
        client,
        (token) =>
          `https://vssps.dev.azure.com/${encodeURIComponent(client.organization)}/_apis/graph/users?api-version=${GRAPH_API_VERSION}` +
          (token === null ? '' : `&continuationToken=${encodeURIComponent(token)}`),
        (body) => body.value ?? [],
      ),
  };
}
