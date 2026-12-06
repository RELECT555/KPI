import { brand, type DepartmentId, type JobTitleId, type ProjectId } from '../../../shared/ids/index.js';
import type { JobTitle } from '../domain/job-title.js';
import type { WeightScale } from '../domain/weight-scale.js';
import type { Project } from '../domain/project.js';
import type { AzureProjectsRepository, JobTitleRepository, ProjectRepository, WeightScaleRepository } from './ports.js';

// Literal fakes for use-case tests: a test overrides what it needs, every other
// method throws so an unexpected call is loud.
function unexpected<T extends object>(name: string, overrides: Partial<T>): T {
  const target = {} as T;
  const proxy = new Proxy(target, {
    get(_t, key) {
      if (key === 'withTx') return () => proxy;
      if (key in overrides) return overrides[key as keyof T];
      if (key === 'then') return undefined;
      return () => {
        throw new Error(`${name}.${String(key)} was not expected to be called`);
      };
    },
  });
  return proxy;
}

export const fakeJobTitleRepository = (overrides: Partial<JobTitleRepository> = {}): JobTitleRepository =>
  unexpected<JobTitleRepository>('JobTitleRepository', overrides);

export const fakeWeightScaleRepository = (overrides: Partial<WeightScaleRepository> = {}): WeightScaleRepository =>
  unexpected<WeightScaleRepository>('WeightScaleRepository', overrides);

export const fakeProjectRepository = (overrides: Partial<ProjectRepository> = {}): ProjectRepository =>
  unexpected<ProjectRepository>('ProjectRepository', overrides);

export const fakeAzureProjectsRepository = (overrides: Partial<AzureProjectsRepository> = {}): AzureProjectsRepository =>
  unexpected<AzureProjectsRepository>('AzureProjectsRepository', overrides);

export const project = (id: string, departmentId: DepartmentId, externalId: string | null = 'ext-1', name = 'Alpha'): Project => ({
  id: brand<ProjectId>(id),
  departmentId,
  name,
  color: 'project-1',
  externalId,
});

export const jobTitle = (id: string, departmentId: DepartmentId, name = 'Разработчик', version = 1): JobTitle => ({
  id: brand<JobTitleId>(id),
  departmentId,
  name,
  version,
});

export const weightScale = (departmentId: DepartmentId, s = 10, m = 15, l = 20, version = 1): WeightScale => ({
  id: 'scale-1',
  departmentId,
  s,
  m,
  l,
  version,
});
