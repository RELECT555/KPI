import { SignJWT, jwtVerify } from 'jose';
import { brand, type UserId } from '../../shared/ids/index.js';
import type { Clock } from '../clock/index.js';

// The app's OWN session token . Whatever the
// provider, the client only ever holds this: one signature to check, one claim
// shape, our TTL. `ep` is `users.session_epoch` at sign-in; the auth hook
// compares it on every request, so "sign out everywhere" and deactivation act
// immediately (docs/backend/05-access.md).
const ISSUER = 'kpi';
const AUDIENCE = 'kpi-web';
const ALG = 'HS256';

export interface SessionClaims {
  userId: UserId;
  epoch: number;
}

export interface IssuedSession {
  token: string;
  expiresAt: Date;
}

export interface SessionTokens {
  issue(claims: SessionClaims): Promise<IssuedSession>;
  /** `null` for a bad signature, wrong issuer/audience, expiry or shape. */
  verify(token: string): Promise<(SessionClaims & { expiresAt: Date }) | null>;
}

export function createSessionTokens(opts: { secret: string; ttlSeconds: number; clock: Clock }): SessionTokens {
  const key = new TextEncoder().encode(opts.secret);
  const seconds = () => Math.floor(opts.clock.now().getTime() / 1000);

  return {
    async issue({ userId, epoch }) {
      const iat = seconds();
      const exp = iat + opts.ttlSeconds;
      const token = await new SignJWT({ ep: epoch })
        .setProtectedHeader({ alg: ALG })
        .setSubject(userId)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt(iat)
        .setExpirationTime(exp)
        .sign(key);
      return { token, expiresAt: new Date(exp * 1000) };
    },

    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, key, {
          issuer: ISSUER,
          audience: AUDIENCE,
          algorithms: [ALG],
          currentDate: opts.clock.now(),
        });
        if (typeof payload.sub !== 'string' || typeof payload['ep'] !== 'number' || typeof payload.exp !== 'number') return null;
        return { userId: brand<UserId>(payload.sub), epoch: payload['ep'], expiresAt: new Date(payload.exp * 1000) };
      } catch {
        // Every failure is the same answer: not a session. The hook turns it
        // into 401; logging each one would let a client flood the log.
        return null;
      }
    },
  };
}
