import { azureApi } from '@/shared/api/generated/azure';

const PEOPLE = { type: 'AzurePeople', id: 'LIST' } as const;

/**
 * Tags — docs/frontend/01-overview.md §5. The cache of people read from Azure DevOps: a sync
 * changes who is in it, so every page of the list is read again.
 */
// The list changes only when somebody syncs, and a sync invalidates the tag: so it is kept for an hour after
// the page is left, instead of the default minute, and coming back shows it at once.
const KEEP_FOR_SECONDS = 3600;

export const azurePersonApi = azureApi.enhanceEndpoints({
  endpoints: {
    azurePeopleList: { providesTags: [PEOPLE], keepUnusedDataFor: KEEP_FOR_SECONDS },
    azurePeopleSync: { invalidatesTags: [PEOPLE] },
  },
});

export const { useAzurePeopleListQuery, useAzurePeopleSyncMutation } = azurePersonApi;
