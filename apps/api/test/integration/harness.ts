import { randomUUID } from 'node:crypto';
import postgres from 'postgres';

// Integration harness: a database of its own per test FILE (node --test runs
// each file in its own process), created from nothing by the real migrations.
// "Migrations apply from scratch" is therefore tested by every run
// (docs/architecture/02-engineering.md).
//
// The admin connection comes from DATABASE_URL_ADMIN, else DATABASE_URL, else
// the documented local default; the role needs CREATEDB (see .env.example).
const ADMIN_URL =
  process.env['DATABASE_URL_ADMIN'] ?? process.env['DATABASE_URL'] ?? 'postgres://kpi:kpi@127.0.0.1:5432/kpi';

export interface TestDatabase {
  url: string;
  drop(): Promise<void>;
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `kpi_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const admin = postgres(ADMIN_URL, { max: 1 });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    async drop() {
      const conn = postgres(ADMIN_URL, { max: 1 });
      await conn.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await conn.end();
    },
  };
}
