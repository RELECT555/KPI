// Module boundaries of apps/api, generated from the single graph source
// docs/architecture/module-graph.json (05-modularity.md §1–2, D-9).
//
// Inside a module: domain <- ports <- application <- adapters.
// Across modules: only `B/ports/**`, and only along an edge A -> B of the graph
// (kernel modules count as an edge from everyone). The single table exception:
// `A/adapters/outbound/tables.ts` may import `B/adapters/outbound/tables.ts` for
// a foreign key, along the same edges. One allow entry per edge, nothing else.
//
// Every prohibition here has a fixture with a deliberate violation in
// ./fixtures, checked by ./boundaries.test.js: a silently broken linter is
// worse than none.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const GRAPH_PATH = join(import.meta.dirname, '../../../docs/architecture/module-graph.json');

export function readModuleGraph() {
  return JSON.parse(readFileSync(GRAPH_PATH, 'utf8'));
}

/** Module names each module may import ports from: its deps plus the kernel. */
export function edgesOf(graph) {
  const names = Object.keys(graph.modules);
  const unknown = (name) => !names.includes(name);
  const edges = {};
  for (const [name, mod] of Object.entries(graph.modules)) {
    const targets = [...new Set([...mod.deps, ...graph.kernel])].filter((t) => t !== name);
    const missing = targets.filter(unknown);
    if (missing.length > 0) {
      throw new Error(`module-graph.json: ${name} depends on unknown module(s) ${missing.join(', ')}`);
    }
    edges[name] = targets.sort();
  }
  return edges;
}

// Order matters: a file belongs to the first descriptor that matches it, so the
// two single-file descriptors come before the folders that contain them.
export const elements = [
  { type: 'tables', pattern: 'src/modules/*/adapters/outbound/tables.ts', mode: 'file', capture: ['module'] },
  { type: 'wiring', pattern: 'src/modules/*/*-module.ts', mode: 'file', capture: ['module'] },
  { type: 'domain', pattern: 'src/modules/*/domain', mode: 'folder', capture: ['module'] },
  { type: 'ports', pattern: 'src/modules/*/ports', mode: 'folder', capture: ['module'] },
  { type: 'application', pattern: 'src/modules/*/application', mode: 'folder', capture: ['module'] },
  { type: 'adapters', pattern: 'src/modules/*/adapters', mode: 'folder', capture: ['module'] },
  { type: 'platform', pattern: 'src/platform/*', mode: 'folder', capture: ['area'] },
  { type: 'platform', pattern: 'src/platform/*.ts', mode: 'file' },
  { type: 'shared', pattern: 'src/shared/*', mode: 'folder', capture: ['area'] },
  { type: 'scripts', pattern: 'src/db/*.ts', mode: 'file' },
];

const SAME_MODULE = { module: '{{ from.captured.module }}' };
const own = (...types) => types.map((type) => ({ to: { type, captured: SAME_MODULE } }));
const any = (...types) => types.map((type) => ({ to: { type } }));

// Layers inside one module. Cross-module imports are added per edge below.
const layerRules = [
  // Pure types and invariants: no I/O, no framework, no other module.
  { from: { type: 'domain' }, allow: [...own('domain'), ...any('shared')] },
  // What other modules see: interfaces and DTOs.
  { from: { type: 'ports' }, allow: [...own('domain', 'ports'), ...any('shared', 'platform')] },
  // Use-cases: never adapters, never the ORM.
  { from: { type: 'application' }, allow: [...own('domain', 'ports', 'application'), ...any('shared', 'platform')] },
  // Routes and repositories: the module's own stack.
  {
    from: { type: 'adapters' },
    allow: [...own('domain', 'ports', 'application', 'adapters', 'tables'), ...any('shared', 'platform')],
  },
  { from: { type: 'tables' }, allow: [...own('domain'), ...any('shared', 'platform')] },
  // `<name>-module.ts` is for the composition root only.
  {
    from: { type: 'wiring' },
    allow: [...own('domain', 'ports', 'application', 'adapters', 'tables'), ...any('shared', 'platform')],
  },
  // Composition root and platform code may wire anything.
  {
    from: { type: 'platform' },
    allow: any('domain', 'ports', 'application', 'adapters', 'tables', 'wiring', 'platform', 'shared', 'scripts'),
  },
  // Leaf: Result, branded ids, DomainError. No upward deps, ever.
  { from: { type: 'shared' }, allow: any('shared') },
  // One-off CLI scripts may reach into anything.
  {
    from: { type: 'scripts' },
    allow: any('domain', 'ports', 'application', 'adapters', 'tables', 'wiring', 'platform', 'shared', 'scripts'),
  },
];

// Everything of a module except the pure domain may use the ports of its deps.
const PORT_CONSUMERS = ['ports', 'application', 'adapters', 'tables', 'wiring'];

export function edgeRules(graph) {
  const rules = [];
  for (const [from, targets] of Object.entries(edgesOf(graph))) {
    for (const to of targets) {
      rules.push(
        {
          from: { type: PORT_CONSUMERS, captured: { module: from } },
          allow: { to: { type: 'ports', captured: { module: to } } },
        },
        {
          from: { type: 'tables', captured: { module: from } },
          allow: { to: { type: 'tables', captured: { module: to } } },
        },
      );
    }
  }
  return rules;
}

/** Flat-config block enforcing layers and the module graph on `src/**`. */
export function moduleBoundaries(plugin, graph = readModuleGraph()) {
  return {
    files: ['src/**/*.ts'],
    plugins: { boundaries: plugin },
    settings: {
      'boundaries/elements': elements,
      // Tests wire fakes across layers by design; exempting them keeps the rule
      // strict for production code instead of forcing a weaker rule everywhere.
      'boundaries/ignore': ['**/*.test.ts'],
      // A workspace package resolves to its built files outside src/: it is a
      // dependency like any other, not an element of this app.
      'boundaries/include': ['**/src/**/*'],
      // Absolute paths: a cwd-relative project (the skeleton's './tsconfig.json')
      // stops resolving `@modules/*` when ESLint runs from another folder, and
      // an unresolved import is silently skipped by every rule above. The
      // fixtures' own tsconfig mirrors the aliases for boundaries.test.js.
      'import/resolver': {
        typescript: {
          project: [join(import.meta.dirname, '..', 'tsconfig.json'), join(import.meta.dirname, 'fixtures', 'tsconfig.json')],
          noWarnOnMultipleProjects: true,
        },
      },
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          message: 'Not allowed by the layers or docs/architecture/module-graph.json (05-modularity.md).',
          rules: [...layerRules, ...edgeRules(graph)],
        },
      ],
      // A file outside every element escapes the rules above: forbid both the
      // file and imports of it.
      'boundaries/no-unknown-files': 'error',
      'boundaries/no-unknown': 'error',
    },
  };
}
