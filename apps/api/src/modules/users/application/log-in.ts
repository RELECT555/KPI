import { localUserId, type IssuedSession, type ProviderRegistry, type SessionTokens } from '../../../platform/auth/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { isActive, normalizeEmail, type User } from '../domain/user.js';
import type { UserRepository } from './ports.js';

// 401 and the "disabled" 403 are transport answers, not DomainErrors: the route
// maps this failure to the envelope.
export type LoginFailure = 'invalid_credentials' | 'account_disabled';

export interface LogInDeps {
  providers: ProviderRegistry;
  users: UserRepository;
  sessions: Pick<SessionTokens, 'issue'>;
}

// `authLogin` — public, rate-limited by the route. Sign-in never creates a user:
// an account exists only because someone added it (docs/backend/05-access.md §7).
export function makeLogIn(deps: LogInDeps) {
  return async (input: {
    provider: string;
    email: string;
    password: string;
  }): Promise<Result<IssuedSession, LoginFailure>> => {
    const provider = deps.providers.get(input.provider);
    if (!provider) return err('invalid_credentials');

    const identity = await provider.verify({ email: normalizeEmail(input.email), password: input.password });
    if (!identity) return err('invalid_credentials');

    // DEFERRED: Microsoft Entra identities resolve by (provider, external_id) to
    // an EXISTING user, never provision one (Q-K7). Only `local` is constructed today.
    const user: User | null =
      identity.provider === 'local' ? await deps.users.findById(localUserId(identity.externalId)) : null;
    if (!user) return err('invalid_credentials');
    if (!isActive(user)) return err('account_disabled');

    return ok(await deps.sessions.issue({ userId: user.id, epoch: user.sessionEpoch }));
  };
}
