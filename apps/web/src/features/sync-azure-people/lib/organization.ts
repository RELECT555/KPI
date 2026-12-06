/** The same shape the server accepts: a name as in `dev.azure.com/<name>`. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/;

/**
 * The organization name out of whatever the person pasted: the name itself, or an address copied from the
 * browser (`https://dev.azure.com/acme/_usersSettings/tokens`, `dev.azure.com/acme`, `https://acme.visualstudio.com`).
 * `null` = not recognizable as an organization.
 */
export function organizationNameOf(input: string): string | null {
  const text = input.trim();
  if (NAME.test(text)) return text;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const name = host === 'dev.azure.com' ? url.pathname.split('/').find((segment) => segment !== '') : host.endsWith('.visualstudio.com') ? host.slice(0, -'.visualstudio.com'.length) : undefined;
  return name !== undefined && NAME.test(name) ? name : null;
}
