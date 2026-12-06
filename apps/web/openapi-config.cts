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
    // Entries appear with their api modules (docs/implementation-plan.md).
  },
};

module.exports = config;
