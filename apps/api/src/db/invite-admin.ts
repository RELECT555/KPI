import { parseArgs } from 'node:util';
import { DrizzleInviteRepository, makeIssueAdminInvite } from '../modules/invites/invites-module.js';
import { DrizzleAdminProvisioning } from '../modules/users/users-module.js';
import { systemClock } from '../platform/clock/index.js';
import { closeDb } from '../platform/db/index.js';
import { withUnitOfWork } from '../platform/unit-of-work/index.js';

// `npm run invite-admin -- --email <e> --name <имя> [--url <база>]` — the first
// administrator (docs/backend/05-access.md §6). Prints the link ONCE: the database
// keeps only its hash. Re-running for an account without a password revokes the
// earlier links and prints a new one. Exit code 1 on any refusal.
const USAGE = 'Usage: npm run invite-admin -- --email <email> --name <name> [--url <base>]';
const DEFAULT_URL = 'http://127.0.0.1:3000';

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' }, url: { type: 'string' } } });
  if (!values.email || !values.name) {
    console.error(USAGE);
    return 1;
  }
  const issue = makeIssueAdminInvite({
    invites: new DrizzleInviteRepository(),
    admins: new DrizzleAdminProvisioning(),
    runInTx: withUnitOfWork,
    clock: systemClock,
  });
  const result = await issue({ email: values.email, displayName: values.name });
  if (!result.ok) {
    console.error(`${result.error.code}: ${result.error.message}`);
    return 1;
  }
  const base = (values.url ?? DEFAULT_URL).replace(/\/+$/, '');
  console.log(`${base}/invite#${result.value.token}`);
  console.log(`Valid until ${result.value.expiresAt.toISOString()}. Shown once: run the command again for a new link.`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await closeDb();
}
