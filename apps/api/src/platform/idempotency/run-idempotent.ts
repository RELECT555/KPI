import { ValidationError } from '../../shared/errors/index.js';
import type { IdempotencyRequest, IdempotencyStore } from './index.js';

// Kept apart from `index.ts` (which opens the database) so that a use-case and
// its unit test can import it without a database configuration.

/** `422 idempotency.mismatch`: the same key came with another body. */
export class IdempotencyMismatchError extends ValidationError {
  constructor() {
    super('Idempotency-Key was already used with a different request', {}, 'idempotency.mismatch');
  }
}

/** What a creating use-case receives from the route: the header and the body's hash. */
export interface IdempotencyInput {
  key: string;
  requestHash: string;
}

/**
 * The shared shape of a creating POST, to run INSIDE the transaction of the
 * effect: claim the key → effect → complete it. A repeat with the same body
 * replays the stored REFERENCE through `replay` (it re-reads the entity), the
 * same key with another body is `idempotency.mismatch`.
 */
export async function runIdempotent<T>(
  store: IdempotencyStore,
  request: IdempotencyRequest,
  steps: {
    effect: () => Promise<{ value: T; reference: unknown }>;
    replay: (reference: unknown) => Promise<T>;
  },
): Promise<T> {
  const claim = await store.claim(request);
  if (claim.kind === 'mismatch') throw new IdempotencyMismatchError();
  if (claim.kind === 'replay') return steps.replay(claim.result);
  const { value, reference } = await steps.effect();
  await store.complete(request, reference);
  return value;
}
