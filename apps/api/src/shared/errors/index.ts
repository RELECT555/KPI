// The domain error taxonomy. FOUR kinds, deliberately — each maps to exactly one
// HTTP status in platform/http, and that mapping table exists in exactly one
// place. Adding a fifth kind means changing the map; prefer a new `code` on an
// existing kind instead.
//
// `code` is a stable, dot-namespaced machine slug (e.g. "order.not_found") that
// clients use as an i18n key, interpolating `context` as meta. `message` is an
// English dev/fallback string only — never rendered as user-facing copy.
//
// `code` is optional on the base class so call sites can be migrated
// incrementally; every concrete subclass in a module's domain/errors.ts MUST
// pass one. See references/02-primitives.md.
export type DomainErrorKind =
  | 'Validation'
  | 'NotFound'
  | 'Forbidden'
  | 'Conflict';

export class DomainError extends Error {
  constructor(
    public readonly kind: DomainErrorKind,
    message: string,
    public readonly context?: Record<string, unknown>,
    public readonly code?: string,
  ) {
    super(message);
    this.name = `DomainError.${kind}`;
  }
}

export class ValidationError extends DomainError {
  constructor(
    message: string,
    context?: Record<string, unknown>,
    code?: string,
  ) {
    super('Validation', message, context, code);
  }
}

export class NotFoundError extends DomainError {
  constructor(
    message: string,
    context?: Record<string, unknown>,
    code?: string,
  ) {
    super('NotFound', message, context, code);
  }
}

export class ForbiddenError extends DomainError {
  constructor(
    message: string,
    context?: Record<string, unknown>,
    code?: string,
  ) {
    super('Forbidden', message, context, code);
  }
}

export class ConflictError extends DomainError {
  constructor(
    message: string,
    context?: Record<string, unknown>,
    code?: string,
  ) {
    super('Conflict', message, context, code);
  }
}
