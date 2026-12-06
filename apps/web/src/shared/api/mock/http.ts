import { actionsFor, userById, type MockUser } from './fixtures';
import type { MockContext, MockHandler, MockResponse } from './types';

// Helpers for handlers: the error envelope of docs/backend/04-contracts.md §2
// and the session of the mock (token `mock.<userId>`).

type ErrorKind =
  | 'Validation'
  | 'NotFound'
  | 'Forbidden'
  | 'Conflict'
  | 'Unauthorized'
  | 'TooManyRequests'
  | 'Unavailable'
  | 'InternalError';

export function ok(body: unknown, status = 200): MockResponse {
  return { status, body };
}

export function fail(status: number, error: ErrorKind, code: string, meta: Record<string, unknown> = {}): MockResponse {
  return {
    status,
    body: { error, code, message: code, meta: { requestId: crypto.randomUUID(), ...meta } },
  };
}

export const unauthorized = () => fail(401, 'Unauthorized', 'auth.required');
export const forbidden = (action: string) => fail(403, 'Forbidden', 'access.forbidden', { action });
/** One body for "not yours" and "does not exist" (INV-1). */
export const notFound = (code = 'not_found') => fail(404, 'NotFound', code);

export const mockToken = (user: MockUser) => `mock.${user.id}`;

/** The user behind `Authorization: Bearer mock.<id>`, or `undefined`. */
export function viewerOf(request: Request): MockUser | undefined {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer mock\.(.+)$/.exec(header);
  return match?.[1] ? userById(match[1]) : undefined;
}

/** Actions the server would expand for this user (what `GET /access/me` returns). */
export const actionsOf = actionsFor;

/**
 * Wrap a handler that needs a signed-in user: answers 401 without one.
 * `requires` also answers 403 when the viewer lacks the action.
 */
export function withViewer(
  run: (viewer: MockUser, request: Request, ctx: MockContext) => MockResponse | Promise<MockResponse>,
  requires?: string,
): MockHandler {
  return (request, ctx) => {
    const viewer = viewerOf(request);
    if (!viewer) return unauthorized();
    if (requires && !actionsOf(viewer).includes(requires)) return forbidden(requires);
    return run(viewer, request, ctx);
  };
}
