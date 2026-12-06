import type { MetricChangeListener, MetricResetScope, ResetImpact } from '../../../platform/extensions/index.js';
import { brand, type CriterionId, type DepartmentId, type JobTitleId, type MetricId } from '../../../shared/ids/index.js';
import type { Criterion } from '../domain/criterion.js';
import type { Metric } from '../domain/metric.js';
import type { CriterionRepository, MetricRepository } from './ports.js';

// Literal fakes for use-case tests: a test overrides what it needs, every other
// method throws so an unexpected call is loud.
function unexpected<T extends object>(name: string, overrides: Partial<T>): T {
  const proxy: T = new Proxy({} as T, {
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

export const fakeMetricRepository = (overrides: Partial<MetricRepository> = {}): MetricRepository =>
  unexpected<MetricRepository>('MetricRepository', overrides);

export const fakeCriterionRepository = (overrides: Partial<CriterionRepository> = {}): CriterionRepository =>
  unexpected<CriterionRepository>('CriterionRepository', overrides);

export const fixedCriterion = (id: string, metricId: string, weight = 50, overrides: Partial<Criterion> = {}): Criterion =>
  ({
    id: brand<CriterionId>(id),
    metricId: brand<MetricId>(metricId),
    kind: 'fixed',
    title: `Criterion ${id.slice(-2)}`,
    description: '',
    position: 1,
    weight,
    projectId: null,
    version: 1,
    ...overrides,
  }) as Criterion;

export const manualCriterion = (id: string, metricId: string, overrides: Partial<Criterion> = {}): Criterion =>
  ({
    id: brand<CriterionId>(id),
    metricId: brand<MetricId>(metricId),
    kind: 'manual',
    title: `Criterion ${id.slice(-2)}`,
    description: '',
    position: 2,
    source: 'free',
    weights: { s: 10, m: 15, l: 20 },
    version: 1,
    ...overrides,
  }) as Criterion;

export const metric = (
  id: string,
  departmentId: DepartmentId,
  overrides: Partial<Metric> = {},
): Metric => ({
  id: brand<MetricId>(id),
  departmentId,
  title: 'Quality',
  description: '',
  jobTitleIds: [],
  criteria: [],
  version: 1,
  ...overrides,
});

export const jobTitleId = (n: number): JobTitleId => brand<JobTitleId>(`00000000-0000-4000-8000-0000000000f${n}`);

/** A listener that reports a fixed impact and remembers what it was asked. */
export function fakeListener(impact: ResetImpact): MetricChangeListener & { previews: MetricResetScope[]; applied: MetricResetScope[] } {
  const previews: MetricResetScope[] = [];
  const applied: MetricResetScope[] = [];
  return {
    previews,
    applied,
    previewResetInTx: async (_tx, scope) => (previews.push(scope), impact),
    applyResetInTx: async (_tx, scope) => (applied.push(scope), impact),
  };
}
