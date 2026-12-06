import { createHash, randomBytes } from 'node:crypto';

// 32 random bytes are not guessable, so a plain SHA-256 is enough to store:
// there is no low-entropy secret to slow an attacker down for.
export const newInviteToken = (): string => randomBytes(32).toString('base64url');

export const hashInviteToken = (token: string): string => createHash('sha256').update(token).digest('hex');
