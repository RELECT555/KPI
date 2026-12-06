import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { config } from '../config/index.js';
import * as schema from './schema.js';

const queryClient = postgres(config.DATABASE_URL);
export const db = drizzle(queryClient, { schema });

export type Database = typeof db;

// Called last in graceful shutdown (platform/lifecycle), after the role has
// stopped taking work: lets running queries finish for up to `timeoutSeconds`,
// then closes every connection in the pool.
export async function closeDb(timeoutSeconds = 5): Promise<void> {
  await queryClient.end({ timeout: timeoutSeconds });
}
