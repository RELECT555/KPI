import { brand, type UserId } from '../../shared/ids/index.js';
import { decoyHash, verifyPassword } from './password.js';
import type { AuthIdentityPort, IdentityProvider } from './ports.js';

// Email + password against the user store. Signing in never provisions: an
// account is made by an administrator or added to a team (docs/backend/05-access.md),
// and an unknown local email is a failed login.
export function localIdentityProvider(store: AuthIdentityPort): IdentityProvider {
  return {
    id: 'local',
    kind: 'password',
    async verify({ email, password }) {
      const creds = await store.findLocalCredentials(email);
      if (!creds) {
        await verifyPassword(password, await decoyHash());
        return null;
      }
      if (!(await verifyPassword(password, creds.passwordHash))) return null;
      return { provider: 'local', externalId: creds.userId, email: email.toLowerCase() };
    },
  };
}

/** For the local provider the external id IS the user id. */
export const localUserId = (externalId: string): UserId => brand<UserId>(externalId);

export interface ProviderRegistry {
  list(): readonly IdentityProvider[];
  get(id: string): IdentityProvider | undefined;
}

// Only ENABLED providers are constructed, so a disabled provider's client is
// never built and its secret is never read. An SSO provider (Q-K7) is a new
// factory here plus a config value; nothing outside platform/auth changes.
const FACTORIES: Record<string, (store: AuthIdentityPort) => IdentityProvider> = {
  local: localIdentityProvider,
};

export function buildProviderRegistry(enabled: readonly string[], store: AuthIdentityPort): ProviderRegistry {
  const providers = enabled.map((id) => {
    const factory = FACTORIES[id];
    if (!factory) throw new Error(`Unknown identity provider: ${id}`);
    return factory(store);
  });
  return {
    list: () => providers,
    get: (id) => providers.find((p) => p.id === id),
  };
}
