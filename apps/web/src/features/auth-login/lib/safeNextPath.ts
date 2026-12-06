const isControl = (char: string): boolean => {
  const code = char.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
};

/**
 * Where to go after sign-in. `?next=` is attacker-controlled (a link in a
 * message), so only a path INSIDE this app passes; everything else (another
 * host, a scheme, a protocol-relative `//host`, a backslash trick, the login
 * page itself) becomes `/`.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  // Browsers strip tab and newline inside a URL: `/<tab>/host` would become `//host`.
  if ([...raw].some(isControl)) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
  const path = raw.split(/[?#]/)[0];
  if (path === '/login') return '/';
  return raw;
}
