import { z } from 'zod';
import type { DomainError } from '../../shared/errors/index.js';
import type { Result } from '../../shared/result/index.js';

// What every route file needs and must not re-invent (docs/backend/03-file-structure.md §7.2).

/** Routes are thin: a failed `Result` is rethrown and the single error handler maps it. */
export function unwrap<T>(res: Result<T, DomainError>): T {
  if (!res.ok) throw res.error;
  return res.value;
}

export const idParamSchema = z.object({ id: z.uuid() }).strict();

/** `Idempotency-Key` of a creating POST (INV-6), 8–128 characters. */
export const idempotencyHeadersSchema = z.object({ 'idempotency-key': z.string().min(8).max(128) }).loose();

/** Optional `?departmentId=` of the administrator routes (04-contracts §7); ignored for anyone else. */
export const departmentQuerySchema = z.object({ departmentId: z.uuid().optional() }).strict();

export const versionBodySchema = z.object({ version: z.number().int().positive() });
