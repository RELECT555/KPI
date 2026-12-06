import { randomInt } from 'node:crypto';

// The one-time password of a new or reset account (05-access §7): shown once,
// stored only as a hash, replaced by its owner after the first sign-in. No
// look-alike characters (0/O, 1/l/I): it is read off a screen and typed by hand.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export const ONE_TIME_PASSWORD_LENGTH = 16;

/** 16 characters, ~93 bits, from the CSPRNG without modulo bias (`randomInt`). */
export function generateOneTimePassword(): string {
  let out = '';
  for (let i = 0; i < ONE_TIME_PASSWORD_LENGTH; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}
