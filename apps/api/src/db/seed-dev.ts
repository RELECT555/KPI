import postgres from 'postgres';
import { hashPassword } from '../platform/auth/password.js';

// `npm run seed-dev` — dev accounts for signing in (docs/backend/02-data-model.md
// §"seed-dev"). Local sign-in never provisions a user, so a fresh database has
// no one to sign in as; this script is that someone. Idempotent: re-running
// keeps the department and job title and RESETS the demo password to
// DEV_PASSWORD. A TEST value for this machine's database; never runs in production.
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
const ACCOUNTS = [
  { email: 'manager@kpi.local', displayName: 'Демо Руководитель', role: 'manager' },
  { email: 'employee@kpi.local', displayName: 'Демо Сотрудник', role: 'employee' },
] as const;

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    const [dept] = await tx<{ id: string }[]>`
      insert into departments (name) values (${DEPARTMENT})
      on conflict (lower(name)) do update set name = departments.name
      returning id`;
    // A department made through the app gets its S/M/L scale from `department-defaults`; a direct insert must too.
    await tx`
      insert into weight_scales (department_id, s, m, l) values (${dept!.id}, 10, 15, 20)
      on conflict (department_id) do nothing`;
    const [title] = await tx<{ id: string }[]>`
      insert into job_titles (department_id, name) values (${dept!.id}, ${JOB_TITLE})
      on conflict (department_id, lower(name)) do update set name = job_titles.name
      returning id`;
    for (const a of ACCOUNTS) {
      const hash = await hashPassword(DEV_PASSWORD);
      const jobTitleId = a.role === 'employee' ? title!.id : null;
      await tx`
        insert into users (email, display_name, role, department_id, job_title_id, auth_provider, password_hash)
        values (${a.email}, ${a.displayName}, ${a.role}, ${dept!.id}, ${jobTitleId}, 'local', ${hash})
        on conflict (lower(email)) do update
          set password_hash = excluded.password_hash,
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
