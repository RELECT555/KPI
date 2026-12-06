// Authentication: who is calling. Authorization (may they) is business logic and
// lives in module `access` (docs/backend/05-access.md).
export type {
  AuthIdentityPort,
  IdentityProvider,
  PasswordCredentials,
  SessionUser,
  VerifiedIdentity,
  SessionViewer,
} from './ports.js';
export { hashPassword, verifyPassword } from './password.js';
export { createSessionTokens, type IssuedSession, type SessionClaims, type SessionTokens } from './session-token.js';
export { buildProviderRegistry, localUserId, type ProviderRegistry } from './providers.js';
export { DEACTIVATED_CODE, makeAuthenticate, requireViewer } from './auth-hook.js';
export { createSecretBox, type SecretBox } from './secret-box.js';
