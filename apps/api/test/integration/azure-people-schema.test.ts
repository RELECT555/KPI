import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { startTestApp, type TestApp } from './app.js';

// The Azure people cache and the link column (docs/backend/02-data-model.md):
// one person is linked to at most one account, a linked person cannot be
// deleted, and an account may have no password at all (added from Azure, waiting for Entra sign-in).
let t: TestApp;

before(async () => {
  t = await startTestApp();
});

after(async () => {
  await t?.stop();
});

/** The SQLSTATE of a failed statement (drizzle wraps the driver error as `cause`). */
const sqlState = async (run: () => Promise<unknown>): Promise<string | undefined> => {
  try {
    await run();
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    return err.cause?.code ?? err.code;
  }
  return undefined;
};

const person = async (externalId: string) => {
  const [row] = await t.db
    .insert(t.schema.azurePeople)
    .values({ externalId, name: externalId, email: `${externalId}@example.test`, syncedAt: new Date() })
    .returning();
  if (!row) throw new Error('person not created');
  return row;
};

const admin = (email: string, azurePersonId: string | null = null, passwordHash: string | null = null) =>
  t.db.insert(t.schema.users).values({ id: randomUUID(), email, displayName: email, role: 'employee', isAdmin: true, azurePersonId, passwordHash });

test('a person cache row defaults to active, with timestamps', async () => {
  const p = await person('oid-defaults');
  assert.equal(p.isActive, true);
  assert.ok(p.createdAt instanceof Date && p.updatedAt instanceof Date);
});

test('two accounts cannot share one azure person (23505)', async () => {
  const p = await person('oid-unique');
  await admin('one@example.test', p.id);
  assert.equal(await sqlState(() => admin('two@example.test', p.id)), '23505');
});

test('many accounts may have no azure person', async () => {
  await admin('none-1@example.test');
  await admin('none-2@example.test');
});

test('external_id of a person is unique (23505)', async () => {
  await person('oid-dup');
  assert.equal(await sqlState(() => person('oid-dup')), '23505');
});

test('a linked person cannot be deleted (23503)', async () => {
  const p = await person('oid-linked');
  await admin('linked@example.test', p.id);
  assert.equal(await sqlState(() => t.db.delete(t.schema.azurePeople).where(eq(t.schema.azurePeople.id, p.id))), '23503');
});

test('an account without a password is allowed', async () => {
  await admin('no-password@example.test', null, null);
  const [row] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.email, 'no-password@example.test'));
  assert.equal(row?.passwordHash, null);
});
