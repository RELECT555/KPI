import type { UserId } from '../../shared/ids/index.js';

// What authentication needs from the user store — declared HERE, by the
// consumer, and satisfied in the composition root by whichever module owns
// users . platform/auth
// therefore imports no module and can be lifted out on its own.
export interface AuthIdentityPort {
  /** Local provider only. `null` for an unknown email or a user without a password. */
  findLocalCredentials(email: string): Promise<{ userId: UserId; passwordHash: string } | null>;
  /** Read on EVERY request: deactivation and "sign out everywhere" act at once. */
  findSessionUser(id: UserId): Promise<SessionUser | null>;
}

export interface SessionUser {
  id: UserId;
  sessionEpoch: number;
  deactivated: boolean;
}

/**
 * Identity only — no roles, no permissions. Turning it into a user row is the
 * user-owning module's job. For the local provider `externalId` is the user id.
 */
export interface VerifiedIdentity {
  provider: string;
  externalId: string;
  email: string;
}

export interface PasswordCredentials {
  email: string;
  password: string;
}

export interface IdentityProvider {
  id: string;
  kind: 'password';
  /** `null` = these credentials prove nothing. Never says which half was wrong. */
  verify(credentials: PasswordCredentials): Promise<VerifiedIdentity | null>;
}

/** The authenticated caller, attached to the request by the auth hook. */
export interface SessionViewer {
  id: UserId;
  /** The session the request came with: what a socket opened from it keeps checking. */
  sessionEpoch: number;
  sessionExpiresAt: Date;
}
