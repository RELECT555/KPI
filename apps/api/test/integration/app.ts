import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import type { AzureClient } from '../../src/platform/azure/index.js';
import { createTestDatabase, type TestDatabase } from './harness.js';

// The real composition root on a database of its own (one per test file), built
// from nothing by the real migrations. Nothing is faked. Config is read at import
// time, so the environment is set first and everything else is imported dynamically.

export const PASSWORD = 'integration-password-1';

type Schema = typeof import('../../src/platform/db/schema.js');
type Db = typeof import('../../src/platform/db/index.js').db;

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  schema: Schema;
  stop(): Promise<void>;
}

export interface NewUser {
  email: string;
  displayName?: string;
  role?: 'employee' | 'manager';
  isAdmin?: boolean;
  departmentId?: string | null;
  jobTitleId?: string | null;
  deactivated?: boolean;
}

export async function startTestApp(options: { azureClient?: AzureClient } = {}): Promise<TestApp & { database: TestDatabase }> {
  const database = await createTestDatabase();
  process.env['DATABASE_URL'] = database.url;
  // High enough for the scenarios, so that only the throttle test reaches the cap.
  process.env['AUTH_LOGIN_MAX_PER_EMAIL'] = '30';
  process.env['AUTH_LOGIN_MAX_PER_IP'] = '1000';

  const { db, closeDb } = await import('../../src/platform/db/index.js');
  const schema = await import('../../src/platform/db/schema.js');
  const { migrate } = await import('drizzle-orm/postgres-js/migrator');
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../src/db/migrations', import.meta.url)) });

  const { buildApp } = await import('../../src/platform/http/index.js');
  const { buildContainer } = await import('../../src/platform/di/index.js');
  const app = await buildApp({ registerRoutes: (await buildContainer({ azureClient: options.azureClient })).registerRoutes });
  await app.ready();

  return {
    app,
    db,
    schema,
    database,
    async stop() {
      await app.close();
      await closeDb(1);
      await database.drop();
    },
  };
}

/** An account straight into the table (the API has no "create user" route in phase 2). */
export async function addUser(t: TestApp, user: NewUser): Promise<string> {
  const { hashPassword } = await import('../../src/platform/auth/index.js');
  const id = randomUUID();
  await t.db.insert(t.schema.users).values({
    id,
    email: user.email,
    displayName: user.displayName ?? user.email,
    role: user.role ?? 'employee',
    isAdmin: user.isAdmin ?? false,
    departmentId: user.departmentId ?? null,
    jobTitleId: user.jobTitleId ?? null,
    passwordHash: await hashPassword(PASSWORD),
    deactivatedAt: user.deactivated ? new Date() : null,
  });
  return id;
}

export async function login(t: TestApp, email: string, password = PASSWORD) {
  return t.app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
}

export async function tokenOf(t: TestApp, email: string): Promise<string> {
  const res = await login(t, email);
  if (res.statusCode !== 200) throw new Error(`login ${email}: ${res.statusCode} ${res.body}`);
  return (res.json() as { token: string }).token;
}

export const as = (token: string) => ({ authorization: `Bearer ${token}` });

export const withKey = (token: string, key: string = randomUUID()) => ({ ...as(token), 'idempotency-key': key });

/** The same two departments with their people in every file that needs INV-1. */
export interface World {
  admin: { email: string };
  a: { id: string; manager: string; employee: string; jobTitleIds: Record<string, string> };
  b: { id: string; manager: string; employee: string; jobTitleIds: Record<string, string> };
}

/** Two departments made THROUGH the API (so the defaults are exercised too), each with a manager and an employee. */
export async function buildWorld(t: TestApp): Promise<World> {
  const admin = { email: 'admin@example.test' };
  await addUser(t, { ...admin, isAdmin: true });
  const adminToken = await tokenOf(t, admin.email);

  async function department(name: string, slug: string) {
    const res = await t.app.inject({ method: 'POST', url: '/departments', headers: withKey(adminToken), payload: { name } });
    if (res.statusCode !== 201) throw new Error(`create department: ${res.statusCode} ${res.body}`);
    const id = (res.json() as { id: string }).id;
    const titles = await t.app.inject({ method: 'GET', url: `/job-titles?departmentId=${id}`, headers: as(adminToken) });
    const jobTitleIds = Object.fromEntries((titles.json() as { id: string; name: string }[]).map((j) => [j.name, j.id]));
    const developer = jobTitleIds['Разработчик'];
    if (!developer) throw new Error('the starting job titles are missing');
    const manager = `manager-${slug}@example.test`;
    const employee = `employee-${slug}@example.test`;
    await addUser(t, { email: manager, role: 'manager', departmentId: id });
    await addUser(t, { email: employee, role: 'employee', departmentId: id, jobTitleId: developer });
    return { id, manager, employee, jobTitleIds };
  }

  return { admin, a: await department('Dept A', 'a'), b: await department('Dept B', 'b') };
}
