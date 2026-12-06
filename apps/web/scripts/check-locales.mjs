// Locale parity: every namespace exists in every locale with the same key set.
// Run from the repo root: `npm run check-locales`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/shared/i18n/locales/', import.meta.url));
const locales = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

const keys = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

const namespaces = new Set(locales.flatMap((l) => readdirSync(join(root, l))));
const problems = [];

for (const ns of namespaces) {
  const sets = {};
  for (const l of locales) {
    try {
      sets[l] = new Set(keys(JSON.parse(readFileSync(join(root, l, ns), 'utf8'))));
    } catch (e) {
      problems.push(`${l}/${ns}: ${e.code === 'ENOENT' ? 'missing' : e.message}`);
    }
  }
  const all = new Set(Object.values(sets).flatMap((s) => [...s]));
  for (const [l, s] of Object.entries(sets)) {
    for (const k of all) if (!s.has(k)) problems.push(`${l}/${ns}: no key "${k}"`);
  }
}

if (problems.length) {
  console.error(`Locales differ:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Locales match: ${locales.join(', ')} × ${[...namespaces].join(', ')}`);
