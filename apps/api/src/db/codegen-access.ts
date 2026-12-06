// `npm run codegen-access`: writes apps/api/access-manifest.json from the action
// registry (docs/backend/05-access.md §3). The file is frozen by
// src/platform/di/access-manifest.test.ts, so a renamed or removed action shows
// up in review as a diff of this file.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildActionRegistry } from '../modules/access/application/action-registry.js';
import { actionDeclarations } from '../platform/di/actions.js';

export const MANIFEST_PATH = fileURLToPath(new URL('../../access-manifest.json', import.meta.url));

export function renderManifest(): string {
  return `${JSON.stringify({ actions: buildActionRegistry(actionDeclarations).manifest() }, null, 2)}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(MANIFEST_PATH, renderManifest());
  console.log(`access-manifest.json: ${actionDeclarations.length} actions`);
}
