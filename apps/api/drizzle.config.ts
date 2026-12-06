import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit is a CLI and does not take `--env-file`: read apps/api/.env the
// way the roles do (`--env-file-if-exists=.env`), without overriding a value
// already set in the environment (a deployed host passes DATABASE_URL itself).
if (existsSync('.env')) process.loadEnvFile('.env');

// `schema` points at the barrel that re-exports every module's co-located table
// definitions — that barrel is the only thing drizzle-kit reads. A module whose
// tables.ts is not re-exported there is invisible to migration generation.
//
// `out` deliberately lives under src/ so migrations ship with the source.
//
// Never run `drizzle-kit pull` / introspection. The TypeScript schema is the only
// source of truth for table structure; drizzle-kit only ever generates migrations
// FROM it, never the reverse. See docs/backend/02-data-model.md.
export default defineConfig({
  schema: './src/platform/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env['DATABASE_URL'] ??
      (() => {
        throw new Error('DATABASE_URL is required');
      })(),
  },
});
