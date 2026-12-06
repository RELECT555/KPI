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
