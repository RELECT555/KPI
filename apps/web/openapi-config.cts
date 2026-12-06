import type { ConfigFile } from '@rtk-query/codegen-openapi';

/**
 * RTK Query client generation from the backend's OpenAPI spec.
 *
 * `.cts` on purpose: the generator `require()`s this file, so it must be
 * CommonJS in an ESM package (`"type": "module"`). The CJS export at the
 * bottom is required.
 *
 * One output file per api module (docs/frontend/02-structure.md), so a
 * regeneration produces a readable diff. `filterEndpoints` matches the spec's
 * `operationId`s: every backend route needs one. An endpoint matching no
 * filter is silently dropped, so a module's entry is added in the same PR as
 * the module.
 *
 * Regenerate with `npm run codegen-api` from the repo root (it fetches the live
 * spec first); running the generator directly reuses a stale `openapi.json`.
 */
const config: ConfigFile = {
  schemaFile: './openapi.json',
  apiFile: './src/shared/api/baseApi.ts',
  apiImport: 'baseApi',
  hooks: true,
  // `tag: false` — tags are attached by hand in `entities/*/api`.
  tag: false,
  outputFiles: {
    './src/shared/api/generated/auth.ts': { filterEndpoints: [/^auth/], exportName: 'authApi' },
    './src/shared/api/generated/users.ts': { filterEndpoints: [/^(users|teamMember)/], exportName: 'usersApi' },
    './src/shared/api/generated/access.ts': { filterEndpoints: [/^access/], exportName: 'accessApi' },
    './src/shared/api/generated/departments.ts': { filterEndpoints: [/^departments/], exportName: 'departmentsApi' },
    './src/shared/api/generated/directories.ts': {
      filterEndpoints: [/^(projects|jobTitles|weightScale)/],
      exportName: 'directoriesApi',
    },
    './src/shared/api/generated/metrics.ts': { filterEndpoints: [/^(metrics|criteria)/], exportName: 'metricsApi' },
    './src/shared/api/generated/periods.ts': { filterEndpoints: [/^periods/], exportName: 'periodsApi' },
    './src/shared/api/generated/reviews.ts': { filterEndpoints: [/^reviews/], exportName: 'reviewsApi' },
    // `resultsExport` answers text/csv, which the generator cannot type: it is hand-written in entities/result/api.
    './src/shared/api/generated/results.ts': { filterEndpoints: [/^results(?!Export)/], exportName: 'resultsApi' },
    // Only the people of the directory: the projects of Azure DevOps come with `directories`.
    './src/shared/api/generated/azure.ts': { filterEndpoints: [/^azurePeople/], exportName: 'azureApi' },
    './src/shared/api/generated/invites.ts': { filterEndpoints: [/^invites/], exportName: 'invitesApi' },
    // Added with their api modules: teamMember
    // (docs/frontend/02-structure.md §5).
  },
};

module.exports = config;
