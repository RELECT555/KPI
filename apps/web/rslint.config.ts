import {
  defineConfig,
  js,
  ts,
  reactPlugin,
  reactHooksPlugin,
} from '@rslint/core';

// Correctness linting only. FSD layer boundaries are enforced separately by
// eslint.config.js — rslint has no configurable import-restriction rule.
export default defineConfig([
  // Generated RTK Query client — codegen output, never hand-edited (FE-INV-9).
  // Its `any`s come from the OpenAPI generator; regenerate, don't patch.
  // `dist/` is listed explicitly: in the monorepo the only .gitignore is at the
  // repo root, and rslint does not see it from apps/web.
  { ignores: ['src/shared/api/generated/**', 'dist/**'] },
  js.configs.recommended,
  ts.configs.recommended,
  reactPlugin.configs.recommended,
  reactHooksPlugin.configs.recommended,
]);
