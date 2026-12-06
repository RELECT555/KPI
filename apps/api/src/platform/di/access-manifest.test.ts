import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { MANIFEST_PATH, renderManifest } from '../../db/codegen-access.js';
import { actionDeclarations } from './actions.js';

// docs/backend/05-access.md §3: the registry is frozen in access-manifest.json,
// and an action is declared exactly when a use-case checks it.

test('access-manifest.json matches the action registry (run `npm run codegen-access`)', () => {
  assert.equal(readFileSync(MANIFEST_PATH, 'utf8').replace(/\r\n/g, '\n'), renderManifest());
});

const MODULES = fileURLToPath(new URL('../../modules', import.meta.url));

function applicationSources(): Array<{ path: string; text: string }> {
  const out: Array<{ path: string; text: string }> = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (path.endsWith('.ts') && !path.endsWith('.test.ts')) out.push({ path, text: readFileSync(path, 'utf8') });
    }
  };
  for (const mod of readdirSync(MODULES)) {
    if (!statSync(join(MODULES, mod)).isDirectory()) continue;
    // `ports` too: an action other modules check by name is a constant published there.
    for (const layer of ['application', 'ports']) if (readdirSync(join(MODULES, mod)).includes(layer)) walk(join(MODULES, mod, layer));
  }
  return out;
}

// `checker.can(viewer, DIRECTORY_READ)` or `can(viewer, 'directory.read')`.
const CHECK = /\.can\(\s*[^()]*?,\s*([A-Z][A-Z0-9_]*|'[^']+')\s*\)/g;
// `export const DIRECTORY_READ = 'directory.read';`
const CONSTANT = /export const ([A-Z][A-Z0-9_]*) = '([a-z_.]+)'/g;

function checkedKeys(): Map<string, string> {
  const sources = applicationSources();
  const constants = new Map<string, string>();
  for (const { text } of sources) for (const [, name, key] of text.matchAll(CONSTANT)) constants.set(name!, key!);
  const checked = new Map<string, string>();
  for (const { path, text } of sources) {
    for (const [, ref] of text.matchAll(CHECK)) {
      const key = ref!.startsWith("'") ? ref!.slice(1, -1) : constants.get(ref!);
      checked.set(key ?? `<unresolved ${ref}>`, path);
    }
  }
  return checked;
}

test('every declared action is checked by a use-case', () => {
  const checked = checkedKeys();
  const unchecked = actionDeclarations.map((d) => d.key).filter((k) => !checked.has(k));
  assert.deepEqual(unchecked, []);
});

test('every checked action is declared', () => {
  const declared = new Set(actionDeclarations.map((d) => d.key));
  const undeclared = [...checkedKeys()].filter(([key]) => !declared.has(key)).map(([key, path]) => `${key} (${path})`);
  assert.deepEqual(undeclared, []);
});
