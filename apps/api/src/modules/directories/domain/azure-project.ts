// A project of the company's Azure DevOps organization, as the picker offers it.
// Pure rules of "which projects are worth caching"; the network and the cache are elsewhere.

/** One project of the Projects API as it arrives; every field is optional on purpose, the body is not trusted. */
export interface AzureProjectRaw {
  id?: string;
  name?: string;
  url?: string;
  state?: string;
}

/** What the cache keeps of a project: the id is how a later sync recognises it. */
export interface AzureProjectRecord {
  externalId: string;
  name: string;
  url: string | null;
}

/** A cached active project; `attached` = the viewer's department already has it. */
export interface AzureProjectDto {
  id: string;
  externalId: string;
  name: string;
  url: string | null;
  attached: boolean;
}

const clean = (value: string | undefined): string => (value ?? '').trim();

/** A project with an id and a name that is not being deleted or hidden (`state` absent or `wellFormed`); duplicates by id collapse. */
export function toAzureProjectRecords(raw: readonly AzureProjectRaw[]): AzureProjectRecord[] {
  const records: AzureProjectRecord[] = [];
  const seen = new Set<string>();
  for (const p of raw) {
    const externalId = clean(p.id);
    const name = clean(p.name);
    if (externalId === '' || name === '' || seen.has(externalId)) continue;
    if (p.state !== undefined && p.state !== 'wellFormed') continue;
    seen.add(externalId);
    const url = clean(p.url);
    records.push({ externalId, name, url: url === '' ? null : url });
  }
  return records;
}
