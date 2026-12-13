import postgres from 'postgres';
import { hashPassword } from '../platform/auth/password.js';

// `npm run seed-dev` — dev accounts for signing in (docs/backend/02-data-model.md
// §"seed-dev"). Local sign-in never provisions a user, so a fresh database has
// no one to sign in as; this script is that someone. Idempotent: re-running
// keeps the department and job title, RESETS the demo password to
// DEV_PASSWORD and makes the manager an administrator. A TEST value for this machine's database; never runs in production.
//
// DEFERRED (the doc lists more): projects, metrics, the active quarter, the
// administrator outside a department. Add them with their modules.
if (process.env['NODE_ENV'] === 'production') {
  console.error('seed-dev refuses to run with NODE_ENV=production.');
  process.exit(1);
}
const url = process.env['DATABASE_URL'];
if (!url) {
  console.error('DATABASE_URL is not set (apps/api/.env).');
  process.exit(1);
}

export const DEV_PASSWORD = 'kpi-dev-password';
const DEPARTMENT = 'Демо';
const JOB_TITLE = 'Разработчик';
// The only two accounts that can sign in until Microsoft sign-in is connected (Q-K7). The manager is
// also the administrator: «Руководитель · администратор» sees the work sections and the settings.
const ACCOUNTS = [
  { email: 'manager@kpi.local', displayName: 'Демо Руководитель', role: 'manager', isAdmin: true },
  { email: 'employee@kpi.local', displayName: 'Демо Сотрудник', role: 'employee', isAdmin: false },
] as const;

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    const [dept] = await tx<{ id: string }[]>`
      insert into departments (name) values (${DEPARTMENT})
      on conflict (lower(name)) do update set name = departments.name
      returning id`;
    // A department made through the app gets its S/M/L weights from `department-defaults`; a direct insert must too.
    await tx`
      insert into weights (department_id, name, percent) values (${dept!.id}, 'S', 10), (${dept!.id}, 'M', 15), (${dept!.id}, 'L', 20)
      on conflict do nothing`;
    const [title] = await tx<{ id: string }[]>`
      insert into job_titles (department_id, name) values (${dept!.id}, ${JOB_TITLE})
      on conflict (department_id, lower(name)) do update set name = job_titles.name
      returning id`;
    for (const a of ACCOUNTS) {
      const hash = await hashPassword(DEV_PASSWORD);
      const jobTitleId = a.role === 'employee' ? title!.id : null;
      await tx`
        insert into users (email, display_name, role, is_admin, department_id, job_title_id, auth_provider, password_hash)
        values (${a.email}, ${a.displayName}, ${a.role}, ${a.isAdmin}, ${dept!.id}, ${jobTitleId}, 'local', ${hash})
        on conflict (lower(email)) do update
          set password_hash = excluded.password_hash,
              is_admin = excluded.is_admin,
              session_epoch = users.session_epoch + 1,
              deactivated_at = null,
              updated_at = now()`;
    }
  });
  for (const a of ACCOUNTS) console.log(`${a.email}: ready`);
  console.log('Password for all: DEV_PASSWORD in apps/api/src/db/seed-dev.ts');
} finally {
  await sql.end({ timeout: 2 });
}
