import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { UserId } from '../../shared/ids/index.js';
import type { Clock } from '../clock/index.js';
import { db, type Database } from '../db/index.js';
import type { Tx, TxScoped } from '../unit-of-work/index.js';
import { idempotencyKeys } from './tables.js';

export { IdempotencyMismatchError, runIdempotent, type IdempotencyInput } from './run-idempotent.js';

// `Idempotency-Key` for creating and applying POSTs
// (docs/architecture/02-engineering.md). The key and the result are written
// in ONE transaction with the effect, so a retry either finds both or neither.
//
// A parallel retry with the same key blocks on the primary key until the first
// transaction ends, then sees its row: it waits and gets the same answer
// instead of creating a second effect.
//
// What is stored is a REFERENCE to the result (e.g. `{ periodId }`), not a
// rendering of it: the replay re-reads the entity, so the stored value never
// goes stale against the response schema.

const TTL_MS = 24 * 3600 * 1000;

export interface IdempotencyRequest {
  userId: UserId;
  operation: string;
  key: string;
  requestHash: string;
}

export type IdempotencyClaim =
  | { kind: 'fresh' }
  | { kind: 'replay'; result: unknown }
  | { kind: 'mismatch' };

export interface IdempotencyStore extends TxScoped<IdempotencyStore> {
  /** First statement in the transaction of the effect. */
  claim(req: IdempotencyRequest): Promise<IdempotencyClaim>;
  /** Last statement in the same transaction. */
  complete(req: IdempotencyRequest, result: unknown): Promise<void>;
}

/** Stable hash of a request body: same body, same hash, regardless of key order. */
export function hashRequest(body: unknown): string {
  return createHash('sha256').update(canonicalJson(body)).digest('hex');
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

type Executor = Database | Tx;

export class DrizzleIdempotencyStore implements IdempotencyStore {
  constructor(
    private readonly clock: Clock,
    private readonly exec: Executor = db,
  ) {}

  withTx(tx: Tx): IdempotencyStore {
    return new DrizzleIdempotencyStore(this.clock, tx);
  }

  private pk(req: IdempotencyRequest) {
    return and(
      eq(idempotencyKeys.userId, req.userId),
      eq(idempotencyKeys.operation, req.operation),
      eq(idempotencyKeys.key, req.key),
    );
  }

  async claim(req: IdempotencyRequest): Promise<IdempotencyClaim> {
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + TTL_MS);
    const inserted = await this.exec
      .insert(idempotencyKeys)
      .values({ ...req, status: 'pending', expiresAt })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    if (inserted.length > 0) return { kind: 'fresh' };

    const [row] = await this.exec.select().from(idempotencyKeys).where(this.pk(req)).for('update');
    if (!row || row.expiresAt <= now) {
      // An expired key is reused as new: 24 h is the promise, not forever.
      await this.exec
        .update(idempotencyKeys)
        .set({ requestHash: req.requestHash, status: 'pending', response: null, expiresAt })
        .where(this.pk(req));
      return { kind: 'fresh' };
    }
    if (row.requestHash !== req.requestHash) return { kind: 'mismatch' };
    return row.status === 'done' ? { kind: 'replay', result: row.response } : { kind: 'fresh' };
  }

  async complete(req: IdempotencyRequest, result: unknown): Promise<void> {
    await this.exec
      .update(idempotencyKeys)
      .set({ status: 'done', response: result })
      .where(this.pk(req));
  }
}
