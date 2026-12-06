// Transport failures: 401, 429, 503 (docs/standard.md, D-10). They are about the
// request, not the domain, so they stay outside the closed four-kind
// DomainError taxonomy — but leave in the same envelope through the same error
// handler, so the client still has one parser.
export type TransportStatus = 401 | 429 | 503;

export class TransportError extends Error {
  constructor(
    public readonly status: TransportStatus,
    public readonly code: string,
    message: string,
    public readonly meta: Record<string, unknown> = {},
    // Seconds; sent as `Retry-After` for 429 and 503.
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = `TransportError.${status}`;
  }
}

export const unauthorized = (code = 'auth.required') =>
  new TransportError(401, code, 'Authentication required');

export const tooManyRequests = (code: string, retryAfter: number) =>
  new TransportError(429, code, 'Too many requests', { retryAfter }, retryAfter);
