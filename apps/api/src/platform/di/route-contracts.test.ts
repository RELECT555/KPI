import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { RouteOptions } from 'fastify';

// The route ↔ catalog half of the permission matrix (docs/architecture/02-engineering.md §4,
// docs/backend/04-contracts.md §6): a route without a catalog row fails here,
// and so does a non-public route an anonymous caller can reach. The role half
// needs Postgres and lives in test/integration/permission-matrix.test.ts.
//
// Builds the real container; nothing below reaches the database (anonymous
// requests stop in the auth hook) and `postgres()` connects lazily.
process.env['DATABASE_URL'] ??= 'postgres://test:test@127.0.0.1:5432/test';
const { buildApp } = await import('../http/index.js');
const { buildContainer } = await import('./index.js');

interface CatalogRow {
  method: string;
  path: string;
  access: string;
}

const CATALOG = new URL('../../../../../docs/backend/04-contracts.md', import.meta.url);
const ROW = /^\| `(\w+)` \| (GET|POST|PUT|PATCH|DELETE) `([^`]+)` \| ([^|]+) \|/;

function readCatalog(): Map<string, CatalogRow> {
  const rows = new Map<string, CatalogRow>();
  for (const line of readFileSync(CATALOG, 'utf8').split(/\r?\n/)) {
    const m = ROW.exec(line);
    if (m) rows.set(m[1]!, { method: m[2]!, path: m[3]!.split('?')[0]!, access: m[4]!.trim() });
  }
  return rows;
}

const normalize = (path: string) => path.replace(/:\w+/g, ':param');

const routes: RouteOptions[] = [];
const container = await buildContainer();
const app = await buildApp({
  registerRoutes: (fastify) => {
    fastify.addHook('onRoute', (route) => {
      const schema = route.schema as { operationId?: string } | undefined;
      // Fastify adds a HEAD twin to every GET; the catalog lists the GET.
      if (schema?.operationId && route.method !== 'HEAD') routes.push(route);
    });
    container.registerRoutes(fastify);
  },
});
await app.ready();

const catalog = readCatalog();
const opId = (r: RouteOptions) => (r.schema as { operationId: string }).operationId;
const methodOf = (r: RouteOptions) => (Array.isArray(r.method) ? r.method[0]! : r.method);

test('the catalog parses and the app registers routes', () => {
  assert.ok(catalog.size > 50, `catalog rows: ${catalog.size}`);
  assert.ok(routes.length > 0);
});

test('every route has its row in docs/backend/04-contracts.md, same method and path', () => {
  const problems = routes.flatMap((r) => {
    const row = catalog.get(opId(r));
    if (!row) return [`${opId(r)}: no catalog row`];
    if (row.method !== methodOf(r) || normalize(row.path) !== normalize(r.url)) {
      return [`${opId(r)}: catalog ${row.method} ${row.path}, code ${methodOf(r)} ${r.url}`];
    }
    return [];
  });
  assert.deepEqual(problems, []);
});

test('every route has tags (operationId is how the catalog finds it)', () => {
  const problems = routes.flatMap((r) => {
    const schema = r.schema as { tags?: string[] };
    return schema.tags && schema.tags.length > 0 ? [] : [`${opId(r)}: no tags`];
  });
  assert.deepEqual(problems, []);
});

test('public routes are exactly the catalog rows marked "—"', () => {
  const problems = routes.flatMap((r) => {
    const isPublic = catalog.get(opId(r))?.access === '—';
    const hasAuth = Array.isArray(r.onRequest) ? r.onRequest.length > 0 : !!r.onRequest;
    return isPublic === !hasAuth ? [] : [`${opId(r)}: public=${isPublic}, auth hook=${hasAuth}`];
  });
  assert.deepEqual(problems, []);
});

test('an anonymous caller gets 401 auth.required from every non-public route, before validation', async () => {
  const problems: string[] = [];
  for (const r of routes) {
    if (catalog.get(opId(r))?.access === '—') continue;
    const url = r.url.replace(/:\w+/g, '00000000-0000-4000-8000-000000000000');
    const res = await app.inject({ method: methodOf(r) as 'GET', url, payload: methodOf(r) === 'GET' ? undefined : {} });
    if (res.statusCode !== 401 || res.json().code !== 'auth.required') {
      problems.push(`${opId(r)}: ${res.statusCode} ${res.body}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('every registered response schema is described: each route declares a success response', () => {
  const problems = routes.flatMap((r) => {
    const response = (r.schema as { response?: Record<string, unknown> }).response ?? {};
    return Object.keys(response).some((code) => code.startsWith('2')) ? [] : [`${opId(r)}: no 2xx response schema`];
  });
  assert.deepEqual(problems, []);
});
