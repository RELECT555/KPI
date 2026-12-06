import { hashPassword } from '../../../../platform/auth/password.js';
import { generateOneTimePassword } from '../../../../platform/auth/one-time-password.js';
import type { PasswordIssuer } from '../../application/ports.js';

/** The real issuer: a random password and its scrypt hash (the same hashing sign-in verifies against). */
export const scryptPasswordIssuer: PasswordIssuer = {
  async issue() {
    const plain = generateOneTimePassword();
    return { plain, hash: await hashPassword(plain) };
  },
};
