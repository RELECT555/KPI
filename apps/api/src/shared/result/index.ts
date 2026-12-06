import { DomainError } from '../errors/index.js';

// Result<T, E> — the return type of every use-case.
//
// Expected outcomes (not found, forbidden, invalid input, version conflict) are
// VALUES, not exceptions. They travel back through the application layer as data
// the caller must handle, and the type system forces that handling. Throwing is
// reserved for infrastructural failures (DB down, malformed config) where no
// caller has a meaningful recovery.
//
// See references/02-primitives.md.
export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<T, E> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

export function map<T, U, E>(
  result: Result<T, E>,
  fn: (value: T) => U,
): Result<U, E> {
  return result.ok ? ok(fn(result.value)) : result;
}

export function chain<T, U, E>(
  result: Result<T, E>,
  fn: (value: T) => Result<U, E>,
): Result<U, E> {
  return result.ok ? fn(result.value) : result;
}

export function mapErr<T, E, F>(
  result: Result<T, E>,
  fn: (error: E) => F,
): Result<T, F> {
  return result.ok ? result : err(fn(result.error));
}

/**
 * Runs a transaction body: a domain error thrown inside it rolls the
 * transaction back and becomes the `Result`; anything else is infrastructure
 * and keeps propagating (docs/backend/03-file-structure.md §7.1).
 */
export async function asResult<T>(run: () => Promise<T>): Promise<Result<T, DomainError>> {
  try {
    return ok(await run());
  } catch (e) {
    if (e instanceof DomainError) return err(e);
    throw e;
  }
}
