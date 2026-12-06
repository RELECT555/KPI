import type { AzurePersonDto } from '../domain/azure-person.js';
import type { AzurePeopleRepository } from './ports.js';

// Literal fake: a test overrides what it needs, every other method throws.
export function fakeAzurePeopleRepository(overrides: Partial<AzurePeopleRepository> = {}): AzurePeopleRepository {
  const proxy: AzurePeopleRepository = new Proxy({} as AzurePeopleRepository, {
    get(_t, key) {
      if (key === 'withTx') return () => proxy;
      if (key in overrides) return overrides[key as keyof AzurePeopleRepository];
      if (key === 'then') return undefined;
      return () => {
        throw new Error(`AzurePeopleRepository.${String(key)} was not expected to be called`);
      };
    },
  });
  return proxy;
}

export const azurePerson = (overrides: Partial<AzurePersonDto> = {}): AzurePersonDto => ({
  id: '20000000-0000-4000-8000-000000000001',
  name: 'Ann Lee',
  email: 'Ann.Lee@Example.test',
  ...overrides,
});
