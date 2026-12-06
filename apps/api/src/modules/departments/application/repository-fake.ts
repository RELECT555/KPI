import { brand, type DepartmentId } from '../../../shared/ids/index.js';
import type { Department } from '../domain/department.js';
import type { DepartmentRepository } from './ports.js';

// A literal fake for use-case tests: only what a test needs is overridden, the
// rest throws so an unexpected call is loud.
export function fakeDepartmentRepository(overrides: Partial<DepartmentRepository> = {}): DepartmentRepository {
  const unexpected = (name: string) => () => {
    throw new Error(`DepartmentRepository.${name} was not expected to be called`);
  };
  const repo: DepartmentRepository = {
    withTx: () => repo,
    listAll: unexpected('listAll'),
    find: unexpected('find'),
    insert: unexpected('insert'),
    update: unexpected('update'),
    ...overrides,
  };
  return repo;
}

export const department = (id: string, name = 'Demo', version = 1): Department => ({
  id: brand<DepartmentId>(id),
  name,
  version,
});
