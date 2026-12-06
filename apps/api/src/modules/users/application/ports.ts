import type { UserId } from '../../../shared/ids/index.js';
import type { User } from '../domain/user.js';

export interface UserRepository {
  /** By id, for `self` reads, sessions and sign-in: never a way to browse people. */
  findById(id: UserId): Promise<User | null>;
  /** By normalized email, with the hash: only the local provider asks. `null` while no password is set. */
  findLocalCredentials(email: string): Promise<{ id: UserId; passwordHash: string } | null>;
  /** "Sign out everywhere": every issued token stops verifying at once. */
  bumpSessionEpoch(id: UserId): Promise<void>;
}
