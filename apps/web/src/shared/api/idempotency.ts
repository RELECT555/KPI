/**
 * One `Idempotency-Key` per creating POST (docs/backend/04-contracts.md §1:
 * 8-128 characters). A fresh key per user action: the same action retried by
 * the network layer would reuse it, a new click is a new intent.
 */
export const newIdempotencyKey = (): string => crypto.randomUUID();

export const idempotencyHeaders = (): Record<string, string> => ({ 'Idempotency-Key': newIdempotencyKey() });
