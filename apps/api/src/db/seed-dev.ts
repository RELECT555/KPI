import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { hashPassword } from '../platform/auth/password.js';

// `npm run seed-dev` — dev accounts for signing in (docs/backend/02-data-model.md
// §"seed-dev"). Idempotent: re-running keeps the department and job title and
// RESETS the demo passwords, printing the new ones. Never runs in production.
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

const DEPARTMENT = 'Демо';
const JOB_TITLE = 'Разработчик';
const ACCOUNTS = [
  { email: 'manager@kpi.local', displayName: 'Демо Руководитель', role: 'manager' },
  { email: 'employee@kpi.local', displayName: 'Демо Сотрудник', role: 'employee' },
] as const;

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const passwords = new Map<string, string>();
  await sql.begin(async (tx) => {
    const [dept] = await tx<{ id: string }[]>`
      insert into departments (name) values (${DEPARTMENT})
      on conflict (lower(name)) do update set name = departments.name
      returning id`;
    const [title] = await tx<{ id: string }[]>`
      insert into job_titles (department_id, name) values (${dept!.id}, ${JOB_TITLE})
      on conflict (department_id, lower(name)) do update set name = job_titles.name
      returning id`;
    for (const a of ACCOUNTS) {
      const password = randomBytes(9).toString('base64url');
      passwords.set(a.email, password);
      const hash = await hashPassword(password);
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
  console.log('Dev accounts (local provider):');
  for (const [email, password] of passwords) console.log(`  ${email}  ${password}`);
} finally {
  await sql.end({ timeout: 2 });
}
