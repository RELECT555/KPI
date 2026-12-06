// npm run check-versions: the shared toolchain is one version across all
// workspaces (docs/architecture/01-monorepo.md §4).
//
// - typescript, zod, eslint, prettier, @types/node: every workspace that
//   declares one declares the same range.
// - zod: the lockfile installs one copy.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SHARED = ['typescript', 'zod', 'eslint', 'prettier', '@types/node'];
const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

const readJson = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const root = readJson('package.json');
const errors = [];

const workspaces = root.workspaces.flatMap((glob) => {
  const dir = glob.replace(/\/\*$/, '');
  if (!existsSync(join(ROOT, dir))) return [];
  return readdirSync(join(ROOT, dir))
    .map((name) => `${dir}/${name}`)
    .filter((path) => existsSync(join(ROOT, path, 'package.json')));
});

const manifests = workspaces.map((path) => ({ path, pkg: readJson(`${path}/package.json`) }));
for (const name of SHARED) {
  const ranges = new Map();
  for (const { path, pkg } of manifests) {
    for (const section of SECTIONS) {
      const range = pkg[section]?.[name];
      if (range) ranges.set(range, [...(ranges.get(range) ?? []), `${path} (${section})`]);
    }
  }
  if (ranges.size > 1) {
    const list = [...ranges].map(([range, where]) => `${range} in ${where.join(', ')}`).join('; ');
    errors.push(`${name}: one version across workspaces, found ${list}`);
  }
}

// One installed copy matters where object identity matters at runtime. Build
// tools may carry their own typescript (codegen does): that never meets ours.
const SINGLE_COPY = ['zod'];
const lock = readJson('package-lock.json');
for (const name of SINGLE_COPY) {
  const copies = Object.entries(lock.packages ?? {})
    .filter(([key, entry]) => key.endsWith(`node_modules/${name}`) && !entry.link)
    .map(([key, entry]) => `${entry.version} at ${key}`);
  if (copies.length > 1) errors.push(`${name}: the lockfile installs ${copies.length} copies: ${copies.join(', ')}`);
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`check-versions: ok (${manifests.map((m) => m.path).join(', ')})`);
