import { brand, type DepartmentId, type PeriodId } from '../../../shared/ids/index.js';
import type { Period } from '../domain/period.js';
import type { PeriodRepository } from './ports.js';

// Literal fake for use-case tests: a test overrides what it needs, every other
// method throws so an unexpected call is loud.
export function fakePeriodRepository(overrides: Partial<PeriodRepository> = {}): PeriodRepository {
  const proxy: PeriodRepository = new Proxy({} as PeriodRepository, {
    get(_t, key) {
      if (key === 'withTx') return () => proxy;
      if (key in overrides) return overrides[key as keyof PeriodRepository];
      if (key === 'then') return undefined;
      return () => {
        throw new Error(`PeriodRepository.${String(key)} was not expected to be called`);
      };
    },
  });
  return proxy;
}

export const period = (id: string, departmentId: DepartmentId, overrides: Partial<Period> = {}): Period => ({
  id: brand<PeriodId>(id),
  departmentId,
  year: 2026,
  quarter: 1,
  title: 'Q1 2026',
  startsOn: '2026-01-01',
  endsOn: '2026-03-31',
  deadlineOn: '2026-04-14',
  status: 'active',
  publishedAt: null,
  version: 1,
  legacyMetricPlan: false,
  ...overrides,
});
