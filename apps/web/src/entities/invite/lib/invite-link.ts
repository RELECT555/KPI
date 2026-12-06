/** The invite token lives in the URL fragment only: a fragment is never sent to a server, a proxy or a log. */
export function inviteLink(token: string, origin: string): string {
  return `${origin}/invite#${token}`;
}

const TOKEN = /^[A-Za-z0-9_-]+$/;

/** `location.hash` -> token, or `null` when it is empty or has characters a token never has. */
export function readInviteToken(hash: string): string | null {
  const token = hash.startsWith('#') ? hash.slice(1) : hash;
  return TOKEN.test(token) ? token : null;
}
