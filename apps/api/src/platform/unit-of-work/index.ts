import { sql } from 'drizzle-orm';
import { db, type Database } from '../db/index.js';

export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

// Repositories NEVER open their own transaction — the use-case owns the
// boundary and threads one in through `withTx`. That is what makes "write A and
// B atomically" expressible at all: two repos, one tx, one use-case.
export interface TxScoped<T> {
  withTx(tx: Tx): T;
}

// Injectable transaction runner. Use-cases depend on this type, never on
// `withUnitOfWork`, so atomicity is exercised in unit tests with a passthrough
// or a failing fake — no Postgres required:
//
//   const passthroughTx: TxRunner = (fn) => fn(undefined as never);
export type TxRunner = <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;

// Deadlock and serialization failure are the database telling us to try again
// (docs/architecture/06-reliability.md §3). A use-case body is therefore free of
// external effects: it may run up to three times.
const RETRYABLE = new Set(['40001', '40P01']);
const MAX_ATTEMPTS = 3;

function sqlState(e: unknown): string | undefined {
  if (typeof e !== 'object' || e === null) return undefined;
  const code = (e as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

export const withUnitOfWork: TxRunner = async (fn) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(async (tx) => {
        // Transaction 5 s, lock wait 2 s (reliability §3): a stuck lock turns
        // into an error the use-case can map to `*.busy`, not a hung request.
        await tx.execute(sql`SET LOCAL statement_timeout = '5s'`);
        await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);
        return fn(tx);
      });
    } catch (e) {
      const state = sqlState(e);
      if (state && RETRYABLE.has(state) && attempt < MAX_ATTEMPTS) continue;
      throw e;
    }
  }
};
