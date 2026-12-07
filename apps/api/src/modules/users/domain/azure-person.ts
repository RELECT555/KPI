// A person of the company's Azure DevOps directory, as the picker offers them.
// Pure rules of "who may be offered"; the network and the cache are elsewhere.

/** One user of the Graph API as it arrives; every field is optional on purpose, the body is not trusted. */
export interface GraphUser {
  descriptor?: string;
  subjectKind?: string;
  displayName?: string;
  mailAddress?: string;
  principalName?: string;
  isDeletedInOrigin?: boolean;
}

/** What the cache keeps of a person: the descriptor is how a later sync recognises them. */
export interface AzurePersonRecord {
  descriptor: string;
  name: string;
  email: string;
}

/** A person of the cache that may still be added to a team. */
export interface AzurePersonDto {
  id: string;
  name: string;
  email: string;
}

/** A line of the list: the person and the picture as a `data:` URL, or `null` while Azure has none. */
export interface AzurePersonListItem extends AzurePersonDto {
  avatar: string | null;
}

/** A picture we accept: of a kind a browser draws as an image (never svg, which can carry script) and small. */
export interface AvatarImage {
  type: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
  bytes: Uint8Array;
}

export const AVATAR_MAX_BYTES = 100 * 1024;

const startsWith = (b: Uint8Array, head: readonly number[], at = 0) => head.every((v, i) => b[at + i] === v);

/**
 * The picture Azure sent, if it is one. The kind is read from the bytes, not from what the server
 * claims (it may say `octet-stream`, or lie): png, jpeg, gif and webp up to `AVATAR_MAX_BYTES`.
 */
export function acceptAvatar(raw: Uint8Array): AvatarImage | null {
  if (raw.byteLength === 0 || raw.byteLength > AVATAR_MAX_BYTES) return null;
  const type = startsWith(raw, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    ? 'image/png'
    : startsWith(raw, [0xff, 0xd8, 0xff])
      ? 'image/jpeg'
      : startsWith(raw, [0x47, 0x49, 0x46, 0x38])
        ? 'image/gif'
        : startsWith(raw, [0x52, 0x49, 0x46, 0x46]) && startsWith(raw, [0x57, 0x45, 0x42, 0x50], 8)
          ? 'image/webp'
          : null;
  return type === null ? null : { type, bytes: raw };
}

export const avatarDataUrl = (image: AvatarImage): string => `data:${image.type};base64,${Buffer.from(image.bytes).toString('base64')}`;

/** The picture as it is stored (`azure_people.avatar` and `avatar_type`): a `data:` URL, or `null` when there is none. */
export const storedAvatarUrl = (bytes: Uint8Array | null, type: string | null): string | null =>
  bytes === null || type === null ? null : avatarDataUrl({ type: type as AvatarImage['type'], bytes });

// Build agents and the like live in the directory as users too (roadmap's filter).
const SERVICE_ACCOUNT =
  /\b(?:agent pool service|build service|(?:project )?collection service accounts?|azure devops service|visual studio team services|team foundation service|release management service|adminpbi)\b/i;

const clean = (value: string | undefined): string => (value ?? '').trim();

/**
 * A person is eligible when they are a live, non-service `user` with a name and
 * an e-mail (`mailAddress`, else `principalName`). A real person without an
 * e-mail is counted in `ignored`: they cannot be linked to an account later.
 */
export function filterEligiblePeople(raw: readonly GraphUser[]): { eligible: AzurePersonRecord[]; ignored: number } {
  const eligible: AzurePersonRecord[] = [];
  const seen = new Set<string>();
  let ignored = 0;
  for (const user of raw) {
    const descriptor = clean(user.descriptor);
    const name = clean(user.displayName);
    if (user.subjectKind !== 'user' || user.isDeletedInOrigin === true || descriptor === '' || name === '') continue;
    if (SERVICE_ACCOUNT.test(name)) continue;
    const email = clean(user.mailAddress) || clean(user.principalName);
    if (!email.includes('@')) {
      ignored += 1;
      continue;
    }
    if (seen.has(descriptor)) continue;
    seen.add(descriptor);
    eligible.push({ descriptor, name, email });
  }
  return { eligible, ignored };
}
